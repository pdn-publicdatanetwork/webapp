import { NextResponse } from "next/server";
import { verifierJetonsOidc } from "@/lib/oidcGitHub";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Sauvegarde des bases D1 vers R2 sans jeton Cloudflare (option 2 du jalon
// #369, 22/12/2026). L'export D1 via l'API exige un jeton « D1 Edit » jamais
// posé : la sauvegarde échouait depuis le 16/12. Le worker possède déjà les
// liaisons en lecture, il exporte donc lui-même. Modes :
//   - GET  ?mode=dump&base=<base>      : dump SQL en flux (DDL des tables,
//     INSERT paginés par 2000 lignes, index, vues) ; le workflow le chiffre
//     sur le runner (openssl AES-256-CBC, PBKDF2, 600 000 itérations, secret
//     SAUVEGARDE_PASSPHRASE) avant tout dépôt ;
//   - GET  ?mode=comptages&base=<base> : { comptages: { table: lignes } },
//     consommé par scripts/sauvegarde-verifier.mjs après restauration ;
//   - POST ?mode=depot&cle=<cle>      : dépôt du dump chiffré dans le bucket
//     dataparl-sauvegardes-d1 (liaison SAUVEGARDES_D1) puis purge des
//     versions de plus de 30 jours ;
//   - GET  ?mode=recuperer&cle=<cle>  : octets chiffrés, pour le test de
//     restauration (prouve que le dépôt est récupérable et déchiffrable).
// Authentification : jeton OIDC GitHub Actions, audience « dataparl-ci »,
// workflow unique .github/workflows/sauvegarde-d1.yml sur main (même
// architecture zéro-secret que /api/cron/ci-jeton). Le jeton GitHub expire
// en 5 minutes : le workflow le re-minte avant chaque appel, aucun cache
// ici côté jetons.
// Clés R2 au format historique : <date>/<base>__<date>.sql.gz.enc.

const DEPOT = "pdn-publicdatanetwork/webapp";
const WORKFLOW = ".github/workflows/sauvegarde-d1.yml";
const CLE_VALIDE = /^\d{4}-\d{2}-\d{2}\/[a-z0-9-]+__\d{4}-\d{2}-\d{2}\.sql\.gz\.enc$/;
const TAILLE_PAGE = 2000;
const CONSERVATION_JOURS = 30;

// Liaisons minimales (même pattern que lib/comptesD1.ts) : seule la partie
// utilisée de l'API D1 est typée ici.
type LiaisonD1 = {
  prepare(sql: string): {
    bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> };
  };
};
type ObjetR2 = { body: ReadableStream<Uint8Array>; size: number };
type R2 = {
  get(cle: string): Promise<ObjetR2 | null>;
  put(cle: string, valeur: ArrayBuffer | Uint8Array | string): Promise<unknown>;
  list(o?: { limit?: number; cursor?: string }): Promise<{ objects: { key: string }[]; truncated?: boolean; cursor?: string }>;
  delete(cle: string): Promise<void>;
};
type EnvSauvegarde = {
  DATAPARL_DATA?: LiaisonD1;
  DATAPARL_ACCOUNTS?: LiaisonD1;
  DATAPARL_SERVICES?: LiaisonD1;
  SAUVEGARDES_D1?: R2;
};

const BASES: Record<string, "DATAPARL_DATA" | "DATAPARL_ACCOUNTS" | "DATAPARL_SERVICES"> = {
  "dataparl-data": "DATAPARL_DATA",
  "dataparl-accounts": "DATAPARL_ACCOUNTS",
  "dataparl-services": "DATAPARL_SERVICES",
};

async function envSauvegarde(): Promise<EnvSauvegarde> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: EnvSauvegarde };
  return env;
}

async function liaison(base: string): Promise<LiaisonD1> {
  const d1 = (await envSauvegarde())[BASES[base]];
  if (!d1) throw new Error("liaison " + BASES[base] + " absente du worker (wrangler.jsonc)");
  return d1;
}

async function exigerOidc(req: Request): Promise<NextResponse | null> {
  const jetons = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!jetons) return NextResponse.json({ error: "jeton OIDC GitHub requis" }, { status: 401 });
  const verdict = await verifierJetonsOidc(jetons, DEPOT, [WORKFLOW]);
  if (!verdict.ok) return NextResponse.json({ error: "jeton OIDC refusé", raison: verdict.raison }, { status: 403 });
  return null;
}

// Valeur SQL : null, nombre, texte (guillemets échappés), octets (X'hex').
// Tout autre type lève : l'échec est visible dans le flux, jamais de dump
// tronqué ou corrompu passé sous silence.
function valeurSql(v: unknown): string {
  if (v === null || v === undefined) return "NULL";
  const t = typeof v;
  if (t === "number") return Number.isFinite(v as number) ? String(v) : "NULL";
  if (t === "bigint") return String(v);
  if (t === "boolean") return v ? "1" : "0";
  if (t === "string") return "'" + (v as string).replace(/'/g, "''") + "'";
  if (v instanceof Uint8Array) {
    return "X'" + Array.from(v, (b) => b.toString(16).padStart(2, "0")).join("") + "'";
  }
  if (v instanceof ArrayBuffer) return valeurSql(new Uint8Array(v));
  throw new Error("type de colonne non sauvegardable : " + t);
}

const ident = (s: string) => '"' + s.replace(/"/g, '""') + '"';

// Tables métier : les tables internes de Cloudflare (_cf_KV et les autres
// _cf_%) et les tables sqlite_* ne sont ni sauvegardées ni comptées (même
// exclusion que l'ancien workflow d'export).
async function tablesMetier(d1: LiaisonD1): Promise<{ name: string; sql: string }[]> {
  const r = await d1
    .prepare("select name, sql from sqlite_master where type = 'table' and name not like '_cf_%' and name not like 'sqlite_%' and sql is not null order by name")
    .bind()
    .all<{ name: string; sql: string }>();
  return r.results ?? [];
}

// Ordre de création des vues : une vue peut lire une autre vue
// (stats_turnover_elus lit stats_elus dans dataparl-data). Tri topologique :
// les vues sans dépendance restantes d'abord ; en cas de cycle, ordre
// alphabétique (le rejeu échouerait de façon visible, jamais silencieuse).
function ordreVues(decls: { name: string; sql: string }[]): { name: string; sql: string }[] {
  const noms = new Set(decls.map((v) => v.name));
  const restantes = [...decls];
  const triees: { name: string; sql: string }[] = [];
  while (restantes.length) {
    let avance = false;
    for (let i = 0; i < restantes.length; i++) {
      const v = restantes[i];
      let pret = true;
      for (const n of noms) {
        if (n === v.name) continue;
        const motif = new RegExp("\\b" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b");
        if (motif.test(v.sql) && !triees.some((t) => t.name === n)) { pret = false; break; }
      }
      if (pret) {
        triees.push(v);
        restantes.splice(i, 1);
        avance = true;
        break;
      }
    }
    if (!avance) return [...triees, ...restantes];
  }
  return triees;
}

// Le dump entier est produit en flux : le worker ne garde jamais une base
// entière en mémoire, la réponse est consommée au fil de l'eau par le runner.
async function* morceauxDump(d1: LiaisonD1): AsyncGenerator<string> {
  const tables = await tablesMetier(d1);
  // 1. Schéma des tables.
  for (const t of tables) {
    yield t.sql.replace(/^CREATE TABLE/i, "CREATE TABLE IF NOT EXISTS") + ";\n";
  }
  // 2. Données, table par table, pages de 2000 lignes.
  for (const t of tables) {
    const nom = ident(t.name);
    let offset = 0;
    for (;;) {
      const page = await d1
        .prepare("select * from " + nom + " limit ? offset ?")
        .bind(TAILLE_PAGE, offset)
        .all<Record<string, unknown>>();
      const lignes = page.results ?? [];
      if (!lignes.length) break;
      let morceau = "";
      for (const l of lignes) {
        const cles = Object.keys(l);
        morceau += "insert into " + nom + "(" + cles.map(ident).join(",") + ") values(" + cles.map((c) => valeurSql(l[c])).join(",") + ");\n";
      }
      yield morceau;
      if (lignes.length < TAILLE_PAGE) break;
      offset += TAILLE_PAGE;
    }
  }
  // 3. Index explicites (ceux des contraintes UNIQUE sont déjà dans le DDL).
  // En fin de dump : la construction est plus rapide une fois les lignes
  // insérées.
  const idx = await d1
    .prepare("select sql from sqlite_master where type = 'index' and sql is not null order by name")
    .bind()
    .all<{ sql: string }>();
  for (const i of idx.results ?? []) yield i.sql + ";\n";
  // 4. Vues, dans l'ordre de leurs dépendances.
  const vues = await d1
    .prepare("select name, sql from sqlite_master where type = 'view' and name not like '_cf_%' and sql is not null order by name")
    .bind()
    .all<{ name: string; sql: string }>();
  for (const v of ordreVues(vues.results ?? [])) yield v.sql + ";\n";
}

// Purge des sauvegardes de plus de 30 jours (préfixe de clé = date), à chaque
// dépôt : le bucket ne grossit jamais au-delà de la fenêtre de conservation.
async function purger(r2: R2): Promise<number> {
  let supprimees = 0;
  const limite = Date.now() - CONSERVATION_JOURS * 86400_000;
  let cursor: string | undefined;
  do {
    const l = await r2.list({ limit: 1000, cursor });
    for (const o of l.objects) {
      const m = o.key.match(/^(\d{4}-\d{2}-\d{2})\//);
      if (!m) continue;
      const d = Date.parse(m[1] + "T00:00:00Z");
      if (Number.isFinite(d) && d < limite) {
        await r2.delete(o.key);
        supprimees++;
      }
    }
    cursor = l.truncated ? l.cursor : undefined;
  } while (cursor);
  return supprimees;
}

export async function GET(req: Request) {
  const refus = await exigerOidc(req);
  if (refus) return refus;
  const params = new URL(req.url).searchParams;
  const mode = params.get("mode") ?? "";
  const base = params.get("base") ?? "";
  const cle = params.get("cle") ?? "";

  if (mode === "comptages") {
    if (!BASES[base]) return NextResponse.json({ error: "base inconnue" }, { status: 400 });
    try {
      const d1 = await liaison(base);
      const comptages: Record<string, number> = {};
      for (const t of await tablesMetier(d1)) {
        const r = await d1.prepare("select count(*) as n from " + ident(t.name)).bind().all<{ n: number }>();
        comptages[t.name] = (r.results ?? [])[0]?.n ?? -1;
      }
      return NextResponse.json({ base, comptages }, { headers: { "cache-control": "no-store" } });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "comptages impossibles" }, { status: 500 });
    }
  }

  if (mode === "dump") {
    if (!BASES[base]) return NextResponse.json({ error: "base inconnue" }, { status: 400 });
    let d1: LiaisonD1;
    try {
      d1 = await liaison(base);
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "liaison D1 absente" }, { status: 500 });
    }
    const flux = new ReadableStream<Uint8Array>({
      async start(ctl) {
        const enc = new TextEncoder();
        try {
          for await (const morceau of morceauxDump(d1)) ctl.enqueue(enc.encode(morceau));
          ctl.close();
        } catch (e) {
          // Échec en cours de flux : la connexion se ferme en erreur, le
          // workflow le voit (curl -f échoue), jamais de dump tronqué
          // passé sous silence.
          ctl.error(e instanceof Error ? e : new Error(String(e)));
        }
      },
    });
    return new Response(flux, {
      headers: { "content-type": "application/sql; charset=utf-8", "cache-control": "no-store" },
    });
  }

  if (mode === "recuperer") {
    if (!CLE_VALIDE.test(cle)) return NextResponse.json({ error: "clé invalide" }, { status: 400 });
    const r2 = (await envSauvegarde()).SAUVEGARDES_D1;
    if (!r2) return NextResponse.json({ error: "liaison SAUVEGARDES_D1 absente du worker (wrangler.jsonc)" }, { status: 500 });
    const obj = await r2.get(cle);
    if (!obj) return NextResponse.json({ error: "sauvegarde introuvable" }, { status: 404 });
    return new Response(obj.body, {
      headers: { "content-type": "application/octet-stream", "content-length": String(obj.size), "cache-control": "no-store" },
    });
  }

  return NextResponse.json({ error: "mode inconnu" }, { status: 400 });
}

export async function POST(req: Request) {
  const refus = await exigerOidc(req);
  if (refus) return refus;
  const params = new URL(req.url).searchParams;
  if ((params.get("mode") ?? "") !== "depot") return NextResponse.json({ error: "mode inconnu" }, { status: 400 });
  const cle = params.get("cle") ?? "";
  if (!CLE_VALIDE.test(cle)) return NextResponse.json({ error: "clé invalide" }, { status: 400 });
  const r2 = (await envSauvegarde()).SAUVEGARDES_D1;
  if (!r2) return NextResponse.json({ error: "liaison SAUVEGARDES_D1 absente du worker (wrangler.jsonc)" }, { status: 500 });
  const corps = new Uint8Array(await req.arrayBuffer());
  if (!corps.byteLength) return NextResponse.json({ error: "corps vide" }, { status: 400 });
  await r2.put(cle, corps);
  const purges = await purger(r2);
  return NextResponse.json({ ok: true, cle, octets: corps.byteLength, purges }, { headers: { "cache-control": "no-store" } });
}
