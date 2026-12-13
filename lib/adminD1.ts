import "server-only";

// Tables de l'espace équipe dans la base D1 dataparl-accounts (programme V5,
// bascule du 13/12/2026). Elles vivaient dans le schéma public du projet
// Supabase auth, dont le REST est resté en 402 (exceed_egress_quota) du
// 11/12 jusqu'à sa suppression : staff, staff_permissions, admin_users,
// admin_totp_secrets, admin_otp_attempts, admin_audit, passkeys et
// passkey_defis sont importées à l'identique dans D1 (uuid compris), seule
// source de vérité depuis ce soir. Même approche que lib/comptesD1.ts :
// liaison DATAPARL_ACCOUNTS du worker, erreurs explicites hors Workers.

type LiaisonEquipe = {
  DATAPARL_ACCOUNTS?: {
    prepare(sql: string): {
      bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> };
    };
  };
};

export async function baseEquipe(): Promise<NonNullable<LiaisonEquipe["DATAPARL_ACCOUNTS"]>> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: LiaisonEquipe };
  const d1 = env.DATAPARL_ACCOUNTS;
  if (!d1) throw new Error("équipe : liaison DATAPARL_ACCOUNTS absente du worker (wrangler.jsonc)");
  return d1;
}

export type StaffD1 = { user_id: string; nom: string; prenom: string | null; nom_famille: string | null; poste: string | null; email: string; role: string; actif: number; doit_changer_mdp: number };
export type ReglageD1 = { module: string; autorise: number };
export type TotpD1 = { secret_enc: string; active: number; dernier_pas: number | null };

export async function staffD1ParUserId(userId: string): Promise<StaffD1 | null> {
  const d1 = await baseEquipe();
  const r = await d1
    .prepare("SELECT user_id, nom, prenom, nom_famille, poste, email, role, actif, doit_changer_mdp FROM staff WHERE user_id = ? LIMIT 1")
    .bind(userId)
    .all<StaffD1>();
  return (r.results ?? [])[0] ?? null;
}

// Mise à jour de sa propre fiche équipe (page Profil) : nom affiché, prénom,
// nom de famille, poste. Seuls les champs fournis sont mis à jour.
export async function majStaffD1(userId: string, champs: { nom?: string; prenom?: string; nom_famille?: string; poste?: string }): Promise<void> {
  const cles = Object.keys(champs).filter((c) => (champs as Record<string, string | undefined>)[c] !== undefined);
  if (cles.length === 0) return;
  const d1 = await baseEquipe();
  await d1
    .prepare("UPDATE staff SET " + cles.map((c) => c + " = ?").join(", ") + " WHERE user_id = ?")
    .bind(...cles.map((c) => (champs as Record<string, string | undefined>)[c] as string), userId)
    .all();
}

// Adresse du compte de connexion (table comptes), distincte de la fiche
// d'équipe (staff.email) : c'est elle qui ouvre la session de la porte.
export async function compteD1ParId(id: string): Promise<{ email: string; prenom: string; nom: string; fournisseurs: string } | null> {
  const d1 = await baseEquipe();
  const r = await d1
    .prepare("SELECT email, prenom, nom, fournisseurs FROM comptes WHERE id = ? LIMIT 1")
    .bind(id)
    .all<{ email: string; prenom: string; nom: string; fournisseurs: string }>();
  return (r.results ?? [])[0] ?? null;
}

export async function reglagesD1(userId: string): Promise<ReglageD1[]> {
  const d1 = await baseEquipe();
  const r = await d1
    .prepare("SELECT module, autorise FROM staff_permissions WHERE user_id = ?")
    .bind(userId)
    .all<ReglageD1>();
  return r.results ?? [];
}

export async function adminUserD1(userId: string): Promise<string | null> {
  const d1 = await baseEquipe();
  const r = await d1
    .prepare("SELECT github_login FROM admin_users WHERE user_id = ? LIMIT 1")
    .bind(userId)
    .all<{ github_login: string }>();
  return (r.results ?? [])[0]?.github_login ?? null;
}

// Rattachement d'un administrateur GitHub historique (l'ancien double
// upsert Postgres : admin_users puis staff ; l'audit reste à l'appelant).
export async function rattacherAdminD1(userId: string, login: string, email: string, maintenant: string): Promise<void> {
  const d1 = await baseEquipe();
  await d1
    .prepare("INSERT INTO admin_users (user_id, github_login, created_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET github_login = excluded.github_login")
    .bind(userId, login, maintenant)
    .all();
  await d1
    .prepare("INSERT INTO staff (user_id, nom, email, role, actif, doit_changer_mdp, cree_le, prenom, nom_famille, poste) VALUES (?, ?, ?, 'admin', 1, 0, ?, '', '', '') ON CONFLICT(user_id) DO UPDATE SET nom = excluded.nom, email = excluded.email")
    .bind(userId, login, email, maintenant)
    .all();
}

export async function totpD1(userId: string): Promise<TotpD1 | null> {
  const d1 = await baseEquipe();
  const r = await d1
    .prepare("SELECT secret_enc, active, dernier_pas FROM admin_totp_secrets WHERE user_id = ? LIMIT 1")
    .bind(userId)
    .all<TotpD1>();
  return (r.results ?? [])[0] ?? null;
}

export async function nbPasskeysD1(userId: string): Promise<number> {
  const d1 = await baseEquipe();
  const r = await d1.prepare("SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?").bind(userId).all<{ n: number }>();
  return Number((r.results ?? [])[0]?.n ?? 0);
}

// Crée ou remplace le secret TOTP d'un admin (appelé seulement s'il n'est
// pas encore actif, même garde que l'ancien upsert PostgREST).
export async function poserTotpD1(userId: string, secretEnc: string, maintenant: string): Promise<void> {
  const d1 = await baseEquipe();
  await d1
    .prepare("INSERT INTO admin_totp_secrets (user_id, secret_enc, created_at, active, dernier_pas) VALUES (?, ?, ?, 0, NULL) ON CONFLICT(user_id) DO UPDATE SET secret_enc = excluded.secret_enc, created_at = excluded.created_at, dernier_pas = NULL")
    .bind(userId, secretEnc, maintenant)
    .all();
}

export async function activerTotpD1(userId: string, pas: number, maintenant: string): Promise<void> {
  const d1 = await baseEquipe();
  await d1
    .prepare("UPDATE admin_totp_secrets SET active = 1, dernier_pas = ?, last_used_at = ? WHERE user_id = ?")
    .bind(String(pas), maintenant, userId)
    .all();
}

export async function noterTentativeOtpD1(userId: string, succes: boolean, maintenant: string): Promise<void> {
  const d1 = await baseEquipe();
  await d1
    .prepare("INSERT INTO admin_otp_attempts (user_id, succes, created_at) VALUES (?, ?, ?)")
    .bind(userId, succes ? "1" : "0", maintenant)
    .all();
}

export async function echecsRecentsD1(userId: string, depuis: string): Promise<number> {
  const d1 = await baseEquipe();
  const r = await d1
    .prepare("SELECT COUNT(*) AS n FROM admin_otp_attempts WHERE user_id = ? AND succes = 0 AND created_at >= ?")
    .bind(userId, depuis)
    .all<{ n: number }>();
  return Number((r.results ?? [])[0]?.n ?? 0);
}

export async function auditD1(userId: string, github: string, action: string, cible: string | null, details: Record<string, unknown>, maintenant: string): Promise<void> {
  const d1 = await baseEquipe();
  await d1
    .prepare("INSERT INTO admin_audit (user_id, github_login, action, cible, details, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(userId, github, action, cible, JSON.stringify(details), maintenant)
    .all();
}

// Mes clés d'accès (page admin) : liste et retrait, limités au compte.
export async function mesPasskeysD1(userId: string): Promise<Array<{ id: string; nom: string; cree_le: string; utilisee_le: string | null }>> {
  const d1 = await baseEquipe();
  const r = await d1
    .prepare("SELECT id, nom, cree_le, utilisee_le FROM passkeys WHERE user_id = ? ORDER BY cree_le")
    .bind(userId)
    .all<{ id: string; nom: string; cree_le: string; utilisee_le: string | null }>();
  return r.results ?? [];
}

export async function supprimerPasskeyD1(id: string, userId: string): Promise<void> {
  const d1 = await baseEquipe();
  await d1.prepare("DELETE FROM passkeys WHERE id = ? AND user_id = ?").bind(id, userId).all();
}
