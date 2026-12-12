import "server-only";

// Couche d'accès D1 (programme V5, chantier 4) : traduit les requêtes
// PostgREST construites par lib/data.ts et ses consommateurs en SQL
// paramétré, exécuté sur le binding D1 DATAPARL_DATA (base dataparl-data,
// juridiction EU ; import vérifié le 12/12/2026 : mouvements, affectations,
// collaborateurs, parlementaires, publications_donnees). Active
// uniquement quand la variable du worker SOURCE_DONNEES vaut "d1" (défaut
// "supabase" : le chemin PostgREST reste en service tant que la recette
// D1, table par table, n'est pas passée).
//
// Sécurité : allowlist stricte des tables, identifiants validés
// (^[a-z_][a-z0-9_]*$) pour les colonnes, toutes les valeurs passent en
// paramètres liés (prepare/bind) : aucune valeur n'est jamais concaténée
// au SQL. Une forme non supportée lève une erreur explicite (visible dans
// Workers Logs) plutôt qu'une traduction fausse silencieuse.
//
// Différences connues à surveiller à la recette : les booléens Postgres
// deviennent 0/1 (SQLite) et les dates restent du texte ISO ; les pages
// qui testent une égalité stricte avec true sur un booléen sont à ajuster.

export type ResultatD1 = { rows: unknown[]; total: number | null };

const TABLES = new Set(["mouvements", "affectations", "collaborateurs", "parlementaires", "publications_donnees"]);
const IDENT = /^[a-z_][a-z0-9_]*$/;
const OPS: Record<string, string> = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };

type D1Statement = { bind(...params: unknown[]): { all(): Promise<{ results: unknown[] }> }; all(): Promise<{ results: unknown[] }> };
type D1Base = { prepare(sql: string): D1Statement };

// Le worker (worker.ts) expose l'env complet du Worker (bindings compris)
// dans le global __DP_ENV__ à chaque requête : aucun paquet externe
// nécessaire ici (le paquet OpenNext n'est pas une dépendance du dépôt).
function baseD1(): D1Base | null {
  const env = (globalThis as unknown as { __DP_ENV__?: Record<string, unknown> }).__DP_ENV__;
  const base = env?.DATAPARL_DATA as D1Base | undefined;
  return base ?? null;
}

// Découpe une liste PostgREST « a,b,(c,d) » au niveau des virgules, en
// respectant les guillemets « "x,y" » et les parenthèses imbriquées.
function couper(s: string): string[] {
  const out: string[] = [];
  let prof = 0;
  let guillemet = false;
  let courant = "";
  for (const c of s) {
    if (guillemet) {
      courant += c;
      if (c === '"') guillemet = false;
    } else if (c === '"') {
      guillemet = true;
      courant += c;
    } else if (c === "(") {
      prof++;
      courant += c;
    } else if (c === ")") {
      prof--;
      courant += c;
    } else if (c === "," && prof === 0) {
      out.push(courant);
      courant = "";
    } else {
      courant += c;
    }
  }
  out.push(courant);
  return out.map((x) => x.trim()).filter(Boolean);
}

// Retire les guillemets englobants d'une valeur ("abc" -> abc).
function dequoter(v: string): string {
  return v.length >= 2 && v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1) : v;
}

// Traduit le select PostgREST : colonnes simples, éventuellement renommées
// (« col:alias »). Tout le reste (imbrications, agrégats) lève une erreur
// explicite, à couvrir à la recette.
function selectSQL(valeur: string): string {
  if (valeur === "*") return "*";
  const morceaux: string[] = [];
  for (const c of couper(valeur)) {
    const parties = c.split(":");
    if (parties.length > 2 || !parties.every((p) => IDENT.test(p))) {
      throw new Error("D1 : select non supporté : " + c.slice(0, 60));
    }
    morceaux.push(parties.length === 2 ? '"' + parties[0] + '" AS "' + parties[1] + '"' : '"' + parties[0] + '"');
  }
  return morceaux.join(",");
}

// Traduit une condition feuille « colonne.op.valeur », éventuellement
// préfixée « not. ». Les valeurs sont ajoutées à params (liées).
function feuille(cond: string, params: unknown[]): string {
  const m = /^(not\.)?([a-z_][a-z0-9_]*)\.(eq|neq|gt|gte|lt|lte|in|is|like|ilike)\.([\s\S]*)$/.exec(cond);
  if (!m) throw new Error("D1 : condition non supportée : " + cond.slice(0, 80));
  const neg = Boolean(m[1]);
  const colonne = m[2];
  const op = m[3];
  const brut = m[4];
  if (!IDENT.test(colonne)) throw new Error("D1 : colonne invalide : " + colonne.slice(0, 60));
  const col = '"' + colonne + '"';
  if (op === "in") {
    const corps = brut.startsWith("(") && brut.endsWith(")") ? brut.slice(1, -1) : brut;
    const valeurs = couper(corps);
    if (!valeurs.length) throw new Error("D1 : liste vide pour " + colonne);
    for (const v of valeurs) params.push(dequoter(v));
    return (neg ? "NOT " : "") + col + " IN (" + valeurs.map(() => "?").join(",") + ")";
  }
  if (op === "is") {
    const v = brut.trim().toLowerCase();
    if (v === "null") return col + (neg ? " IS NOT NULL" : " IS NULL");
    throw new Error("D1 : opérateur is." + v + " non supporté");
  }
  if (op === "like" || op === "ilike") {
    // PostgREST utilise « * » comme joker ; SQLite LIKE (insensible à la
    // casse ASCII) tient le rôle d'ilike. La valeur reste liée.
    params.push(dequoter(brut).replace(/\*/g, "%"));
    return (neg ? "NOT " : "") + col + " LIKE ?";
  }
  const symbole = OPS[op];
  if (!symbole) throw new Error("D1 : opérateur " + op + " non supporté");
  params.push(dequoter(brut));
  const base = col + " " + symbole + " ?";
  if (neg) {
    if (op === "eq") return col + " <> ?";
    if (op === "neq") return col + " = ?";
    return "NOT (" + base + ")";
  }
  return base;
}

// Traduit une expression : feuille, ou and(...)/or(...) imbriqués (la
// pagination par curseur et les exclusions produisent deux niveaux).
function expression(expr: string, params: unknown[]): string {
  if (expr.startsWith("and(") && expr.endsWith(")")) {
    return "(" + couper(expr.slice(4, -1)).map((e) => expression(e, params)).join(" AND ") + ")";
  }
  if (expr.startsWith("or(") && expr.endsWith(")")) {
    return "(" + couper(expr.slice(3, -1)).map((e) => expression(e, params)).join(" OR ") + ")";
  }
  return feuille(expr, params);
}

// Point d'entrée : même signature que requeteBrute (PostgREST). Traduit,
// exécute sur le binding, renvoie lignes + total (l'équivalent du
// content-range PostgREST « count=estimated » : COUNT(*) même clause).
export async function requeteD1(table: string, requete: string): Promise<ResultatD1> {
  if (!TABLES.has(table)) throw new Error("D1 : table hors allowlist : " + table);
  const base = baseD1();
  if (!base) throw new Error("D1 : binding DATAPARL_DATA absent du worker (wrangler.jsonc ou déploiement)");

  let select = "*";
  let ordre = "";
  let limite: number | null = 1000; // même plafond par défaut que PostgREST
  let offset = 0;
  const clauses: string[] = [];
  const params: unknown[] = [];

  for (const [cle, valeur] of new URLSearchParams(requete)) {
    if (cle === "select") {
      select = selectSQL(valeur);
    } else if (cle === "order") {
      const morceaux: string[] = [];
      for (const t of couper(valeur)) {
        const m = /^([a-z_][a-z0-9_]*)(\.(asc|desc))?$/.exec(t);
        if (!m) throw new Error("D1 : tri non supporté : " + t.slice(0, 60));
        morceaux.push('"' + m[1] + '"' + (m[2] === ".desc" ? " DESC" : " ASC"));
      }
      ordre = " ORDER BY " + morceaux.join(",");
    } else if (cle === "limit") {
      limite = Math.max(0, Math.min(Number(valeur) || 0, 100000));
    } else if (cle === "offset") {
      offset = Math.max(0, Number(valeur) || 0);
    } else if (cle === "and" || cle === "or" || cle === "not.or" || cle === "not.and") {
      const negation = cle.startsWith("not.");
      const sep = cle === "and" || cle === "not.and" ? " AND " : " OR ";
      const corps = valeur.startsWith("(") && valeur.endsWith(")") ? valeur.slice(1, -1) : valeur;
      const traduites = couper(corps).map((e) => expression(e, params));
      clauses.push((negation ? "NOT (" : "(") + traduites.join(sep) + ")");
    } else {
      // clé = colonne, valeur = « eq.X », « not.in.(...) », « not.is.null »…
      clauses.push(feuille(cle + "." + valeur, params));
    }
  }

  const ou = clauses.length ? " WHERE " + clauses.join(" AND ") : "";
  const sqlLignes =
    "SELECT " + select + ' FROM "' + table + '"'+ ou + ordre +
    (limite === null ? "" : " LIMIT " + limite) +
    (offset ? " OFFSET " + offset : "");
  const stmtLignes = params.length ? base.prepare(sqlLignes).bind(...params) : base.prepare(sqlLignes);
  const rows = (await stmtLignes.all()).results;

  const sqlTotal = 'SELECT COUNT(*) AS total FROM "' + table + '"' + ou;
  const stmtTotal = params.length ? base.prepare(sqlTotal).bind(...params) : base.prepare(sqlTotal);
  const premiere = (await stmtTotal.all()).results[0] as { total?: number | string } | undefined;
  const total = Number(premiere?.total ?? 0);

  return { rows, total };
}
