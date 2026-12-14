import { avecAdmin } from "@/lib/adminRoute";

export const dynamic = "force-dynamic";

// Journal des téléchargements CSV de DataParl' Sheets (compte ou visiteur
// anonyme + IP), pour l'espace équipe.
// Migration D1 du 14/12/2026 : lecture dans la base D1 dataparl-services
// (liaison DATAPARL_SERVICES), plus aucun appel Supabase.
export async function GET(req: Request) {
  return avecAdmin(req, async () => {
    const feuille = (new URL(req.url).searchParams.get("feuille") ?? "").trim().slice(0, 80);
    type LiaisonServices = {
      DATAPARL_SERVICES?: {
        prepare(sql: string): {
          bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> };
        };
      };
    };
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = getCloudflareContext() as unknown as { env: LiaisonServices };
    const d1 = env.DATAPARL_SERVICES;
    if (!d1) throw new Error("admin/telechargements : liaison DATAPARL_SERVICES absente du worker (wrangler.jsonc)");
    const sql = "SELECT id, cree_le, feuille, lignes, email, ip, user_agent FROM telechargements"
      + (feuille ? " WHERE feuille LIKE '%' || ? || '%'" : "")
      + " ORDER BY cree_le DESC LIMIT 500";
    const r = await d1.prepare(sql).bind(...(feuille ? [feuille] : [])).all();
    const lignes = (r.results ?? []) as Record<string, unknown>[];
    return { total: lignes.length, telechargements: lignes };
  }, "comptes");
}
