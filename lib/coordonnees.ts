import "server-only";
import { dataQuery } from "./data";

// Référentiel unifié des coordonnées des parlementaires (refonte de la fiche
// du 14/12/2026) : table D1 parlementaires_contacts, importée depuis l'annuaire
// du 11/12/2026 (cf. scripts/coordonnees-parlementaires.sql).
//
// Séparation structurelle : cette table ne contient QUE des métadonnées
// publiques (jamais un e-mail ni un téléphone). Les valeurs protégées vivent
// dans parlementaires_contacts_valeurs, hors allowlist de d1Requete : la fiche
// ne peut pas les lire, seule /api/coordonnees y accède, après connexion +
// Turnstile + quotas (lib/coordonneesProtegees.ts).
//
// Doctrine inchangée : seules les valeurs confirme_officiel et confirme_croise
// de l'annuaire y sont importées ; les pistes probable / a_verifier ne sont
// jamais publiées (le bot ne tranche jamais seul).

export type TypeContact = "email" | "telephone" | "fax" | "formulaire" | "site_web" | "reseau_social";
export type OrigineContact = "institutionnelle" | "dataparl";
export type VisibiliteContact = "public" | "protege" | "redirection";

export type ContactPublic = {
  id: string;
  type: TypeContact;
  plateforme: string | null;
  libelle: string | null;
  valeur_publique: string | null;
  source_type: OrigineContact;
  source_nom: string | null;
  source_url: string | null;
  verifie_le: string | null;
  visibilite: VisibiliteContact;
};

// Coordonnées d'un parlementaire : métadonnées publiques uniquement. Les
// fiches de groupe ne sont pas des sites de l'élu (la fiche lie déjà son
// groupe par ailleurs).
export async function contactsElu(chambre: string, eluId: string): Promise<ContactPublic[]> {
  const p = new URLSearchParams({
    select: "id,type,plateforme,libelle,valeur_publique,source_type,source_nom,source_url,verifie_le,visibilite",
    chambre: `eq.${chambre}`,
    elu_id: `eq.${eluId}`,
    actif: "eq.1",
    order: "type.asc,libelle.asc",
  });
  const { rows } = await dataQuery<ContactPublic>("parlementaires_contacts", p, 3600);
  return rows.filter((c) => c.type !== "site_web" || c.libelle !== "Fiche de groupe");
}

// Métadonnées d'une coordonnée par son identifiant, sans cache : /api/coordonnees
// doit voir immédiatement une désactivation (actif = 0) ou un passage
// a_verifier / obsolete décidé dans le back-office.
export type ContactComplet = ContactPublic & { statut: string; actif: number };

export async function contactParId(id: string): Promise<ContactComplet | null> {
  const p = new URLSearchParams({
    select: "id,type,plateforme,libelle,valeur_publique,source_type,source_nom,source_url,verifie_le,visibilite,statut,actif",
    id: `eq.${id}`,
  });
  const { rows } = await dataQuery<ContactComplet>("parlementaires_contacts", p, 0);
  return rows[0] ?? null;
}

// Permanences affichées sur la fiche : adresses de terrain (permanence
// parlementaire, adresse postale). Les courriers et bureaux institutionnels,
// identiques pour toute une chambre, n'apportent rien à la fiche.
export type PermanencePublique = { intitule: string | null; adresse: string; code_postal: string | null; ville: string | null };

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
