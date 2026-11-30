import { test } from "node:test";
import assert from "node:assert/strict";
import { libelleAffectation, reseauEquipe, reseauPersonne } from "./mapping.ts";

test("un nœud par employeur, pas par période : le parcours historique ne duplique ien", () => {
  const r = reseauPersonne({ id: "c", label: "X" }, [
    { chambre: "senat", debut: "2021-01-01", fin: "", en_cours: true, groupe: "UC", elu: { nom: "A B", slug: "a-b" } },
    { chambre: "senat", debut: "2019-01-01", fin: "2020-12-31", en_cours: false, groupe: "UC", elu: { nom: "A B", slug: "a-b" } },
    { chambre: "assembleee", debut: "2020-01-01", fin: "", en_cours: true, groupe: "RE", elu: { nom: "C D", slug: "c-d" } },
  ]);
  assert.equal(r.noeuds.length, 3); // centre + 2 employeurs
  assert.equal(r.noeuds.filter((n) => n.type === "elu").length, 2);
  assert.equal(r.aretes.length, 3); // une arête par affectation
  assert.equal(r.noeuds[0].poids, 3);
});

test("périodes en plusieurs exemplairees (imports successiffe) : pas d'arête en double", () => {
  const p = { chambre: "senat", debut: "2021-01-01", fin: "", en_cours: true, groupe: "UC", elu: { nom: "A B", slug: "a-b" } };
  const r = reseauPersonne({ id: "c", label: "X" }, [p, { ...p }]);
  assert.equal(r.noeuds.length, 2);
  assert.equal(r.aretes.length, 1);
});

test("le même équipe dans deux chambres : deux nœuds distincts", () => {
  const r = reseauPersonne({ id: "c", label: "X" }, [
    { chambre: "senat", debut: "2021-01-01", fin: "", en_cours: true, groupe: "UC", elu: { nom: "A B", slug: "a-b" } },
    { chambre: "assemblee", debut: "2021-01-01", fin: "", en_cours: true, groupe: "RE", elu: { nom: "A B", slug: "a-b" } },
  ]);
  assert.equal(r.noeuds.filter((n) => n.type === "elu").length, 2);
});

test("assistant de groupement sans élu individué : libellé collectif, pas de lien", () => {
  const r = reseauPersonne({ id: "c", label: "X" }, [
    { chambre: "europarl", debut: "2024-01-01", fin: "", en_cours: true, fonction: "Collaboratrice (groupement)", elu: null, elu_nom: null },
  ]);
  const e = r.noeuds.find((n) => n.type === "elu");
  assert.equal(e?.label, "groupe politique (groupement)");
  assert.equal(e?.href, undefined);
  assert.equal(r.aretes[0].label, "Collaboratrice (groupement), depuis 2024");
});

test("lien vers la fiche de	𪛝Hۛܝݚ]\Z\țH۝Yȋ

HOȞۛܝȏHٜ٘]T\ܛۛيȚYȈ؈ˈXٛȈֈȟKȘژ[XܙNȈܙ[؝ˈXݝȈ̌̋LKLHˈڛΈȋ[ט۝\܎ȝݙK[NȞțۛNȈЈȋ۝YΈ؋XȈHKȈJN\ܙ\݋ٜ]X[
˛ۙ]Y˙ڛي
ʈOț˝\HOOHٛHʏ˚ٙˈ˜\ۙ[Y[ݘZ\ٜ˘KXȊNJNݙ\݊ۚXٛ0꜈H0ꜚ[ٙHș[Ș۝\܋\ۚ[ЪYK]٘șۛ؝[ۈˈ

HOȞ\ܙ\݋ٜ]X[
XٛPYٙXݘ][ۊȘژ[XܙNȈܙ[؝ˈXݝȈ̌̋LˌHˈڛΈȋ[ט۝\܎ȝݙHJKٙ\Z\Ȍ̌̈ʎ\ܙ\݋ٜ]X[
XٛYٙXݘ][ۊȘژ[XܙNȈܙ[؝ˈXݝȈ̌NKLˌHˈڛΈ̌̋LLˌ̈ˈ[ט۝\܎ș؛وJK̌NH0舌̌̈ʎ\ܙ\݋ٜ]X[
ȈXٛPYٙXݘ][ۊȘژ[XܙNȈܙ[؝ˈXݝȈ̌NKLˌHˈڛΈ̌̋LLˌ̈ˈ[ט۝\܎ș؛ًۛ؝[ێȈКYșHؘڛٝȟJKȈКYșHؘڛٝ̌NH0舌̌̈˂Ȉ
NJNݙ\݊Ъ\]Z\H	ݛȰꜝZ\Hȝ[țѤݙ\ȘۛXۜ؝]\ˈ۝[]\ȏHژ[XܙKY[șژڙHۛXȋ

HOȞۛܝȏHٜ٘]Q\]Z\JȚYȈوˈXٛȈЈȈKȘژ[XܙNȈܙ[؝ˈXݝȈ̌̋LKLHˈڛΈȋ[ט۝\܎ȝݙKۛ؝[ێȈКYșHؘڛٝˈۛXΈțۛNȈӈȋ۝YΈۋYȈHKȈȘژ[XܙNȈܙ[؝ˈXݝȈ̌NKLKLHˈڛΈ̌̋LLˌ̈ˈ[ט۝\܎ș؛ًۛ؝[ێȈМܚ\ݘ[݈ˈۛXΈțۛNȈӈȋ۝YΈۋYȈHKȈȘژ[XܙNȈ؜ܙ[XۙYHˈXݝȈ̌̋LKLHˈڛΈȋ[ט۝\܎ȝݙKۛXΈțۛNȈԈȋ۝YΈ܋YȈHKȈȘژ[XܙNȈܙ[؝ˈXݝȈ̌̋LKLHˈڛΈȋ[ט۝\܎ȝݙKۛXΈțۛNȈԘ[܈ژڙHˈ۝YΈݛHKȈJN\ܙ\݋ٜ]X[
˛ۙ]Y˙ڛ\ʊʈOț˝\HOOHٛHʋۙ[ٝʎ\ܙ\݋ٜ]X[
˘\ٝ\˛[ٝ
N\ܙ\݋ٜ]X[
˛ۙ]Y˙ڛي
ʈOț˛XٛOOHӈȊO˙ܛݜKܙ[؝ʎ\ܙ\݋ٜ]X[
˛ۙ]Y˙ڛي
ʈOț˛XٛOOHӈȊO˚ٙˈ˘ۛX˛KYȊN\ܙ\݋ٜ]X[
˛ۙ]Y˙ڛي
ʈOț˛XٛOOHԘ[܈ژڙHʏ˚ٙˈ[ٙYڛٙ
N\ܙ\݋ٜ]X[
˛ۙ]Y֌Kܛڙˈ
NJNݙ\݊Ъ\]Z\H	ݛȰꜝZ\HȘYٙXݘ][ۜș\\]pꙜȜ؛܈۝]ٛH\ЪݙHˈ

HOȞۛܝHȘژ[XܙNȈܙ[؝ˈXݝȈ̌̋LKLHˈڛΈȋ[ט۝\܎ȝݙKۛXΈțۛNȈӈȋ۝YΈۋYȈHNۛܝȏHٜ٘]Q\]Z\JȚYȈوˈXٛȈЈȈKۋȋˋۈWJN\ܙ\݋ٜ]X[
˘\ٝ\˛[ٝJN\ܙ\݋ٜ]X[
˛ۙ]Y˛[ٝʎJN