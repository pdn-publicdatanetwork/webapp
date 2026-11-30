import test from "node:test";
import assert from "node:assert/strict";
import { grapheGlobal, type AffectationGlobale, type CollabGlobal } from "./mappingGlobal.ts";

const collabs: CollabGlobal[] = [
  { collab_id: "aaaaaaaa", slug: "camille-durand-aaaaaaaa", prenom: "Camille", nom: "Durand" },
  { collab_id: "bbbbbbbb", slug: "lea-martin-bbbbbbbb", prenom: "Léa", nom: "Martin" },
  { collab_id: "cccccccc", slug: "jean-blanc-cccccccc", prenom: "Jean", nom: "Blanc" },
];
const aff = (o: Partial<AffectationGlobale>): AffectationGlobale => ({
  collab_id: "aaaaaaaa", chambre: "assemblee", elu_id: "PA1", elu_nom: "Alice DUPONT",
  debut: "2020-01-01", fin: "2024-01-01", en_cours: false, ...o,
});
const parl = [{ chambre: "assemblee", elu_id: "PA1", slug: "alice-dupont" }];

test("un collab, un élu : une arête, degrés cohérents", () => {
  const g = grapheGlobal([aff({})], collabs.slice(0, 1), parl);
  assert.equal(g.stats.collabs, 1);
  assert.equal(g.stats.elus, 1);
  assert.equal(g.stats.liensCE, 1);
  assert.equal(g.stats.liensCC, 0);
  assert.equal(g.collabs[0].degre, 1);
  assert.equal(g.elus[0].degre, 1);
  assert.deepEqual(g.aretesCE, [0, 0]);
});

test("périodes multiples chez le même employeur : une seule arête", () => {
  const g = grapheGlobal([
    aff({ debut: "2018-01-01", fin: "2020-06-30" }),
    aff({ debut: "2021-01-01", fin: "2024-01-01" }),
  ], collabs.slice(0, 1), parl);
  assert.equal(g.stats.liensCE, 1);
  assert.equal(g.collabs[0].degre, 1);
  assert.equal(g.stats.liensCC, 0); // périodes successives : jamais d'arête.
});

test("collègues simultanés : une arête collab-collab", () => {
  const g = grapheGlobal([
    aff({ collab_id: "aaaaaaaa", debut: "2020-01-01", fin: "2022-06-30" }),
    aff({ collab_id: "bbbbbbbb", debut: "2021-01-01", fin: "2023-06-30" }),
  ], collabs.slice(0, 2), parl);
  assert.equal(g.stats.liensCC, 1);
  assert.deepEqual(g.aretesCC, [0, 1]);
});

test("collègues successifs : aucune arête collab-collab", () => {
  const g = grapheGlobal([
    aff({ collab_id: "aaaaaaaa", debut: "2018-01-01", fin: "2019-12-31" }),
    aff({ collab_id: "bbbbbbbb", debut: "2020-01-01", fin: "2021-12-31" }),
  ], collabs.slice(0, 2), parl);
  assert.equal(g.stats.liensCC, 0);
  assert.equal(g.stats.liensCE, 2); // une arête par affectation documentée.
});

test("affectation en cours : chevauche toute période postérieure", () => {
  const g = grapheGlobal([
    aff({ collab_id: "aaaaaaaa", debut: "2020-01-01", en_cours: true, fin: "" }),
    aff({ collab_id: "bbbbbbbb", debut: "2023-01-01", fin: "2023-12-31" }),
  ], collabs.slice(0, 2), parl);
  assert.equal(g.stats.liensCC, 1);
});

test("chambres distinctes : employeurs distincts, pas de collègue croisé", () => {
  const g = grapheGlobal([
    aff({ collab_id: "aaaaaaaa", chambre: "assemblee", elu_id: "PA1", debut: "2020-01-01", en_cours: true }),
    aff({ collab_id: "bbbbbbbb", chambre: "senat", elu_id: "PA1", debut: "2020-01-01", en_cours: true }),
  ], collabs.slice(0, 2), parl);
  assert.equal(g.stats.elus, 2);
  assert.equal(g.stats.liensCE, 2);
  assert.equal(g.stats.liensCC, 0);
});

test("plusieurs employeurs en commun : une seule arête collab-collab", () => {
  const g = grapheGlobal([
    aff({ collab_id: "aaaaaaaa", elu_id: "PA1", debut: "2020-01-01", en_cours: true }),
    aff({ collab_id: "bbbbbbbb", elu_id: "PA1", debut: "2020-06-01", en_cours: true }),
    aff({ collab_id: "aaaaaaaa", elu_id: "PA2", elu_nom: "Bob CEVEN", debut: "2021-01-01", en_cours: true }),
    aff({ collab_id: "bbbbbbbb", elu_id: "PA2", elu_nom: "Bob CEVEN", debut: "2021-01-01", en_cours: true }),
  ], collabs.slice(0, 2), parl);
  assert.equal(g.stats.liensCC, 1);
  assert.equal(g.stats.liensCE, 4);
});

test("affectation sans élu identifié : ignorée", () => {
  const g = grapheGlobal([
    aff({ collab_id: "aaaaaaaa", elu_id: null, elu_nom: "groupement" }),
  ], collabs.slice(0, 1), parl);
  assert.equal(g.stats.elus, 0);
  assert.equal(g.stats.liensCE, 0);
});

test("collaborateur absent du référentiel : affectation écartée sans crash", () => {
  const g = grapheGlobal([aff({ collab_id: "ffffffff" })], collabs.slice(0, 1), parl);
  assert.equal(g.stats.collabs, 1);
  assert.equal(g.stats.liensCE, 0);
});

test("libellés et liens : nom affiché et fiche élue par slug", () => {
  const g = grapheGlobal([aff({})], collabs.slice(0, 1), parl);
  assert.equal(g.collabs[0].label, "Camille DURAND");
  assert.equal(g.collabs[0].href, "/collab/camille-durand-aaaaaaaa");
  assert.equal(g.elus[0].label, "Alice DUPONT");
  assert.equal(g.elus[0].href, "/parlementaires/alice-dupont");
  assert.equal(g.elus[0].chambre, "assemblee");
});

test("élu sans slug public : pas de lien", () => {
  const g = grapheGlobal([aff({})], collabs.slice(0, 1), []);
  assert.equal(g.elus[0].href, undefined);
});
