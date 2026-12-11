// Couche de publication des collaborateurs : retrait à la demande (RGPD,
// art. 17). Un collaborateur au statut « withdrawn » reste dans le
// référentiel (périodes, relations et statistiques intactes), mais son
// identité ne quitte jamais le serveur : les champs nominatifs sont
// retirés avant tout rendu public et sa fiche est servie sous un slug
// anonymisé (anonyme_00001…), indépendant de son nom. Les données
// d'origine restent en base, jamais écrasées : la mention publique est
// générée ici, uniquement ici. Module pur, sans « server-only », pour
// rester testable hors Next.
import { createHash } from "node:crypto";

export const NOM_ANONYMISE = "Collaborateur anonymisé";
export const MENTION_ANONYMISE = "Identité non publiée à sa demande";
export const MENTION_RETRAIT =
  "À la demande de la personne concernée, son nom et son prénom ne sont plus publiés sur DataParl'.";

export type StatutPublication = "published" | "restricted" | "withdrawn";

// Champs utiles à la couche de publication (structure minimale, pas le type
// complet du référentiel, pour garder ce module importable partout).
export type CollaborateurPublie = {
  collab_id: string;
  collab_cle: string;
  slug: string;
  prenom: string;
  nom: string;
  civilite: string;
  genre: string;
  photo_url?: string | null;
  parlementaire_slug?: string;
  personne_id?: string;
  publication_status?: StatutPublication | string | null;
  anonymous_slug?: string | null;
  anonyme?: boolean;
};

export function estRetire(c: { publication_status?: string | null }): boolean {
  return c.publication_status === "withdrawn";
}

// Retire les champs nominatifs d'une ligne du référentiel avant publication.
// La fiche reste servie (sous son slug anonymisé), le parcours et les
// statistiques aussi : seule l'identité disparaît. Le genre est neutralisé
// lui aussi (civilité, accords de genre) ; la photo déclarée et le lien vers
// une éventuelle fiche parlementaire de la même personne sont retirés.
export function sansNominales<T extends CollaborateurPublie>(c: T): T {
  if (!estRetire(c)) return c;
  return {
    ...c,
    prenom: "",
    nom: "",
    civilite: "",
    genre: "X",
    photo_url: null,
    parlementaire_slug: "",
    personne_id: "",
    slug: c.anonymous_slug || c.slug,
    anonyme: true,
  };
}

// Identifiant interne dérivé de la clé du nom (convention du référentiel,
// même règle que /collab/k/[cle]) : md5(clé).slice(0, 8).
export function idDepuisCle(cle: string): string {
  return createHash("md5").update(cle).digest("hex").slice(0, 8);
}

// Lignes qui portent la dénomination sans passer par le référentiel
// (affectations, mouvements) : l'identité est remplacée, la ligne reste
// (les compteurs et l'historique ne bougent pas). La clé du nom est
// effacée : aucun lien ne doit révéler l'ancienne URL nominative.
export type LigneNominative = { collab_cle: string; collab_nom: string; collab_prenom: string; collab_civilite?: string };

export function anonymiserLignes<L extends LigneNominative>(lignes: L[], retires: Map<string, unknown>): L[] {
  if (!retires.size) return lignes;
  return lignes.map((l) =>
    retires.has(idDepuisCle(l.collab_cle))
      ? { ...l, collab_cle: "", collab_nom: "", collab_prenom: NOM_ANONYMISE, collab_civilite: "" }
      : l,
  );
}

// Prochain slug anonyme libre : le maximum des « anonyme_NNNNN » déjà
// attribués, plus un (premier numéro : 00001). L'attribution reste
// prudente côté admin : la base porte un index unique, un doublon (course
// entre deux retraits simultanés) est retenté par l'appelant.
export function prochainSlugAnonyme(pris: (string | null | undefined)[]): string {
  const max = pris.reduce((m, s) => Math.max(m, Number(/^anonyme_(\d+)$/.exec(s ?? "")?.[1] ?? 0)), 0);
  return "anonyme_" + String(max + 1).padStart(5, "0");
}
