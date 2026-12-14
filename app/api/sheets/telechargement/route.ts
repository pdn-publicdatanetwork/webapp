import { NextResponse } from "next/server";
import { utilisateur } from "@/lib/userAuth";

export const dynamic = "force-dynamic";

// Journal des téléchargements CSV de DataParl' Sheets : chaque export est
// enregistré (utilisateur connecté ou visiteur anonyme) avec l'adresse IP, pour
// l'espace équipe (liste dans l'admin, module comptes) et les compteurs
// dlJour / dlSemaine de la console Slack.
// Migration D1 du 14/12/2026 : l'écriture passait par le REST du projet
// Supabase data (402 depuis le 11/12) : le journal était silencieusement
// vide. Écrit maintenant dans la table telechargements de la base D1
// dataparl-services (liaison DATAPARL_SERVICES, mêmes conventions que
// app/api/pages-vues).

type LiaisonServices = {
  DATAPARL_SERVICES?: {
    prepare(sql: string): {
      bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> };
    };
  };
};

async function base(): Promise<NonNullable<LiaisonServices["DATAPARL_SERVICES"]>> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: LiaisonServices };
  const d1 = env.DATAPARL_SERVICES;
  if (!d1) throw new Error("telechargements : liaison DATAPARL_SERVICES absente du worker (wrangler.jsonc)");
  return d1;
}

export async function POST(req: Request) {
  const user = await utilisateur(req); // null : visiteur anonyme, journalisé aussi
  const corps = (await req.json().catch(() => ({}))) as { feuille?: unknown; lignes?: unknown };
  const feuille = typeof corps.feuille === "string" ? corps.feuille.slice(0, 80) : "";
  if (!feuille) return NextResponse.json({ error: "feuille requise" }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  const h = req.headers;
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "";
  try {
    const d1 = await base();
    await d1
      .prepare("INSERT INTO telechargements (feuille, lignes, user_id, email, ip, user_agent, cree_le) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(
        feuille,
        typeof corps.lignes === "number" && Number.isFinite(corps.lignes) ? Math.max(0, Math.min(1000000, Math.round(corps.lignes))) : 0,
        user?.id ?? null,
        (user?.email ?? "").slice(0, 200),
        ip.slice(0, 60),
        (h.get("user-agent") ?? "").slice(0, 300),
        new Date().toISOString(),
      )
      .all();
  } catch {
    // Le journal ne doit jamais bloquer un téléchargement.
  }
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
}
