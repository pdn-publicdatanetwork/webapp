import "server-only";

// Accès à la base D1 dataparl-services pour les tables de communication du
// compte : communication_preferences, alert_subscriptions,
// newsletter_subscribers, communication_tokens, activite_connexions et
// communication_consents_history. Ces tables vivaient dans le schéma du
// projet Supabase auth, dont le REST est resté en 402 (exceed_egress_quota)
// du 11/12 à sa suppression : « Mon compte » (préférences, alertes, export,
// activité) et la désinscription en un clic étaient muets depuis le 11/12.
// Les tables sont recréées à l'identique dans D1 (uuid compris) et les
// données historiques y sont importées depuis la sauvegarde du 14/12/2026
// (tour 14). Mêmes conventions que lib/comptesD1.ts ; les colonnes tableaux
// (frequences, chambres, groupes…) sont stockées en JSON texte.

type LiaisonServices = {
  DATAPARL_SERVICES?: {
    prepare(sql: string): {
      bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> };
    };
  };
};

export async function baseServices(): Promise<NonNullable<LiaisonServices["DATAPARL_SERVICES"]>> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: LiaisonServices };
  const d1 = env.DATAPARL_SERVICES;
  if (!d1) throw new Error("communication : liaison DATAPARL_SERVICES absente du worker (wrangler.jsonc)");
  return d1;
}

const tableau = (v: unknown): string[] => {
  try {
    const p = JSON.parse(String(v ?? "[]")) as unknown;
    return Array.isArray(p) ? p.map(String) : [];
  } catch {
    return [];
  }
};

// ---- communication_preferences ----

export type Prefs = {
  email: string; newsletter_enabled: boolean; alertes_enabled: boolean;
  tracking_optout: boolean; updated_at: string;
};
type PrefsLigne = {
  email: string; newsletter_enabled: number; alertes_enabled: number;
  tracking_optout: number; updated_at: string;
};

export async function prefsParEmail(email: string): Promise<Prefs | null> {
  const d1 = await baseServices();
  const r = await d1
    .prepare("SELECT email, newsletter_enabled, alertes_enabled, tracking_optout, updated_at FROM communication_preferences WHERE email = ? LIMIT 1")
    .bind(email)
    .all<PrefsLigne>();
  const l = (r.results ?? [])[0];
  return l ? {
    email: l.email,
    newsletter_enabled: l.newsletter_enabled === 1,
    alertes_enabled: l.alertes_enabled === 1,
    tracking_optout: l.tracking_optout === 1,
    updated_at: l.updated_at,
  } : null;
}

// Écriture partielle (upsert) : les champs non fournis gardent leur valeur.
export async function majPrefs(
  email: string,
  champs: { newsletter_enabled?: boolean; alertes_enabled?: boolean; tracking_optout?: boolean },
): Promise<void> {
  const d1 = await baseServices();
  const actuel = await prefsParEmail(email);
  const n = champs.newsletter_enabled ?? actuel?.newsletter_enabled ?? false;
  const a = champs.alertes_enabled ?? actuel?.alertes_enabled ?? false;
  const t = champs.tracking_optout ?? actuel?.tracking_optout ?? false;
  await d1
    .prepare(
      "INSERT INTO communication_preferences (email, newsletter_enabled, alertes_enabled, updated_at, tracking_optout)" +
      " VALUES (?, ?, ?, ?, ?)" +
      " ON CONFLICT(email) DO UPDATE SET newsletter_enabled = excluded.newsletter_enabled, alertes_enabled = excluded.alertes_enabled, updated_at = excluded.updated_at, tracking_optout = excluded.tracking_optout",
    )
    .bind(email, n ? 1 : 0, a ? 1 : 0, new Date().toISOString(), t ? 1 : 0)
    .all();
}

// ---- alert_subscriptions ----

export type AbonnementAlertes = {
  id: string; email: string; user_id: string | null; prenom: string; nom: string;
  frequence: string; frequences: string[]; chambres: string[]; types: string[];
  groupes: string[]; elus: string[]; partis: string[]; commissions: string[];
  active: boolean; created_at: string; updated_at: string;
};
type AbonnementLigne = Record<string, unknown>;

const versAbonnement = (l: AbonnementLigne): AbonnementAlertes => ({
  id: String(l.id),
  email: String(l.email),
  user_id: l.user_id == null ? null : String(l.user_id),
  prenom: String(l.prenom ?? ""),
  nom: String(l.nom ?? ""),
  frequence: String(l.frequence ?? "quotidienne"),
  frequences: tableau(l.frequences),
  chambres: tableau(l.chambres),
  types: tableau(l.types),
  groupes: tableau(l.groupes),
  elus: tableau(l.elus),
  partis: tableau(l.partis),
  commissions: tableau(l.commissions),
  active: Number(l.active ?? 0) === 1,
  created_at: String(l.created_at ?? ""),
  updated_at: String(l.updated_at ?? ""),
});

const COLONNES_ABONNEMENT =
  "id, email, user_id, prenom, nom, frequence, frequences, chambres, types, groupes, elus, partis, commissions, active, created_at, updated_at";

// Dernière ligne pour ce compte (user_id ou email), comme l'ancien
// .order("created_at", desc).limit(1).
export async function abonnementAlertes(email: string, userId: string): Promise<AbonnementAlertes | null> {
  const d1 = await baseServices();
  const r = await d1
    .prepare("SELECT " + COLONNES_ABONNEMENT + " FROM alert_subscriptions WHERE user_id = ? OR email = ? ORDER BY created_at DESC LIMIT 1")
    .bind(userId, email)
    .all<AbonnementLigne>();
  const l = (r.results ?? [])[0];
  return l ? versAbonnement(l) : null;
}

// Toutes les lignes d'un e-mail (export RGPD : filtres_alertes).
export async function abonnementsAlertesParEmail(email: string): Promise<AbonnementAlertes[]> {
  const d1 = await baseServices();
  const r = await d1
    .prepare("SELECT " + COLONNES_ABONNEMENT + " FROM alert_subscriptions WHERE email = ? ORDER BY created_at")
    .bind(email)
    .all<AbonnementLigne>();
  return (r.results ?? []).map(versAbonnement);
}

export type SaisieAlertes = {
  frequences: string[]; chambres: string[]; types: string[];
  groupes: string[]; elus: string[]; partis: string[]; commissions: string[];
  active: boolean;
};

// Upsert avec déduplication : la ligne la plus récente est mise à jour, les
// doublons éventuels (user_id et e-mail distincts dans l'historique) sont
// effacés, comme l'ancienne route Supabase.
export async function majAbonnementAlertes(email: string, userId: string, s: SaisieAlertes): Promise<void> {
  const d1 = await baseServices();
  const maintenant = new Date().toISOString();
  const existant = await d1
    .prepare("SELECT id FROM alert_subscriptions WHERE user_id = ? OR email = ? ORDER BY created_at DESC")
    .bind(userId, email)
    .all<{ id: string }>();
  const lignes = existant.results ?? [];
  const frequence = s.frequences[0] ?? "quotidienne";
  if (lignes.length) {
    await d1
      .prepare(
        "UPDATE alert_subscriptions SET email = ?, user_id = ?, prenom = '', nom = '', frequence = ?, frequences = ?, chambres = ?, types = ?," +
        " groupes = ?, elus = ?, partis = ?, commissions = ?, active = ?, updated_at = ? WHERE id = ?",
      )
      .bind(
        email, userId, frequence,
        JSON.stringify(s.frequences), JSON.stringify(s.chambres), JSON.stringify(s.types),
        JSON.stringify(s.groupes), JSON.stringify(s.elus), JSON.stringify(s.partis), JSON.stringify(s.commissions),
        s.active ? 1 : 0, maintenant, lignes[0].id,
      )
      .all();
    for (const autre of lignes.slice(1)) {
      await d1.prepare("DELETE FROM alert_subscriptions WHERE id = ?").bind(autre.id).all();
    }
  } else {
    await d1
      .prepare(
        "INSERT INTO alert_subscriptions (id, email, user_id, prenom, nom, frequence, frequences, chambres, types, groupes, elus, partis, commissions, active, created_at, updated_at)" +
        " VALUES (?, ?, ?, '', '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        crypto.randomUUID(), email, userId, frequence,
        JSON.stringify(s.frequences), JSON.stringify(s.chambres), JSON.stringify(s.types),
        JSON.stringify(s.groupes), JSON.stringify(s.elus), JSON.stringify(s.partis), JSON.stringify(s.commissions),
        s.active ? 1 : 0, maintenant, maintenant,
      )
      .all();
  }
}

// ---- newsletter_subscribers ----

export type AbonnementNewsletter = {
  email: string; confirmed: boolean; subscribed_at: string | null;
  confirmed_at: string | null; unsubscribed_at: string | null; source: string;
};

export async function abonnementNewsletter(email: string): Promise<AbonnementNewsletter | null> {
  const d1 = await baseServices();
  const r = await d1
    .prepare("SELECT email, confirmed, subscribed_at, confirmed_at, unsubscribed_at, source FROM newsletter_subscribers WHERE email = ? LIMIT 1")
    .bind(email)
    .all<Record<string, unknown>>();
  const l = (r.results ?? [])[0];
  return l ? {
    email: String(l.email),
    confirmed: Number(l.confirmed ?? 0) === 1,
    subscribed_at: l.subscribed_at == null ? null : String(l.subscribed_at),
    confirmed_at: l.confirmed_at == null ? null : String(l.confirmed_at),
    unsubscribed_at: l.unsubscribed_at == null ? null : String(l.unsubscribed_at),
    source: String(l.source ?? ""),
  } : null;
}

// Activation depuis le compte : l'adresse d'un compte est déjà vérifiée,
// l'abonnement part confirmé (mêmes valeurs que l'ancien upsert).
export async function confirmerNewsletter(email: string, userId: string): Promise<void> {
  const d1 = await baseServices();
  const maintenant = new Date().toISOString();
  await d1
    .prepare(
      "INSERT INTO newsletter_subscribers (id, email, user_id, confirmed, confirm_token_hash, confirm_expires_at, subscribed_at, confirmed_at, unsubscribed_at, source)" +
      " VALUES (?, ?, ?, 1, NULL, NULL, ?, ?, NULL, 'compte')" +
      " ON CONFLICT(email) DO UPDATE SET user_id = excluded.user_id, confirmed = 1, confirmed_at = excluded.confirmed_at, unsubscribed_at = NULL, confirm_token_hash = NULL, confirm_expires_at = NULL",
    )
    .bind(crypto.randomUUID(), email, userId, maintenant, maintenant)
    .all();
}

export async function marquerNewsletterDesinscrit(email: string): Promise<void> {
  const d1 = await baseServices();
  await d1
    .prepare("UPDATE newsletter_subscribers SET unsubscribed_at = ? WHERE email = ?")
    .bind(new Date().toISOString(), email)
    .all();
}

// ---- communication_tokens (lien signé des préférences) ----

export async function purgerJetons(email: string): Promise<void> {
  const d1 = await baseServices();
  await d1.prepare("DELETE FROM communication_tokens WHERE email = ?").bind(email).all();
}

export async function poserJeton(email: string, tokenHash: string, expireLe: string): Promise<void> {
  const d1 = await baseServices();
  await d1
    .prepare("INSERT INTO communication_tokens (id, email, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), email, tokenHash, expireLe, new Date().toISOString())
    .all();
}

export async function lireJeton(tokenHash: string): Promise<{ email: string; expires_at: string } | null> {
  const d1 = await baseServices();
  const r = await d1
    .prepare("SELECT email, expires_at FROM communication_tokens WHERE token_hash = ? LIMIT 1")
    .bind(tokenHash)
    .all<{ email: string; expires_at: string }>();
  return (r.results ?? [])[0] ?? null;
}

// ---- communication_consents_history ----

export async function insererConsentement(p: {
  email: string; action: string; type: string; privacyVersion: string;
  ipHash: string | null; userAgent: string | null;
}): Promise<void> {
  const d1 = await baseServices();
  await d1
    .prepare(
      "INSERT INTO communication_consents_history (email, action, consent_type, privacy_version, ip_hash, user_agent, created_at)" +
      " VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(p.email, p.action, p.type, p.privacyVersion, p.ipHash, p.userAgent, new Date().toISOString())
    .all();
}

// Inscriptions « subscribe » d'une même IP (hachée) depuis `depuis` :
// limitation de débit des formulaires publics.
export async function compterInscriptions(ipHash: string, depuis: string): Promise<number> {
  const d1 = await baseServices();
  const r = await d1
    .prepare("SELECT COUNT(*) AS n FROM communication_consents_history WHERE ip_hash = ? AND action = 'subscribe' AND created_at >= ?")
    .bind(ipHash, depuis)
    .all<{ n: number }>();
  return Number((r.results ?? [{ n: 0 }])[0].n);
}

export async function historiqueConsentements(email: string): Promise<{
  action: string; consent_type: string; privacy_version: string | null; created_at: string;
}[]> {
  const d1 = await baseServices();
  const r = await d1
    .prepare("SELECT action, consent_type, privacy_version, created_at FROM communication_consents_history WHERE email = ? ORDER BY created_at")
    .bind(email)
    .all<{ action: string; consent_type: string; privacy_version: string | null; created_at: string }>();
  return r.results ?? [];
}

// ---- activite_connexions (Mon activité, 90 jours) ----

export async function insererActivite(p: {
  userId: string; email: string; ip: string | null; agent: string | null; type?: string;
}): Promise<void> {
  const d1 = await baseServices();
  await d1
    .prepare("INSERT INTO activite_connexions (id, user_id, email, ip, agent, type, cree_le) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), p.userId, p.email, p.ip, p.agent, p.type ?? "visite", new Date().toISOString())
    .all();
}

export async function purgerActivite(jours: number): Promise<void> {
  const d1 = await baseServices();
  await d1
    .prepare("DELETE FROM activite_connexions WHERE cree_le < ?")
    .bind(new Date(Date.now() - jours * 86400_000).toISOString())
    .all();
}

export async function activiteRecente(userId: string, limite: number): Promise<{
  cree_le: string; ip: string | null; agent: string | null; type: string;
}[]> {
  const d1 = await baseServices();
  const r = await d1
    .prepare("SELECT cree_le, ip, agent, type FROM activite_connexions WHERE user_id = ? ORDER BY cree_le DESC LIMIT ?")
    .bind(userId, limite)
    .all<{ cree_le: string; ip: string | null; agent: string | null; type: string }>();
  return r.results ?? [];
}

// ---- désinscription globale (lien en un clic, RFC 8058) ----

export async function couperCommunications(email: string): Promise<void> {
  await majPrefs(email, { newsletter_enabled: false, alertes_enabled: false });
  const d1 = await baseServices();
  await d1
    .prepare("UPDATE alert_subscriptions SET active = 0, updated_at = ? WHERE email = ?")
    .bind(new Date().toISOString(), email)
    .all();
  await marquerNewsletterDesinscrit(email);
}

// ---- suppression du compte (RGPD) ----

// Communications et traces liées à l'adresse ou au compte. L'historique des
// consentements est conservé (preuve, 3 ans), comme annoncé dans la
// politique de données personnelles.
export async function supprimerCommunicationCompte(email: string, userId: string): Promise<void> {
  const d1 = await baseServices();
  await d1.prepare("DELETE FROM alert_subscriptions WHERE email = ?").bind(email).all();
  await d1.prepare("DELETE FROM communication_preferences WHERE email = ?").bind(email).all();
  await d1.prepare("DELETE FROM communication_tokens WHERE email = ?").bind(email).all();
  await d1.prepare("DELETE FROM newsletter_subscribers WHERE email = ?").bind(email).all();
  await d1.prepare("DELETE FROM activite_connexions WHERE user_id = ?").bind(userId).all();
}
