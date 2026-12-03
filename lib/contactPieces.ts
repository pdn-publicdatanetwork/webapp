import "server-only";
import { authAdmin } from "./supabaseAdmin";

// Pièces jointes du formulaire de contact (DataForm') : capture d'écran,
// PDF, photo... Dépôt par /api/contact uniquement. Stockage dans un bucket
// PRIVÉ pieces-contact (jamais d'URL publique) ; consultation par l'équipe
// via /api/admin/contact/piece (lien temporaire). Modèle calqué sur
// lib/associationPieces.ts. Purge : avec le traitement du message, au plus
// tard 90 jours (cron quotidien /api/cron/purge-pieces-contact, 03:05 UTC).

export const BUCKET_PIECES_CONTACT = "pieces-contact";
export const LIMITE_PIECES = 5 * 1024 * 1024;
export const NB_PIECES_MAX = 10;

const EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function mimePieceAutorise(mime: string): boolean {
  return mime in EXT;
}

export type DepotPieces = {
  deposees: string[];
  echouees: string[];
};

// Dépose les pièces d'un message : upload dans le bucket, puis une ligne de
// métadonnées par fichier (contact_pieces). Une pièce qui échoue n'empêche
// jamais l'envoi du message : elle est listée dans echouees pour que la
// route puisse le signaler dans la copie équipe.
export async function deposerPiecesContact(p: {
  messageId: string;
  fichiers: File[];
}): Promise<DepotPieces> {
  const db = authAdmin();
  const deposees: string[] = [];
  const echouees: string[] = [];
  for (const f of p.fichiers) {
    const ext = EXT[f.type];
    if (!ext) {
      echouees.push(f.name.slice(0, 160));
      continue;
    }
    const chemin = p.messageId + "/" + crypto.randomUUID() + "." + ext;
    const bytes = await f.arrayBuffer();
    const { error: errUpload } = await db.storage
      .from(BUCKET_PIECES_CONTACT)
      .upload(chemin, bytes, { contentType: f.type });
    if (errUpload) {
      echouees.push(f.name.slice(0, 160));
      continue;
    }
    const { error: errRow } = await db.from("contact_pieces").insert({
      message_id: p.messageId,
      chemin,
      nom: f.name.slice(0, 160),
      type_mime: f.type,
      taille: bytes.byteLength,
    });
    if (errRow) {
      await db.storage.from(BUCKET_PIECES_CONTACT).remove([chemin]);
      echouees.push(f.name.slice(0, 160));
      continue;
    }
    deposees.push(f.name.slice(0, 160));
  }
  return { deposees, echouees };
}
