"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { authBrowser, sessionActuelle } from "@/lib/supabaseBrowser";

// Gestion des clés API (v6) : la même logique que l'espace public (demande de
// clé, révocation), habillée dans la charte du compte, avec le graphique de
// consommation réelle (table api_usage, quota depuis api_keys.quota_jour).

type Cle = {
  id: string;
  nom: string;
  prefixe: string;
  cree_le: string;
  utilisee_le: string | null;
  usage_jour: number;
  quota_jour: number;
};

type Jour = { date: string; requetes: number };

const secondaire = { background: "#f1f3f6", color: "#102044" };

export default function GestionCles() {
  const [cle, setCle] = useState<Cle | null>(null);
  const [charge, setCharge] = useState(true);
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [periode, setPeriode] = useState<7 | 30>(7);
  const [historique, setHistorique] = useState<{ jours: Jour[]; quota: number } | null>(null);
  const [graphCharge, setGraphCharge] = useState(false);
  const graphMonte = useRef(false);

  const appel = useCallback(async (url: string, init: RequestInit = {}) => {
    return fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init.headers ?? {}), Authorization: "Bearer " + ((await sessionActuelle())?.access_token ?? "") } });
  }, []);

  useEffect(() => {
    appel("/api/cles").then(async (r) => {
      setCharge(false);
      if (!r.ok) return;
      const b = (await r.json()) as { cle: Cle | null };
      setCle(b.cle ?? null);
    });
  }, [appel]);

  // Chargement du graphique quand une clé est présente.
  useEffect(() => {
    if (!cle) return;
    let annule = false;
    setGraphCharge(true);
    appel("/api/cles/historique?jours=" + periode).then(async (r) => {
      if (annule) return;
      if (r.ok) {
        const b = (await r.json()) as { jours: Jour[]; quota: number };
        setHistorique(b);
      }
      setGraphCharge(false);
      // Une seule fois : le graphe démarre à plat puis les barres montent.
      if (!graphMonte.current) {
        graphMonte.current = true;
        requestAnimationFrame(() => {
          document.querySelectorAll(".cv6 .usage-chart rect").forEach((el) => {
            el.classList.add("monte");
          });
        });
      }
    });
    return () => { annule = true; };
  }, [cle, periode, appel]);

  async function demander() {
    setEnCours(true);
    setMessage(null);
    const r = await appel("/api/cles", { method: "POST" });
    setEnCours(false);
    if (!r.ok) {
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      return setMessage({ ok: false, texte: b.error ?? "La demande a échoué, réessaie." });
    }
    const b = (await r.json()) as { cle: Cle };
    setCle(b.cle);
    setMessage({ ok: true, texte: "Clé API créée : elle apparaît ci-dessous." });
  }

  async function revoquer() {
    if (!window.confirm("Révoquer ta clé API ? Les appels cesseront immédiatement de fonctionner.")) return;
    setEnCours(true);
    setMessage(null);
    const r = await appel("/api/cles", { method: "DELETE" });
    setEnCours(false);
    if (!r.ok) return setMessage({ ok: false, texte: "La révocation a échoué, réessaie." });
    setCle(null);
    setHistorique(null);
    setMessage({ ok: true, texte: "Clé révoquée." });
  }

  if (charge) return <p className="muted">Chargement…</p>;

  if (!cle) {
    return (
      <>
        {message && <p className={message.ok ? "ok" : "erreur"} role="status">{message.texte}</p>}
        <section>
          <p>Tu n&apos;as pas encore de clé.</p>
          <p className="muted">L&apos;API publique est en pause. Les informations et la révocation restent accessibles aux titulaires d&apos;une clé existante.</p>
          <p><a className="cv6-bouton" href="https://api.dataparl.fr/request-access" target="_blank" rel="noreferrer">Demander ma clé</a></p>
        </section>
      </>
    );
  }

  const quota = cle.quota_jour || 500;
  const taux = Math.min(100, Math.round((cle.usage_jour / quota) * 100));
  const pctJour = Math.round((cle.usage_jour / quota) * 100);

  function Graphique() {
    const jours = historique?.jours ?? [];
    const n = jours.length;
    if (!n || !historique) {
      return (
        <>
          <h3>Consommation API</h3>
          {graphCharge ? <p className="muted">Chargement…</p> : <p className="muted">Aucune donnée de consommation pour la période.</p>}
        </>
      );
    }
    const max = Math.max(...jours.map((j) => j.requetes), 1);
    const largeur = 620, hauteur = 230, margeGauche = 42, margeBas = 36;
    const pas = (largeur - margeGauche - 12) / n;
    const total = jours.reduce((s, j) => s + j.requetes, 0);
    return (
      <>
        <h3 style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>Consommation API
          <select value={periode} onChange={(e) => setPeriode(Number(e.target.value) === 30 ? 30 : 7)} aria-label="Période du graphique">
            <option value={7}>7 derniers jours</option>
            <option value={30}>30 derniers jours</option>
          </select>
        </h3>
        <svg className="usage-chart" viewBox={"0 0 " + largeur + " " + hauteur} role="img" aria-label={"Requêtes API sur les " + n + " derniers jours"}>
          {[0, 0.25, 0.5, 0.75, 1].map((v) => {
            const y = hauteur - margeBas - v * 165;
            return (
              <g key={v}>
                <line x1={margeGauche - 8} x2={largeur - 8} y1={y} y2={y} stroke="#e8ebef" strokeWidth="1" />
                <text x={margeGauche - 10} y={y + 4} fontSize="10" fill="#5b6472" textAnchor="end">{Math.round(v * quota)}</text>
              </g>
            );
          })}
          {jours.map((j, i) => {
            const h = (j.requetes / quota) * 165;
            const x = margeGauche + i * pas + pas * 0.18;
            const y = hauteur - margeBas - h;
            const label = i === n - 1 ? "Auj." : "J-" + (n - 1 - i);
            return (
              <g key={j.date}>
                <rect x={x} y={y} width={pas * 0.64} height={Math.max(h, 1)} rx="3" fill="#164dff">
                  <title>{label + " : " + j.requetes + " requête" + (j.requetes > 1 ? "s" : "")}</title>
                </rect>
                {(n === 7 || i % 5 === 0 || i === n - 1) && (
                  <text x={x + pas * 0.32} y={hauteur - margeBas + 16} fontSize="10" fill="#5b6472" textAnchor="middle">{label}</text>
                )}
              </g>
            );
          })}
        </svg>
        <p className="muted" style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
          <span><i aria-hidden="true" style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: "var(--cv6-bleu)", marginRight: 6 }} />Requêtes</span>
          <span>Quota quotidien : {historique.quota}</span>
          <span>{total} requête{total > 1 ? "s" : ""} sur la période</span>
        </p>
      </>
    );
  }

  return (
    <>
      {message && <p className={message.ok ? "ok" : "erreur"} role="status">{message.texte}</p>}

      <section>
        <h2>Ma clé</h2>
        <dl>
          <div className="line"><dt>Nom</dt><dd>{cle.nom}</dd></div>
          <div className="line"><dt>Clé</dt><dd><code>{cle.prefixe}…</code></dd></div>
          <div className="line"><dt>Usage déclaré</dt><dd>Usage déclaré</dd></div>
          <div className="line"><dt>Créée le</dt><dd>{new Date(cle.cree_le).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</dd></div>
          <div className="line"><dt>Dernier appel</dt><dd>{cle.utilisee_le ? new Date(cle.utilisee_le).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "jamais"}</dd></div>
        </dl>
        <p className="muted">La clé complète n&apos;est plus affichée : la valeur complète n&apos;est jamais conservée. Si tu l&apos;as perdue, révoque-la et demandes-en une nouvelle.</p>
        <p><strong>Aujourd&apos;hui : {cle.usage_jour} / {quota} requêtes ({pctJour} %)</strong></p>
        <p className="muted">Clé perdue ou exposée ? Révoque-la, puis demandes-en une nouvelle.</p>
        <p><button className="danger" onClick={revoquer} disabled={enCours}>Révoquer ma clé</button></p>
      </section>

      <Graphique />
    </>
  );
}
