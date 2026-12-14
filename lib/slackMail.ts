import "server-only";
import { auditD1 } from "./adminD1";
import { gabarit, texteVersHtml } from "./gabarit";
import { completerCorps } from "./webmail";

// Console Slack /mail : lecture, envoi et suppression des e-mails de la
// table emails, même base que le webmail de l'espace équipe.
// Authentifiée par MAINTENANCE_TOKEN (?t=…), pas par une session.
// Envoi réel : Resend + gabarit officiel DataParl' (lib/gabarit.ts), puis
// rangement dans emails et trace d'audit.
// Migration D1 du 14/12/2026 : table emails dans la base dataparl-services
// (liaison DATAPARL_SERVICES, mêmes conventions que lib/emailsD1.ts),
// audit dans dataparl-accounts (lib/adminD1 auditD1), plus aucun appel
// Supabase.

export const EXPEDITEURS = ["hello@dataparl.fr", "contact@dataparl.fr", "presse@dataparl.fr", "rgpd@dataparl.fr", "support@dataparl.fr", "it@dataparl.fr"];

export type MessageCourt = { id: string; from_addr: string; to_addr: string; subject: string; date: string; read: boolean };
export type MessageComplet = MessageCourt & { direction: string; cc_addr: string | null; body_text: string | null; body_html: string | null; attachments: { filename?: string }[] | null };
type MessageLigne = MessageComplet & { resend_id: string | null; brut_attachments?: string | null };

export function idCourt(id: string): string {
  return id.replace(/-/g, "").slice(0, 8);
}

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
  if (!d1) throw new Error("mails : liaison DATAPARL_SERVICES absente du worker (wrangler.jsonc)");
  return d1;
}

// Les pièces jointes sont stockées en JSON texte dans D1.
function pieces(v: unknown): { filename?: string }[] | null {
  if (typeof v !== "string" || !v) return null;
  try {
    const p = JSON.parse(v) as unknown;
    return Array.isArray(p) ? (p as { filename?: string }[]) : null;
  } catch { return null; }
}

async function chercher(prefixe: string): Promise<{ ok: true; message: MessageLigne } | { ok: false; erreur: string }> {
  const p = prefixe.replace(/-/g, "").toLowerCase();
  if (!/^[0-9a-f]{4,12}$/.test(p)) return { ok: false, erreur: "id invalide (4 à 12 caractères hexadécimaux, ex. 3f2a19b4)" };
  const d1 = await base();
  const reponse = await d1
    .prepare("SELECT id, direction, from_addr, to_addr, cc_addr, subject, date, read, body_text, body_html, attachments, resend_id FROM emails WHERE replace(id, '-', '') LIKE ? || '%' LIMIT 2")
    .bind(p).all<MessageLigne & { attachments: string | null }>();
  const rows = ((reponse.results ?? []) as (MessageLigne & { attachments: string | null })[]).map((r) => ({
    ...r, attachments: pieces(r.attachments),
  }));
  if (!rows.length) return { ok: false, erreur: "message introuvable : /mail pour la liste" };
  if (rows.length > 1) return { ok: false, erreur: "id ambigu : ajoute des caractères" };
  return { ok: true, message: rows[0] };
}

export async function lister(dossier: string, limite: number, decalage = 0): Promise<MessageCourt[]> {
  const d1 = await base();
  const reponse = await d1
    .prepare("SELECT id, from_addr, to_addr, subject, date, read FROM emails WHERE folder = ? AND deleted = 0 ORDER BY date DESC LIMIT ? OFFSET ?")
    .bind(dossier, limite, decalage).all<MessageCourt>();
  return (reponse.results ?? []) as MessageCourt[];
}

export type CompteDossiers = { inbox: number; sent: number; trash: number; nonLus: number };

// Compteurs par dossier (Home tab) : totals et messages non lus.
export async function compterDossiers(): Promise<CompteDossiers> {
  const d1 = await base();
  const reponse = await d1
    .prepare("SELECT folder, COUNT(*) AS n, SUM(CASE WHEN read = 0 THEN 1 ELSE 0 END) AS non_lus FROM emails WHERE deleted = 0 AND folder IN ('inbox', 'sent', 'trash') GROUP BY folder")
    .bind().all<{ folder: string; n: number; non_lus: number }>();
  const compte: CompteDossiers = { inbox: 0, sent: 0, trash: 0, nonLus: 0 };
  for (const l of reponse.results ?? []) {
    if (l.folder === "inbox") { compte.inbox = l.n; compte.nonLus = l.non_lus; }
    else if (l.folder === "sent") compte.sent = l.n;
    else if (l.folder === "trash") compte.trash = l.n;
  }
  return compte;
}

// Lit un message (le marque lu) ; prefixe = début de l'uuid sans tirets.
// Un message reçu dont le corps n'a pas pu être lu par le webhook est
// complété à la demande (lib/webmail completerCorps).
export async function lire(prefixe: string): Promise<{ ok: true; message: MessageComplet } | { ok: false; erreur: string }> {
  const r = await chercher(prefixe);
  if (!r.ok) return r;
  let m = r.message;
  if (m.direction === "in" && !m.body_text && !m.body_html && m.resend_id) {
    try { m = await completerCorps(m); } catch { /* corps indisponible pour l'instant */ }
  }
  if (!m.read) {
    const d1 = await base();
    await d1.prepare("UPDATE emails SET read = 1 WHERE id = ?").bind(m.id).all();
  }
  const { resend_id, brut_attachments, ...complet } = m;
  return { ok: true, message: { ...complet, read: true } };
}

// Déplace vers la corbeille (folder=trash, même comportement que le webmail).
export async function supprimer(prefixe: string): Promise<string | null> {
  const r = await chercher(prefixe);
  if (!r.ok) return r.erreur;
  const d1 = await base();
  await d1.prepare("UPDATE emails SET folder = 'trash' WHERE id = ?").bind(r.message.id).all();
  return null;
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Envoi réel (après confirmation par bouton) : Resend + gabarit officiel.
export async function envoyerDepuisSlack(qui: string, b: { from: string; a: string[]; cc?: string[]; sujet: string; texte: string }): Promise<{ ok: true } | { ok: false; erreur: string }> {
  const from = b.from.toLowerCase();
  if (!EXPEDITEURS.includes(from)) return { ok: false, erreur: "adresse d'expédition non autorisée" };
  const cc = (b.cc ?? []).map((x) => x.trim().toLowerCase()).filter((x) => EMAIL_RE.test(x));
  const key = process.env.RESEND_API_KEY ?? "";
  if (!key) return { ok: false, erreur: "RESEND_API_KEY absente" };
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: "\"DataParl'\" <" + from + ">",
      to: b.a, cc: cc.length ? cc : undefined, subject: b.sujet,
      html: gabarit({ titre: b.sujet, corpsHtml: texteVersHtml(b.texte) }), text: b.texte,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) {
    let msg = "";
    try { msg = ((await r.json()) as { message?: string }).message ?? ""; } catch { /* corps non JSON */ }
    return { ok: false, erreur: "envoi refusé par Resend" + (msg ? " : " + msg : "") };
  }
  const resendId = ((await r.json()) as { id: string }).id;
  const maintenant = new Date().toISOString();
  const html = gabarit({ titre: b.sujet, corpsHtml: texteVersHtml(b.texte) });
  const d1 = await base();
  await d1
    .prepare("INSERT INTO emails (id, direction, communication_type, from_addr, to_addr, cc_addr, subject, body_text, body_html, attachments, folder, read, flagged, archived, deleted, source, date, created_at) VALUES (?, 'out', 'webmail', ?, ?, ?, ?, ?, ?, '', 'sent', 1, 0, 0, 0, 'resend', ?, ?)")
    .bind(crypto.randomUUID(), from, b.a.join(", "), cc.length ? cc.join(", ") : null, b.sujet, b.texte, html, maintenant, maintenant).all();
  try {
    await auditD1("", "slack:" + qui, "webmail.slack_envoi", resendId, { from, to: b.a, cc, subject: b.sujet }, maintenant);
  } catch { /* audit facultatif : ne pas bloquer l'envoi */ }
  return { ok: true };
}
