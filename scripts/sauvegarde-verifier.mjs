#!/usr/bin/env node
// Vérification d'une sauvegarde D1 restaurée : compare les comptages de
// lignes servis par la route de sauvegarde (mode=comptages) avec ceux de la
// base sqlite locale restaurée depuis le dump chiffré récupéré dans R2.
// Sort en erreur (code 1) au moindre écart, avec la liste des écarts : une
// sauvegarde non restaurable n'est pas une sauvegarde.
// Usage : node scripts/sauvegarde-verifier.mjs <comptages.json> <restauration.db>

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const [fichierComptages, baseSqlite] = process.argv.slice(2);
if (!fichierComptages || !baseSqlite) {
  console.error("Usage : node scripts/sauvegarde-verifier.mjs <comptages.json> <restauration.db>");
  process.exit(2);
}

let source;
try {
  source = JSON.parse(readFileSync(fichierComptages, "utf8")).comptages ?? {};
} catch (e) {
  console.error("Comptages illisibles : " + String(e?.message ?? e).slice(0, 200));
  process.exit(2);
}

const tables = Object.keys(source).sort();
const ecarts = [];
let lignes = 0;
for (const t of tables) {
  const attendu = source[t];
  // Identifiant SQL sûr quel que soit le nom de la table.
  const requete = "select count(*) from " + JSON.stringify(t);
  let restaure;
  try {
    restaure = Number(execFileSync("sqlite3", [baseSqlite, requete], { encoding: "utf8" }).trim());
  } catch (e) {
    ecarts.push(t + " : table absente de la restauration (" + String(e?.message ?? e).slice(0, 120) + ")");
    continue;
  }
  if (restaure !== attendu) ecarts.push(t + " : source " + attendu + ", restauration " + restaure);
  else lignes += restaure;
}

if (ecarts.length) {
  console.error("ECHEC vérification : " + ecarts.length + " écart(s) sur " + tables.length + " table(s)");
  for (const e of ecarts) console.error("  " + e);
  process.exit(1);
}
console.log("  " + tables.length + " tables, comptages identiques (" + lignes + " lignes)");
