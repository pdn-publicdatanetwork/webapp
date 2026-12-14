import { NextResponse } from "next/server";
import { audit, checkAdmin, refus } from "@/lib/adminAuth";
type LiaisonServices = {
  DATAPARL_SERVICES?: {
    prepare(sql: string): {
      bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> };
    };
  };
};

async function baseServices(): Promise<NonNullable<LiaisonServices["DATAPARL_SERVICES"]>> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: LiaisonServices };
  const d1 = env.DATAPARL_SERVICES;
  if (!d1) throw new Error("liaison DATAPARL_SERVICES absente du worker (wrangler.jsonc)");
  return d1;
}
import { contenuPiece, deposerPiece, mimePieceAutorise, TAILLE_PIECE_MAX } from "@/lib/associationPieces";
import { prevenirAssociation } from "@/lib/association";

export const dynamic = "force-dynamic";

// Consultation et dépôt admin des pièces justificatives d'association.
// GET : télécharge une pièce (jamais d'URL publique, session admin).
// POST : l'admin joint lui-même une pièce (reçue par exemple via le
// formulaire de contact), puis tranche dans la file habituelle.

export async function GET(req: Request) {
  const a = await checkAdmin(req);
  if (!a.ok) return refus(a);
  if (!a.modules.includes("comptes")) return NextResponse.json({ error: "accès refusé" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const piece = await contenuPiece(id);
  if (!piece) return NextResponse.json({ error: "pièce introuvable" }, { status: 404 });
  return new Response(piece.bytes, {
    headers: {
      "Content-Type": piece.mime,
      "Content-Disposition": 'attachment; filename="' + piece.nom.replace(/[^a-zA-Z0-9._-]/g, "_") + '"',
      "Cache-Control": "private, no-store",
    },
  });
}

export async function POST(req: Request) {
  const a = await checkAdmin(req);
  if (!a.ok) return refus(a);
  if (!a.modules.includes("comptes")) return NextResponse.json({ error: "accès refusé" }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const demandeId = String(form?.get("demande_id") ?? "");
  const fichier = form?.get("fichier");
  if (!form || !demandeId || !(fichier instanceof File) || !fichier.size || fichier.size > TAILLE_PIECE_MAX || !mimePieceAutorise(fichier.type)) {
    return NextResponse.json({ error: "paramètres invalides (PDF, JPEG ou PNG, 5 Mo maximum)" }, { status: 400 });
  }
  const db = await baseServices();
  const demandeReponse = await db.prepare("SELECT id, user_id, collab_id, collab_slug, statut FROM associations_fiches WHERE id = ? LIMIT 1").bind(demandeId)
    .all<{ id: string; user_id: string; collab_id: string; collab_slug: string; statut: string }>();
  const demande = demandeReponse.results?.[0];
  if (!demande) return NextResponse.json({ error: "demande introuvable" }, { status: 404 });

  const r = await deposerPiece({
    demandeId: demande.id, userId: demande.user_id, collabId: demande.collab_id,
    nom: fichier.name || "piece", mime: fichier.type, bytes: await fichier.arrayBuffer(), deposePar: "admin",
  });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 500 });
  const maintenant = new Date().toISOString();
  if (demande.statut !== "verifie") {
    await db.prepare("UPDATE associations_fiches SET statut = 'piece_jointe', maj_le = ? WHERE id = ?").bind(maintenant, demande.id).all();
  }
  await db.prepare("INSERT INTO associations_journal (user_id, collab_id, evenement, detail, le) VALUES (?, ?, 'piece_admin', ?, ?)")
    .bind(demande.user_id, demande.collab_id, JSON.stringify({ piece_id: r.id }), maintenant).all();
  await prevenirAssociation("piece_admin", demande.collab_slug).catch(() => {});
  await audit(a, "association.piece_admin", demande.id);
  return NextResponse.json({ ok: true });
}
