"use client";

import { useMemo, useState } from "react";
import { dateHeure, useRessource } from "@/app/_components/admin/utils";

// CVthèque : CV importés (texte OCR et propositions extraites ; le PDF
// n'est jamais stocké, cf. /api/ma-fiche/import) et profils CV déclarés
// par les comptes. Consultation seule : aucune édition ici. Accès :
// module « comptes ». Les fiches publiques s'ouvrent sur www.dataparl.fr.

type Proposition = string | Record<string, unknown>;
type Propositions = Record<string, Proposition[]>;
type Import = {
  id: string; user_id: string; email: string | null; collab_slug: string | null;
  propositions: Propositions | null; texte: string | null; tronque: boolean; cree_le: string;
};
type Declaration = {
  id: string; user_id: string; email: string | null; collab_id: string; slug: string | null;
  categorie: string; libelle: string; precision_text: string | null; periode: string | null;
  etablissement: string | null; visible_a_partir_de: string | null; supprime_le: string | null; cree_le: string;
};
type Donnees = { imports: Import[]; declarations: Declaration[] };

const CATEGORIES: Record<string, string> = {
  formation: "Formation", carriere: "Expérience", autre_activite: "Autres activités", langues: "Langues",
};

function detailsProposition(p: Proposition): string {
  if (typeof p === "string") return p;
  const parties = ["libelle", "etablissement", "precision", "periode", "niveau"]
    .map((c) => p[c])
    .filter((v) => typeof v === "string" && v);
  return parties.join(", ");
}

function BlocPropositions({ propositions }: { propositions: Propositions | null }) {
  if (!propositions) return null;
  const entrees = Object.entries(propositions).filter(([, v]) => Array.isArray(v) && v.length > 0);
  if (!entrees.length) return <p className="meta">Aucune proposition extraite.</p>;
  return (
    <>
      {entrees.map(([cat, items]) => (
        <div key={cat}>
          <b>{CATEGORIES[cat] ?? cat}</b>
          <ul>
            {items.map((p, i) => <li key={i}>{detailsProposition(p)}</li>)}
          </ul>
        </div>
      ))}
    </>
  );
}

export default function AdminCVtheque() {
  const { data, err } = useRessource<Donnees>("/api/admin/cvtheque", {});
  const [onglet, setOnglet] = useState<"imports" | "declares">("imports");
  const [recherche, setRecherche] = useState("");

  const q = recherche.trim().toLowerCase();
  const imports = useMemo(() => (data?.imports ?? []).filter((x) => !q ||
    (x.email ?? "").toLowerCase().includes(q) || (x.collab_slug ?? "").toLowerCase().includes(q)), [data, q]);
  const declarations = useMemo(() => (data?.declarations ?? []).filter((x) => !q ||
    (x.email ?? "").toLowerCase().includes(q) || (x.slug ?? "").toLowerCase().includes(q) ||
    x.libelle.toLowerCase().includes(q) || (x.etablissement ?? "").toLowerCase().includes(q)), [data, q]);

  const ficheHref = (slug: string | null) =>
    slug ? <a href={`https://www.dataparl.fr/collab/${slug}`} target="_blank" rel="noopener noreferrer">{slug}</a> : <span className="meta">non liée</span>;

  return (
    <>
      <h1>CVthèque</h1>
      <p className="lead">
        CV importés via « Ma fiche » (texte reconnu et propositions extraites ; le PDF n'est jamais stocké)
        et profils CV déclarés par les comptes. Consultation seule : l'édition reste côté compte.
      </p>
      {err && <p className="erreur">{err}</p>}

      <div className="onglets">
        <button className={onglet === "imports" ? "actif" : ""} onClick={() => setOnglet("imports")}>
          CV importés ({imports.length})
        </button>
        <button className={onglet === "declares" ? "actif" : ""} onClick={() => setOnglet("declares")}>
          Profils déclarés ({declarations.length})
        </button>
      </div>
      <p style={{ margin: "10px 0" }}>
        <input
          type="search"
          placeholder="Filtrer par e-mail, fiche ou libellé"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          style={{ maxWidth: 340 }}
        />
      </p>

      {onglet === "imports" && (
        imports.length === 0 ? <p className="meta">Aucun CV importé pour l'instant.</p> : (
          <table className="tableau-admin">
            <thead>
              <tr><th>Date</th><th>Compte</th><th>Fiche</th><th>Contenu</th></tr>
            </thead>
            <tbody>
              {imports.map((x) => (
                <tr key={x.id}>
                  <td>{dateHeure(x.cree_le)}</td>
                  <td>{x.email ?? x.user_id.slice(0, 8) + "…"}</td>
                  <td>{ficheHref(x.collab_slug)}</td>
                  <td>
                    <details>
                      <summary className="lien">Voir le CV reconnu</summary>
                      <BlocPropositions propositions={x.propositions} />
                      {x.texte && (
                        <pre style={{ whiteSpace: "pre-wrap", maxWidth: 720, overflowX: "auto" }}>
                          {x.texte}{x.tronque ? " (…)" : ""}
                        </pre>
                      )}
                      {x.tronque && <p className="meta">Texte tronqué à l'affichage (la base garde le début du texte importé).</p>}
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      )}

      {onglet === "declares" && (
        declarations.length === 0 ? <p className="meta">Aucun profil CV déclaré pour l'instant.</p> : (
          <table className="tableau-admin">
            <thead>
              <tr><th>Date</th><th>Compte</th><th>Fiche</th><th>Rubrique</th><th>Libellé</th><th>Période</th><th>Visibilité</th></tr>
            </thead>
            <tbody>
              {declarations.map((x) => (
                <tr key={x.id} style={x.supprime_le ? { opacity: 0.55 } : undefined}>
                  <td>{dateHeure(x.cree_le)}</td>
                  <td>{x.email ?? x.user_id.slice(0, 8) + "…"}</td>
                  <td>{ficheHref(x.slug)}</td>
                  <td>{CATEGORIES[x.categorie] ?? x.categorie}</td>
                  <td><b>{x.libelle}</b>{x.precision_text ? <div className="meta">{x.precision_text}</div> : null}</td>
                  <td>{x.periode ?? ""}</td>
                  <td>
                    {x.supprime_le ? <span className="meta">Supprimé</span>
                      : x.visible_a_partir_de ? <span className="meta">Publié à partir du {x.visible_a_partir_de}</span>
                      : <span>Publié</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      )}
    </>
  );
}