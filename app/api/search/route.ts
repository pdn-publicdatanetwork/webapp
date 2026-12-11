import { NextResponse } from "next/server";
import { authAdmin } from "@/lib/supabaseAdmin";
import { utilisateur } from "@/lib/userAuth";
import { rechercherSite } from "@/lib/rechercheSite";

export const dynamic = "force-dynamic";

// GET /api/search?q=…&limit=8 : élus, collaborateurs, groupes, départements,
// chambres et pages, groupés par type (champ « groupe » de chaque résultat).
// Le menu plein écran demande jusqu'à 30 résultats (5 par catégorie).
// Chaque recherche est journalisée dans recherches_logs (best effort :
// terme, nombre de résultats, compte si la session est transmise).
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  const limite = Math.min(Math.max(Number(u.get("limit")) || 8, 1), 30);
  const terme = u.get("q") ?? "";
  try {
    const resultats = await rechercherSite(terme, limite);
    void journaliser(req, terme, resultats.length);
    return NextResponse.json({ resultats }, { headers: { "Cache-Control": "public, s-maxage=600" } });
  } catch {
    return NextResponse.json({ resultats: [] }, { status: 503 });
  }
}

// Suivi des recherches du menu : jamais bloquant, la session n'est vérifiée
// que si l'en-tête Authorization est présente (comptes connectés).
async function journaliser(req: Request, terme: string, nombre: number) {
  if (!terme.trim()) return;
  try {
    const compte = (req.headers.get("authorization") ?? "").startsWith("Bearer ")
      ? await utilisateur(req).catch(() => null)
      : null;
    await authAdmin().from("recherches_logs").insert({
      terme: terme.slice(0, 200),
      nombre_resultats: nombre,
      compte: compte?.email ?? null,
      ip: (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim().slice(0, 100) || null,
      user_agent: (req.headers.get("user-agent") ?? "").slice(0, 300) || null,
    });
  } catch { /* journal best effort : jamais bloquer la réponse */ }
}
