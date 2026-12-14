import { NextResponse } from "next/server";
import { z } from "zod";
import { utilisateur } from "@/lib/userAuth";
import { verifierHumain } from "@/lib/turnstile";
import { contactParId } from "@/lib/coordonnees";
import { autorisationRecente, depasseQuota, journaliser, valeurProtegee } from "@/lib/coordonneesProtegees";

// Révélation contrôlée d'une coordonnée de parlementaire (refonte de la fiche
// du 14/12/2026). Parcours exigé : compte connecté (en-tête Authorization,
// vérifié par lib/userAuth, e-mail vérifié requis) + Cloudflare Turnstile
// (validation serveur, lib/turnstile.ts) + quotas (lib/coordonneesProtegees).
//
// Différence assumée avec les formulaires : Turnstile en ÉCHEC FERMÉ. Les
// formulaires publics laissent passer sans secret pour rester sans friction ;
// ici, sans TURNSTILE_SECRET_KEY la route refuse (503) : une coordonnée
// protégée ne doit jamais être révélée parce qu'une configuration manque.
//
// Réponses :
// - e-mail (visibilite protege) : { valeur, source } après les contrôles,
//   jamais dans le HTML de la fiche ni l'hydratation ;
// - téléphone (visibilite redirection) : { url } = page qui publie le numéro.
//   Le numéro lui-même n'est pas stocké et n'est jamais renvoyé.
//
// CSRF : l'authentification passe par l'en-tête Authorization, pas par un
// cookie de session (même règle que les autres routes /api/*).

const Corps = z.object({
  contact: z.string().min(3).max(80),
  jeton: z.string().max(4000).optional(),
});

export async function POST(req: Request) {
  const corps = Corps.safeParse(await req.json().catch(() => null));
  if (!corps.success) return NextResponse.json({ error: "requête invalide" }, { status: 400 });

  let user = null;
  try {
    user = await utilisateur(req);
  } catch {
    return NextResponse.json({ error: "connexion requise" }, { status: 401 });
  }
  if (!user?.id) return NextResponse.json({ error: "connexion requise" }, { status: 401 });

  const c = await contactParId(corps.data.contact).catch(() => null);
  if (!c || c.actif !== 1) return NextResponse.json({ error: "coordonnée inconnue" }, { status: 404 });

  // Seules les coordonnées confirmées sont publiées (doctrine annuaire) : une
  // coordonnée passée a_verifier ou obsolete est retirée immédiatement.
  if (c.statut !== "confirme") return NextResponse.json({ error: "coordonnée indisponible" }, { status: 410 });
  if (c.visibilite === "public") {
    return NextResponse.json({ error: "coordonnée publique, pas de révélation nécessaire" }, { status: 400 });
  }

  // Autorisation temporaire : dans les 5 minutes qui suivent une vérification
  // réussie pour CETTE coordonnée, pas de nouveau jeton Turnstile exigé.
  const dejaAutorise = await autorisationRecente(user.id, c.id).catch(() => false);
  if (!dejaAutorise) {
    if (!(process.env.TURNSTILE_SECRET_KEY || "").trim()) {
      return NextResponse.json({ error: "vérification indisponible" }, { status: 503 });
    }
    if (!corps.data.jeton) return NextResponse.json({ error: "vérification requise" }, { status: 401 });
    if (!(await verifierHumain(corps.data.jeton))) {
      return NextResponse.json({ error: "vérification non validée" }, { status: 403 });
    }
  }

  if (await depasseQuota(user.id).catch(() => true)) {
    return NextResponse.json({ error: "quota de consultations atteint" }, { status: 429 });
  }
  await journaliser(user.id, c.id).catch(() => null);

  if (c.visibilite === "protege") {
    const valeur = await valeurProtegee(c.id).catch(() => null);
    if (!valeur) return NextResponse.json({ error: "coordonnée indisponible" }, { status: 404 });
    return NextResponse.json({ valeur, source: c.source_url, source_nom: c.source_nom });
  }
  // Redirection : le numéro n'est jamais envoyé au navigateur.
  if (!c.source_url) return NextResponse.json({ error: "coordonnée indisponible" }, { status: 404 });
  return NextResponse.json({ url: c.source_url, source_nom: c.source_nom });
}
