import { test } from "node:test";
import assert from "node:assert/strict";
import { libelleAffectation, reseauEquipe, reseauPersonne } from "./mapping.ts";

test("un nœud par employeur, pas par période : le parcours historique ne duplique rien", () => {
  const r = reseauPersonne({ id: "c", label: "X" }, [
    { chambre: "senat", debut: "2021-01-01", fin: "", en_cours: true, groupe: "UC", elu: { nom: "A B", slug: "a-b" } },
    { chambre: "senat", debut: "2019-01-01", fin: "2020-12-31", en_cours: false, groupe: "UC", elu: { nom: "A B", slug: "a-b" } },
    { chambre: "assemblee", debut: "2020-01-01", fin: "", en_cours: true, groupe: "RE", elu: { nom: "C D", slug: "c-d" } },
  ]);
  assert.equal(r.noeuds.length, 3); // centre + 2 employeurs
  assert.equal(r.noeuds.filter((n) => n.type === "elu").length, 2);
  assert.equal(r.aretes.length, 3); // une arête par affectation
  assert.equal(r.noeuds[0].poids, 3);
});

test("périodes en plusieurs exemplaires (imports successifs) : pas d'arête en double", () => {
  const p = { chambre: "senat", debut: "2021-01-01", fin: "", en_cours: true, groupe: "UC", elu: { nom: "A B", slug: "a-b" } };
  const r = reseauPersonne({ id: "c", label: "X" }, [p, { ...p }]);
  assert.equal(r.noeuds.length, 2);
  assert.equal(r.aretes.length, 1);
});

test("le même élu dans deux chambres : deux nœuds distincts", () => {
  const r = reseauPersonne({ id: "c", label: "X" }, [
    { chambre: "senat", debut: "2021-01-01", fin: "", en_cours: true, groupe: "UC", elu: { nom: "A B", slug: "a-b" } },
    { chambre: "assemblee", debut: "2021-01-01", fin: "", en_cours: true, groupe: "RE", elu: { nom: "A B", slug: "a-b" } },
  ]);
  assert.equal(r.noeuds.filter((n) => n.type === "elu").length, 2);
});

test("assistant de groupement sans élu individuel : libellé collectif, pas de lien", () => {
  const r = reseauPersonne({ id: "c", label: "X" }, [
    { chambre: "europarl", debut: "2024-01-01", fin: "", en_cours: true, fonction: "Collaboratrice (groupement)", elu: null, elu_nom: null },
  ]);
  const e = r.noeuds.find((n) => n.type === "elu");
  assert.equal(e?.label, "groupe politique (groupement)");
  assert.equal(e?.href, undefined);
  assert.equal(r.aretes[0].label, "Collaboratrice (groupement), depuis 2024");
});
test("lien vers la fiche de l'élu construit depuis le slug", () => {
  const r = reseauPersonne({ id: "c", label: "X" }, [
    { chambre: "senat", debut: "2021-01-01", fin: "", en_cours: true, elu: { nom: "A B", slug: "a-b" } },
  ]);
  assert.equal(r.noeuds.find((n) => n.type === "elu")?.href, "/parlementaires/a-b");
});

test("libellés de période : en cours, terminée, avec fonction", () => {
  assert.equal(libelleAffectation({ chambre: "senat", debut: "2021-06-01", fin: "", en_cours: true }), "depuis 2021");
  assert.equal(libelleAffectation({ chambre: "senat", debut: "2019-06-01", fin: "2020-12-31", en_cours: false }), "2019 à 2020");
  assert.equal(
    libelleAffectation({ chambre: "senat", debut: "2019-06-01", fin: "2020-12-31", en_cours: false, fonction: "Chef de cabinet" }),
    "Chef de cabinet, 2019 à 2020",
  );
});

test("équipe d'un élu : un nœud par collaborateur, couleur = chambre, lien fiche collab", () => {
  const r = reseauEquipe({ id: "e", label: "A B" }, [
    { chambre: "senat", debut: "2021-01-01", fin: "", en_cours: true, fonction: "Chef de cabinet", collab: { nom: "M F", slug: "m-f" } },
    { chambre: "senat", debut: "2019-01-01", fin: "2020-12-31", en_cours: false, fonction: "Assistant", collab: { nom: "M F", slug: "m-f" } },
    { chambre: "assemblee", debut: "2020-01-01", fin: "", en_cours: true, collab: { nom: "P G", slug: "p-g" } },
    { chambre: "senat", debut: "2021-01-01", fin: "", en_cours: true, collab: { nom: "Sans fiche", slug: null } },
  ]);
  assert.equal(r.noeuds.filter((n) => n.type === "elu").length, 3);
  assert.equal(r.aretes.length, 4);
  assert.equal(r.noeuds.find((n) => n.label === "M F")?.groupe, "senat");
  assert.equal(r.noeuds.find((n) => n.label === "M F")?.href, "/collab/m-f");
  assert.equal(r.noeuds.find((n) => n.label === "Sans fiche")?.href, undefined);
  assert.equal(r.noeuds[0].poids, 4);
});

test("équipe d'un élu : affectations dupliquées sans nouvelle arête", () => {
  const l = { chambre: "senat", debut: "2021-01-01", fin: "", en_cours: true, collab: { nom: "M F", slug: "m-f" } };
  const r = reseauEquipe({ id: "e", label: "A B" }, [l, { ...l }]);
  assert.equal(r.aretes.length, 1);
  assert.equal(r.noeuds.length, 2);
});
