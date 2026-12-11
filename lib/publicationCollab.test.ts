import test from "node:test";
import assert from "node:assert/strict";

import {
  NOM_ANONYMISE,
  anonymiserLignes,
  estRetire,
  idDepuisCle,
  prochainSlugAnonyme,
  sansNominales,
} from "./publicationCollab.ts";
import type { CollaborateurPublie } from "./publicationCollab.ts";

// Jeu d'essai synthétique : aucune donnée réelle, aucun nom de personne.
// Les identifiants suivent la convention du référentiel (md5 de la clé).
const CLE = "exemple jean";
const CLE2 = "exemple marie";
const PUBLIE: CollaborateurPublie = {
  collab_id: idDepuisCle(CLE),
  collab_cle: CLE,
  slug: "exemple_jean" + idDepuisCle(CLE),
  prenom: "Jean",
  nom: "Exemple",
  civilite: "M.",
  genre: "H",
  photo_url: "https://media.dataparl.fr/cldb/" + idDepuisCle(CLE) + ".jpg",
  parlementaire_slug: "PA000000",
  personne_id: "PP1",
  publication_status: "published" as const,
  anonymous_slug: null,
};

const RETIRE: CollaborateurPublie = {
  ...PUBLIE,
  collab_id: idDepuisCle(CLE2),
  collab_cle: CLE2,
  slug: "exemple_marie" + idDepuisCle(CLE2),
  prenom: "Marie",
  nom: "Exemple",
  publication_status: "withdrawn" as const,
  anonymous_slug: "anonyme_00001",
};

test("estRetire", () => {
  assert.equal(estRetire(PUBLIE), false);
  assert.equal(estRetire(RETIRE), true);
  assert.equal(estRetire({}), false);
  assert.equal(estRetire({ publication_status: null }), false);
});

test("sansNominales laisse intact un collaborateur publié", () => {
  assert.deepEqual(sansNominales(PUBLIE), PUBLIE);
});

test("sansNominales retire l'identité d'un collaborateur retiré", () => {
  const c = sansNominales(RETIRE);
  assert.equal(c.anonyme, true);
  assert.equal(c.slug, "anonyme_00001");
  assert.equal(c.prenom, "");
  assert.equal(c.nom, "");
  assert.equal(c.civilite, "");
  assert.equal(c.genre, "X");
  assert.equal(c.photo_url, null);
  assert.equal(c.parlementaire_slug, "");
  assert.equal(c.personne_id, "");
  // Les données d'origine ne sont pas écrasées : la ligne reçue en
  // entrée reste intacte.
  assert.equal(RETIRE.prenom, "Marie");
  assert.equal(RETIRE.slug, "exemple_marie" + idDepuisCle(CLE2));
});

test("sansNominales retombe sur le slug d'origine sans slug anonymisé", () => {
  const c = sansNominales({ ...RETIRE, anonymous_slug: null });
  assert.equal(c.anonyme, true);
  assert.equal(c.slug, "exemple_marie" + idDepuisCle(CLE2));
});

test("idDepuisCle suit la convention du référentiel", () => {
  assert.equal(idDepuisCle(CLE), PUBLIE.collab_id);
  assert.equal(idDepuisCle(CLE2), RETIRE.collab_id);
  assert.match(idDepuisCle("cle inconnue"), /^[0-9a-f]{8}$/);
});

test("anonymiserLignes remplace l'identité et coupe le lien, sans toucher au reste", () => {
  const retires = new Map([[RETIRE.collab_id, {}]]);
  const lignes = [
    { collab_cle: RETIRE.collab_cle, collab_nom: "Exemple", collab_prenom: "Marie", collab_civilite: "Mme", fonction: "Assistante" },
    { collab_cle: PUBLIE.collab_cle, collab_nom: "Exemple", collab_prenom: "Jean", collab_civilite: "M.", fonction: "Collaborateur" },
  ];
  const res = anonymiserLignes(lignes, retires);
  assert.equal(res[0].collab_cle, "");
  assert.equal(res[0].collab_nom, "");
  assert.equal(res[0].collab_prenom, NOM_ANONYMISE);
  assert.equal(res[0].collab_civilite, "");
  assert.equal(res[0].fonction, "Assistante"); // la ligne reste, statistiques intactes
  assert.deepEqual(res[1], lignes[1]);
  // Sans retiré en base, la fonction est un simple passage (identité).
  assert.equal(anonymiserLignes(lignes, new Map())[0], lignes[0]);
});

test("prochainSlugAnonyme attribue le numéro suivant, sans rapport avec le nom", () => {
  assert.equal(prochainSlugAnonyme([]), "anonyme_00001");
  assert.equal(prochainSlugAnonyme(["anonyme_00001", null, "autre_chose"]), "anonyme_00002");
  assert.equal(prochainSlugAnonyme(["anonyme_00041", "anonyme_00007"]), "anonyme_00042");
});
