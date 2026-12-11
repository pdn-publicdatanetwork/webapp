// Tests de la logique pure de la carte des permanences (node --test).
import test from "node:test";
import assert from "node:assert/strict";
import { PERMANENCES, type Permanence } from "./permanences.ts";
import {
  norm, departementDepuisCp, departement, territoireDepuisCoordonnees, dansZone,
  territoiresPresents, distanceKm, rang, correspond, grouperParElu, villesPopulaires,
} from "./cartePermanences.ts";

const points = PERMANENCES.points;

test("norm : accents, casse et ponctuation ignorés", () => {
  assert.equal(norm("Jérôme  Guedj"), "jerome guedj");
  assert.equal(norm("Côte-d'Or!"), "cote d or");
  assert.equal(norm("Saint-Étienne"), "saint etienne");
});

test("département depuis le code postal", () => {
  assert.equal(departementDepuisCp("91300"), "91");
  assert.equal(departementDepuisCp("20200", "Bastia"), "2B");
  assert.equal(departementDepuisCp("20000", "Ajaccio"), "2A");
  assert.equal(departementDepuisCp("20169", "Bonifacio"), "2A"); // 2A malgré 20169
  assert.equal(departementDepuisCp("20137", "Porto-Vecchio"), "2B");
  assert.equal(departementDepuisCp("97460"), "974");
  assert.equal(departementDepuisCp("97200"), "972");
  assert.equal(departementDepuisCp("98712"), null); // Polynésie : pas un département
  assert.equal(departementDepuisCp(null), null);
  assert.equal(departementDepuisCp("1234"), null);
});

test("département d'une permanence : repli par coordonnées ultramarines", () => {
  const abymes = points.find((p) => p.v === "Les Abymes")!;
  assert.equal(abymes.cp, null);
  assert.equal(departement(abymes), "971");
});

test("boîtes englobantes des territoires ultramarins", () => {
  assert.equal(territoireDepuisCoordonnees(16.07, -61.43), "971");
  assert.equal(territoireDepuisCoordonnees(14.6, -61.07), "972");
  assert.equal(territoireDepuisCoordonnees(-20.9, 55.45), "974");
  assert.equal(territoireDepuisCoordonnees(48.85, 2.35), null);
});

test("zones : métropole et territoires", () => {
  const metro = points.filter((p) => dansZone(p, "metro"));
  assert.ok(metro.every((p) => !/^(97|2[AB])$/.test(departement(p) ?? "") || departement(p) === "2A" || departement(p) === "2B"));
  assert.ok(!metro.some((p) => p.v === "Le Gosier"));
  assert.ok(points.filter((p) => dansZone(p, "971")).some((p) => p.v === "Les Abymes"));
  assert.ok(points.filter((p) => dansZone(p, "972")).every((p) => ["Fort-de-France"].includes(p.v)));
});

test("territoires présents : seulement ceux qui ont des données", () => {
  assert.deepEqual(territoiresPresents(points).map((t) => t.code), ["971", "972", "974"]);
});

test("distance à vol d'oiseau", () => {
  const paris = { lat: 48.8566, lon: 2.3522 };
  const lyon = { lat: 45.764, lon: 4.8357 };
  const d = distanceKm(paris, lyon);
  assert.ok(d > 390 && d < 400, "Paris-Lyon ~392 km, obtenu " + d);
  assert.equal(distanceKm(paris, paris), 0);
});

test("rang de pertinence", () => {
  assert.equal(rang("Jérôme Guedj", norm("jérôme guedj")), 0); // exact
  assert.equal(rang("Massy", "mas"), 1); // préfixe
  assert.equal(rang("Massy", "massy"), 0);
  assert.equal(rang("Michel Herbillon", "michel"), 1); // préfixe avant mot exact
  assert.equal(rang("Michel Herbillon", "herbillon"), 2); // mot exact
  assert.equal(rang("Michel Herbillon", "herb"), 3); // mot-préfixe
  assert.equal(rang("Michel Herbillon", "billon"), 4); // partiel
  assert.equal(rang("Michel Herbillon", "zzz"), 99); // rejet
});

test("correspondance de recherche : accents et chambres", () => {
  const guedj = points.find((p) => p.n === "Jérôme Guedj")!;
  assert.ok(correspond(guedj, norm("jerome")));
  assert.ok(correspond(guedj, norm("Massy")));
  assert.ok(correspond(guedj, norm("91300")));
  assert.ok(correspond(guedj, norm("député")));
  assert.ok(correspond(guedj, norm("essonne"))); // via le nom du département (91)
  assert.equal(correspond(guedj, norm("lorraine")), false);
  assert.ok(correspond(guedj, norm("soc")));
});

test("groupement par élu : permanences multiples sous une entrée", () => {
  const groupes = grouperParElu(points);
  const guedj = groupes.find((g) => g.slug === "PA1567")!;
  assert.equal(guedj.permanences.length, 2);
  assert.equal(groupes.length, points.length - 1); // un seul doublon dans le jeu de test
});

test("villes populaires : les mieux dotées en premier", () => {
  const p = (v: string, s: string): Permanence => ({ c: "assemblee", s, n: "X Y", g: "SOC", a: "1 rue", v, cp: "75000", lat: 1, lon: 1 });
  const villes = villesPopulaires([p("Lyon", "a"), p("Paris", "b"), p("Paris", "c"), p("Paris", "d"), p("Angers", "e")], 2);
  assert.deepEqual(villes, ["Paris", "Angers"]); // Paris (3) puis à égalité, ordre alphabétique
});
