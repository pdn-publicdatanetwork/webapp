import { NextResponse } from "next/server";
import { z } from "zod";
import { clientFingerprint } from "@/lib/consent";
import { SUJETS } from "@/lib/contact";
import { deposerPiecesContact, LIMITE_PIECES, NB_PIECES_MAX, mimePieceAutorise } from "@/lib/contactPieces";
import { CONTACT_INBOX } from "@/lib/env";
import { esc, expedier } from "@/lib/mail";
import { copieSlack, SLACK_CONTACT } from "@/lib/slack";
import { authAdmin } from "@/lib/supabaseAdmin";
import { normalizeEmail } from "@/lib/tokens";
import { verifierHumain } from "@/lib/turnstile";
import { accuserReception } from "@/lib/webmail";

// Route du formulaire de contact unifié (DataForm'). Depuis la v5, la
// requête arrive en multipart/form-data (champs + pièces jointes
// facultatives, 5 Mo au total, PDF/JPEG/PNG/WebP). Les pièces partent dans
// le bucket privé pieces-contact avec leurs métadonnées dans
// contact_pieces ; une pièce qui échoue n'empêche jamais l'envoi.
const Corps = z.object({
  prenom: z.string().trim().min(1).max(80),
  nom: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254),
  sujet: z.enum(SUJETS.map((s) => s.v) as [string, ...string[]]),
  message: z.string().trim().min(5).max(5000),
  site: z.string().max(200).optional().nullable(),
  turnstile: z.string().max(2048).optional().nullable(),
});

export async function POST(req: Request) {
  let fd: FormData;
  try {
    fd = await req.formData();
  } catch {
    return NextResponse.json({ error: "Envoi impossible, réessayez." }, { status: 400 });
  }
  const champ = (k: string): string => {
    const v = fd.get(k);
    return typeof v === "string" ? v : "";
  };
  const parsed = Corps.safeParse({
    prenom: champ("prenom"),
    nom: champ("nom"),
    email: champ("email"),
    sujet: champ("sujet"),
    message: champ("message"),
    site: champ("site"),
    turnstile: champ("turnstile"),
  });
  if (!parsed.success) return NextResponse.json({ error: "Vérifiez les champs : tous sont obligatoires, avec une adresse e-mail valide." }, { status: 400 });
  const d = parsed.data;
  const ok = NextResponse.json({ message: "Merci, votre message est bien arrivé. On vous répond par e-mail." });
  if (d.site) return ok; // robot (honeypot)

  // Turnstile (Cloudflare) : jeton vérifié côté serveur quand un secret est
  // configuré ; sans secret, le formulaire reste utilisable sans friction.
  if (!(await verifierHumain(d.turnstile))) {
    return NextResponse.json({ error: "Vérification anti-robot échouée, réessayez." }, { status: 403 });
  }

  // Pièces jointes facultatives : mêmes garde-fous côté serveur que côté
  // client (format, nombre, taille totale).
  const brutes = fd.getAll("pieces").filter((x): x is File => x instanceof File && x.size > 0);
  if (brutes.length > NB_PIECES_MAX) {
    return NextResponse.json({ error: "Trop de fichiers : " + NB_PIECES_MAX + " maximum." }, { status: 400 });
  }
  if (brutes.reduce((a, f) => a + f.size, 0) > LIMITE_PIECES) {
    return NextResponse.json({ error: "La limite totale des pièces jointes est de 5 Mo." }, { status: 400 });
  }
  if (brutes.some((f) => !mimePieceAutorise(f.type))) {
    return NextResponse.json({ error: "Format de pièce jointe non accepté (PDF, JPEG, PNG ou WebP)." }, { status: 400 });
  }

  const db = authAdmin();
  const { ipHash } = await clientFingerprint();
  if (ipHash) {
    const depuis = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await db.from("contact_messages").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", depuis);
    if ((count ?? 0) >= 5) return NextResponse.json({ error: "Trop de messages envoyés. Réessayez dans une heure." }, { status: 429 });
  }

  const email = normalizeEmail(d.email);
  const { data: row, error } = await db.from("contact_messages").insert({
    prenom: d.prenom, nom: d.nom, email, sujet: d.sujet, message: d.message, ip_hash: ipHash,
  }).select("id").single();
  if (error || !row) return NextResponse.json({ error: "Envoi impossible, réessayez plus tard." }, { status: 500 });

  // Dépôt des pièces (bucket privé) : silencieux côté visiteur, signalé
  // dans la copie équipe si un fichier n'a pas pu être enregistré.
  const pieces = brutes.length ? await deposerPiecesContact({ messageId: row.id, fichiers: brutes }) : { deposees: [], echouees: [] };

  const libelle = SUJETS.find((s) => s.v === d.sujet)?.l ?? d.sujet;
  const objet = "[Contact · " + libelle + "] " + d.prenom + " " + d.nom;

  // Résumé des pièces pour la copie équipe (le visiteur ne voit rien).
  const notePieces = brutes.length
    ? "\n\nPièces jointes : " + (pieces.deposees.join(", ") || "aucune") +
      (pieces.echouees.length ? " (non enregistrées : " + pieces.echouees.join(", ") + ")" : "")
    : "";
  const messageEquipe = d.message + notePieces;

  // Les demandes presse arrivent (et sont accusées) sur presse@dataparl.fr.
  const boite = d.sujet === "presse" ? "presse@dataparl.fr" : "hello@dataparl.fr";

  // 1. Le message arrive dans la webmail (Reçus) ; « Répondre » vise l'expéditeur.
  await db.from("emails").insert({
    direction: "in", communication_type: "contact", from_addr: d.prenom + " " + d.nom + " <" + email + ">",
    to_addr: boite, reply_to: email, subject: objet, body_text: messageEquipe,
    folder: "inbox", read: false, source: "site",
  });

  // 2. Accusé de réception à l'expéditeur.
  await accuserReception({ to: email, from: boite, objet: libelle, extrait: d.message, prenom: d.prenom, contact: true });

  // 3. Copie vers le canal Slack #contact (archive de l'équipe).
  await copieSlack(SLACK_CONTACT, {
    subject: objet, titre: libelle,
    corpsHtml: "<p><strong>" + esc(d.prenom) + " " + esc(d.nom) + "</strong> &lt;" + esc(email) + "&gt;</p><p style=\"white-space:pre-wrap;line-height:1.6\">" + esc(messageEquipe) + "</p>",
    text: libelle + "\n" + d.prenom + " " + d.nom + " <" + email + ">\n\n" + messageEquipe,
  });

  // 4. Copie facultative vers une boîte externe (variable CONTACT_INBOX).
  if (CONTACT_INBOX) {
    await expedier({
      to: [CONTACT_INBOX], replyTo: email, subject: objet, titre: libelle, type: "transactionnel",
      corpsHtml: "<p><strong>" + esc(d.prenom) + " " + esc(d.nom) + "</strong> &lt;" + esc(email) + "&gt;</p><p style=\"white-space:pre-wrap;line-height:1.6\">" + esc(messageEquipe) + "</p>",
      text: libelle + "\n" + d.prenom + " " + d.nom + " <" + email + ">\n\n" + messageEquipe,
      pied: "Message reçu via le formulaire de contact DataParl'. Répondez directement à cet e-mail.",
    });
  }

  return ok;
}
