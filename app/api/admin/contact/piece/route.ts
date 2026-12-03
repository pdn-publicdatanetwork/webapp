import { audit } from "@/lib/adminAuth";
import { avecAdmin, erreur } from "@/lib/adminRoute";
import { BUCKET_PIECES_CONTACT } from "@/lib/contactPieces";
import { authAdmin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

// Lien temporaire (5 minutes) vers une pièce jointe d'un message de contact.
// Le bucket pieces-contact est privé : l'objet n'est jamais public, seul un
// membre de l'équipe (module formulaires) peut obtenir ce lien, et chaque
// consultation est tracée dans le journal d'audit.

export async function GET(req: Request) {
  return avecAdmin(req, async (a) => {
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!estUuid(id)) return erreur(400, "identifiant invalide");
    const db = authAdmin();
    const { data: piece } = await db.from("contact_pieces").select("id, chemin, nom, message_id").eq("id", id).maybeSingle();
    if (!piece) return erreur(404, "pièce introuvable");
    const { data: message } = await db.from("contact_messages").select("id").eq("id", piece.message_id).maybeSingle();
    if (!message) return erreur(404, "message introuvable");
    const { data, error } = await db.storage.from(BUCKET_PIECES_CONTACT).createSignedUrl(piece.chemin, 300);
    if (error || !data?.signedUrl) return erreur(502, "lien impossible : " + (error?.message ?? "réponse inattendue"));
    await audit(a, "contact.piece", piece.id);
    return { url: data.signedUrl, nom: piece.nom };
  }, "formulaires");
}

// Identifiant UUID nu, sans importer zod pour une simple garde.
function estUuid(v: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}
