import "server-only";
import { dataQuery, dataQueryTout } from "./data";
import { slugOrgane } from "./collectifs";

// Pages d'organes parlementaires (commissions, commissions d'enquête et
// spéciales, délégations, offices, missions ; v4 de la fiche parlementaire).
// Identité d'un organe : le couple (chambre, libellé) ; le code n'est pas
// stable en base (nouveau code par session au Sénat, deux jeux de codes au
// Parlement européen), il ne peut pas servir d'identifiant. Il sert en
// revanche d'identifiant institutionnel dans les liens vers les archives de
// l'Assemblée nationale (www2.assemblee-nationale.fr/instances).
//
// La résolution du slug se fait ici, sur le libellé exact : les libellés de
// la base portent accents, apostrophes et majuscules qu'un LIKE SQL ne sait
// pas comparer au slug normalisé, on charge donc toutes les affectations
// d'organes de la chambre (cache d'une heure, partagé par toutes les pages
// de commissions de cette chambre) puis on filtre par slug exact.

export type ChambreOrgane = "assemblee" | "senat" | "europarl";
export type AffectationOrgane = {
  chambre: ChambreOrgane; elu_id: string; personne_id: string;
  type: string; code: string; libelle: string; fonction: string; debut: string; fin: string;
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

// Membre du bureau de l'organe : président, vice-président ou secrétaire.
// Les rapporteurs (généraux ou non) ne font pas partie du bureau.
export function estBureau(fonction: string): boolean {
  const r = rangFonction(fonction);
  return r < 9 && r !== 2;
}

// Toutes les affectations d'organes d'une chambre (hors groupes), toutes
// périodes confondues. Un seul chargement par chambre et par heure, partagé
// par toutes les pages de commissions qui la concernent.
export async function affectationsOrganes(chambre: string): Promise<AffectationOrgane[]> {
  return dataQueryTout<AffectationOrgane>("appartenances",
    new URLSearchParams({
      select: "chambre,elu_id,personne_id,type,code,libelle,fonction,debut,fin",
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
  prenom: string; nom: string; groupe: string; groupe_libelle: string; slug: string;
  circonscription: string; departement: string; photo_url: string; actif: boolean;
};

// Fiches des parlementaires d'une composition, par lots de 80 identifiants.
export async function parlementairesDesElus(chambre: string, eluIds: string[]): Promise<Map<string, ParlementaireOrgane>> {
  const uniques = [...new Set(eluIds.filter(Boolean))];
  const out = new Map<string, ParlementaireOrgane>();
  for (let i = 0; i < uniques.length; i += 80) {
    const lot = uniques.slice(i, i + 80);
    const rows = await dataQueryTout<ParlementaireOrgane>("parlementaires",
      new URLSearchParams({
        select: "chambre,elu_id,personne_id,civilite,prenom,nom,groupe,groupe_libelle,slug,circonscription,departement,photo_url,actif",
        chambre: `eq.${chambre}`,
        elu_id: `in.(${lot.join(",")})`,
      }), 3600);
    for (const r of rows) out.set(r.elu_id, r);
  }
  return out;
}

// Législature en cours d'une chambre (« 17 » à l'Assemblée nationale, « 10 »
// au Parlement européen ; le Sénat ne numérote pas ses mandats). Vide si la
// chambre n'en porte pas.
export async function legislatureEnCours(chambre: string): Promise<string> {
  try {
    const { rows } = await dataQuery<{ legislature: string }>("mandats",
      new URLSearchParams({
        select: "legislature",
        chambre: `eq.${chambre}`,
        fin: "eq.",
        legislature: "neq.",
        order: "debut.desc",
        limit: "1",
      }), 3600);
    return rows[0]?.legislature ?? "";
  } catch {
    return "";
  }
}

// Date de la dernière synchronisation des données institutionnelles (table
// meta, clé version_donnees : « 17|2026-12-15T04:00:26.330Z »). C'est elle qui
// date la composition affichée, pas l'heure du rendu : une page servie depuis
// le cache reste honnête sur l'âge de sa photographie. Vide si indisponible
// (la page retombe alors sur la date du jour).
export async function dateDerniereSync(): Promise<string> {
  try {
    const { rows } = await dataQuery<{ cle: string; valeur: string }>("meta",
      new URLSearchParams({ select: "cle,valeur", cle: "eq.version_donnees" }), 3600);
    const iso = (rows[0]?.valeur ?? "").split("|")[1] ?? "";
    return /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : "";
  } catch {
    return "";
  }
}

// Vagues de composition d'un organe : dates auxquelles au moins `seuil`
// affectations de ce libellé commencent le même jour (désignation ou
// renouvellement en masse de la commission, élection du bureau après un
// renouvellement). Les départs et changements individuels ne créent pas de
// vague. Le code institutionnel majoritaire de chaque vague sert de lien
// vers les archives de l'Assemblée nationale.
export type VagueComposition = { date: string; n: number; code: string };

export function vaguesComposition(affectations: AffectationOrgane[], seuil = 15): VagueComposition[] {
  const parDate = new Map<string, AffectationOrgane[]>();
  for (const a of affectations) {
    if (!a.debut) continue;
    (parDate.get(a.debut) ?? parDate.set(a.debut, []).get(a.debut)!).push(a);
  }
  const out: VagueComposition[] = [];
  for (const [date, lignes] of parDate) {
    if (lignes.length < seuil) continue;
    const codes = new Map<string, number>();
    for (const l of lignes) if (l.code) codes.set(l.code, (codes.get(l.code) ?? 0) + 1);
    let code = "", max = 0;
    for (const [c, n] of codes) if (n > max || (n === max && c < code)) { code = c; max = n; }
    out.push({ date, n: lignes.length, code });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
