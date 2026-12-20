import { test } from "node:test";
import assert from "node:assert/strict";
import { pageAvecPublicite, publiciteAutorisee } from "./publicite.ts";

test("seuls les emplacements éditoriaux existants sont autorisés", () => {
  for (const p of ["/collab/nom123", "/parlementaires/PA123", "/groupe", "/vigiparl", "/mixiparl/an", "/vigiparl/PA123", "/mixiparl/PA123", "/senatoriales2026"]) {
    assert.equal(pageAvecPublicite("www.dataparl.fr", p), true, p);
  }
  for (const p of ["/", "/collab", "/collab/an", "/collab/parti", "/parlementaires/map", "/parlementaires/PA123/bio", "/mon-compte", "/vigiparl/methode", "/groupes-autres", "/search", "/admin", "/connexion"]) {
    assert.equal(pageAvecPublicite("www.dataparl.fr", p), false, p);
  }
  for (const h of ["admin.dataparl.fr", "my.dataparl.fr", "jobs.dataparl.fr", "webmail.dataparl.fr", "auth.dataparl.fr"]) {
    assert.equal(pageAvecPublicite(h, "/vigiparl"), false, h);
  }
});
test("la publicité requiert un accord réel, un emplacement autorisé et le réglage actif", () => {
  assert.equal(publiciteAutorisee(true, true, true), true);
  assert.equal(publiciteAutorisee(true, undefined, true), false);
  assert.equal(publiciteAutorisee(true, false, true), false);
  assert.equal(publiciteAutorisee(false, true, true), false);
  assert.equal(publiciteAutorisee(true, true, false), false);
});
