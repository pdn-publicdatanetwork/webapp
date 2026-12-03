import { NextResponse } from "next/server";
import { z } from "zod";
import { clientFingerprint } from "@/lib/consent";
import { authAdmin } from "@/lib/supabaseAdmin";

// Suivi d'usage des formulaires DataForm' (drop-off par étape) : étape vue,
// étape quittée (avec sa durée), abandon de page, parcours terminé. Aucune
// donnée personnelle : seulement le nom du formulaire, l'étape, la durée et
// le hash d'IP (anti-abus, même empreinte que /api/contact). Écriture via
// service_role uniquement ; la table dataform_evenements n'est jamais
// exposée à anon/authenticated.

const Corps = z.object({
  formulaire: z.enum(["contact", "enquete"]),
  evenement: z.enum(["step_view", "step_exit", "page_exit", "parcours_termine"]),
  etape: z.string().trim().min(1).max(40),
  duree_ms: z.number().int().min(0).max(3_600_000).optional(),
});

export async function POST(req: Request) {
  const parsed = Corps.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "événement invalide" }, { status: 400 });
  const d = parsed.data;

  const db = authAdmin();
  const { ipHash } = await clientFingerprint();
  // Un parcours complet émet ~25 événements : la limite laisse passer
  // quelques parcours ralentis sans laisser un script inonder la table.
  if (ipHash) {
    const depuis = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await db.from("dataform_evenements").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", depuis);
    if ((count ?? 0) >= 100) return NextResponse.json({ error: "Trop de requêtes." }, { status: 429 });
  }

  const { error } = await db.from("dataform_evenements").insert({
    formulaire: d.formulaire, evenement: d.evenement, etape: d.etape,
    duree_ms: d.duree_ms ?? null, ip_hash: ipHash,
  });
  if (error) return NextResponse.json({ error: "insertion impossible" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
