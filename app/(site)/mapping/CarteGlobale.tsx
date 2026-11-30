"use client";
import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import VideoDeblocage from "@/app/_components/VideoDeblocage";
import { COULEUR_CHAMBRE } from "@/lib/couleurs";
import { sessionActuelle } from "@/lib/supabaseBrowser";
import type { GrapheGlobal } from "@/lib/mappingGlobal";

// Carte globale du mapping : tout le référentiel sur une seule carte, dessinée
// en WebGL (sigma.js) car le SVG des fiches ne tient pas 16 000 nœuds. Règles
// éditoriales inchangées : une arête vers un élu = une affectation documentée,
// une arête entre collaborateurs = un même élu au même moment, jamais une
// proximité. Mêmes barrières que le reste du mapping : compte + vidéo de
// déblocage. prefers-reduced-motion : la simulation ne démarre pas, la carte
// reste sur la disposition en cercle initiale.
// sigma, graphology et forceAtlas2 sont chargés dynamiquement dans l'effet :
// l'import statique référence WebGL2RenderingContext au niveau du module,
// ce qui casse le prérendu statique de la page /mapping (Node n'a pas WebGL).

const COULEUR_COLLAB = "#64748b";
const COULEUR_LIEN_ELUS = "#94a3b8";
const COULEUR_LIEN_COLLEGUES = "#cbd5e1";

export default function CarteGlobale() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [graphe, setGraphe] = useState<GrapheGlobal | null>(null);
  const [erreur, setErreur] = useState(false);
  const [pub, setPub] = useState(false);
  const [essai, setEssai] = useState(0);
  const [positionnement, setPositionnement] = useState(false);
  const conteneur = useRef<HTMLDivElement>(null);

  useEffect(() => { sessionActuelle().then(setSession); }, []);
  useEffect(() => {
    if (!session) return;
    setGraphe(null); setErreur(false); setPub(false);
    fetch("/api/mapping/global", { headers: { Authorization: `Bearer ${session.access_token}` }, cache: "no-store" })
      .then(async (r) => {
        if (r.status === 402) { setPub(true); return null; }
        return r.ok ? r.json() : Promise.reject();
      })
      .then((d) => { if (d) setGraphe(d); })
      .catch(() => setErreur(true));
  }, [session, essai]);

  useEffect(() => {
    if (!graphe || !conteneur.current) return;
    let detruit = false;
    let renderer: { kill: () => void; on: (e: string, f: (d: unknown) => void) => void } | null = null;
    let raf = 0;
    (async () => {
      try {
        const [{ default: Sigma }, { default: forceAtlas2 }, { default: Graph }] = await Promise.all([
          import("sigma"),
          import("graphology-layout-forceatlas2"),
          import("graphology"),
        ]);
        if (detruit || !conteneur.current) return;
        const g = new Graph({ multi: false, type: "undirected" });
        const angle = (i: number, n: number) => (2 * Math.PI * i) / Math.max(1, n);
        // Disposition initiale : collaborateurs au centre (éventail), élus en
        // couronne, couleurs par chambre pour les élus. Les tailles suivent les
        // degrés documentés.
        graphe.collabs.forEach((c, i) => {
          const a = angle(i, graphe.collabs.length);
          g.addNode(`c${i}`, {
            label: c.label, size: Math.min(9, 2 + c.degre), x: 300 * Math.cos(a), y: 300 * Math.sin(a),
            color: COULEUR_COLLAB, href: c.href,
          });
        });
        graphe.elus.forEach((e, i) => {
          const a = angle(i, graphe.elus.length);
          g.addNode(`e${i}`, {
            label: e.label, size: Math.min(14, 3 + Math.sqrt(e.degre) * 2), x: 800 * Math.cos(a), y: 800 * Math.sin(a),
            color: COULEUR_CHAMBRE[e.chambre] ?? "#1E90FF", href: e.href,
          });
        });
        for (let i = 0; i + 1 < graphe.aretesCE.length; i += 2) {
          const a = `c${graphe.aretesCE[i]}`, b = `e${graphe.aretesCE[i + 1]}`;
          if (g.hasNode(a) && g.hasNode(b)) g.addEdge(a, b, { color: COULEUR_LIEN_ELUS, size: 0.5 });
        }
        for (let i = 0; i + 1 < graphe.aretesCC.length; i += 2) {
          const a = `c${graphe.aretesCC[i]}`, b = `c${graphe.aretesCC[i + 1]}`;
          if (g.hasNode(a) && g.hasNode(b)) g.addEdge(a, b, { color: COULEUR_LIEN_COLLEGUES, size: 0.5 });
        }

        renderer = new Sigma(g, conteneur.current, {
          renderEdgeLabels: false,
          labelSize: 12,
          labelDensity: 0.4,
          labelGridCellSize: 100,
          defaultEdgeColor: COULEUR_LIEN_ELUS,
          minCameraRatio: 0.02,
          maxCameraRatio: 20,
        });
        renderer.on("clickNode", ({ node }: { node: string }) => {
          const href = g.getNodeAttribute(node, "href") as string | undefined;
          if (href) window.location.assign(href);
        });

        // Simulation de forces, itération par itération : la carte « se pose »
        // progressivement au lieu de bloquer le navigateur d'un coup. Coupée
        // pour prefers-reduced-motion (garde-fou d'accessibilité).
        const mouvementReduit = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
        if (!mouvementReduit && (graphe.aretesCE.length || graphe.aretesCC.length)) {
          setPositionnement(true);
          let tour = 0;
          const pas = () => {
            if (detruit || tour >= 200) { setPositionnement(false); return; }
            forceAtlas2.assign(g, {
              iterations: 1,
              settings: {
                barnesHutOptimize: true,
                strongGravityMode: true,
                gravity: 0.4,
                slowDown: 4,
                scalingRatio: 8,
                edgeWeightInfluence: 0,
              },
            });
            tour += 1;
            raf = requestAnimationFrame(pas);
          };
          raf = requestAnimationFrame(pas);
        }
      } catch {
        if (!detruit) setErreur(true);
      }
    })();
    return () => {
      detruit = true;
      cancelAnimationFrame(raf);
      renderer?.kill();
    };
  }, [graphe]);

  if (session === undefined) return null;
  if (!session) {
    return (
      <section>
        <h2>La carte globale</h2>
        <div className="card" style={{ maxWidth: "none" }}>
          <p style={{ marginTop: 0 }}><strong>La carte globale est réservée aux comptes DataParl&apos;</strong>, gratuits : tous les collaborateurs et leurs élus sur une seule carte.</p>
          <a className="btn" href="/connexion?suite=/mapping">Créer un compte ou se connecter</a>
        </div>
      </section>
    );
  }
  if (erreur) return <section><h2>La carte globale</h2><p className="erreur">La carte n&apos;a pas pu être chargée. <button className="lien" onClick={() => setEssai((n) => n + 1)}>Réessayer</button></p></section>;
  if (pub) return <section><h2>La carte globale</h2><VideoDeblocage session={session} cible="mapping:global" objet="La carte globale du mapping" onDebloque={() => setEssai((n) => n + 1)} /></section>;

  const stats = graphe?.stats;
  return (
    <section>
      <h2>La carte globale</h2>
      <p className="meta" style={{ marginTop: 0 }}>
        {stats ? `${stats.collabs.toLocaleString("fr-FR")} collaborateurs, ${stats.elus.toLocaleString("fr-FR")} élus, ${stats.liensCE.toLocaleString("fr-FR")} affectations documentées et ${stats.liensCC.toLocaleString("fr-FR")} équipes simultanées. ` : ""}
        Chaque trait vers un élu est une affectation documentée ; chaque trait entre collaborateurs, un même employeur au même moment. Une relation professionnelle n&apos;est jamais une proximité politique ou personnelle.
      </p>
      <div style={{ position: "relative" }}>
        <div ref={conteneur} style={{ width: "100%", height: "560px", background: "#f8fafc", border: "1px solid #e2e8f0" }} />
        {positionnement && <p className="meta" style={{ position: "absolute", top: "8px", left: "12px" }}>Positionnement du graphe…</p>}
        {!graphe && <p className="meta" style={{ position: "absolute", top: "8px", left: "12px" }}>Chargement de la carte…</p>}
      </div>
      <p className="meta" style={{ textAlign: "center" }}>
        <span style={{ display: "inline-block", width: "10px", height: "10px", borderRadius: "50%", background: COULEUR_COLLAB, marginRight: "4px", verticalAlign: "middle" }} />collaborateurs
        {Object.entries(COULEUR_CHAMBRE).map(([c, couleur]) => (
          <span key={c} style={{ marginLeft: "12px", whiteSpace: "nowrap" }}>
            <span style={{ display: "inline-block", width: "10px", height: "10px", borderRadius: "50%", background: couleur, marginRight: "4px", verticalAlign: "middle" }} />
            élus {c === "assemblee" ? "AN" : c === "senat" ? "Sénat" : "PE"}
          </span>
        ))}
        <span className="meta" style={{ display: "block", marginTop: "6px" }}>
          Taille des nœuds = nombre de relations documentées. Chaque nœud ouvre sa fiche. Les homonymies ne sont pas distinguées.
        </span>
      </p>
    </section>
  );
}
