// Logique pure de la carte des permanences (/parlementaires/map) : recherche
// insensible aux accents, filtres, départements, distance, suggestions et
// groupement par élu. Aucune dépendance (testé dans cartePermanences.test.ts).

import type { Permanence } from "./permanences.ts";
import { CODES_DEPARTEMENTS } from "./departementsCodes.ts";

// ---------------------------------------------------------------------------
// Chambres
// ---------------------------------------------------------------------------

export type ChambrePermanence = Permanence["c"];

export const LIBELLE_CHAMBRE: Record<ChambrePermanence, string> = {
  assemblee: "Assemblée nationale",
  senat: "Sénat",
  europarl: "Parlement européen",
};

export const CHAMBRE_COURT: Record<ChambrePermanence, string> = {
  assemblee: "Député",
  senat: "Sénateur",
  europarl: "Eurodéputé",
};

export const CHAMBRES: ChambrePermanence[] = ["assemblee", "senat", "europarl"];

// ---------------------------------------------------------------------------
// Normalisation de recherche : accents, casse et ponctuation ignorés
// ---------------------------------------------------------------------------

export const norm = (s: string): string =>
  (s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// ---------------------------------------------------------------------------
// Départements
// ---------------------------------------------------------------------------

// La Corse n'est pas déductible du seul code postal (Bonifacio 20169 est en
// Corse-du-Sud, Porto-Vecchio 20137 en Haute-Corse) : les communes corses
// présentes dans les données sont tranchées nommément, les autres par
// l'intervalle 20000-20199 (Corse-du-Sud).
const CORSE_2B = new Set([
  "bastia", "corte", "porto vecchio", "ghisonaccia", "aleria", "furiani", "borgo",
  "biguglia", "calvi", "ile rousse", "saint florent", "brando", "san giuliano",
  "lumio", "algajola", "cardo", "san martino di lota", "ventiseri",
]);

export function departementDepuisCp(cp: string | null, ville?: string): string | null {
  if (!cp || !/^\d{5}$/.test(cp)) return null;
  if (cp.startsWith("20")) {
    const v = norm(ville ?? "");
    if (v && (CORSE_2B.has(v) || CORSE_2B.has(v.replace(/[^a-z ]/g, "")))) return "2B";
    return Number(cp) <= 20199 ? "2A" : "2B";
  }
  if (cp.startsWith("97")) {
    const d = cp.slice(0, 3);
    return CODES_DEPARTEMENTS[d] ? d : null;
  }
  const d = cp.slice(0, 2);
  return CODES_DEPARTEMENTS[d] ? d : null;
}

export const nomDepartement = (code: string): string => CODES_DEPARTEMENTS[code] ?? code;

// Territoires ultramarins couverts par les données : détection par boîte
// englobante large, pour les rares permanences géocodées sans code postal.
export function territoireDepuisCoordonnees(lat: number, lon: number): string | null {
  if (lat >= 15 && lat <= 18.6 && lon >= -62 && lon <= -60.5) return "971";
  if (lat >= 14 && lat < 15 && lon >= -61.3 && lon <= -60.3) return "972";
  if (lat >= 3 && lat <= 6 && lon >= -54.5 && lon <= -51) return "973";
  if (lat >= -21.6 && lat <= -20.5 && lon >= 54 && lon <= 56.2) return "974";
  if (lat >= -13 && lat <= -12.4 && lon >= 44.5 && lon <= 45.6) return "976";
  return null;
}

// Département d'une permanence : par le code postal, sinon par les
// coordonnées (uniquement pour les territoires ultramarins).
export function departement(p: Permanence): string | null {
  const d = departementDepuisCp(p.cp, p.v);
  return d ?? territoireDepuisCoordonnees(p.lat, p.lon);
}

export type Zone = "metro" | string; // "metro" ou un code 97x présent dans les données

export function estOutreMer(dep: string | null): boolean {
  return !!dep && /^97/.test(dep);
}

export function dansZone(p: Permanence, zone: Zone): boolean {
  const dep = departement(p);
  if (zone === "metro") return !estOutreMer(dep);
  return dep === zone;
}

// Codes des territoires ultramarins réellement présents dans les données,
// triés : la liste du sélecteur s'adapte aux données disponibles.
export function territoiresPresents(points: Permanence[]): { code: string; nom: string }[] {
  const codes = new Set<string>();
  for (const p of points) {
    const dep = departement(p);
    if (estOutreMer(dep)) codes.add(dep as string);
  }
  return [...codes].sort().map((code) => ({ code, nom: nomDepartement(code) }));
}

// ---------------------------------------------------------------------------
// Distance à vol d'oiseau (haversine, km)
// ---------------------------------------------------------------------------

export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const dLat = (a.lat - b.lat) * rad / 2;
  const dLon = (a.lon - b.lon) * rad / 2;
  const h = Math.sin(dLat) ** 2 + Math.cos(b.lat * rad) * Math.cos(a.lat * rad) * Math.sin(dLon) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

// ---------------------------------------------------------------------------
// Pertinence : 0 correspondance exacte, 1 préfixe, 2 mot exact, 3 mot-préfixe,
// 4 partielle, 5 tous les mots, sinon 99 (rejet)
// ---------------------------------------------------------------------------

export function rang(valeur: string, q: string): number {
  const v = norm(valeur);
  if (!q) return 0;
  if (v === q) return 0;
  if (v.startsWith(q)) return 1;
  const mots = v.split(/[\s-]+/);
  if (mots.includes(q)) return 2;
  if (mots.some((m) => m.startsWith(q))) return 3;
  if (v.includes(q)) return 4;
  if (q.split(" ").every((t) => v.includes(t))) return 5;
  return 99;
}

// Champs de recherche d'une permanence : élu, ville, code postal, département,
// région (via le nom ?), chambre, groupe.
export function correspond(p: Permanence, q: string): boolean {
  const dep = departement(p);
  const champs = [
    p.n, p.v, p.cp ?? "", dep ?? "", dep ? nomDepartement(dep) : "",
    CHAMBRE_COURT[p.c], LIBELLE_CHAMBRE[p.c], p.g,
  ].join(" ");
  const n = norm(champs);
  if (n.includes(q)) return true;
  return q.split(" ").filter(Boolean).every((t) => n.includes(t));
}

// ---------------------------------------------------------------------------
// Groupement par élu (un élu peut avoir plusieurs permanences)
// ---------------------------------------------------------------------------

export type GroupeElu = {
  slug: string;
  nom: string;
  chambre: ChambrePermanence;
  groupe: string;
  permanences: Permanence[];
};

export function grouperParElu(points: Permanence[]): GroupeElu[] {
  const parSlug = new Map<string, GroupeElu>();
  for (const p of points) {
    let g = parSlug.get(p.s);
    if (!g) {
      g = { slug: p.s, nom: p.n, chambre: p.c, groupe: p.g, permanences: [] };
      parSlug.set(p.s, g);
    }
    g.permanences.push(p);
  }
  return [...parSlug.values()];
}

// ---------------------------------------------------------------------------
// Villes réelles disposant de permanences (suggestions de l'état vide)
// ---------------------------------------------------------------------------

export function villesPopulaires(points: Permanence[], n = 4): string[] {
  const compte = new Map<string, { ville: string; total: number }>();
  for (const p of points) {
    if (!p.v) continue;
    const cle = norm(p.v);
    const e = compte.get(cle) ?? { ville: p.v, total: 0 };
    e.total++;
    compte.set(cle, e);
  }
  return [...compte.values()]
    .sort((a, b) => b.total - a.total || a.ville.localeCompare(b.ville, "fr"))
    .slice(0, n)
    .map((e) => e.ville);
}
