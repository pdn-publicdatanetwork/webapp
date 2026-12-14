import "server-only";
import { dataQuery } from "./data";

// Coordonnées publiques confirmées d'un parlementaire : comptes réseaux
// sociaux, site internet et permanences, lues dans la base D1 (tables
// reseaux_sociaux, sites_elus et permanences, importées depuis l'annuaire
// des parlementaires du 11/12/2026 ; cf. scripts/annuaire-coordonnees.sql).
// Seules les valeurs confirmées (attribution officielle ou sources
// concordantes) y sont importées : les pistes à vérifier de l'annuaire ne
// sont jamais publiées, le bot ne tranche jamais seul.

export type ReseauPublic = { plateforme: string; identifiant: string; url: string; type_compte: string };
export type SitePublic = { domaine: string; url: string; type_site: string };
export type PermanencePublique = { intitule: string | null; adresse: string; code_postal: string | null; ville: string | null };

export async function reseauxElu(chambre: string, eluId: string): Promise<ReseauPublic[]> {
  const p = new URLSearchParams({
    select: "plateforme,identifiant,url,type_compte",
    chambre: `eq.${chambre}`,
    elu_id: `eq.${eluId}`,
    order: "plateforme",
  });
  const { rows } = await dataQuery<ReseauPublic>("reseaux_sociaux", p, 3600);
  return rows;
}

// Sites personnels, de mandat ou blogs : les fiches de groupe (site du groupe
// parlementaire) ne sont pas des sites de l'élu, la fiche le lie déjà par
// son groupe.
export async function sitesElu(chambre: string, eluId: string): Promise<SitePublic[]> {
  const p = new URLSearchParams({
    select: "domaine,url,type_site",
    chambre: `eq.${chambre}`,
    elu_id: `eq.${eluId}`,
    order: "domaine",
  });
  const { rows } = await dataQuery<SitePublic>("sites_elus", p, 3600);
  return rows.filter((s) => s.type_site !== "Fiche de groupe");
}

// Permanences affichées sur la fiche : adresses de terrain (permanence
// parlementaire, adresse postale). Les courriers et bureaux institutionnels,
// identiques pour toute une chambre, n'apportent rien à la fiche.
export async function permanencesElu(chambre: string, eluId: string): Promise<PermanencePublique[]> {
  const p = new URLSearchParams({
    select: "intitule,adresse,code_postal,ville",
    chambre: `eq.${chambre}`,
    elu_id: `eq.${eluId}`,
    order: "ville",
  });
  const { rows } = await dataQuery<PermanencePublique>("permanences", p, 3600);
  return rows.filter((m) => m.intitule === "Permanence" || m.intitule === "Adresse postale");
}
