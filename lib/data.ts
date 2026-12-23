import "server-only";
import { unstable_cache } from "next/cache";
import { DATA_SUPABASE_KEY, DATA_SUPABASE_URL } from "./env";
import { FONCTIONS_SOCIETES, paramExclusionMvts } from "./exclusions";
import { siglesDe } from "./familles";
import { anonymiserLignes } from "./publicationCollab";
import { normaliserBooleens, traduire } from "./d1Requete";

// Lecture des données publiques (base dataparl, RLS : select ouvert).

export type Mouvement = {
  id: string;
  date_event: string;
  chambre: "assemblee" | "senat" | "europarl";
  type: "arrivee" | "depart" | "transfert";
  collab_cle: string;
  collab_nom: string;
  collab_prenom: string;
  collab_civilite: string;
  elu_cle: string;
  elu_id: string;
  elu_nom: string;
  elu_groupe: string;
  elu_origine_nom: string;
  elu_origine_groupe: string;
  fonction: string;
  contexte: string;
  source: string;
  confiance: string;
};

export const COLONNES_PUBLIQUES =
  "id,date_event,chambre,type,collab_cle,collab_nom,collab_prenom,collab_civilite,elu_cle,elu_id,elu_nom,elu_groupe," +
  "elu_origine_nom,elu_origine_groupe,fonction,contexte,source,confiance";

// Délai maximal d'une lecture PostgREST. Garde-fou du 25/11 : ce jour là, le
// projet Supabase data a répondu 30 s à 3 min par requête REST pendant une
// quinzaine de minutes (Postgres en statement timeout en boucle), et chaque
// page du Worker www attendait son fetch sans limite : site entier figé, cf.
// migration-cloudflare. Un fetch de lecture attend DELAI_REQUETE_MS au
// maximum, retente une fois si le délai explose (lecture GET idempotente),
// puis échoue vite : la page rend une erreur au lieu de suspendre le
// visiteur plusieurs minutes, et la charge n'empile pas.
const DELAI_REQUETE_MS = 15_000;

// Erreur de statut HTTP : réponse saine mais refusée, inutile de retenter.
class ErreurHttp extends Error {}

// Liaison D1 minimale : le type complet vit dans @opennextjs/cloudflare
// (devDependency), ce fragment ne retient que la surface utilisée.
type LiaisonD1 = {
  prepare(sql: string): { bind(...params: string[]): { all(): Promise<{ results: Record<string, unknown>[] }> } };
};

// Lecture D1 (chantier 4 du programme V5) : la chaîne « façon PostgREST » est
// traduite en SQL paramétré (allowlist de tables, identifiants validés,
// valeurs liées, total par fenêtre COUNT(*) OVER(), cf. lib/d1Requete.ts).
// Hors Workers, getCloudflareContext jette : erreur explicite, jamais de
// repli silencieux vers un autre backend.
async function requeteD1(table: string, requete: string): Promise<{ rows: unknown[]; total: number | null }> {
  const { sql, params } = traduire(table, requete);
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: { DATAPARL_DATA?: LiaisonD1 } };
  const base = env.DATAPARL_DATA;
  if (!base) throw new Error("dataparl " + table + " : liaison DATAPARL_DATA absente du worker (wrangler.jsonc)");
  const reponse = await base.prepare(sql).bind(...params).all();
  const lignes = normaliserBooleens((reponse.results ?? []) as Record<string, unknown>[]);
  const total = lignes.length ? Number(lignes[0]["__total"] ?? 0) : 0;
  for (const l of lignes) delete l["__total"];
  return { rows: lignes, total };
}

// Requête PostgREST brute. Jamais mise en cache par le fetch lui-même :
// le Data Cache de fetch ignore les requêtes portant un en-tête Authorization
// (comportement documenté de Next). Le cache passe par unstable_cache
// ci-dessous, qui gare le résultat côté serveur quel que soit le rendu de
// la page (statique, ISR ou dynamique : page 404, recherche, comptes…).
async function requeteBrute(table: string, requete: string): Promise<{ rows: unknown[]; total: number | null }> {
  // Chantier 4 (V5) : SOURCE_DONNEES=d1 lit la base D1 dataparl-data via la
  // liaison DATAPARL_DATA ; toute autre valeur garde le chemin PostgREST
  // actuel. Le drapeau vit dans wrangler.jsonc (vars) : recette puis bascule
  // par PR d'une ligne, retour arrière immédiat, pas de repli silencieux.
  if (process.env.SOURCE_DONNEES === "d1") return requeteD1(table, requete);

  const url = `${DATA_SUPABASE_URL}/rest/v1/${table}?${requete}`;
  let dernierEchec: unknown = null;
  for (let essai = 1; essai <= 2; essai++) {
    try {
      const r = await fetch(url, {
        headers: { apikey: DATA_SUPABASE_KEY, Authorization: `Bearer ${DATA_SUPABASE_KEY}`, Prefer: "count=estimated" },
        cache: "no-store",
        signal: AbortSignal.timeout(DELAI_REQUETE_MS),
      });
      if (!r.ok) throw new ErreurHttp(`dataparl ${table} : HTTP ${r.status}`);
      const range = r.headers.get("content-range");
      const total = range && range.includes("/") && !range.endsWith("*") ? Number(range.split("/")[1]) : null;
      return { rows: (await r.json()) as unknown[], total };
    } catch (e) {
      if (e instanceof ErreurHttp) throw e;
      dernierEchec = e; // délai dépassé ou réseau coupé : nouvelle tentative
    }
  }
  throw new Error(`dataparl ${table} : indisponible après ${DELAI_REQUETE_MS} ms`, { cause: dernierEchec });
}

// Lecture avec cache serveur persistant (clé : table + requête). Une lecture
// identique ne part vers Supabase qu'une fois par fenêtre de revalidation,
// quel que soit le nombre de rendus. Avant ce cache, toutes les lectures
// partaient réellement vers Supabase (~100 000 requêtes REST/24 h, egress
// dépassé), dont 16 000 rien que pour la page 404. revalidate <= 0 (données
// admin ou nominatives) court-circuite le cache. Étiquette « dp-<table> » :
// revalidateTag permet de rafraîchir une table après une collecte sans
// attendre la fin de la fenêtre.
export async function dataQuery<T>(table: string, params: URLSearchParams, revalidate = 300): Promise<{ rows: T[]; total: number | null }> {
  const requete = params.toString();
  const lecture: Promise<{ rows: unknown[]; total: number | null }> = revalidate <= 0
    ? requeteBrute(table, requete)
    : unstable_cache(requeteBrute, ["dp", table, requete], { revalidate, tags: [`dp-${table}`] })(table, requete);
  // Prerender du build : next build prérend les pages statiques hors Worker,
  // sans liaison D1 possible (getCloudflareContext jette hors Workers) ni
  // PostgREST garanti (le projet Supabase data répond HTTP 402 depuis le
  // 12/12). Une page prérendue à vide se régénère à la première requête
  // utile (ISR, fenêtre revalidate ci-dessus) : le build ne dépend d'aucun
  // backend distant. Repli limité à la phase de build : en production,
  // requeteBrute garde ses erreurs explicites, pas de repli silencieux.
  const r = process.env.NEXT_PHASE === "phase-production-build"
    ? await lecture.catch(() => ({ rows: [] as unknown[], total: 0 }))
    : await lecture;
  return { rows: r.rows as T[], total: r.total };
}

export async function derniersMouvements(limit = 10, chambre?: Mouvement["chambre"]): Promise<Mouvement[]> {
  const p = new URLSearchParams({
    select: COLONNES_PUBLIQUES,
    source: "eq.live",
    order: "date_event.desc,chambre.asc",
    limit: String(limit),
  });
  if (chambre) p.set("chambre", `eq.${chambre}`);
  p.set("not.or", paramExclusionMvts());
  const retires = await retraits().catch(() => new Map<string, Retrait>());
  return anonymiserLignes((await dataQuery<Mouvement>("mouvements", p)).rows, retires);
}

// ── Retrait de publication des collaborateurs (RGPD, art. 17) ──────────────

// Collaborateurs dont l'identité est retirée de la publication. Les données
// restent en base (périodes, relations et statistiques intactes) : seules les
// interfaces publiques changent. Cache aligné sur la table collaborateurs.
export type Retrait = { collab_id: string; collab_cle: string; anonymous_slug: string };
export async function retraits(): Promise<Map<string, Retrait>> {
  const { rows } = await dataQuery<Retrait>("collaborateurs",
    new URLSearchParams({ select: "collab_id,collab_cle,anonymous_slug", publication_status: "eq.withdrawn", anonymous_slug: "not.is.null" }), 3600);
  return new Map(rows.map((r) => [r.collab_id, r] as const));
}

// Clause PostgREST excluant les mouvements des collaborateurs retirés
// (recherche, exports), ou null s'il n'y en a aucun.
export async function clauseRetraitsMvts(): Promise<string | null> {
  const retires = await retraits().catch(() => new Map<string, Retrait>());
  if (!retires.size) return null;
  const cles = [...retires.values()].map((r) => q_(r.collab_cle)).join(",");
  return `collab_cle.in.(${cles})`;
}

export async function compteAffectations(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const chambre of ["assemblee", "senat", "europarl"]) {
    const p = new URLSearchParams({ select: "elu_cle", chambre: `eq.${chambre}`, limit: "1" });
    // Au PE, on ne compte que les personnes : les sociétés (tiers payants,
    // prestataires) sont suivies sur leurs pages dédiées, hors des compteurs.
    if (chambre === "europarl") p.set("fonction", `not.in.(${FONCTIONS_SOCIETES.map((f) => `"${f}"`).join(",")})`);
    out[chambre] = (await dataQuery<unknown>("affectations", p, 3600)).total ?? 0;
  }
  return out;
}

// ── Référentiel des élus (d'après l'état courant des affectations) ──────────

export type Elu = { chambre: Mouvement["chambre"]; cle: string; id: string; nom: string; groupe: string; n_collabs: number };

// Filtre « après le curseur » pour dataQueryTout : strictement après le
// tuple des colonnes de la cle, dans l'ordre du tri. Les valeurs sont
// entre guillemets : une clef peut contenir virgules ou parenthèses,
// que PostgREST lirait littéralement sinon.
// Correctif du 11/12 : la valeur sert de paramètre « or » de PostgREST,
// qui attend une liste de conditions entre parenthèses, jamais un arbre
// « or(...) ». L'enveloppe or( rendait chaque page au-delà de la première
// invalide (HTTP 400 « unexpected or ») : referentiel() échouait toujours,
// et avec lui les outils de l'Assistant qui résolvent un élu par son id.
function apresCurseur(colonnes: string[], valeurs: string[]): string {
  const v = (s: string) => `"${s.replace(/"/g, "")}"`;
  const branches: string[] = [];
  for (let i = 0; i < colonnes.length; i++) {
    const memes = colonnes.slice(0, i).map((c, j) => `${c}.eq.${v(valeurs[j])}`);
    branches.push([...memes, `${colonnes[i]}.gt.${v(valeurs[i])}`].join(","));
  }
  return branches.length === 1 ? branches[0] : `(${branches.map((b) => `and(${b})`).join(",")})`;
}

// PostgREST plafonne chaque réponse (1 000 lignes par défaut) : on pagine.
// Sans cleCurseur, pagination par OFFSET (tables qui tiennent en une ou
// deux pages). Avec cleCurseur (les colonnes d'une cle ordonnée, la cle
// primaire de la table par exemple, dans le même ordre que params), la
// page ne demande que les lignes strictement après la dernière reçue :
// Postgres suit l'index jusqu'au curseur au lieu de relire les pages déjà
// servies. Pendant la saturation du 25/11, les pages OFFSET d'affectations
// répondaient jusqu'à 114 s et s'annulaient en série.
export async function dataQueryTout<T>(
  table: string,
  params: URLSearchParams,
  revalidate = 3600,
  page = 1000,
  cleCurseur?: string[],
): Promise<T[]> {
  const out: T[] = [];
  if (!cleCurseur) {
    for (let offset = 0; offset < 100_000; offset += page) {
      const p = new URLSearchParams(params);
      p.set("limit", String(page));
      p.set("offset", String(offset));
      const { rows } = await dataQuery<T>(table, p, revalidate);
      out.push(...rows);
      if (rows.length < page) break;
    }
    return out;
  }
  // Mode curseur : les colonnes de la cle doivent être dans le select et
  // dans params.order ; la boucle s'arrête si une page est incomplète.
  let curseur: string[] | null = null;
  for (let i = 0; i < 1_000; i++) {
    const p = new URLSearchParams(params);
    p.set("limit", String(page));
    if (curseur) p.set("or", apresCurseur(cleCurseur, curseur));
    const { rows } = await dataQuery<T>(table, p, revalidate);
    out.push(...rows);
    if (rows.length < page) break;
    const derniere = rows[rows.length - 1] as unknown as Record<string, unknown>;
    if (!cleCurseur.every((c) => c in derniere)) break;
    curseur = cleCurseur.map((c) => String(derniere[c]));
  }
  return out;
}

export async function referentiel(): Promise<Elu[]> {
  // collab_cle sert de curseur entre les pages (cle primaire d'affectations :
  // chambre, elu_cle, collab_cle) ; le contenu renvoyé ne change pas.
  const p = new URLSearchParams({
    select: "chambre,elu_cle,elu_id,elu_nom,elu_groupe,collab_cle",
    order: "chambre,elu_cle,collab_cle",
  });
  const rows = await dataQueryTout<{ chambre: Elu["chambre"]; elu_cle: string; elu_id: string; elu_nom: string; elu_groupe: string }>(
    "affectations", p, 3600, 1000, ["chambre", "elu_cle", "collab_cle"],
  );
  const parCle = new Map<string, Elu>();
  for (const r of rows) {
    const k = `${r.chambre}|${r.elu_cle}`;
    const e = parCle.get(k);
    if (e) e.n_collabs += 1;
    else parCle.set(k, { chambre: r.chambre, cle: r.elu_cle, id: r.elu_id, nom: r.elu_nom, groupe: r.elu_groupe, n_collabs: 1 });
  }
  return [...parCle.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

export function groupesDe(elus: Elu[]): Record<string, string[]> {
  const out: Record<string, Set<string>> = {};
  for (const e of elus) if (e.groupe) (out[e.chambre] ??= new Set()).add(e.groupe);
  return Object.fromEntries(Object.entries(out).map(([c, s]) => [c, [...s].sort()]));
}

// ── Recherche de mouvements (toutes sources) ──────────────────────────────

export type Filtres = {
  chambre?: string; type?: string; groupe?: string; elu?: string; q?: string;
  elus?: string[]; // identifiants et clés d'un même élu (voir cleElus)
  depuis?: string; jusqua?: string; limit?: number; offset?: number;
};

const CHAMBRES_OK = new Set(["assemblee", "senat", "europarl"]);
const TYPES_OK = new Set(["arrivee", "depart", "transfert"]);
const DATE_OK = /^\d{4}-\d{2}-\d{2}$/;
const TEXTE_OK = /^[\p{L}\p{N} .'\u2019_-]{1,80}$/u;
const GROUPE_OK = /^[\p{L}\p{N} .'\u2019\/&-]{1,40}$/u;
const q_ = (v: string) => `"${v.replace(/"/g, "")}"`;

export function normaliser(t: string): string {
  return t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[-'\u2019.]/g, " ").replace(/[^a-z0-9 ]/g, "").trim();
}

// Construit les paramètres PostgREST ; renvoie null si un filtre est invalide.
export async function parametresRecherche(f: Filtres): Promise<URLSearchParams | null> {
  const p = new URLSearchParams({
    select: COLONNES_PUBLIQUES,
    order: "date_event.desc,id.asc",
    limit: String(Math.min(Math.max(f.limit ?? 50, 1), 500)),
    offset: String(Math.max(f.offset ?? 0, 0)),
  });
  const et: string[] = [];
  if (f.chambre) { if (!CHAMBRES_OK.has(f.chambre)) return null; p.set("chambre", `eq.${f.chambre}`); }
  if (f.type) { if (!TYPES_OK.has(f.type)) return null; p.set("type", `eq.${f.type}`); }
  if (f.groupe) {
    // Un code de famille (« ECO ») couvre tous ses groupes dans les trois chambres.
    if (!GROUPE_OK.test(f.groupe)) return null;
    const liste = siglesDe(f.groupe, f.chambre).map(q_).join(",");
    et.push(`or(elu_groupe.in.(${liste}),elu_origine_groupe.in.(${liste}))`);
  }
  const elus = f.elus?.length ? f.elus : f.elu ? [f.elu] : [];
  if (elus.length) {
    if (!elus.every((e) => TEXTE_OK.test(e))) return null;
    // D1 : au plus 90 valeurs liées par requête (lib/d1Requete.ts) ; 20 élus
    // x 4 colonnes restent sous la limite.
    const liste = elus.slice(0, 20).map(q_).join(",");
    et.push(`or(elu_cle.in.(${liste}),elu_id.in.(${liste}),elu_origine_cle.in.(${liste}),elu_origine_id.in.(${liste}))`);
  }
  if (f.depuis) { if (!DATE_OK.test(f.depuis)) return null; et.push(`date_event.gte.${f.depuis}`); }
  if (f.jusqua) { if (!DATE_OK.test(f.jusqua)) return null; et.push(`date_event.lte.${f.jusqua}`); }
  if (f.q) {
    if (!TEXTE_OK.test(f.q)) return null;
    // Chaque mot doit apparaître quelque part ; collab_cle est déjà sans accents
    // (on compare le mot normalisé), elu_nom sans tenir compte de la casse.
    for (const brut of f.q.split(/[\s-]+/).filter(Boolean).slice(0, 6)) {
      const n = normaliser(brut).replace(/ /g, "");
      if (!n) continue;
      const e = brut.replace(/["*]/g, "");
      et.push(`or(collab_cle.ilike."*${n}*",elu_nom.ilike."*${e}*",elu_origine_nom.ilike."*${e}*")`);
    }
  }
  if (et.length) p.set("and", `(${et.join(",")})`);
  // Collaborateurs retirés de la publication : leurs mouvements n'apparaissent
  // plus dans la recherche publique (les données restent en base).
  const clauseRetraits = await clauseRetraitsMvts().catch(() => null);
  const exclusions = paramExclusionMvts();
  const dedans = exclusions.startsWith("(") && exclusions.endsWith(")") ? exclusions.slice(1, -1) : exclusions;
  p.set("not.or", clauseRetraits ? `(${dedans},${clauseRetraits})` : exclusions);
  return p;
}

// Les sources internes sont présentées comme « suivi quotidien » ou « archives ».
export function sourcePublique(source: string): "suivi" | "archives" {
  return source === "live" ? "suivi" : "archives";
}
