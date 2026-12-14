"use client";
// Onglet « Membres » de la page commission : recherche, filtres groupe,
// bureau et sexe, deux vues (liste et trombinoscope), pagination et export
// CSV. Toutes les données arrivent en props depuis le serveur : le filtrage
// est purement local, sans nouvelle requête.

import { useMemo, useState, type ChangeEvent } from "react";
import { prenomNomUsuel } from "@/lib/format";
import { moisAnnee } from "@/lib/periodes";
import Photo from "./Photo";
import { BadgeParti } from "./Badges";

export type MembreCommission = {
  prenom: string; nom: string; slug: string;
  groupe: string; groupe_libelle: string;
  civilite: string; fonction: string; debut: string;
  territoire: string; photo_url: string;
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

const SANS_ACCENTS = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const FEMME = (civilite: string) => /^mme/i.test(civilite ?? "");

export default function MembresCommission({
  membres, chambre, libelleTerritoire, sousTitre, dateRef, slugPage, manquants,
  groupeInitial = "", fonctionInitial = "",
}: Props) {
  const [q, setQ] = useState("");
  const [groupe, setGroupe] = useState(groupeInitial);
  const [fonction, setFonction] = useState(fonctionInitial);
  const [sexe, setSexe] = useState("");
  const [mode, setMode] = useState<"liste" | "trombi">("liste");
  const [page, setPage] = useState(1);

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
    return membres.filter((m) => {
      if (nq && !SANS_ACCENTS(`${m.prenom} ${m.nom} ${m.territoire} ${m.groupe_libelle}`).includes(nq)) return false;
      if (groupe && m.groupe !== groupe) return false;
      if (fonction === "bureau" && !m.bureau) return false;
      if (fonction === "membre" && m.bureau) return false;
      if (sexe === "F" && !FEMME(m.civilite)) return false;
      if (sexe === "H" && FEMME(m.civilite)) return false;
      return true;
    });
  }, [membres, q, groupe, fonction, sexe]);

  const parPage = mode === "liste" ? 12 : 16;
  const pages = Math.max(1, Math.ceil(filtres.length / parPage));
  const pageVue = Math.min(page, pages);
  const debutPage = (pageVue - 1) * parPage;
  const lignes = filtres.slice(debutPage, debutPage + parPage);

  const reinitialiser = () => { setQ(""); setGroupe(""); setFonction(""); setSexe(""); setPage(1); };
  const changer = <E,>(f: (e: E) => void) => (e: E) => { f(e); setPage(1); };

  const exporterCsv = () => {
    const cell = (v: string) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
    const lignesCsv = [
      ["Nom", "Groupe", libelleTerritoire || "Territoire", "Sexe", "Fonction", "Date de référence"].map(cell).join(";"),
      ...filtres.map((m) => [
        prenomNomUsuel(m.prenom, m.nom),
        m.groupe_libelle || m.groupe,
        m.territoire,
        FEMME(m.civilite) ? "F" : "H",
        m.fonction,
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
        <h2>Les membres de la commission</h2>
        <p className="meta" style={{ margin: 0 }}>Composition {sousTitre}</p>
        <button type="button" className="btn secondaire" onClick={exporterCsv}>↓ Exporter en CSV</button>
      </div>
      <div className="filtres-membres">
        <input
          type="search" value={q} placeholder="Rechercher un nom, un territoire…"
          aria-label="Rechercher un membre"
          onChange={changer((e: ChangeEvent<HTMLInputElement>) => setQ(e.target.value))}
        />
        <select value={groupe} aria-label="Groupe parlementaire" onChange={changer((e: ChangeEvent<HTMLSelectElement>) => setGroupe(e.target.value))}>
          <option value="">Tous les groupes</option>
          {groupes.map((g) => (
            <option key={g.sigle} value={g.sigle}>{g.libelle} ({g.n})</option>
          ))}
        </select>
        <select value={fonction} aria-label="Fonction" onChange={changer((e: ChangeEvent<HTMLSelectElement>) => setFonction(e.target.value))}>
          <option value="">Toutes les fonctions</option>
          <option value="bureau">Bureau</option>
          <option value="membre">Membres hors bureau</option>
        </select>
        <select value={sexe} aria-label="Sexe" onChange={changer((e: ChangeEvent<HTMLSelectElement>) => setSexe(e.target.value))}>
          <option value="">Femmes et hommes</option>
          <option value="F">Femmes</option>
          <option value="H">Hommes</option>
        </select>
        {(q || groupe || fonction || sexe) && (
          <button type="button" className="btn secondaire lien-filtre" onClick={reinitialiser}>Réinitialiser</button>
        )}
        <div className="vues-membres" role="group" aria-label="Vue des membres">
          <button type="button" aria-pressed={mode === "liste"} onClick={() => { setMode("liste"); setPage(1); }}>☰ Liste</button>
          <button type="button" aria-pressed={mode === "trombi"} onClick={() => { setMode("trombi"); setPage(1); }}>▦ Trombinoscope</button>
        </div>
      </div>
      <p className="meta" aria-live="polite">
        {filtres.length} membre{filtres.length > 1 ? "s" : ""} sur {membres.length}
      </p>

      {!filtres.length ? (
        <p className="meta">Aucun membre ne correspond aux filtres.</p>
      ) : mode === "liste" ? (
        <div className="table-defilante">
          <table className="stats stats-zebres">
            <thead>
              <tr><th>Parlementaire</th><th>Groupe</th>{libelleTerritoire && <th>{libelleTerritoire}</th>}<th>Fonction</th></tr>
            </thead>
            <tbody>
              {lignes.map((m) => (
                <tr key={m.slug}>
                  <td><a href={`/parlementaires/${encodeURIComponent(m.slug)}`}>{prenomNomUsuel(m.prenom, m.nom)}</a></td>
                  <td>{m.groupe ? <BadgeParti sigle={m.groupe} /> : ""}</td>
                  {libelleTerritoire && <td>{m.territoire}</td>}
                  <td>
                    {m.fonction}
                    {m.debut && <span className="meta">, depuis {moisAnnee(m.debut)}</span>}
                  </td>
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
          <button type="button" disabled={pageVue === 1} onClick={() => setPage(pageVue - 1)} aria-label="Page précédente">‹</button>
          {Array.from({ length: pages }, (_, i) => (
            <button
              key={i + 1} type="button"
              aria-current={pageVue === i + 1 ? "page" : undefined}
              onClick={() => setPage(i + 1)}
            >{i + 1}</button>
          ))}
          <button type="button" disabled={pageVue === pages} onClick={() => setPage(pageVue + 1)} aria-label="Page suivante">›</button>
        </nav>
      )}

      <p className="meta">
        Portraits officiels : {chambre === "assemblee" ? "Assemblée nationale" : chambre === "senat" ? "Sénat" : "Parlement européen"}.
        {manquants > 0 && ` ${manquants} membre${manquants > 1 ? "s" : ""} de la composition officielle n'ont pas encore de fiche rattachée.`}
      </p>
    </div>
  );
}
