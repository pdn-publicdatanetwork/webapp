import "server-only";
import { audit, type Admin } from "./adminAuth";
import { traiterEmailAssociation } from "./association";
import { adresseNue, doitRepondre, entetes, estRapportDmarc } from "./autoReponse";
import { EXPEDITEURS, secret } from "./env";
import { esc, expedier, texteVersHtml } from "./mail";
import { compterAccusesAuto, enregistrerEvenementD1, insererMailRecu, majCorpsMail, suiviDesactive } from "./emailsD1";

// Webmail : envoi via Resend depuis les adresses autorisées, réception par le
// webhook Resend (email.received), tout est rangé dans la table emails.

const RESEND = "https://api.resend.com";
const REPLI = "hello@dataparl.fr"; // adresse du domaine vérifié chez Resend

export type Brouillon = {
  from: string;
  to: string[];
  cc?: string[];
  subject: string;
  text: string;
  inReplyTo?: string | null;
  references?: string | null;
};

export async function envoyerDepuisWebmail(a: Admin, b: Brouillon, permis: string[] = EXPEDITEURS): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const from = b.from.toLowerCase();
  if (!permis.includes(from)) return { ok: false, error: "adresse d'expédition non autorisée" };
  const r = await expedier({
    from, to: b.to, cc: b.cc, subject: b.subject, corpsHtml: texteVersHtml(b.text), text: b.text,
    // Depuis sa propre adresse : son nom affiché (ex. « Camille de DataParl' »).
    nomExpediteur: from === a.email.toLowerCase() && a.github ? a.github : undefined,
    inReplyTo: b.inReplyTo, references: b.references, type: "webmail",
  });
  if (!r.ok) return r;
  await audit(a, "webmail.envoi", r.resendId, { from, to: b.to, subject: b.subject });
  return { ok: true, id: r.resendId };
}

type Recu = {
  id: string; from: string; to: string[]; cc?: string[] | null; reply_to?: string[] | null; subject: string;
  html?: string | null; text?: string | null; message_id?: string | null; created_at: string;
  headers?: unknown;
  attachments?: { id: string; filename: string; content_type: string; size?: number }[];
};

export type ApercuRecu = {
  from?: string; to?: string[]; cc?: string[]; subject?: string; message_id?: string; created_at?: string;
  attachments?: { id: string; filename: string; content_type: string; size?: number }[];
};

// Lit un email reçu complet chez Resend. Nécessite une clé « Full access » :
// les clés « Sending access » sont refusées (401/403). Renvoie null si
// impossible, sans lever : le message n'est jamais perdu pour autant.
async function lireRecu(emailId: string): Promise<{ m: Recu | null; erreur?: string }> {
  try {
    const r = await fetch(`${RESEND}/emails/receiving/${encodeURIComponent(emailId)}`, {
      headers: { Authorization: `Bearer ${secret("RESEND_API_KEY")}` },
    });
    if (!r.ok) return { m: null, erreur: `Resend ${r.status} ${(await r.text()).slice(0, 200)}` };
    return { m: (await r.json()) as Recu };
  } catch (e) {
    return { m: null, erreur: String(e).slice(0, 200) };
  }
}

// Range un email reçu dans « Reçus » et envoie l'accusé de réception s'il y a
// lieu. Les rapports DMARC agrégés partent dans le dossier dédié « dmarc »,
// invisible en webmail (ni notification Slack, ni accusé). Idempotent
// (resend_id unique). Si le corps ne peut pas être lu, le message est quand
// même enregistré à partir du webhook (expéditeur, objet, destinataires) et le
// corps sera récupéré à l'ouverture (completerCorps).
export async function importerRecu(emailId: string, apercu: ApercuRecu = {}): Promise<{ corps: boolean; erreur?: string }> {
  const { m: complet, erreur } = await lireRecu(emailId);
  if (!complet && !apercu.from) throw new Error(erreur ?? "email illisible");
  if (erreur) console.warn("webmail: corps non récupéré", emailId, erreur);
  const m: Recu = complet ?? {
    id: emailId, from: apercu.from ?? "", to: apercu.to ?? [], cc: apercu.cc ?? null, subject: apercu.subject ?? "",
    message_id: apercu.message_id ?? null, created_at: apercu.created_at ?? new Date().toISOString(), attachments: apercu.attachments ?? [],
  };
  const h = entetes(m.headers);
  const dmarc = estRapportDmarc({ from: m.from, subject: m.subject ?? "", headers: h });
  const range = await insererMailRecu({
    from: m.from, to: (m.to ?? []).join(", "),
    cc: m.cc?.length ? m.cc.join(", ") : null, replyTo: m.reply_to?.length ? m.reply_to.join(", ") : null,
    sujet: m.subject ?? "", html: m.html ?? null, texte: m.text ?? null,
    messageId: m.message_id ?? h["message-id"] ?? null, inReplyTo: h["in-reply-to"] ?? null,
    resendId: m.id,
    attachments: JSON.stringify((m.attachments ?? []).map((p) => ({ id: p.id, filename: p.filename, content_type: p.content_type, size: p.size ?? null }))),
    dossier: dmarc ? "dmarc" : "inbox", date: m.created_at,
  });
  // Déjà rangé (retry du webhook, ou même Message-ID adressé à deux de nos
  // adresses) : pas de second accusé.
  if (!range.id) return { corps: !!complet, erreur }; // déjà importé : pas de second accusé
  // Rapport DMARC : rangé dans son dossier, rien de plus (pas de notification
  // Slack, pas de parcours d'association, pas d'accusé : mail machine).
  if (dmarc) return { corps: !!complet, erreur };
  // Notification Slack (canal #mail) : best-effort, jamais bloquante.
  try {
    const { notifierRecu } = await import("./slackNotify");
    await notifierRecu({ id: range.id, from: m.from, sujet: m.subject ?? "", texte: m.text ?? null, pour: (m.to ?? []).join(", ") });
  } catch { /* panne Slack : l'e-mail reste traité */ }

  // Association de fiche : les e-mails reçus sur associer@ ne passent pas par
  // l'accusé générique mais par le parcours de vérification dédié.
  if (await traiterEmailAssociation({ to: m.to ?? [], from: m.from, subject: m.subject ?? "", text: m.text, headers: m.headers })) {
    return { corps: !!complet, erreur };
  }
  if (!doitRepondre({ from: m.from, subject: m.subject ?? "", headers: h })) return { corps: !!complet, erreur };
  // Livraison tardive (nouvel essai du webhook) : pas d'accusé pour un vieux message.
  if (Date.now() - new Date(m.created_at).getTime() > 6 * 3600_000) return { corps: !!complet, erreur };

  const expediteur = adresseNue(m.reply_to?.[0] ?? m.from);
  const recuSur = [...(m.to ?? []), h["to"] ?? "", h["delivered-to"] ?? ""]
    .flatMap((x) => x.split(",")).map(adresseNue).find((x) => EXPEDITEURS.includes(x));
  await accuserReception({
    to: expediteur,
    from: recuSur ?? REPLI,
    objet: m.subject ?? "",
    messageId: m.message_id ?? h["message-id"] ?? null,
    extrait: (m.text ?? "").trim(),
  });
  return { corps: !!complet, erreur };
}

// À l'ouverture d'un message reçu sans corps : nouvel essai de lecture.
export async function completerCorps<T extends { id: string; direction: string; resend_id: string | null; body_html: string | null; body_text: string | null }>(row: T): Promise<T & { corps_indisponible?: string }> {
  if (row.direction !== "in" || !row.resend_id || row.body_html || row.body_text) return row;
  const { m, erreur } = await lireRecu(row.resend_id);
  if (!m) return { ...row, corps_indisponible: erreur ?? "illisible" };
  const maj = { body_html: m.html ?? null, body_text: m.text ?? null, reply_to: m.reply_to?.length ? m.reply_to.join(", ") : null };
  await majCorpsMail(row.id, maj);
  return { ...row, ...maj };
}

// Une seule réponse automatique par expéditeur et par 24 h.
async function dejaRepondu(to: string): Promise<boolean> {
  return compterAccusesAuto(to, new Date(Date.now() - 86400_000).toISOString());
}

export async function accuserReception(p: {
  to: string; from: string; objet: string; messageId?: string | null; extrait: string; prenom?: string; contact?: boolean;
}): Promise<void> {
  if (await dejaRepondu(p.to)) return;
  const bonjour = p.prenom ? `Bonjour ${p.prenom},` : "Bonjour,";
  const extrait = p.extrait.length > 1500 ? p.extrait.slice(0, 1500) + "…" : p.extrait;
  const text = `${bonjour}

Merci pour ton message : il est bien arrivé chez DataParl'. On le lit et on te répond dès que possible, en général sous quelques jours ouvrés.

Si tu as quelque chose à ajouter, réponds simplement à cet email.

L'équipe DataParl'

Ton message :
${extrait.split("\n").map((l) => "> ${l}").join("\n")}`;
  const corpsHtml = `<p style="margin:0 0 16px">${esc(bonjour)}</p>
<p style="margin:0 0 16px">Merci pour ton message : il est bien arrivé chez DataParl'. On le lit et on te répond dès que possible, en général sous quelques jours ouvrés.</p>
<p style="margin:0 0 16px">Si tu as quelque chose à ajouter, réponds simplement à cet email.</p>
<p style="margin:0 0 24px">L'équipe DataParl'</p>
<p style="margin:0 0 8px;font-size:14px;color:#4A5670">Ton message${p.objet && !p.contact ? ` « ${esc(p.objet)} »` : ""} :</p>
<blockquote style="margin:0;padding:0 0 0 12px;border-left:3px solid #E6E3D8;color:#4A5670;font-size:14px;white-space:pre-wrap">${esc(extrait)}</blockquote>`;
  const message = {
    to: [p.to],
    subject: p.contact ? "Ton message à DataParl' est bien arrivé" : `Bien reçu : ${p.objet || "ton message"}`,
    titre: "Ton message est bien arrivé",
    corpsHtml, text, type: "auto" as const,
    inReplyTo: p.messageId ?? null,
    headers: { "Auto-Submitted": "auto-replied", "X-Auto-Response-Suppress": "All" },
  };
  let r = await expedier({ ...message, from: p.from });
  if (!r.ok && p.from !== REPLI) r = await expedier({ ...message, from: REPLI }); // domaine racine pas encore vérifié
  if (!r.ok) console.error("accusé de réception", r.error);
}

// Lien de téléchargement signé (temporaire) d'une pièce jointe reçue.
export async function lienPieceJointe(emailId: string, pieceId: string): Promise<string | null> {
  const r = await fetch(`${RESEND}/emails/receiving/${encodeURIComponent(emailId)}/attachments/${encodeURIComponent(pieceId)}`, {
    headers: { Authorization: `Bearer ${secret("RESEND_API_KEY")}` },
  });
  if (!r.ok) return null;
  const j = (await r.json()) as { download_url?: string };
  return j.download_url ?? null;
}



// Opt-out du suivi : si le destinataire a refusé le suivi dans ses
// préférences, ses ouvertures et ses clics ne sont ni mesurés ni conservés.
async function sansSuivi(emailId: string): Promise<boolean> {
  return suiviDesactive(emailId);
}

export async function enregistrerEvenement(type: string, emailId: string, payload: unknown): Promise<void> {
  if ((type === "email.opened" || type === "email.clicked") && (await sansSuivi(emailId))) return;
  await enregistrerEvenementD1(type, emailId, payload);
}
