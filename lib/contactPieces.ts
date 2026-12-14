import "server-only";

// Pièces jointes du formulaire de contact (DataForm') : capture d'écran,
// PDF, photo... Dépôt par /api/contact uniquement. Migration du 14/12/2026 :
// lignes dans la base D1 dataparl-services (liaison DATAPARL_SERVICES),
// fichiers dans le bucket R2 PRIVÉ pieces-contact (liaison PIECES_CONTACT,
// région européenne) ; jamais d'URL publique, consultation par l'équipe via
// la base. Modèle calqué sur lib/associationPieces.ts. Purge : avec le
// traitement du message, au plus tard 90 jours (TODO cron, voir la PR v5).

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

type LiaisonsPieces = {
  DATAPARL_SERVICES?: {
    prepare(sql: string): {
      bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> };
    };
  };
  PIECES_CONTACT?: {
    put(cle: string, valeur: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
    delete(cle: string): Promise<unknown>;
  };
};

async function liaisons(): Promise<{ d1: NonNullable<LiaisonsPieces["DATAPARL_SERVICES"]>; r2: NonNullable<LiaisonsPieces["PIECES_CONTACT"]> }> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: LiaisonsPieces };
  const d1 = env.DATAPARL_SERVICES;
  const r2 = env.PIECES_CONTACT;
  if (!d1) throw new Error("contactPieces : liaison DATAPARL_SERVICES absente du worker (wrangler.jsonc)");
  if (!r2) throw new Error("contactPieces : liaison PIECES_CONTACT absente du worker (wrangler.jsonc)");
  return { d1, r2 };
}

// Dépose les pièces d'un message : upload dans le bucket, puis une ligne de
// métadonnées par fichier (contact_pieces). Une pièce qui échoue n'empêche
// jamais l'envoi du message : elle est listée dans echouees pour que la
// route puisse le signaler dans la copie équipe.
export async function deposerPiecesContact(p: {
  messageId: string;
  fichiers: File[];
}): Promise<DepotPieces> {
  const { d1, r2 } = await liaisons();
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
    try {
      await r2.put(chemin, bytes, { httpMetadata: { contentType: f.type } });
    } catch {
      echouees.push(f.name.slice(0, 160));
      continue;
    }
    try {
      await d1.prepare("INSERT INTO contact_pieces (id, message_id, chemin, nom, type_mime, taille, cree_le) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), p.messageId, chemin, f.name.slice(0, 160), f.type, bytes.byteLength, new Date().toISOString()).all();
    } catch {
      await r2.delete(chemin).catch(() => {});
      echouees.push(f.name.slice(0, 160));
      continue;
    }
    deposees.push(f.name.slice(0, 160));
  }
  return { deposees, echouees };
}
