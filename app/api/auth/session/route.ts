import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { fournisseurCanonique, utilisateur } from "@/lib/userAuth";
import { compteD1ParEmail, creerCompteD1, majConnexionD1, majIdentiteD1 } from "@/lib/comptesD1";

// Échange un id token Firebase vérifié contre l'identifiant du compte (table
// comptes, base D1 dataparl-accounts). Le jeton est vérifié par lib/userAuth
// (SDK admin, aud = dataparl-auth), puis le compte est retrouvé par e-mail :
// les uuids historiques (auth.users) sont importés à l'identique dans D1 par
// le workflow « Import comptes vers D1 accounts » (les clés étrangères des
// tables métier restent raccordées) ; un nouvel arrivant reçoit un uuid frais
// à sa première connexion. Le prénom/nom saisis à la création sont enregistrés
// ici pour que /api/compte/consentement (mail de bienvenue, copie Slack) les
// voie. Chaque connexion rafraîchit derniere_connexion + le fournisseur dans
// D1 : la colonne « Dernière connexion » de la liste admin restera exacte.
// La porte unique auth.dataparl.fr (Firebase Hosting) appelle cette route en
// cross-origin : CORS limité à cette origine uniquement, préflight OPTIONS.

const PORTE_AUTH = "https://auth.dataparl.fr";
function corsAuth(req: Request): Record<string, string> {
  return req.headers.get("origin") === PORTE_AUTH
    ? {
        "Access-Control-Allow-Origin": PORTE_AUTH,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      }
    : {};
}

const Corps = z.object({
  idToken: z.string().min(20).max(4000),
  prenom: z.string().trim().max(60).optional(),
  nom: z.string().trim().max(60).optional(),
});

export async function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: corsAuth(req) });
}

export async function POST(req: Request) {
  const cors = corsAuth(req);
  const corps = Corps.safeParse(await req.json().catch(() => null));
  if (!corps.success) return NextResponse.json({ error: "requête invalide" }, { status: 400, headers: cors });
  let user = null;
  try {
    user = await utilisateur(req);
  } catch (e) {
    // Diagnostic explicite : une config serveur absente (clé de service
    // Firebase, liaison D1) doit se lire depuis le navigateur, un 500 muet
    // est impossible à déboguer en prod. Le message ne contient jamais de
    // secret, seulement le nom de la variable fautive.
    const detail = (e as { message?: string })?.message ?? "erreur inconnue";
    return NextResponse.json({ error: "configuration serveur", detail: detail.split("\n")[0].slice(0, 200) }, { status: 500, headers: cors });
  }
  if (!user) return NextResponse.json({ error: "jeton invalide" }, { status: 401, headers: cors });

  // Compte D1 : retrouvé par e-mail, créé s'il manque (utilisateur() a pu le
  // créer entre-temps, la relecture tranche). L'identité manquante est
  // complétée avec le prénom/nom saisis à la porte.
  let compte = null;
  try {
    compte = await compteD1ParEmail(user.email!);
    if (!compte) {
      compte = await creerCompteD1(user.email!, corps.data.prenom ?? "", corps.data.nom ?? "");
    } else if ((compte.prenom === "" && corps.data.prenom) || (compte.nom === "" && corps.data.nom)) {
      const p = compte.prenom || corps.data.prenom || "";
      const n = compte.nom || corps.data.nom || "";
      await majIdentiteD1(compte.id, p, n);
      compte = { ...compte, prenom: p, nom: n };
    }
  } catch (e) {
    const detail = (e as { message?: string })?.message ?? "erreur inconnue";
    return NextResponse.json({ error: "comptes indisponibles", detail: detail.split("\n")[0].slice(0, 200) }, { status: 500, headers: cors });
  }
  if (!compte) return NextResponse.json({ error: "création impossible" }, { status: 502, headers: cors });

  // Rafraîchit « dernière connexion » + fournisseur. On attend l'écriture,
  // mais un échec n'est pas bloquant (la colonne repartira au prochain
  // passage).
  try {
    await majConnexionD1(compte.id, fournisseurCanonique(user));
  } catch {
    // best effort
  }

  return NextResponse.json({ ok: true, id: compte.id }, { headers: cors });
}
