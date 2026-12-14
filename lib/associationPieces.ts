import "server-only";

// Pièces justificatives d'association (fallback sans adresse
// parlementaire) : badge/carte AN ou Sénat, contrat, capture de la
// messagerie interne... Dépôt par l'utilisateur (api/compte/association/
// piece) ou par l'admin (api/admin/matchprofile/piece). Migration du
// 14/12/2026 : lignes dans la base D1 dataparl-services (liaison
// DATAPARL_SERVICES), fichiers dans le bucket R2 PRIVÉ pieces-association
// (liaison PIECES_ASSOCIATION, région européenne) ; jamais d'URL publique,
// la consultation passe par une session admin. Purge : dès la décision, et
// au plus tard 30 jours après le dépôt.

export const BUCKET_PIECES = "pieces-association";
export const TAILLE_PIECE_MAX = 5 * 1024 * 1024;
const PURGE_JOURS = 30;

const EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};

// Liaisons du worker (wrangler.jsonc) : D1 dataparl-services et bucket R2
// privé pieces-association. Mêmes conventions que lib/comptesD1.ts.
type LiaisonsPieces = {
  DATAPARL_SERVICES?: {
    prepare(sql: string): {
      bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> };
    };
  };
  PIECES_ASSOCIATION?: {
    put(cle: string, valeur: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
    get(cle: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
    delete(cle: string): Promise<unknown>;
  };
};

async function liaisons(): Promise<{ d1: NonNullable<LiaisonsPieces["DATAPARL_SERVICES"]>; r2: NonNullable<LiaisonsPieces["PIECES_ASSOCIATION"]> }> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: LiaisonsPieces };
  const d1 = env.DATAPARL_SERVICES;
  const r2 = env.PIECES_ASSOCIATION;
  if (!d1) throw new Error("associationPieces : liaison DATAPARL_SERVICES absente du worker (wrangler.jsonc)");
  if (!r2) throw new Error("associationPieces : liaison PIECES_ASSOCIATION absente du worker (wrangler.jsonc)");
  return { d1, r2 };
}

function epuissantes(n: number): string {
  return "(" + Array<string>(n).fill("?").join(", ") + ")";
}

export function mimePieceAutorise(mime: string): boolean {
  return mime in EXT;
}

export async function deposerPiece(p: {
  demandeId: string; userId: string; collabId: string; nom: string;
  mime: string; bytes: ArrayBuffer; deposePar: "utilisateur" | "admin";
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!mimePieceAutorise(p.mime)) return { ok: false, error: "format non accepté" };
  const ext = EXT[p.mime];
  const chemin = p.demandeId + "/" + crypto.randomUUID() + "." + ext;
  const { d1, r2 } = await liaisons();
  await r2.put(chemin, p.bytes, { httpMetadata: { contentType: p.mime } });
  const id = crypto.randomUUID();
  const maintenant = new Date().toISOString();
  try {
    await d1.prepare("INSERT INTO associations_pieces (id, demande_id, user_id, collab_id, chemin, nom, type_mime, taille, depose_par, cree_le) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, p.demandeId, p.userId, p.collabId, chemin, p.nom.slice(0, 120), p.mime, p.bytes.byteLength, p.deposePar, maintenant).all();
  } catch {
    await r2.delete(chemin).catch(() => {});
    return { ok: false, error: "enregistrement impossible" };
  }
  return { ok: true, id };
}

// Dernière pièce active de chaque demande d'une liste (pour la file admin).
export async function piecesDesDemandes(demandeIds: string[]): Promise<Map<string, { id: string; nom: string; cree_le: string }>> {
  const map = new Map<string, { id: string; nom: string; cree_le: string }>();
  if (!demandeIds.length) return map;
  const { d1 } = await liaisons();
  for (let i = 0; i < demandeIds.length; i += 90) {
    const tranche = demandeIds.slice(i, i + 90);
    const reponse = await d1
      .prepare("SELECT id, demande_id, nom, cree_le FROM associations_pieces WHERE demande_id IN " + epuissantes(tranche.length) + " AND supprime_le IS NULL ORDER BY cree_le DESC")
      .bind(...tranche).all<{ id: string; demande_id: string; nom: string; cree_le: string }>();
    for (const p of reponse.results ?? []) {
      if (!map.has(p.demande_id)) map.set(p.demande_id, { id: p.id, nom: p.nom, cree_le: p.cree_le });
    }
  }
  return map;
}

// Contenu d'une pièce, pour la consultation admin (téléchargement).
export async function contenuPiece(pieceId: string): Promise<{ bytes: ArrayBuffer; mime: string; nom: string } | null> {
  const { d1, r2 } = await liaisons();
  const reponse = await d1.prepare("SELECT chemin, nom, type_mime FROM associations_pieces WHERE id = ? AND supprime_le IS NULL LIMIT 1")
    .bind(pieceId).all<{ chemin: string; nom: string; type_mime: string }>();
  const piece = (reponse.results ?? [])[0];
  if (!piece) return null;
  const objet = await r2.get(piece.chemin);
  if (!objet) return null;
  return { bytes: await objet.arrayBuffer(), mime: piece.type_mime, nom: piece.nom };
}

// Supprime les fichiers d'une demande et marque les lignes purgées.
export async function purgerPiecesDemande(demandeId: string): Promise<void> {
  const { d1, r2 } = await liaisons();
  const reponse = await d1.prepare("SELECT id, chemin FROM associations_pieces WHERE demande_id = ? AND supprime_le IS NULL")
    .bind(demandeId).all<{ id: string; chemin: string }>();
  const lignes = reponse.results ?? [];
  if (!lignes.length) return;
  await Promise.all(lignes.map((l) => r2.delete(l.chemin).catch(() => {})));
  await d1.prepare("UPDATE associations_pieces SET supprime_le = ? WHERE id IN " + epuissantes(lignes.length))
    .bind(new Date().toISOString(), ...lignes.map((l) => l.id)).all();
}

// Purge opportuniste au chargement de la file admin : toute pièce de plus
// de 30 jours sans décision disparaît (fichier + ligne marquée).
export async function purgerPiecesAnciennes(): Promise<void> {
  const limite = new Date(Date.now() - PURGE_JOURS * 86400_000).toISOString();
  const { d1 } = await liaisons();
  const reponse = await d1.prepare("SELECT DISTINCT demande_id FROM associations_pieces WHERE supprime_le IS NULL AND cree_le < ? LIMIT 200")
    .bind(limite).all<{ demande_id: string }>();
  for (const l of reponse.results ?? []) await purgerPiecesDemande(l.demande_id);
}
