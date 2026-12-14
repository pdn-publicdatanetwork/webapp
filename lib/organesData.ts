import "server-only";
import { dataQueryTout } from "./data";
import { slugOrgane } from "./collectifs";

// Pages d'organes parlementaires (commissions, commissions d'enquête et
// spéciales, délégations, offices, missions ; v4 de la fiche parlementaire).
// Identité d'un organe : le couple (chambre, libellé) ; le code n'est pas
// stable en base (nouveau code par session au Sénat, deux jeux de codes au
// Parlement européen), il ne peut pas servir d'identifiant.
//
// La résolution du slug se fait ici, sur le libellé exact : les libellés de
// la base portent accents, apostrophes et majuscules qu'un LIKE SQL ne sait
// pas comparer au slug normalisé, on charge donc toutes les affectations
// d'organes de la chambre (cache d'une heure, partagé par toutes les pages
// de commissions de cette chambre) puis on filtre par slug exact.

export type ChambreOrgane = "assemblee" | "senat" | "europarl";
export type AffectationOrgane = {
  chambre: ChambreOrgane; elu_id: string; personne_id: string;
  type: string; libelle: string; fonction: string; debut: string; fin: string;
};

// Libellé long du type d'organe, pour le sous-titre de la page.
export const LIBELLE_TYPE: Record<string, string> = {
  commission: "Commission",
  commission_enquete: "Commission d'enquête",
  commission_speciale: "Commission spéciale",
  delegation: "Délégation",
  office: "Office parlementaire",
  mission: "Mission",
};

// Rang d'affichage d'une fonction au sein de l'organe : président, puis
// vice-présidents, puis rapporteurs, puis les autres fonctions nommées, les
// membres en dernier.
export function rangFonction(f: string): number {
  const v = (f ?? "").trim();
  if (!v || v.toLowerCase() === "membre") return 9;
  if (/vice[- ]?président/i.test(v)) return 1;
  if (/président/i.test(v)) return 0;
  if (/rapporteur/i.test(v)) return 2;
  return 5;
}

// Toutes les affectations d'organes d'une chambre (hors groupes), toutes
// périodes confondues. Un seul chargement par chambre et par heure, partagé
// par toutes les pages de commissions qui la concernent.
export async function affectationsOrganes(chambre: string): Promise<AffectationOrgane[]> {
  return dataQueryTout<AffectationOrgane>("appartenances",
    new URLSearchParams({
      select: "chambre,elu_id,personne_id,type,libelle,fonction,debut,fin",
      chambre: `eq.${chambre}`,
      type: "neq.groupe",
      order: "personne_id,debut",
    }), 3600, 10_000);
}

export type Organe = {
  chambre: ChambreOrgane;
  type: string;
  libelle: string;
  affectations: AffectationOrgane[];
  // Une ligne par élu : la fonction qualifiée l'emporte.
  composition: AffectationOrgane[];
  clos: boolean;
  finMax: string;
};

// L'organe d'une chambre correspondant à un slug de commission. Composition :
// affectations en cours ; si l'organe est clos, état au dernier fin connu.
export async function organeDepuisSlug(chambre: string, slug: string): Promise<Organe | null> {
  const affectations = (await affectationsOrganes(chambre).catch((): AffectationOrgane[] => []))
    .filter((a) => slugOrgane(a.libelle) === slug);
  if (!affectations.length) return null;
  const enCours = affectations.filter((a) => !a.fin);
  const finMax = affectations.reduce((m, a) => (a.fin && a.fin > m ? a.fin : m), "");
  const reference = enCours[0]
    ?? affectations.slice().sort((a, b) => (b.debut || "").localeCompare(a.debut || ""))[0];
  const brutes = enCours.length ? enCours : affectations.filter((a) => a.fin === finMax);
  // Une ligne par élu : un membre devenu vice-président garde ses deux
  // lignes ouvertes, seule la fonction au meilleur rang est affichée ; à
  // rang égal, la plus récente.
  const parElu = new Map<string, AffectationOrgane>();
  for (const a of brutes) {
    const cle = a.elu_id || a.personne_id;
    const v = parElu.get(cle);
    if (!v
      || rangFonction(a.fonction) < rangFonction(v.fonction)
      || (rangFonction(a.fonction) === rangFonction(v.fonction) && (a.debut || "") > (v.debut || ""))) {
      parElu.set(cle, a);
    }
  }
  return {
    chambre: reference.chambre,
    type: reference.type,
    libelle: reference.libelle,
    affectations,
    composition: [...parElu.values()],
    clos: enCours.length === 0,
    finMax,
  };
}

export type ParlementaireOrgane = {
  chambre: string; elu_id: string; personne_id: string; civilite: string;
  prenom: string; nom: string; groupe: string; slug: string; actif: boolean;
};

// Fiches des parlementaires d'une composition, par lots de 80 identifiants.
export async function parlementairesDesElus(chambre: string, eluIds: string[]): Promise<Map<string, ParlementaireOrgane>> {
  const uniques = [...new Set(eluIds.filter(Boolean))];
  const out = new Map<string, ParlementaireOrgane>();
  for (let i = 0; i < uniques.length; i += 80) {
    const lot = uniques.slice(i, i + 80);
    const rows = await dataQueryTout<ParlementaireOrgane>("parlementaires",
      new URLSearchParams({
        select: "chambre,elu_id,personne_id,civilite,prenom,nom,groupe,slug,actif",
        chambre: `eq.${chambre}`,
        elu_id: `in.(${lot.join(",")})`,
      }), 3600);
    for (const r of rows) out.set(r.elu_id, r);
  }
  return out;
}
