import { NextResponse } from "next/server";
import { audit, poserCookieOtp } from "@/lib/adminAuth";
import { authentifier, contexte, effacerDefi, lireDefi, optionsAuthentification, poserDefi } from "@/lib/passkeys";
import { compteD1ParId, staffD1ParUserId } from "@/lib/adminD1";
import { authFirebase } from "@/lib/firebaseAuthAdmin";
import { FIREBASE_AUTH_API_KEY } from "@/lib/env";

export const dynamic = "force-dynamic";

// Connexion de l'équipe par clé d'accès, sans mot de passe : la clé désigne
// le compte. Après vérification (tables D1 de l'espace équipe), le serveur
// ouvre une session Firebase (porte unique auth.dataparl.fr) : un jeton
// d'authentification custom est émis avec l'uid du compte (uid = uuid
// d'origine, règle de l'import), échangé contre un id token et un refresh
// token, renvoyés au navigateur qui les pose dans le cookie de session
// .dataparl.fr ; l'accès renforcé est ouvert en même temps (la clé vaut
// second facteur). Aucun appel GoTrue : la connexion survit à la
// suppression du projet Supabase auth (même échange que la connexion par
// clé d'accès des comptes du site).

export async function POST(req: Request) {
  const ctx = contexte(req);
  if (!ctx) return NextResponse.json({ error: "indisponible sur cette adresse" }, { status: 400 });
  // Requête intersites refusée (pas de session pour s'en protéger ici).
  const origine = req.headers.get("origin");
  if (origine !== ctx.origine) return NextResponse.json({ error: "origine refusée" }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { action?: string; reponse?: unknown } | null;
  if (b?.action === "options") {
    const options = await optionsAuthentification(ctx.rpID);
    const res = NextResponse.json({ options }, { headers: { "Cache-Control": "no-store" } });
    poserDefi(res, options.challenge, "");
    return res;
  }
  const defi = lireDefi(req, "");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const userId = defi && b?.reponse ? await authentifier(ctx, defi, b.reponse as any) : null;
  if (!userId) return NextResponse.json({ error: "clé d'accès refusée" }, { status: 401 });
  const s = await staffD1ParUserId(userId).catch(() => null);
  if (!s?.actif) return NextResponse.json({ error: "compte suspendu ou hors de l'équipe" }, { status: 403 });
  const compte = await compteD1ParId(userId).catch(() => null);
  if (!compte?.email) return NextResponse.json({ error: "connexion impossible" }, { status: 500 });

  // Session Firebase : le compte doit exister côté porte unique (uid importé
  // à l'identique) ; un compte encore absent est créé ici avec son uuid.
  try {
    const auth = authFirebase();
    try {
      await auth.getUser(userId);
    } catch {
      await auth.createUser({ uid: userId, email: compte.email, emailVerified: true });
    }
    const jetonCustom = await auth.createCustomToken(userId);
    const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=" + FIREBASE_AUTH_API_KEY, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: jetonCustom, returnSecureToken: true }),
    });
    if (!r.ok) throw new Error("échange refusé");
    const j = (await r.json()) as { idToken: string; refreshToken: string; expiresIn: string };
    if (!j.idToken || !j.refreshToken) throw new Error("jetons absents");
    await audit(
      { userId, github: s.nom, role: "admin", email: s.email, doitChangerMdp: false, modules: [] },
      "passkey.connexion"
    );
    const res = NextResponse.json(
      {
        ok: true,
        session: {
          rt: j.refreshToken,
          it: j.idToken,
          exp: Math.floor(Date.now() / 1000 + Number(j.expiresIn ?? 3600)),
          email: compte.email,
          uuid: userId,
          prenom: compte.prenom,
          nom: compte.nom,
          f: ["passkey"],
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
    poserCookieOtp(res, req, userId);
    effacerDefi(res);
    return res;
  } catch {
    return NextResponse.json({ error: "connexion impossible" }, { status: 500 });
  }
}
