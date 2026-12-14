import { NextResponse } from "next/server";
import { normalizeEmail } from "@/lib/tokens";
import { utilisateur } from "@/lib/userAuth";
import { activiteRecente, insererActivite, purgerActivite } from "@/lib/communicationD1";

export const dynamic = "force-dynamic";

// Mon activité : traces récentes sur les pages du compte (appareil et
// adresse IP), conservées 90 jours. La visite en cours est notée, puis
// l'historique est renvoyé (20 dernières lignes). Depuis le tour 14, la
// table activite_connexions vit dans dataparl-services (D1) : les écritures
// via le REST Supabase auth étaient muettes depuis le 11/12.
export async function GET(req: Request) {
  const user = await utilisateur(req);
  if (!user) return NextResponse.json({ error: "non connecté" }, { status: 401 });
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim().slice(0, 60);
  const agent = (req.headers.get("user-agent") ?? "").slice(0, 200);
  const email = normalizeEmail(user.email!);
  await insererActivite({ userId: user.id, email, ip: ip || null, agent: agent || null, type: "visite" });
  await purgerActivite(90).catch(() => {});
  const activite = await activiteRecente(user.id, 20);
  return NextResponse.json({ activite });
}
