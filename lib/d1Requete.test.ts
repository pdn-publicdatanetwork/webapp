import { test } from "node:test";
import assert from "node:assert/strict";
import { normaliserBooleens, traduire, TABLES_D1 } from "./d1Requete.ts";

const q = (o: Record<string, string>) => new URLSearchParams(o).toString();
const TOTAL = ', COUNT(*) OVER () AS "__total" ';

test("select simple, limit, offset par défaut (1000 lignes comme PostgREST)", () => {
  const r = traduire("mouvements", q({ select: "id,elu_nom", limit: "5" }));
  assert.equal(r.sql, "SELECT id, elu_nom" + TOTAL + "FROM mouvements LIMIT 5 OFFSET 0");
  assert.deepEqual(r.params, []);
});

test("eq nu et eq entre guillemets (apostrophe conservée)", () => {
  const r1 = traduire("parlementaires", q({ select: "slug", elu_id: "eq.PA1" }));
  assert.equal(r1.sql, "SELECT slug" + TOTAL + "FROM parlementaires WHERE elu_id = ? LIMIT 1000 OFFSET 0");
  assert.deepEqual(r1.params, ["PA1"]);
  const r2 = traduire("mouvements", q({ select: "id", elu_nom: 'eq."L\'APOSTROPHE"' }));
  assert.equal(r2.sql, "SELECT id" + TOTAL + "FROM mouvements WHERE elu_nom = ? LIMIT 1000 OFFSET 0");
  assert.deepEqual(r2.params, ["L'APOSTROPHE"]);
});

test("booléens : eq.true cherche les deux représentations (TEXT et INTEGER)", () => {
  const r = traduire("periodes", q({ select: "collab_id", en_cours: "eq.true", chambre: "eq.senat", limit: "1" }));
  assert.equal(r.sql, "SELECT collab_id" + TOTAL + "FROM periodes WHERE en_cours IN (?, ?) AND chambre = ? LIMIT 1 OFFSET 0");
  assert.deepEqual(r.params, ["true", "1", "senat"]);
});

test("neq, in avec virgule interne, not.in", () => {
  const r1 = traduire("collaborateurs", q({ select: "collab_id", publication_status: "neq.withdrawn" }));
  assert.equal(r1.sql, "SELECT collab_id" + TOTAL + "FROM collaborateurs WHERE publication_status <> ? LIMIT 1000 OFFSET 0");
  assert.deepEqual(r1.params, ["withdrawn"]);
  const r2 = traduire("mouvements", q({ select: "id", chambre: 'in.("a,b",c)' }));
  assert.equal(r2.sql, "SELECT id" + TOTAL + "FROM mouvements WHERE chambre IN (?, ?) LIMIT 1000 OFFSET 0");
  assert.deepEqual(r2.params, ["a,b", "c"]);
  const r3 = traduire("affectations", q({ select: "collab_cle", fonction: 'not.in.("x","y")' }));
  assert.equal(r3.sql, "SELECT collab_cle" + TOTAL + "FROM affectations WHERE fonction NOT IN (?, ?) LIMIT 1000 OFFSET 0");
  assert.deepEqual(r3.params, ["x", "y"]);
});

test("is.null et not.is.null", () => {
  const r1 = traduire("ministres", q({ select: "id", fin: "is.null", limit: "1" }));
  assert.equal(r1.sql, "SELECT id" + TOTAL + "FROM ministres WHERE fin IS NULL LIMIT 1 OFFSET 0");
  const r2 = traduire("collaborateurs", q({ select: "anonymous_slug", anonymous_slug: "not.is.null" }));
  assert.equal(r2.sql, "SELECT anonymous_slug" + TOTAL + "FROM collaborateurs WHERE anonymous_slug IS NOT NULL LIMIT 1000 OFFSET 0");
});

test("ilike : joker *, casse ASCII, variantes pour les accents", () => {
  const r1 = traduire("parlementaires", q({ select: "slug", slug: "ilike.*prevot*" }));
  assert.equal(r1.sql, "SELECT slug" + TOTAL + "FROM parlementaires WHERE slug LIKE ? LIMIT 1000 OFFSET 0");
  assert.deepEqual(r1.params, ["%prevot%"]);
  const r2 = traduire("parlementaires", q({ select: "slug", slug: "ilike.*prévot*" }));
  assert.equal(r2.sql, "SELECT slug" + TOTAL + "FROM parlementaires WHERE (slug LIKE ? OR slug LIKE ?) LIMIT 1000 OFFSET 0");
  assert.deepEqual(r2.params, ["%prévot%", "%prÉvot%"]);
});

test("comparaisons gt, gte, lt, lte", () => {
  const r = traduire("mouvements", q({ select: "id", date_event: "gte.2026-01-01", offset: "10" }));
  assert.equal(r.sql, "SELECT id" + TOTAL + "FROM mouvements WHERE date_event >= ? LIMIT 1000 OFFSET 10");
  assert.deepEqual(r.params, ["2026-01-01"]);
});

test("or de and (clé de curseur, réconciliation), and de or (recherche)", () => {
  const r1 = traduire("affectations", q({ select: "chambre", or: "(and(chambre.eq.a,elu_cle.eq.\"X\"),and(chambre.eq.b,elu_cle.eq.\"Y\"))" }));
  assert.equal(
    r1.sql,
    "SELECT chambre" + TOTAL + "FROM affectations WHERE ((chambre = ? AND elu_cle = ?) OR (chambre = ? AND elu_cle = ?)) LIMIT 1000 OFFSET 0",
  );
  assert.deepEqual(r1.params, ["a", "X", "b", "Y"]);
  const r2 = traduire("mouvements", q({
    select: "id",
    and: '(or(elu_groupe.in.("E","G"),elu_origine_groupe.in.("E","G")),date_event.gte.2026-01-01)',
  }));
  assert.equal(
    r2.sql,
    "SELECT id" + TOTAL + "FROM mouvements WHERE ((elu_groupe IN (?, ?) OR elu_origine_groupe IN (?, ?)) AND date_event >= ?) LIMIT 1000 OFFSET 0",
  );
  assert.deepEqual(r2.params, ["E", "G", "E", "G", "2026-01-01"]);
});

test("not.or des exclusions de mouvements", () => {
  const r = traduire("mouvements", q({
    select: "id",
    "not.or": 'and(chambre.eq.europarl,fonction.in.("Prestataire")),and(chambre.eq.senat,type.eq.depart)',
  }));
  assert.equal(
    r.sql,
    "SELECT id" + TOTAL + "FROM mouvements WHERE NOT ((chambre = ? AND fonction IN (?)) OR (chambre = ? AND type = ?)) LIMIT 1000 OFFSET 0",
  );
  assert.deepEqual(r.params, ["europarl", "Prestataire", "senat", "depart"]);
});

test("tri : asc implicite, asc et desc explicites, plusieurs colonnes", () => {
  const r = traduire("mouvements_par_jour", q({ select: "date_event", order: "date_event.desc,chambre" }));
  assert.equal(r.sql, "SELECT date_event" + TOTAL + "FROM mouvements_par_jour ORDER BY date_event DESC, chambre ASC LIMIT 1000 OFFSET 0");
});

test("select * : la colonne __total accompagne", () => {
  const r = traduire("runs", q({ select: "*", order: "date.desc,run_id.desc", limit: "10" }));
  assert.equal(r.sql, "SELECT *" + TOTAL + "FROM runs ORDER BY date DESC, run_id DESC LIMIT 10 OFFSET 0");
});

test("allowlist : table inconnue refusée, vues admises, journaux exclus", () => {
  assert.throws(() => traduire("ci_secrets", q({ select: "*" })), /allowlist/);
  assert.ok(TABLES_D1.has("mouvements_par_jour"));
  assert.ok(TABLES_D1.has("stats_turnover_elus"));
  assert.ok(!TABLES_D1.has("jorf_mesures_ministres"));
});

test("garde-fous : colonne invalide, condition inconnue, trop de paramètres", () => {
  assert.throws(() => traduire("mouvements", q({ select: "id;DROP TABLE x" })), /Identifiant colonne/);
  assert.throws(() => traduire("mouvements", q({ select: "id", chambre: "csfr.toto" })), /Condition D1/);
  const gros = Array.from({ length: 95 }, (_, i) => "v" + i).join(",");
  assert.throws(() => traduire("mouvements", q({ select: "id", chambre: "in.(" + gros + ")" })), /Trop de paramètres/);
});

test("normaliserBooleens : TEXT false redevient false (la chaîne est vraie en JS)", () => {
  const lignes = normaliserBooleens([
    { actif: "false", en_cours: "true", n: 3, statut: "withdrawn" },
    { actif: "true", en_cours: "false", n: 0, statut: "published" },
  ]);
  assert.equal(lignes[0].actif, false);
  assert.equal(lignes[0].en_cours, true);
  assert.equal(lignes[1].actif, true);
  assert.equal(lignes[1].en_cours, false);
  // Les nombres et les mots distincts ne bougent pas.
  assert.equal(lignes[0].n, 3);
  assert.equal(lignes[1].statut, "published");
});
