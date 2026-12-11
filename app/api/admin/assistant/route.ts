import { avecAdmin, EDITION, erreur } from "@/lib/adminRoute";
import { authAdmin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

type QuestionAssistant = { question: string; reponse: string; statut: string; duree_ms: number | null; compte: string | null; ip: string | null; cree_le: string; vote: string | null; detail_erreur: string | null };
type Recherche = { terme: string; nombre_resultats: number | null; compte: string | null; ip: string | null; cree_le: string };
export type ConfigAssistant = { quota_compte_24h: number; quota_global_24h: number; tarif_entree_million: number; tarif_sortie_million: number; actif: boolean; maj_le: string };

// Suivi du DataParl' Assistant et des recherches du menu : dernières questions
// posées (réponse, statut, durée, compte, cause d'erreur), dernières
// recherches classiques, configuration des quotas et coût estimé du jour.
// Les journaux vivent dans la base d'authentification (assistant_logs,
// recherches_logs, assistant_config), alimentés par /api/assistant et
// /api/search.
export async function GET(req: Request) {
  return avecAdmin(req, async () => {
    const db = authAdmin();
    const depuis = new Date(Date.now() - 86_400_000).toISOString();

    const [questions, recherches, questions24, recherches24, jetons, config] = await Promise.all([
      db.from("assistant_logs").select("question,reponse,statut,vote,detail_erreur,duree_ms,compte,ip,cree_le").order("cree_le", { ascending: false }).limit(50),
      db.from("recherches_logs").select("terme,nombre_resultats,compte,ip,cree_le").order("cree_le", { ascending: false }).limit(100),
      db.from("assistant_logs").select("id", { count: "exact", head: true }).gte("cree_le", depuis),
      db.from("recherches_logs").select("id", { count: "exact", head: true }).gte("cree_le", depuis),
      db.from("assistant_logs").select("tokens_entree,tokens_sortie").gte("cree_le", depuis),
      db.from("assistant_config").select("quota_compte_24h,quota_global_24h,tarif_entree_million,tarif_sortie_million,actif,maj_le").eq("id", 1).maybeSingle(),
    ]);

    const lignes = (jetons.data ?? []) as { tokens_entree: number | null; tokens_sortie: number | null }[];
    const entree = lignes.reduce((s, l) => s + (l.tokens_entree ?? 0), 0);
    const sortie = lignes.reduce((s, l) => s + (l.tokens_sortie ?? 0), 0);
    const c = (config.data ?? null) as ConfigAssistant | null;
    const tarifEntree = c ? Number(c.tarif_entree_million) : 2;
    const tarifSortie = c ? Number(c.tarif_sortie_million) : 6;

    return {
      questions: (questions.data ?? []) as QuestionAssistant[],
      recherches: (recherches.data ?? []) as Recherche[],
      questions_24h: questions24.count ?? 0,
      recherches_24h: recherches24.count ?? 0,
      config: c,
      cout_24h: { entree, sortie, euros: Math.round((entree / 1_000_000 * tarifEntree + sortie / 1_000_000 * tarifSortie) * 100) / 100 },
    };
  }, EDITION);
}

// Mise à jour de la configuration : quotas, tarifs au million de tokens et
// interrupteur. Les valeurs invalides sont rejetées une par une.
export async function POST(req: Request) {
  return avecAdmin(req, async () => {
    const corps = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!corps) return erreur(400, "requete_invalide");
    const entier = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;
    const decimal = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null;
    const quotaCompte = entier(corps.quota_compte_24h, 0, 100_000);
    const quotaGlobal = entier(corps.quota_global_24h, 0, 10_000_000);
    const tarifEntree = decimal(corps.tarif_entree_million, 0, 10_000);
    const tarifSortie = decimal(corps.tarif_sortie_million, 0, 10_000);
    const actif = typeof corps.actif === "boolean" ? corps.actif : null;
    if (quotaCompte === null || quotaGlobal === null || tarifEntree === null || tarifSortie === null || actif === null) return erreur(400, "valeurs_invalides");
    const { error } = await authAdmin().from("assistant_config").update({
      quota_compte_24h: quotaCompte,
      quota_global_24h: quotaGlobal,
      tarif_entree_million: tarifEntree,
      tarif_sortie_million: tarifSortie,
      actif,
      maj_le: new Date().toISOString(),
    }).eq("id", 1);
    if (error) return erreur(500, "enregistrement_impossible");
    return { ok: true };
  }, EDITION);
}
