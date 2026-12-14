// Mise en forme partagée (serveur et navigateur).

export type MouvementAffiche = {
  id: string; date_event: string; chambre: "assemblee" | "senat" | "europarl"; type: "arrivee" | "depart" | "transfert";
  collab_nom: string; collab_prenom: string; collab_cle?: string; elu_nom: string; elu_groupe: string; elu_id: string; elu_cle: string;
  elu_origine_nom: string; elu_origine_groupe: string; fonction: string; contexte: string; source: string;
};

export const CHAMBRE: Record<string, string> = { assemblee: "Assemblée", senat: "Sénat", europarl: "Parlement européen" };
export const CHAMBRE_LONG: Record<string, string> = { assemblee: "Assemblée nationale", senat: "Sénat", europarl: "Parlement européen" };
export const TYPE: Record<string, string> = { arrivee: "Arrivée", depart: "Départ", transfert: "Transfert" };

export function phrase(m: MouvementAffiche): string {
  const qui = prenomNom(m.collab_prenom, m.collab_nom);
  const elu = `${nomAffiche(m.elu_nom)}${m.elu_groupe ? ` (${m.elu_groupe})` : ""}`;
  if (m.type === "arrivee") return `${qui} rejoint l'équipe de ${elu}`;
  if (m.type === "depart") return `${qui} quitte l'équipe de ${elu}`;
  return `${qui} passe de l'équipe de ${nomAffiche(m.elu_origine_nom)} à celle de ${elu}`;
}

export function dateLongue(iso: string): string {
  // Garde-fou : une page prérendue pendant le build lit des données vides
  // (cf. lib/data.ts) et peut passer une valeur vide ou une date par défaut
  // invalide ; chaîne vide au lieu de casser le rendu (RangeError). Les
  // vraies dates en base sont toujours valides.
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
}

// Identifiant d'URL d'un élu : PA… (AN), slug senat.fr (Sénat), identifiant européen (PE).
export function idParlementaire(chambre: string, eluId: string, eluCle: string, eluNom: string): string {
  if (chambre === "senat") return slugSenat(eluNom, eluId) || eluCle;
  return eluId || eluCle;
}

// senat.fr : nom_prenom + matricule, en minuscules, sans accents, espaces et tirets -> _
// ex. « Yannick JADOT », 21093M -> jadot_yannick21093m
export function slugSenat(eluNom: string, matricule: string): string {
  if (!matricule) return "";
  const toks = eluNom.trim().split(/\s+/);
  const idx = toks.findIndex((t) => /\p{L}/u.test(t) && t === t.toUpperCase() && t.replace(/[^\p{L}]/gu, "").length >= 2);
  const prenom = idx > 0 ? toks.slice(0, idx).join(" ") : "";
  const nom = idx >= 0 ? toks.slice(idx).join(" ") : eluNom;
  const n = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/['’]/g, "").replace(/[\s-]+/g, "_").replace(/[^a-z0-9_]/g, "");
  return `${n(nom)}_${n(prenom)}${matricule.toLowerCase()}`;
}

// Clé de nom identique à celle du pipeline (collabs/normalize.py : cle) :
// minuscules, sans accents, ponctuation en espaces, tokens triés.
export function cleNom(...parts: string[]): string {
  const txt = parts.join(" ").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[-'’`.]/g, " ").replace(/[^a-z0-9 ]/g, "");
  return txt.split(/\s+/).filter(Boolean).sort().join(" ");
}

// ── Noms : « Prénom NOM » partout ───────────────────────────────────────
const PARTICULES = new Set(["de", "du", "des", "d'", "d’", "del", "della"]);

function majuscules(nom: string): string {
  // Précision entre parenthèses (homonymes à l'AN : « Martin (Alpes-Maritimes) ») : casse d'origine.
  const m = nom.match(/^(.*?)\s*(\([^)]*\))\s*$/);
  if (m && m[1]) return `${majuscules(m[1])} ${m[2]}`;
  const toks = nom.trim().split(/\s+/).filter(Boolean);
  let i = 0;
  const out: string[] = [];
  while (i < toks.length - 1 && PARTICULES.has(toks[i].toLowerCase())) out.push(toks[i++].toLowerCase());
  for (; i < toks.length; i++) {
    const m = toks[i].match(/^(d['’])(.+)$/i);
    out.push(m ? m[1].toLowerCase() + m[2].toLocaleUpperCase("fr-FR") : toks[i].toLocaleUpperCase("fr-FR"));
  }
  return out.join(" ");
}

function prenomPropre(prenom: string): string {
  const p = prenom.trim();
  if (!p || p !== p.toLocaleUpperCase("fr-FR")) return p;
  return p.toLocaleLowerCase("fr-FR").replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase("fr-FR"));
}

export function prenomNom(prenom: string, nom: string): string {
  return [prenomPropre(prenom ?? ""), majuscules(nom ?? "")].filter(Boolean).join(" ");
}

// Nom de famille en casse usuelle (« PANOT » -> « Panot », « DE LEGGE » ->
// « de Legge ») : majuscules() met les particules en minuscules, casseUsuelle
// n'y touche plus, seule la casse du nom change (charte v4 : plus de
// majuscules forcées sur les noms de famille des onglets Parcours et
// Collaborateurs).
// Première lettre de chaque mot et de chaque élément après un tiret en
// majuscule, le reste en minuscules (« SAINT-CRICQ » -> « Saint-Cricq »).
const capitaliser = (mot: string) =>
  mot.toLocaleLowerCase("fr-FR").replace(/(^|[-])(\p{L})/gu, (_t, sep: string, l: string) => sep + l.toLocaleUpperCase("fr-FR"));

function casseUsuelle(nom: string): string {
  return nom.split(/(\s+)/).map((part) => {
    if (!part.trim()) return part;
    if (PARTICULES.has(part.toLowerCase())) return part.toLowerCase();
    // Précision entre parenthèses (homonymes de l'AN) : casse d'origine.
    if (part.startsWith("(")) return part;
    // Apostrophe : « d'AILLON » -> « d'Aillon » (particule en minuscules),
    // mais « N'DIAYE » -> « N'Diaye » (l'apostrophe d'un nom propre n'est
    // pas une particule, la lettre initiale reste une majuscule).
    const m = part.match(/^([dDnNsSlL]['’])(.*)$/);
    if (m) {
      const prefixe = PARTICULES.has(m[1].toLowerCase())
        ? m[1].toLocaleLowerCase("fr-FR")
        : m[1].charAt(0).toLocaleUpperCase("fr-FR") + m[1].slice(1).toLocaleLowerCase("fr-FR");
      return prefixe + capitaliser(m[2]);
    }
    return capitaliser(part);
  }).join("");
}

// « Prénom Nom » sans majuscules forcées sur le nom de famille.
export function prenomNomUsuel(prenom: string, nom: string): string {
  return [prenomPropre(prenom ?? ""), casseUsuelle(majuscules(nom ?? ""))].filter(Boolean).join(" ");
}

// Sépare prénom et nom de famille d'un nom complet en une chaîne, quelle que
// soit la casse source (« François Ruffin », « Corinne NARASSIGUIN »,
// « de LEGGE Dominique ») : le NOM en majuscules, en tête (format Sénat) ou
// après le prénom, porte le nom de famille.
function separerNoms(complet: string): { prenom: string; nom: string } | null {
  const toks = (complet ?? "").trim().split(/\s+/).filter(Boolean);
  if (toks.length < 2) return null;
  const estMaj = (t: string) => /\p{L}/u.test(t) && t === t.toLocaleUpperCase("fr-FR") && t.replace(/[^\p{L}]/gu, "").length >= 2;
  const iMaj = toks.findIndex(estMaj);
  if (iMaj === -1) return { prenom: toks[0], nom: toks.slice(1).join(" ") };
  let debut = iMaj;
  while (debut > 0 && PARTICULES.has(toks[debut - 1].toLowerCase())) debut--;
  let fin = iMaj;
  while (fin + 1 < toks.length && (estMaj(toks[fin + 1]) || PARTICULES.has(toks[fin + 1].toLowerCase()))) fin++;
  return { prenom: [...toks.slice(0, debut), ...toks.slice(fin + 1)].join(" "), nom: toks.slice(debut, fin + 1).join(" ") };
}

// Nom complet en une chaîne -> « Prénom NOM » (convention historique du site).
export function nomAffiche(complet: string): string {
  const sep = separerNoms(complet);
  if (!sep) return complet ?? "";
  return sep.prenom ? prenomNom(sep.prenom, sep.nom) : majuscules(sep.nom);
}

// Nom complet en une chaîne -> « Prénom Nom », sans majuscules forcées sur
// le nom de famille (charte v4, onglets Parcours et Collaborateurs de la
// fiche parlementaire).
export function nomUsuel(complet: string): string {
  const sep = separerNoms(complet);
  if (!sep) return complet ?? "";
  return sep.prenom ? prenomNomUsuel(sep.prenom, sep.nom) : casseUsuelle(majuscules(sep.nom));
}
