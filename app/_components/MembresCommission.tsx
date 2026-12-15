successfully downloaded text file (SHA: f9f7fc289135a8fcd6995a7bade61cd90a1e257c)
"use client";
// Onglet « Membres » de la page commission : barre de filtres horizontale
// (recherche, groupe, fonction), tri par colonne, deux vues (liste avec
// portraits et trombinoscope), pagination et export CSV discret. Toutes les
// données arrivent en props depuis le serveur : le filtrage est purement
// local, sans nouvelle requête. Les filtres actifs se reportent dans l'URL
// (?groupe=…#membres) pour qu'un résultat filtré soit partageable.

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { prenomNomUsuel } from "@/lib/format";
import { moisAnnee } from "@/lib/periodes";
import Photo from "./Photo";
import { BadgeParti } from "./Badges";

export type MembreCommission = {
  prenom: string; nom: string; slug: string;
  groupe: string; groupe_libelle: string;
  civilite: string; fonction: string; debut: string;
  territoire: string; territoireNum?: string; photo_url: string;
  rang: number; bureau: boolean;
};

type Props = {
  membres: MembreCommission[];
  chambre: string;
  libelleTerritoire: string;
  sousTitre: string;
  dateRef: string;
  slugPage: string;
  manquants: number;
  groupeInitial?: string;
  fonctionInitial?: string;
};

type Tri = { cle: "nom" | "groupe" | "territoire" | "fonction" | "debut"; dir: 1 | -1 };

const SANS_ACCENTS = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const FEMME = (civilite: string) => /^mme/i.test(civilite ?? "");
const COLONNES: { cle: Tri["cle"]; libelle: string }[] = [
  { cle: "nom", libelle: "Parlementaire" },
  { cle: "groupe", libelle: "Groupe" },
  { cle: "territoire", libelle: "Circonscription" },
  { cle: "fonction", libelle: "Fonction" },
  { cle: "debut", libelle: "Entrée" },
];

// Pages à afficher dans la pagination : extrèmes toujours visibles, une
// fenêtre autour de la page active, ellipses entre les trous.
function pagesFenetre(page: number, total: number): (number | "gap")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const visibles = [...new Set([1, total, page - 1, page, page + 1])]
    .filter((p) => p >= 1 && p <= total)
    .sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  for (const p of visibles) {
    const dernier = out[out.length - 1];
    if (dernier !== undefined && dernier !== "gap" && p - dernier > 1) out.push("gap");
    out.push(p);
  }
  return out;
}

export default function MembresCommission({
  membres, chambre, libelleTerritoire, sousTitre, dateRef, slugPage, manquants,
  groupeInitial = "", fonctionInitial = "",
}: Props) {
  const [q, setQ] = useState("");
  const [groupe, setGroupe] = useState(groupeInitial);
  const [fonction, setFonction] = useState(fonctionInitial);
  const [mode, setMode] = useState<"liste" | "trombi">("liste");
  const [page, setPage] = useState(1);
  const [tri, setTri] = useState<Tri>({ cle: "fonction", dir: 1 });

  // Les filtres actifs se synchronisent avec l'URL (sans rechargement), à
  // partir de la première interaction : les filtres d'arrivée (lien
  // ?groupe=…#membres) restent portés par les props côté serveur.
  const premiereSync = useRef(true);
  useEffect(() => {
    if (premiereSync.current) { premiereSync.current = false; return; }
    const p = new URLSearchParams();
    if (groupe) p.set("groupe", groupe);
    if (fonction) p.set("fonction", fonction);
    if (q) p.set("q", q);
    const query = p.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? "?" + query : ""}#membres`);
  }, [q, groupe, fonction]);

  const groupes = useMemo(() => {
    const n = new Map<string, { libelle: string; n: number }>();
    for (const m of membres) {
      if (!m.groupe) continue;
      const v = n.get(m.groupe) ?? { libelle: m.groupe_libelle || m.groupe, n: 0 };
      v.n += 1;
      n.set(m.groupe, v);
    }
    return [...n.entries()].map(([sigle, v]) => ({ sigle, ...v }))
      .sort((a, b) => b.n - a.n || a.sigle.localeCompare(b.sigle, "fr"));
  }, [membres]);

  const filtres = useMemo(() => {
    const nq = SANS_ACCENTS(q.trim());
    const base = membres.filter((m) => {
      if (nq && !SANS_ACCENTS(`${m.prenom} ${m.nom} ${m.territoire} ${m.territoireNum ?? ""} ${m.groupe_libelle}`).includes(nq)) return false;
      if (groupe && m.groupe !== groupe) return false;
      if (fonction === "bureau" && !m.bureau) return false;
      if (fonction === "membre" && m.bureau) return false;
      return true;
    });
    const nomFamille = (m: MembreCommission) => m.nom;
    const comparaison: Record<Tri["cle"], (a: MembreCommission, b: MembreCommission) => number> = {
      nom: (a, b) => nomFamille(a).localeCompare(nomFamille(b), "fr") || a.prenom.localeCompare(b.prenom, "fr"),
      groupe: (a, b) => (a.groupe || "").localeCompare(b.groupe || "", "fr"),
      territoire: (a, b) => (a.territoire || "").localeCompare(b.territoire || "", "fr"),
      fonction: (a, b) => a.rang - b.rang || nomFamille(a).localeCompare(nomFamille(b), "fr"),
      debut: (a, b) => (a.debut || "").localeCompare(b.debut || ""),
    };
    return base.sort((a, b) => tri.dir * comparaison[tri.cle](a, b));
  }, [membres, q, groupe, fonction, tri]);

  const parPage = mode === "liste" ? 12 : 15;
  const pages = Math.max(1, Math.ceil(filtres.length / parPage));
  const pageVue = Math.min(page, pages);
  const debutPage = (pageVue - 1) * parPage;
  const lignes = filtres.slice(debutPage, debutPage + parPage);
  // Sans territoire connu (Parlement européen), la colonne n'est pas affichée.
  const colonnes = COLONNES.filter((c) => c.cle !== "territoire" || libelleTerritoire);

  const changer = <E,>(f: (e: E) => void) => (e: E) => { f(e); setPage(1); };
  const reinitialiser = () => { setQ(""); setGroupe(""); setFonction(""); setPage(1); };
  const trier = (cle: Tri["cle"]) => {
    if (tri.cle === cle) setTri({ cle, dir: tri.dir === 1 ? -1 : 1 });
    else setTri({ cle, dir: 1 });
    setPage(1);
  };
  const actifs = q || groupe || fonction;

  const exporterCsv = () => {
    const cell = (v: string) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
    const lignesCsv = [
      ["Nom", "Groupe", libelleTerritoire || "Territoire", "Sexe", "Fonction", "Entrée", "Date de référence"].map(cell).join(";"),
      ...filtres.map((m) => [
        prenomNomUsuel(m.prenom, m.nom),
        m.groupe_libelle || m.groupe,
        m.territoireNum || m.territoire,
        FEMME(m.civilite) ? "F" : "H",
        m.fonction,
        m.debut,
        dateRef,
      ].map(cell).join(";")),
    ];
    const csv = "\ufeff" + lignesCsv.join("\r\n");
    const u = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = u;
    a.download = `commission-${slugPage}-${dateRef}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  };

  return (
    <div className="bloc-membres">
      <div className="entete-membres">
        <div>
          <h2>Les membres de la commission</h2>
          <p className="meta" style={{ margin: 0 }}>Composition {sousTitre}</p>
        </div>
        <button type="button" className="btn secondaire bouton-csv" onClick={exporterCsv} title="Exporter les résultats filtrés">
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
          </svg>
          CSV
        </button>
      </div>

      <div className="filtres-membres">
        <div className="champ-filtre champ-recherche">
          <label htmlFor="m-q">Rechercher</label>
          <input
            id="m-q" type="search" value={q} placeholder="Rechercher un membre…"
            onChange={changer((e: ChangeEvent<HTMLInputElement>) => setQ(e.target.value))}
          />
        </div>
        <div className="champ-filtre">
          <label htmlFor="m-groupe">Groupe</label>
          <select id="m-groupe" value={groupe} onChange={changer((e: ChangeEvent<HTMLSelectElement>) => setGroupe(e.target.value))}>
            <option value="">Tous les groupes</option>
            {groupes.map((g) => (
              <option key={g.sigle} value={g.sigle}>{g.libelle} ({g.n})</option>
            ))}
          </select>
        </div>
        <div className="champ-filtre">
          <label htmlFor="m-fonction">Fonction</label>
          <select id="m-fonction" value={fonction} onChange={changer((e: ChangeEvent<HTMLSelectElement>) => setFonction(e.target.value))}>
            <option value="">Toutes les fonctions</option>
            <option value="bureau">Membres du bureau</option>
            <option value="membre">Membres hors bureau</option>
          </select>
        </div>
      </div>

      <div className="resultbar-membres">
        <p className="meta" aria-live="polite" style={{ margin: 0 }}>
          <strong>{filtres.length}</strong> membre{filtres.length > 1 ? "s" : ""} sur {membres.length}
          {actifs && (
            <> · <button type="button" className="lien" onClick={reinitialiser}>Réinitialiser</button></>
          )}
        </p>
        <div className="vues-membres" role="group" aria-label="Vue des membres">
          <button type="button" aria-pressed={mode === "liste"} onClick={() => { setMode("liste"); setPage(1); }}>☰ Liste</button>
          <button type="button" aria-pressed={mode === "trombi"} onClick={() => { setMode("trombi"); setPage(1); }}>▦ Trombinoscope</button>
        </div>
      </div>

      {!filtres.length ? (
        <p className="meta">Aucun membre ne correspond à ces critères.</p>
      ) : mode === "liste" ? (
        <div className="table-defilante">
          <table className="stats stats-zebres">
            <thead>
              <tr>
                {colonnes.map((c) => (
                  <th key={c.cle} aria-sort={tri.cle === c.cle ? (tri.dir === 1 ? "ascending" : "descending") : "none"}>
                    <button type="button" className="tri-colonne" onClick={() => trier(c.cle)}>
                      {c.cle === "territoire" ? libelleTerritoire : c.libelle}
                      <span aria-hidden="true">{tri.cle === c.cle ? (tri.dir === 1 ? "↑" : "↓") : "↕"}</span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lignes.map((m) => (
                <tr key={m.slug}>
                  <td>
                    <span className="membre-tableau">
                      <Photo chambre={chambre} slug={m.slug} src={m.photo_url} nom={prenomNomUsuel(m.prenom, m.nom)} taille={40} />
                      <a href={`/parlementaires/${encodeURIComponent(m.slug)}`}>{prenomNomUsuel(m.prenom, m.nom)}</a>
                    </span>
                  </td>
                  <td>{m.groupe ? <BadgeParti sigle={m.groupe} /> : ""}</td>
                  {libelleTerritoire && <td>{m.territoireNum || m.territoire}</td>}
                  <td>{m.fonction}</td>
                  <td>{m.debut ? moisAnnee(m.debut) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grille-senateurs">
          {lignes.map((m) => (
            <div className="carte-elu" key={m.slug}>
              <Photo chambre={chambre} slug={m.slug} src={m.photo_url} nom={prenomNomUsuel(m.prenom, m.nom)} taille={64} />
              <div>
                <p style={{ margin: 0, fontWeight: 700 }}>
                  <a href={`/parlementaires/${encodeURIComponent(m.slug)}`}>{prenomNomUsuel(m.prenom, m.nom)}</a>
                </p>
                <p className="meta" style={{ margin: "2px 0" }}>{m.fonction}{m.territoire ? ` · ${m.territoire}` : ""}</p>
                {m.groupe && <p className="meta" style={{ margin: 0 }}><BadgeParti sigle={m.groupe} libelle={m.groupe_libelle} /></p>}
              </div>
            </div>
          ))}
        </div>
      )}

      {filtres.length > parPage && (
        <nav className="pagination-membres" aria-label="Pages des membres">
          <button type="button" className="nav-pages" disabled={pageVue === 1} onClick={() => setPage(pageVue - 1)}>
            <span aria-hidden="true">‹</span> Précédent
          </button>
          {pagesFenetre(pageVue, pages).map((p, i) =>
            p === "gap" ? (
              <span key={`gap-${i}`} className="ellipse-pages" aria-hidden="true">…</span>
            ) : (
              <button
                key={p} type="button"
                aria-current={pageVue === p ? "page" : undefined}
                onClick={() => setPage(p)}
              >{p}</button>
            )
          )}
          <button type="button" className="nav-pages" disabled={pageVue === pages} onClick={() => setPage(pageVue + 1)}>
            Suivant <span aria-hidden="true">›</span>
          </button>
        </nav>
      )}

      <p className="meta">
        {manquants > 0 && `${manquants} membre${manquants > 1 ? "s" : ""} de la composition officielle n'ont pas encore de fiche rattachée.`}
      </p>
    </div>
  );
}
