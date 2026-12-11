import { NextResponse } from "next/server";
import { authAdmin } from "@/lib/supabaseAdmin";
import { utilisateur } from "@/lib/userAuth";

export const dynamic = "force-dynamic";

// POST /api/assistant/vote : retour d'usage ("utile" ou "inutile") porté sur
// la dernière réponse de l'Assistant pour cette question. La question n'est
// pas requise : sans elle, c'est la dernière réponse du compte qui reçoit
// l'avis. Best effort, sans impact sur les quotas.
export async function POST(req: Request) {
  const compte = await utilisateur(req);
  if (!compte) return NextResponse.json({ error: "connexion_requise" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  let avis = "";
  let question = "";
  try {
    const corps = await req.json() as { vote?: unknown; question?: unknown };
    if (corps.vote !== "utile" && corps.vote !== "inutile") return NextResponse.json({ error: "requete_invalide" }, { status: 400, headers: { "Cache-Control": "no-store" } });
    avis = corps.vote;
    if (typeof corps.question === "string") question = corps.question.slice(0, 2000);
  } catch {
    return NextResponse.json({ error: "requete_invalide" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const db = authAdmin();
    const derniere = db.from("assistant_logs").select("id").eq("compte", compte.email ?? "").order("cree_le", { ascending: false }).limit(1);
    const cible = question ? await derniere.eq("question", question) : await derniere;
    const id = cible.data?.[0]?.id;
    if (id) await db.from("assistant_logs").update({ vote: avis }).eq("id", id);
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  }
}
