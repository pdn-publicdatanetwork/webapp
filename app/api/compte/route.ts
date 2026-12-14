import { NextResponse } from "next/server";
import { logConsent } from "@/lib/consent";
import { normalizeEmail } from "@/lib/tokens";
import { fournisseurs, utilisateur } from "@/lib/userAuth";
import { retirerFicheCollab } from "@/lib/profilDeclare";
import { baseEquipe } from "@/lib/adminD1";
import {
  abonnementAlertes, baseServices, prefsParEmail, supprimerCommunicationCompte,
} from "@/lib/communicationD1";

export const dynamic = "force-dynamic";

// GET : profil, méthodes de connexion et réglage des alertes. Le prénom et
// le nom viennent du compte (table comptes de dataparl-accounts, importés
// dans user_metadata par la réconciliation Firebase). `equipe` : membre
// actif de l'équipe (rubriques en préparation réservées). Depuis le tour 14,
// les lectures passent par D1 : le REST Supabase auth est en 402 depuis le
// 11/12 et ce GET dégradait silencieusement (alertes et prefs vides).
export async function GET(req: Request) {
  const user = await utilisateur(req);
  if (!user) return NextResponse.json({ error: "non connecté" }, { status: 401 });
  const email = normalizeEmail(user.email!);
  const [prefs, sub, staff] = await Promise.all([
    prefsParEmail(email),
    abonnementAlertes(email, user.id),
    (async () => {
      const d1 = await baseEquipe();
      const r = await d1
        .prepare("SELECT role, actif FROM staff WHERE user_id = ? LIMIT 1")
        .bind(user.id)
        .all<{ role: string; actif: number }>();
      return (r.results ?? [])[0] ?? null;
    })(),
  ]);
  const meta = (user.user_metadata ?? {}) as { prenom?: string; nom?: string };
  return NextResponse.json({
    email,
    cree_le: user.created_at,
    fournisseurs: fournisseurs(user),
    prenom: meta.prenom ?? sub?.prenom ?? "",
    nom: meta.nom ?? sub?.nom ?? "",
    suivi_optout: prefs?.tracking_optout === true,
    equipe: !!staff && staff.actif === 1,
    alertes: {
      actives: !!prefs?.alertes_enabled && !!sub?.active,
      frequences: sub && (sub.frequences ?? []).length ? sub.frequences : [sub?.frequence ?? "quotidienne"],
      chambres: sub?.chambres ?? ["assemblee", "senat"],
      types: sub?.types ?? ["arrivee", "depart", "transfert"],
      groupes: sub?.groupes ?? [],
      elus: sub?.elus ?? [],
      partis: sub?.partis ?? [],
      commissions: sub?.commissions ?? [],
      prenom: sub?.prenom ?? "",
      nom: sub?.nom ?? "",
    },
  });
}

// DELETE : suppression du compte et des données liées à l'adresse.
// L'historique des consentements est conservé (preuve, 3 ans), comme annoncé
// dans la politique de données personnelles. L'ancienne cascade GoTrue
// (auth.admin.deleteUser) est remplacée par les suppressions explicites :
// comptes, passkeys et journal des connexions (accounts) ; communications,
// clés API et traces (services). Le retrait de fiche collaborateur (photo,
// rubrique Profil CV) reste best effort tant que profilDeclare n'est pas
// porté : un échec ne bloque pas la suppression du compte.
export async function DELETE(req: Request) {
  const user = await utilisateur(req);
  if (!user) return NextResponse.json({ error: "non connecté" }, { status: 401 });
  const email = normalizeEmail(user.email!);
  const svc = await baseServices();

  // Fiches collaborateur associées : la photo part du bucket et la rubrique
  // Profil CV est retirée (promesse affichée dans Ma fiche), puis les
  // déclarations et associations de ce compte sont effacées.
  const fiches = await svc
    .prepare("SELECT collab_id FROM associations_fiches WHERE user_id = ? AND statut = 'verifie'")
    .bind(user.id)
    .all<{ collab_id: string }>();
  for (const f of fiches.results ?? []) await retirerFicheCollab(user.id, f.collab_id).catch(() => {});
  await svc.prepare("DELETE FROM collab_declarations WHERE user_id = ?").bind(user.id).all();
  await svc.prepare("DELETE FROM associations_fiches WHERE user_id = ?").bind(user.id).all();

  // Communications, jetons, newsletter et activité du compte.
  await supprimerCommunicationCompte(email, user.id);

  // Clés API du compte et leur usage quotidien, puis traces de navigation.
  const cles = await svc.prepare("SELECT id FROM api_keys WHERE user_id = ?").bind(user.id).all<{ id: string }>();
  for (const c of cles.results ?? []) {
    await svc.prepare("DELETE FROM api_usage WHERE key_id = ?").bind(c.id).all();
  }
  await svc.prepare("DELETE FROM api_keys WHERE user_id = ?").bind(user.id).all();
  await svc.prepare("DELETE FROM pages_vues WHERE user_id = ?").bind(user.id).all();

  await logConsent(email, "account_delete", "compte");

  // Le compte lui-même : passkeys, journal des connexions et ligne comptes
  // (l'ancien deleteUser GoTrue cascadait profil et clés API, gérés plus haut).
  const acc = await baseEquipe();
  await acc.prepare("DELETE FROM passkeys WHERE user_id = ?").bind(user.id).all();
  await acc.prepare("DELETE FROM journal_connexions WHERE user_id = ?").bind(user.id).all();
  await acc.prepare("DELETE FROM comptes WHERE id = ?").bind(user.id).all();
  return NextResponse.json({ ok: true });
}
