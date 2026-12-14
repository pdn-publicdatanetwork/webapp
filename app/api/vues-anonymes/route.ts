import { NextResponse } from "next/server";
import { baseServices } from "@/lib/communicationD1";

export const dynamic = "force-dynamic";

// POST /api/vues-anonymes — page vue d'un visiteur SANS compte (appelé par
// PageTrace uniquement après consentement de mesure d'audience). L'identifiant
// du visiteur est un uuid local (localStorage, jamais associé à un compte),
// l'IP et le user-agent sont captés côté serveur. Conservation 90 jours,
// consultation réservée à l'admin (fiches /admin/users/anon/<visiteur>).
// Depuis le tour 19 (14/12/2026) : écrit dans la table vues_anonymes de la
// base D1 dataparl-services (liaison DATAPARL_SERVICES, mêmes conventions que
// lib/communicationD1) : l'ancien REST Supabase auth est en 402 depuis le
// 11/12 et plus aucune vue audience n'était enregistrée.

const CHEMIN = /^\/[a-z0-9/_-]*$/i;
const ORIGINE = /^(https?:\/\/[a-z0-9:./?=&%#_-]{1,300}|\/[a-z0-9/_-]{0,299})$/i;
const VISITEUR = /^[a-z0-9-]{8,40}$/;

export async function POST(req: Request) {
  let corps: { chemin?: string; origine?: string | null; visiteur?: string };
  try { corps = await req.json(); } catch {
    return NextResponse.json({ error: "requete_invalide" }, { status: 400 });
  }
  const chemin = corps.chemin ?? "";
  const visiteur = corps.visiteur ?? "";
  if (!CHEMIN.test(chemin) || chemin.length < 1 || !VISITEUR.test(visiteur)) {
    return NextResponse.json({ error: "requete_invalide" }, { status: 400 });
  }
  const origine = corps.origine && ORIGINE.test(corps.origine) ? corps.origine.slice(0, 300) : null;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const ua = req.headers.get("user-agent")?.slice(0, 400) ?? null;

  const d1 = await baseServices();

  // Dédoublonnage : la même page vue par le même visiteur dans les 10 minutes
  // est ignorée (retours arrière, rechargements) et bloque le spam simple.
  const deja = await d1
    .prepare("SELECT id FROM vues_anonymes WHERE visiteur = ? AND chemin = ? AND le >= ? LIMIT 1")
    .bind(visiteur, chemin, new Date(Date.now() - 10 * 60_000).toISOString())
    .all<{ id: number }>();
  if ((deja.results ?? []).length) return NextResponse.json({ ok: true, deduplique: true });

  await d1
    .prepare("INSERT INTO vues_anonymes (visiteur, chemin, origine, ip, user_agent, le) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(visiteur, chemin, origine, ip, ua, new Date().toISOString())
    .all();

  // Purge : au-delà de 90 jours, effacé.
  await d1
    .prepare("DELETE FROM vues_anonymes WHERE le < ?")
    .bind(new Date(Date.now() - 90 * 86400_000).toISOString())
    .all();

  return NextResponse.json({ ok: true });
}
