import { NextResponse } from "next/server";
import { utilisateur } from "@/lib/userAuth";

export const dynamic = "force-dynamic";

// Enregistre une page vue d'un compte connecté (appelé par PageTrace).
// P0 du 14/12/2026 : l'écriture passait par le REST du projet Supabase auth
// (402 depuis le 11/12) : plus aucune page vue n'était enregistrée depuis le
// 11/12. Écrit maintenant dans la table pages_vues de la base D1
// dataparl-services (liaison DATAPARL_SERVICES, mêmes conventions que
// lib/emailsD1.ts). Route seule ; l'IP et la page d'origine (page précédente
// interne ou referer externe) sont enregistrées ; purge automatique
// au-delà de 90 jours.

const CHEMIN = /^\/[a-z0-9/_-]*$/i;
const ORIGINE = /^(https?:\/\/[a-z0-9:./?=&%#_-]{1,300}|\/[a-z0-9/_-]{0,299})$/i;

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
  if (!d1) throw new Error("pages-vues : liaison DATAPARL_SERVICES absente du worker (wrangler.jsonc)");
  return d1;
}

export async function POST(req: Request) {
  const user = await utilisateur(req);
  if (!user) return NextResponse.json({ error: "non_connecte" }, { status: 401 });

  let corps: { chemin?: string; origine?: string | null };
  try { corps = await req.json(); } catch {
    return NextResponse.json({ error: "requete_invalide" }, { status: 400 });
  }
  const chemin = corps.chemin ?? "";
  if (!CHEMIN.test(chemin) || chemin.length < 1) {
    return NextResponse.json({ error: "chemin_invalide" }, { status: 400 });
  }
  const origine = corps.origine && ORIGINE.test(corps.origine) ? corps.origine.slice(0, 300) : null;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

  const d1 = await base();
  await d1
    .prepare("INSERT INTO pages_vues (user_id, chemin, le, ip, origine) VALUES (?, ?, ?, ?, ?)")
    .bind(user.id, chemin, new Date().toISOString(), ip, origine)
    .all();

  // Purge : au-delà de 90 jours, effacé (peu coûteux, exécuté à chaque page vue).
  await d1
    .prepare("DELETE FROM pages_vues WHERE le < ?")
    .bind(new Date(Date.now() - 90 * 86400_000).toISOString())
    .all();

  return NextResponse.json({ ok: true });
}
