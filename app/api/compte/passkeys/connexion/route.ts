import { NextResponse } from "next/server";
import { authentifier, contexte, effacerDefi, lireDefi, optionsAuthentification, poserDefi } from "@/lib/passkeys";
import { authAdmin } from "@/lib/supabaseAdmin";
import { authFirebase } from "@/lib/firebaseAuthAdmin";
import { FIREBASE_AUTH_API_KEY } from "@/lib/env";

export const dynamic = "force-dynamic";

// Connexion par clé d'accès pour les comptes du site, sans mot de passe :
// la clé désigne le compte. Après vérification, le serveur ouvre une session
// Firebase (porte unique auth.dataparl.fr) : un jeton d'authentification
// custom est émis avec l'uid du compte (uid = uuid Postgres, règle de
// l'import), échangé contre un id token et un refresh token, renvoyés au
// navigateur qui les pose dans le cookie de session .dataparl.fr. GoTrue
// n'intervient plus dans la connexion : elle survivra à son extinction.
export async function POST(req: Request) {
  const ctx = contexte(req);
  if (!ctx) return NextResponse.json({ error: "indisponible sur cette adresse" }, { status: 400 });
  const origine = req.headers.get("origin");
  if (origine !== ctx.origine) return NextResponse.json({ error: "origine refusée" }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { action?: string; reponse?: unknown } | null;
  if (b?.action === "options") {
    const options = await optionsAuthentification(ctx.rpID);
    const res = NextResponse.json({ options }, { headers: { "Cache-Control": "no-store" } });
    poserDefi(res, options.challenge, "", "/api/compte/passkeys/connexion");
    return res;
  }
  const defi = lireDefi(req, "");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const userId = defi && b?.reponse ? await authentifier(ctx, defi, b.reponse as any) : null;
  if (!userId) return NextResponse.json({ error: "clé d'accès refusée" }, { status: 401 });
  const db = authAdmin();
  const { data: compte } = await db.auth.admin.getUserById(userId);
  const u = compte.user as (typeof compte.user & { banned_until?: string }) | null;
  if (!u?.email || !u.email_confirmed_at || u.banned_until) return NextResponse.json({ error: "compte indisponible" }, { status: 403 });

  // Session Firebase : le compte doit exister côté porte unique (uid importé
  // à l'identique) ; un compte encore absent est créé ici avec son uuid, même
  // réconciliation que la route d'échange /api/auth/session.
  try {
    const auth = authFirebase();
    try {
      await auth.getUser(userId);
    } catch {
      await auth.createUser({ uid: userId, email: u.email, emailVerified: true });
    }
    const jetonCustom = await auth.createCustomToken(userId);
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${FIREBASE_AUTH_API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: jetonCustom, returnSecureToken: true }),
    });
    if (!r.ok) throw new Error("échange refusé");
    const j = (await r.json()) as { idToken: string; refreshToken: string; expiresIn: string };
    if (!j.idToken || !j.refreshToken) throw new Error("jetons absents");
    // Rafraîchit « dernière connexion » dans l'admin, comme la route
    // d'échange : une connexion par clé d'accès compte pareil.
    try {
      await db.rpc("maj_derniere_connexion", { p_email: u.email, p_fournisseur: "passkey" });
    } catch {}
    const res = NextResponse.json(
      {
        ok: true,
        session: {
          rt: j.refreshToken,
          it: j.idToken,
          exp: Math.floor(Date.now() / 1000 + Number(j.expiresIn ?? 3600)),
          email: u.email,
          uuid: userId,
          prenom: (u.user_metadata as { prenom?: string } | null)?.prenom,
          nom: (u.user_metadata as { nom?: string } | null)?.nom,
          f: (u as unknown as { app_metadata?: { providers?: string[] } }).app_metadata?.providers ?? ["passkey"],
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
    effacerDefi(res, "/api/compte/passkeys/connexion");
    return res;
  } catch {
    return NextResponse.json({ error: "connexion impossible" }, { status: 500 });
  }
}
