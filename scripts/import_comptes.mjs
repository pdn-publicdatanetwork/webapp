// Import one-shot des comptes auth.users (projet Supabase dataparl-auth) vers
// la base D1 dataparl-accounts (table comptes). Programme V5, phase 5 : la
// réconciliation des sessions Firebase (lib/comptesD1.ts) lit désormais D1,
// les uuids historiques doivent y être importés à l'identique avant la
// bascule (les clés user_id des tables métier ne bougent pas).
//
// Lecture : Postgres du projet auth via le pooler (le REST du projet est en
// 402 depuis le 11/12, le Postgres direct fonctionne). Écriture : API D1
// Cloudflare, INSERT OR IGNORE par lots (idempotent, relançable).
//
// Secrets requis (GitHub, dépôt webapp) : SUPABASE_AUTH_DB_PASSWORD (projet
// auth, Settings > Database) et CLOUDFLARE_D1_TOKEN_ACCOUNTS (jeton restreint
// D1 en écriture). Variable requise : CLOUDFLARE_ACCOUNT_ID.
//
// Bilan seul par défaut : rien n'est écrit. Cocher « apply » au dispatch pour
// écrire. Les logs ne contiennent jamais d'adresse e-mail (RGPD).

import pg from "pg";

const DB_D1_ID = "ebf9d03c-4dfe-4607-bf89-aeec0330e962";
const REF_PROJET_AUTH = "kuywydrsfuixppchugpe";
const HOTE_POOLER = "aws-1-pooler.supabase.com";
const APPLIQUER = process.env.APPLIQUER === "true";

function env(nom) {
  const v = process.env[nom];
  if (!v) throw new Error("variable d'environnement absente : " + nom);
  return v;
}

async function lireComptesPostgres() {
  const client = new pg.Client({
    host: HOTE_POOLER,
    port: 6543,
    user: "postgres." + REF_PROJET_AUTH,
    password: env("SUPABASE_AUTH_DB_PASSWORD"),
    database: "postgres",
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15_000,
  });
  await client.connect();
  try {
    const r = await client.query(
      "SELECT id, email, banned_until, created_at, last_sign_in_at," +
        " raw_user_meta_data, raw_app_meta_data" +
        " FROM auth.users WHERE email IS NOT NULL"
    );
    return r.rows;
  } finally {
    await client.end();
  }
}

// Une ligne D1 par compte : les fournisseurs viennent de raw_app_meta_data,
// le prénom/nom de raw_user_meta_data (complétés par la porte à la connexion).
function versLigne(u) {
  const meta = u.raw_user_meta_data ?? {};
  const app = u.raw_app_meta_data ?? {};
  const fournisseurs = Array.isArray(app.providers) ? app.providers.map(String) : [];
  return [
    String(u.id),
    String(u.email).trim().toLowerCase(),
    typeof meta.prenom === "string" ? meta.prenom.slice(0, 60) : "",
    typeof meta.nom === "string" ? meta.nom.slice(0, 60) : "",
    "",
    JSON.stringify(fournisseurs),
    u.last_sign_in_at ? new Date(u.last_sign_in_at).toISOString() : "",
    u.banned_until ? new Date(u.banned_until).toISOString() : "",
    0,
    u.created_at ? new Date(u.created_at).toISOString() : "",
  ];
}

async function requeteD1(sql, params) {
  const url =
    "https://api.cloudflare.com/client/v4/accounts/" +
    env("CLOUDFLARE_ACCOUNT_ID") +
    "/d1/database/" +
    DB_D1_ID +
    "/query";
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + env("CLOUDFLARE_D1_TOKEN_ACCOUNTS"),
    },
    body: JSON.stringify({ sql, params }),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) {
    throw new Error("D1 : HTTP " + r.status + " " + JSON.stringify(j?.errors ?? j ?? null).slice(0, 300));
  }
  return j.result?.[0] ?? {};
}

const COLONNES =
  "(id, email, prenom, nom, fournisseur_dernier, fournisseurs," +
  " derniere_connexion, banni_jusqua, desactive, cree_le)";

async function main() {
  const comptes = await lireComptesPostgres();
  const existants = new Set(
    ((await requeteD1("SELECT id FROM comptes", [])).results ?? []).map((l) => String(l.id))
  );
  const lignes = comptes.map(versLigne).filter((l) => !existants.has(l[0]));
  const bannisActifs = comptes.filter(
    (u) => u.banned_until && Date.parse(u.banned_until) > Date.now()
  ).length;

  console.log("Comptes lus dans auth.users : " + comptes.length);
  console.log("Deja presents dans D1 : " + (comptes.length - lignes.length));
  console.log("A importer : " + lignes.length);
  console.log("Bannissements actifs (banned_until futur) : " + bannisActifs);

  if (!APPLIQUER) {
    console.log("Bilan seul : rien ecrit (cocher apply au dispatch pour importer).");
    return;
  }

  let ecrits = 0;
  for (let i = 0; i < lignes.length; i += 8) {
    const lot = lignes.slice(i, i + 8);
    const valeurs = lot.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ");
    const res = await requeteD1(
      "INSERT OR IGNORE INTO comptes " + COLONNES + " VALUES " + valeurs,
      lot.flat()
    );
    ecrits += Number(res.meta?.changes ?? 0);
  }
  console.log("Lignes inserees : " + ecrits);
  const total = (await requeteD1("SELECT COUNT(*) AS n FROM comptes", [])).results?.[0]?.n;
  console.log("Total comptes en base D1 : " + total);
}

main().catch((e) => {
  console.error("Echec de l'import : " + String(e?.message ?? e).slice(0, 400));
  process.exit(1);
});
