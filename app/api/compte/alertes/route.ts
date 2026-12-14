import { NextResponse } from "next/server";
import { z } from "zod";
import { logConsent } from "@/lib/consent";
import { normalizeEmail } from "@/lib/tokens";
import { utilisateur } from "@/lib/userAuth";
import {
  confirmerNewsletter, majAbonnementAlertes, majPrefs, marquerNewsletterDesinscrit,
} from "@/lib/communicationD1";

// Jusqu'à 100 caractères et « | » : une commission se stocke
// « chambre|sigle », le sigle du référentiel pouvant atteindre 75 signes.
const Texte = z.string().trim().min(1).max(100).regex(/^[\p{L}\p{N} .'’()/&_|-]+$/u);

const Corps = z.object({
  actives: z.boolean(),
  frequences: z.array(z.enum(["quotidienne", "hebdomadaire"])).min(1).max(2),
  chambres: z.array(z.enum(["assemblee", "senat", "europarl"])).min(1).max(3),
  types: z.array(z.enum(["arrivee", "depart", "transfert"])).min(1).max(3),
  groupes: z.array(Texte).max(40).default([]),
  elus: z.array(Texte).max(100).default([]),
  partis: z.array(Texte).max(40).default([]),
  commissions: z.array(Texte).max(40).default([]),
  // Obligatoires pour activer : CGU et consentement à recevoir les emails.
  cgu: z.boolean().optional(),
  consentement: z.boolean().optional(),
});

// L'adresse d'un compte est déjà vérifiée (code email ou fournisseur) :
// l'activation depuis le compte vaut confirmation, sans second email.
// Depuis le tour 14 : alert_subscriptions, communication_preferences et
// newsletter_subscribers vivent dans dataparl-services (D1).
export async function PUT(req: Request) {
  const user = await utilisateur(req);
  if (!user) return NextResponse.json({ error: "connexion requise" }, { status: 401 });
  const parsed = Corps.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "choisis au moins une chambre et un type de mouvement" }, { status: 400 });
  const { actives, frequences, chambres, types, groupes, elus, partis, commissions, cgu, consentement } = parsed.data;
  if (actives && !(cgu && consentement)) {
    return NextResponse.json({ error: "accepte les conditions d'utilisation et coche la case de consentement" }, { status: 400 });
  }
  const email = normalizeEmail(user.email!);
  try {
    await majAbonnementAlertes(email, user.id, { frequences, chambres, types, groupes, elus, partis, commissions, active: actives });
    await majPrefs(email, { alertes_enabled: actives });
    if (actives) {
      await confirmerNewsletter(email, user.id);
      await logConsent(email, "confirm", "alertes");
    } else {
      await marquerNewsletterDesinscrit(email);
      await logConsent(email, "unsubscribe", "alertes");
    }
  } catch {
    return NextResponse.json({ error: "enregistrement impossible, réessaie" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
