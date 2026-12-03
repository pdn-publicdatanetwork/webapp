import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { BUCKET_PIECES_CONTACT } from "@/lib/contactPieces";
import { authAdmin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Purge quotidienne (03:05 UTC) des pièces jointes du formulaire de contact :
// supprimées dès que le message est traité ou classé spam, et au plus tard
// 90 jours après l'envoi, file d'attente saturée ou non. Les fichiers sont
// retirés du bucket privé pieces-contact, puis les lignes de contact_pieces
// disparaissent ; le message lui-même n'est jamais supprimé par ce cron.
// Une pièce dont l'objet ne peut pas être retiré du bucket reste en base et
// sera retentée au run suivant.

function autorise(req: Request): boolean {
  const s = process.env.CRON_SECRET ?? "";
  const recu = req.headers.get("authorization") ?? "";
  const attendu = `Bearer ${s}`;
  return !!s && recu.length === attendu.length && timingSafeEqual(Buffer.from(recu), Buffer.from(attendu));
}

const DELAI_MAX_MS = 90 * 24 * 3600 * 1000;

export async function GET(req: Request) {
  if (!autorise(req)) return NextResponse.json({ error: "non autorisé" }, { status: 401 });
  const db = authAdmin();
  const { data: pieces, error: errLecture } = await db.from("contact_pieces").select("id, chemin, message_id");
  if (errLecture) return NextResponse.json({ ok: false, error: errLecture.message }, { status: 500 });

  // Statuts et dates des messages concernés (sans embedding PostgREST : la
  // jointure se fait ici, en mémoire).
  const maintenant = Date.now();
  const statuts = new Map<string, { statut: string | null; created_at: string | null }>();
  const ids = (pieces ?? []).map((p) => p.message_id as string);
  if (ids.length > 0) {
    const { data: messages, error: errMessages } = await db.from("contact_messages").select("id, statut, created_at").in("id", ids);
    if (errMessages) return NextResponse.json({ ok: false, error: errMessages.message }, { status: 500 });
    for (const m of messages ?? []) statuts.set(m.id, { statut: m.statut, created_at: m.created_at });
  }

  const bilan = { candidates: 0, objets: 0, lignes: 0, erreurs: [] as string[] };
  for (const p of pieces ?? []) {
    const m = statuts.get(p.message_id);
    const aPurger =
      m?.statut === "traite" || m?.statut === "spam" ||
      !m || (m.created_at ? maintenant - new Date(m.created_at).getTime() > DELAI_MAX_MS : false);
    if (!aPurger) continue;
    bilan.candidates++;
    const { error: errObjet } = await db.storage.from(BUCKET_PIECES_CONTACT).remove([p.chemin as string]);
    if (errObjet) { bilan.erreurs.push(`objet ${p.id} : ${errObjet.message}`); continue; }
    bilan.objets++;
    const { error: errLigne } = await db.from("contact_pieces").delete().eq("id", p.id);
    if (errLigne) { bilan.erreurs.push(`ligne ${p.id} : ${errLigne.message}`); continue; }
    bilan.lignes++;
  }
  if (bilan.erreurs.length > 0) return NextResponse.json({ ok: false, ...bilan }, { status: 500 });
  return NextResponse.json({ ok: true, ...bilan });
}
