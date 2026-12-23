// Couche d'accès D1 (chantier 4 du programme V5) : traduit une requête
// « façon PostgREST » (le format que dataQuery construit depuis l'époque
// Supabase : select, order, limit, offset, col=eq.V, col=neq.V,
// col=in.(A,B), col=not.in.(...), col=is.null, col=not.is.null,
// col=ilike.*motif*, col=gt|gte|lt|lte.V, or=(...), and=(...),
// not.or=(...)) en SQL paramétré pour la base D1 dataparl-data, lue via
// la liaison DATAPARL_DATA du worker.
//
// Module pur, sans import : testable hors Workers (lib/d1Requete.test.ts) ;
// la liaison elle-même vit dans lib/data.ts, derrière le drapeau
// SOURCE_DONNEES. Toute forme non employée par la webapp lève une erreur
// explicite : pas de traduction silencieuse approximative (même règle que
// src/d1.js du jorf-bot).
//
// Booléens : l'import à l'identique a laissé les deux représentations en
// base (actif, en_cours, debut_connu, fin_connue : TEXT "true"/"false" ;
// is_anonymized, prevent_republication : INTEGER 1/0). eq.true cherche
// donc les deux par un IN (?, ?) ; SQLite convertit l'opérande texte selon
// l'affinité de la colonne, chaque représentation trouve la sienne. Côté
// lecture, normaliserBooleens (ci-dessous) rend les TEXT de vrais booléens
// JS : la chaîne "false" est vraie en JavaScript, elle affichait « En
// poste aujourd'hui » sur toutes les fiches (constat du 23/12/2026).
//
// ilike : Postgres ILIKE ignorait la casse pour toutes les lettres ; SQLite
// LIKE ne l'ignore que pour l'ASCII. Pour les mots accentués, la requête
// essaie aussi les variantes de casse des lettres accentuées
// (« PRÉVOT » acceptera « prévot »), comme le jorf-bot. Les jokers de
// PostgREST et de LIKE sont les mêmes (* mis à part, traduit en %) : les
// valeurs ne contiennent ni % ni _ à échapper, pas de clause ESCAPE.
//
// Limite D1 : au plus 100 paramètres liés par requête ; 90 ici, marge
// comprise. Un appelant qui dépasse reçoit une erreur explicite plutôt
// qu'un échec silencieux.

export const TABLES_D1 = new Set([
  "affectations", "appartenances", "bios", "cabinets_ministeriels",
  "collaborateurs", "equipes_groupes", "fonctions_manuelles", "jorf_releves",
  "mandats", "mandats_manuels", "meta", "ministres", "mouvements", "mouvements_par_jour",
  "parlementaires", "parlementaires_contacts", "permanences", "periodes", "publications_donnees", "reseaux_sociaux", "runs",
  "sites_elus", "suppleances",
  "stats_annuelles", "stats_durees", "stats_elus", "stats_fenetre_12m",
  "stats_mixite_annuelle", "stats_turnover_elus",
]);

const NOM = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_PARAMETRES = 90; // marge sous la limite D1 de 100 paramètres liés

type Fragment = { sql: string; valeurs: string[] };

function assertNom(x: string, role: string): string {
  if (!NOM.test(x)) throw new Error("Identifiant " + role + " invalide : " + JSON.stringify(x));
  return x;
}

function estNonAscii(c: string): boolean {
  return c.charCodeAt(0) > 127;
}

// Retire les guillemets d'enrobage éventuels (q_ de data.ts supprime déjà
// les guillemets internes : il n'existe pas de guillemet échappé).
function sansGuillemets(v: string): string {
  return v.length >= 2 && v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1) : v;
}

// * (joker PostgREST) devient % ; % et _ restent des jokers, comme en
// Postgres (comportement à l'identique, aucune clause ESCAPE).
function motifComme(v: string): string {
  return sansGuillemets(v).replace(/\*/g, "%");
}

// Variantes de casse des lettres accentuées : SQLite LIKE ignore la casse
// de l'ASCII uniquement, ILIKE l'ignorait partout.
function variantesCasse(v: string): string[] {
  const out = new Set([v]);
  if ([...v].some(estNonAscii)) {
    out.add([...v].map((c) => (estNonAscii(c) ? c.toUpperCase() : c)).join(""));
    out.add([...v].map((c) => (estNonAscii(c) ? c.toLowerCase() : c)).join(""));
  }
  return [...out];
}

// Découpe une liste au niveau supérieur : virgules hors guillemets et
// hors parenthèses (in.("a,b") ou or(and(a.eq.1,b.eq.2))).
function couperListe(s: string): string[] {
  const out: string[] = [];
  let courant = "";
  let prof = 0;
  let guillemet = false;
  for (const c of s) {
    if (guillemet) {
      courant += c;
      if (c === '"') guillemet = false;
      continue;
    }
    if (c === '"') {
      guillemet = true;
      courant += c;
      continue;
    }
    if (c === "(") {
      prof += 1;
      courant += c;
      continue;
    }
    if (c === ")") {
      prof -= 1;
      courant += c;
      continue;
    }
    if (c === "," && prof === 0) {
      out.push(courant.trim());
      courant = "";
      continue;
    }
    courant += c;
  }
  if (courant.trim()) out.push(courant.trim());
  return out;
}

// Condition feuille : colonne.opérateur.valeur, préfixe « not. » accepté.
function condition(brut: string): Fragment {
  const t = brut.trim();
  const m = /^([A-Za-z_][A-Za-z0-9_]*)\.(not\.)?(eq|neq|in|is|ilike|like|gt|gte|lt|lte)\.([\s\S]*)$/.exec(t);
  if (!m) throw new Error("Condition D1 non supportée : " + JSON.stringify(t));
  const col = assertNom(m[1], "colonne");
  const nie = Boolean(m[2]);
  const op = m[3] as "eq" | "neq" | "in" | "is" | "ilike" | "like" | "gt" | "gte" | "lt" | "lte";
  const reste = m[4];
  const e = (message: string): never => {
    throw new Error(message + " : " + JSON.stringify(t));
  };
  if (op === "is") {
    if (reste.trim() !== "null") e("Opérateur is limité à null");
    return { sql: col + (nie ? " IS NOT NULL" : " IS NULL"), valeurs: [] };
  }
  if (op === "in") {
    const interne = /^\(([\s\S]*)\)$/.exec(reste.trim());
    if (!interne) return e("Liste in.(…) attendue");
    const items = couperListe(interne[1]);
    if (!items.length) e("Liste in.(…) vide");
    return {
      sql: col + (nie ? " NOT IN (" : " IN (") + items.map(() => "?").join(", ") + ")",
      valeurs: items.map(sansGuillemets),
    };
  }
  if (op === "ilike" || op === "like") {
    const variantes = op === "ilike" ? variantesCasse(motifComme(reste)) : [motifComme(reste)];
    const branches = variantes.map(() => col + " LIKE ?");
    let sql = branches.length === 1 ? branches[0] : "(" + branches.join(" OR ") + ")";
    if (nie) sql = "NOT (" + sql + ")";
    return { sql, valeurs: variantes };
  }
  const valeur = sansGuillemets(reste);
  if (op === "eq" || op === "neq") {
    // Booléens : les deux représentations (TEXT et INTEGER) cohabitent.
    if (valeur === "true" || valeur === "false") {
      const duo = valeur === "true" ? ["true", "1"] : ["false", "0"];
      return { sql: col + (nie ? " NOT IN (?, ?)" : " IN (?, ?)"), valeurs: duo };
    }
    const egal = op === "eq" ? !nie : nie;
    return { sql: col + (egal ? " = ?" : " <> ?"), valeurs: [valeur] };
  }
  if (op !== "gt" && op !== "gte" && op !== "lt" && op !== "lte") e("Opérateur non supporté");
  if (nie) e("Négation non supportée pour " + op);
  return {
    sql: col + (op === "gt" ? " > ?" : op === "gte" ? " >= ?" : op === "lt" ? " < ?" : " <= ?"),
    valeurs: [valeur],
  };
}

// Sous-expression : and(...), or(...) imbriqués ou condition feuille.
function sousExpression(brut: string): Fragment {
  const t = brut.trim();
  const m = /^(and|or)\(([\s\S]*)\)$/.exec(t);
  if (m) return liste(m[2], m[1] === "and" ? " AND " : " OR ", false);
  return condition(t);
}

// Liste de conditions reliées : paramètres and / or / not.or.
function liste(valeur: string, reliure: string, negation: boolean): Fragment {
  let v = valeur.trim();
  if (v.startsWith("(") && v.endsWith(")")) v = v.slice(1, -1);
  const morceaux = couperListe(v).map(sousExpression);
  if (!morceaux.length) throw new Error("Liste de conditions vide : " + JSON.stringify(valeur));
  let sql = "(" + morceaux.map((f) => f.sql).join(reliure) + ")";
  if (negation) sql = "NOT " + sql;
  return { sql, valeurs: morceaux.flatMap((f) => f.valeurs) };
}

// Traduction complète d'une requête dataQuery en SQL paramétré D1.
// Le total (content-range côté PostgREST) vient d'une fenêtre COUNT(*) OVER()
// portée par la colonne __total, retirée des lignes renvoyées.
export function traduire(table: string, requete: string): { sql: string; params: string[] } {
  if (!TABLES_D1.has(table)) throw new Error("Table hors allowlist D1 : " + JSON.stringify(table));
  const p = new URLSearchParams(requete);
  const colonnes = (p.get("select") ?? "*").trim();
  const select = colonnes === "*" ? "*" : colonnes.split(",").map((c) => assertNom(c.trim(), "colonne")).join(", ");
  const fragments: Fragment[] = [];
  for (const [cle, valeur] of p.entries()) {
    if (cle === "select" || cle === "order" || cle === "limit" || cle === "offset") continue;
    if (cle === "and") {
      fragments.push(liste(valeur, " AND ", false));
      continue;
    }
    if (cle === "or") {
      fragments.push(liste(valeur, " OR ", false));
      continue;
    }
    if (cle === "not.or") {
      fragments.push(liste(valeur, " OR ", true));
      continue;
    }
    fragments.push(condition(cle + "." + valeur));
  }
  const where = fragments.length ? " WHERE " + fragments.map((f) => f.sql).join(" AND ") : "";
  let ordre = "";
  const brut = (p.get("order") ?? "").trim();
  if (brut) {
    ordre = " ORDER BY " + brut.split(",").map((o) => {
      const m = /^([A-Za-z_][A-Za-z0-9_]*)(\.(asc|desc))?$/.exec(o.trim());
      if (!m) throw new Error("Tri non supporté : " + JSON.stringify(o.trim()));
      return assertNom(m[1], "colonne") + (m[3] === "desc" ? " DESC" : " ASC");
    }).join(", ");
  }
  const limite = Number(p.get("limit") ?? "1000");
  const offset = Number(p.get("offset") ?? "0");
  if (!Number.isInteger(limite) || limite < 0 || limite > 10_000 || !Number.isInteger(offset) || offset < 0) {
    throw new Error("limit/offset invalides : " + JSON.stringify([p.get("limit"), p.get("offset")]));
  }
  const params = fragments.flatMap((f) => f.valeurs);
  if (params.length > MAX_PARAMETRES) {
    throw new Error("Trop de paramètres liés (" + params.length + " > " + MAX_PARAMETRES + ") : découper la liste côté appelant");
  }
  const sql = "SELECT " + select + ', COUNT(*) OVER () AS "__total" FROM ' + table + where + ordre +
    " LIMIT " + limite + " OFFSET " + offset;
  return { sql, params };
}

// Colonnes booléennes importées en TEXT : SQLite retourne les chaînes
// "true" / "false", toutes deux vraies en JavaScript. Sans ce passage, la
// fiche de tout collaborateur parti affichait « En poste aujourd'hui » et
// toutes ses périodes apparaissaient comme en cours (constat du 23/12/2026,
// au lendemain de la bascule SOURCE_DONNEES=d1 du 13/12). Les colonnes
// INTEGER 0/1 restent telles quelles : 0 est bien falsy. Aucune colonne
// texte du schéma ne vaut littéralement "true" ou "false" (statuts,
// sources, confiances : mots distincts), la conversion est donc sans
// risque de collision.
export function normaliserBooleens<T extends Record<string, unknown>>(lignes: T[]): T[] {
  for (const l of lignes) {
    const e = l as Record<string, unknown>;
    for (const k in e) {
      if (e[k] === "true") e[k] = true;
      else if (e[k] === "false") e[k] = false;
    }
  }
  return lignes;
}