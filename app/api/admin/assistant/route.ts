import { avecAdmin, EDITION } from "@/lib/adminRoute";
import { authAdmin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

type QuestionAssistant = { question: string; reponse: string; statut: string; duree_ms: number | null; compte: string | null; ip: string | null; cree_le: string };
type Recherche = { terme: string; nombre_resultats: number | null; compte: string | null; ip: string | null; cree_le: string };

// Suivi du DataParl' Assistant et des recherches du menu : dernières questions
// posées (réponse, statut, durée, compte) et dernières recherches classiques.
// Les journaux vivent dans la base d'authentification (assistant_logs,
// recherches_logs), alimentés par /api/assistant et /api/search.
export async function GET(req: Request) {
  return avecAdmin(req, async () => {
    const db = authAdmin();
    const depuis = new Date(Date.now() - 86_400_000).toISOString();

    const [questions, recherches, questions24, recherches24] = await Promise.all([
      db.from("assistant_logs").select("question,reponse,statut,duree_ms,compte,ip,cree_le").order("cree_le", { ascending: false }).limit(50),
      db.from("recherches_logs").select("terme,nombre_resultats,compte,ip,cree_le").order("cree_le", { ascending: false }).limit(100),
      db.from("assistant_logs").select("id", { count: "exact", head: true }).gte("cree_le", depuis),
      db.from("recherches_logs").select("id", { count: "exact", head: true }).gte("cree_le", depuis),
    ]);

    return {
      questions: (questions.data ?? []) as QuestionAssistant[],
      recherches: (recherches.data ?? []) as Recherche[],
      questions_24h: questions24.count ?? 0,
      recherches_24h: recherches24.count ?? 0,
    };
  }, EDITION);
}
