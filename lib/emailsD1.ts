import "server-only";

// Accès à la base D1 dataparl-services (tables emails et email_events) pour
// la réception et l'archivage des mails. Le REST Supabase du projet auth est
// en 402 depuis le 11/12 : plus rien n'était archivé (webhook Resend
// email.received, envois du site, versions en ligne des mails). Resend
// réessaie les webhooks tant que la route répond en erreur : les messages en
// attente depuis le 11/12 sont récupérés au premier appel réussi après ce
// déploiement. Mêmes conventions que lib/comptesD1.ts.

type LiaisonServices = {
  DATAPARL_SERVICES?: {
    prepare(sql: string): {
      bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> };
    };
  };
};

async function base(): Promise<NonNullable<LiaisonServices["DATAPARL_SERVICES"]>> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: LiaisonServices };
  const d1 = env.DATAPARL_SERVICES;
  if (!d1) throw new Error("emails : liaison DATAPARL_SERVICES absente du worker (wrangler.jsonc)");
  return d1;
}

const CHAMP_EVENEMENT: Record<string, string> = {
  "email.opened": "opened_at", "email.clicked": "clicked_at", "email.bounced": "bounced_at", "email.complained": "bounced_at",
};

// Range un mail reçu (webhook email.received). Idempotent : l'index unique
// sur resend_id (et sur message_id non nul) fait que les retries du webhook et
// les mails adressés à deux de nos adresses ne créent jamais de doublon.
// RETURNING id : vide = déjà présent, l'appelant n'envoie pas de second accusé.
export async function insererMailRecu(p: {
  from: string; to: string; cc: string | null; replyTo: string | null;
  sujet: string; html: string | null; texte: string | null;
  messageId: string | null; inReplyTo: string | null; resendId: string;
  attachments: string; dossier: string; date: string;
}): Promise<{ id: string | null }> {
  const d1 = await base();
  const reponse = await d1
    .prepare(
      "INSERT OR IGNORE INTO emails (id, direction, communication_type, from_addr, to_addr, cc_addr, reply_to," +
      " subject, body_html, body_text, message_id, in_reply_to, resend_id, attachments, folder, read, date, created_at, source)" +
      " VALUES (?, 'in', 'webmail', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'resend')" +
      " RETURNING id"
    )
    .bind(
      crypto.randomUUID(), p.from, p.to, p.cc, p.replyTo, p.sujet, p.html, p.texte,
      p.messageId, p.inReplyTo, p.resendId, p.attachments, p.dossier, p.date, p.date,
    )
    .all<{ id: string }>();
  return { id: (reponse.results ?? [])[0]?.id ?? null };
}

// Archive un mail envoyé par le site (lib/mail.ts, alertes Jobs). Jamais
// bloquant côté appelant : l'envoi a déjà eu lieu chez le fournisseur.
export async function insererMailEnvoye(p: {
  communication_type: string; from_addr: string; to_addr: string;
  cc_addr: string | null; reply_to: string | null; subject: string;
  body_text: string; body_html: string; in_reply_to: string | null;
  resend_id: string; web_token_hash?: string | null; source: string;
}): Promise<void> {
  const d1 = await base();
  const maintenant = new Date().toISOString();
  await d1
    .prepare(
      "INSERT INTO emails (id, direction, communication_type, from_addr, to_addr, cc_addr, reply_to," +
      " subject, body_text, body_html, in_reply_to, resend_id, web_token_hash, folder, read, date, created_at, source)" +
      " VALUES (?, 'out', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', 1, ?, ?, ?)"
    )
    .bind(
      crypto.randomUUID(), p.communication_type, p.from_addr, p.to_addr, p.cc_addr, p.reply_to, p.subject,
      p.body_text, p.body_html, p.in_reply_to, p.resend_id, p.web_token_hash ?? null, maintenant, maintenant, p.source,
    )
    .all();
}

// Version en ligne d'un mail (mail.dataparl.fr/lire/<jeton>) : seul le hash du
// jeton est stocké.
export async function lireHtmlParJeton(hash: string): Promise<string | null> {
  const d1 = await base();
  const reponse = await d1
    .prepare("SELECT body_html FROM emails WHERE web_token_hash = ? LIMIT 1")
    .bind(hash)
    .all<{ body_html: string | null }>();
  return (reponse.results ?? [])[0]?.body_html ?? null;
}

// Corps récupéré à la lecture (completerCorps : le mail avait été rangé sans corps).
export async function majCorpsMail(id: string, maj: { body_html: string | null; body_text: string | null; reply_to: string | null }): Promise<void> {
  const d1 = await base();
  await d1.prepare("UPDATE emails SET body_html = ?, body_text = ?, reply_to = ? WHERE id = ?")
    .bind(maj.body_html, maj.body_text, maj.reply_to, id).all();
}

// Une seule réponse automatique par expéditeur et par 24 h.
export async function compterAccusesAuto(to: string, depuis: string): Promise<boolean> {
  const d1 = await base();
  const reponse = await d1
    .prepare("SELECT COUNT(*) AS n FROM emails WHERE communication_type = 'auto' AND to_addr = ? AND date >= ?")
    .bind(to, depuis)
    .all<{ n: number }>();
  return ((reponse.results ?? [])[0]?.n ?? 0) > 0;
}

// Opt-out du suivi : ouvertures et clics ni mesurés ni conservés si le
// destinataire a refusé le suivi dans ses préférences.
export async function suiviDesactive(resendId: string): Promise<boolean> {
  const d1 = await base();
  const mail = await d1.prepare("SELECT to_addr FROM emails WHERE resend_id = ? LIMIT 1")
    .bind(resendId).all<{ to_addr: string }>();
  const destinataire = (((mail.results ?? [])[0]?.to_addr ?? "").split(",")[0] ?? "").trim().toLowerCase();
  if (!destinataire) return false;
  const prefs = await d1.prepare("SELECT tracking_optout FROM communication_preferences WHERE email = ? LIMIT 1")
    .bind(destinataire).all<{ tracking_optout: number | string | null }>();
  const v = (prefs.results ?? [])[0]?.tracking_optout;
  return v === 1 || v === "1" || v === "true";
}

// Journal complet des événements Resend + horodatage du premier événement
// de chaque type sur la ligne du mail (opened_at, clicked_at, bounced_at).
export async function enregistrerEvenementD1(type: string, emailId: string, payload: unknown): Promise<void> {
  const d1 = await base();
  await d1.prepare("INSERT INTO email_events (message_id, type, payload) VALUES (?, ?, ?)")
    .bind(emailId, type, JSON.stringify(payload ?? {})).all();
  const champ = CHAMP_EVENEMENT[type];
  if (champ) {
    await d1.prepare("UPDATE emails SET \"" + champ + "\" = ? WHERE resend_id = ? AND \"" + champ + "\" IS NULL")
      .bind(new Date().toISOString(), emailId).all();
  }
}