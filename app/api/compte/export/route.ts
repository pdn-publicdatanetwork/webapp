import { NextResponse } from "next/server";
import { normalizeEmail } from "@/lib/tokens";
import { fournisseurs, utilisateur } from "@/lib/userAuth";
import { baseServices } from "@/lib/communicationD1";
import {
  abonnementNewsletter, abonnementsAlertesParEmail, historiqueConsentements, prefsParEmail,
} from "@/lib/communicationD1";

export const dynamic = "force-dynamic";

// Droit à la portabilité : toutes les données liées au compte, en JSON.
// Depuis le tour 14, les six lectures passent par D1 (services) : le REST
// Supabase auth est en 402 depuis le 11/12 et l'export revenait vide.
export async function GET(req: Request) {
  const user = await utilisateur(req);
  if (!user) return NextResponse.json({ error: "non connecté" }, { status: 401 });
  const email = normalizeEmail(user.email!);
  const svc = await baseServices();
  const [abonnement, preferences, alertes, consentements, cles, mails] = await Promise.all([
    abonnementNewsletter(email),
    prefsParEmail(email),
    abonnementsAlertesParEmail(email),
    historiqueConsentements(email),
    svc
      .prepare("SELECT nom, prefixe, quota_jour, created_at, last_used_at, revoked_at FROM api_keys WHERE user_id = ?")
      .bind(user.id)
      .all(),
    svc
      .prepare("SELECT subject, date, direction FROM emails WHERE to_addr = ? ORDER BY date")
      .bind(email)
      .all(),
  ]);
  const data = {
    genere_le: new Date().toISOString(),
    compte: { email, cree_le: user.created_at, derniere_connexion: user.last_sign_in_at, fournisseurs: fournisseurs(user) },
    abonnement_alertes: abonnement ? [abonnement] : [],
    preferences: preferences ?? [],
    filtres_alertes: alertes.map((a) => ({
      frequence: a.frequence, chambres: a.chambres, active: a.active, created_at: a.created_at, updated_at: a.updated_at,
    })),
    historique_consentements: consentements,
    cles_api: cles.results ?? [],
    emails_recus: mails.results ?? [],
  };
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="dataparl-mes-donnees.json"`,
      "Cache-Control": "no-store",
    },
  });
}
