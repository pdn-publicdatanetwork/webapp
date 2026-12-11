import { NextResponse } from "next/server";
import { authAdmin } from "@/lib/supabaseAdmin";
import { secretOptionnel } from "@/lib/env";

export const dynamic = "force-dynamic";

// POST /api/assistant : relais vers l'agent Mistral « dataparl-assistant »
// (endpoint /v1/agents/completions). Prototype du CDC DataParl' Assistant :
// la recherche classique ne dépend jamais du modèle, aucun appel n'est
// déclenché sur simple frappe et l'assistant reste indépendant du mode
// maintenance. La clé d'API (secret MISTRAL_API_KEY) et l'identifiant de
// l'agent (var MISTRAL_AGENT_ID) sont posés côté Worker : absents, la
// route répond 503 sans détailler la cause. Aucun message du moteur ni
// consigne de l'agent ne sort du serveur ; les échanges sont journalisés
// dans assistant_logs (best effort, projet auth).

const MAX_MESSAGES = 20;
const MAX_CARACTERES = 2_000;

// Limite simple en mémoire : dix questions par minute et par adresse,
// best effort entre les isolates (le compteur vit par isolate).
const fenetres = new Map<string, number[]>();
function autorise(ip: string) {
  const maintenant = Date.now();
  const anciennes = (fenetres.get(ip) ?? []).filter((t) => maintenant - t < 60_000);
  if (anciennes.length >= 10) { fenetres.set(ip, anciennes); return false; }
  anciennes.push(maintenant);
  fenetres.set(ip, anciennes);
  if (fenetres.size > 1_000) fenetres.clear();
  return true;
}

type EntreeJournal = { question: string; reponse: string; statut: string; dureeMs: number; ip: string; agent: string };
async function journaliser(e: EntreeJournal) {
  try {
    await authAdmin().from("assistant_logs").insert({
      question: e.question.slice(0, MAX_CARACTERES),
      reponse: e.reponse.slice(0, MAX_CARACTERES),
      statut: e.statut,
      duree_ms: e.dureeMs,
      ip: e.ip.slice(0, 100),
      user_agent: e.agent.slice(0, 300),
    });
  } catch { /* journal best effort : jamais bloquer la réponse */ }
}

export async function POST(req: Request) {
  const cle = secretOptionnel("MISTRAL_API_KEY");
  const agentId = process.env.MISTRAL_AGENT_ID ?? "";
  if (!cle || !agentId) return NextResponse.json({ error: "assistant_indisponible" }, { status: 503 });

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  if (ip && !autorise(ip)) return NextResponse.json({ error: "trop_de_questions" }, { status: 429 });

  let messages: { role: string; content: string }[] = [];
  try {
    const corps = await req.json() as { messages?: unknown };
    if (!Array.isArray(corps.messages) || corps.messages.length === 0 || corps.messages.length > MAX_MESSAGES) throw new Error();
    messages = corps.messages.map((m) => {
      if (!m || typeof m !== "object") throw new Error();
      const o = m as { role?: unknown; content?: unknown };
      if (o.role !== "user" && o.role !== "assistant") throw new Error();
      if (typeof o.content !== "string" || !o.content.trim() || o.content.length > MAX_CARACTERES) throw new Error();
      return { role: o.role as string, content: o.content.trim() };
    });
    if (messages[messages.length - 1].role !== "user") throw new Error();
  } catch {
    return NextResponse.json({ error: "requete_invalide" }, { status: 400 });
  }

  const question = messages[messages.length - 1].content;
  const agent = req.headers.get("user-agent") ?? "";
  const debut = Date.now();
  try {
    const moteur = await fetch("https://api.mistral.ai/v1/agents/completions", {
      method: "POST",
      headers: { "Authorization": "Bearer " + cle, "Content-Type": "application/json" },
      body: JSON.stringify({ agent_id: agentId, messages }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!moteur.ok) throw new Error();
    const donnees = await moteur.json() as { choices?: { message?: { content?: unknown } }[] };
    const contenu = donnees.choices?.[0]?.message?.content;
    const texte = typeof contenu === "string" ? contenu : "";
    if (!texte.trim()) throw new Error();
    void journaliser({ question, reponse: texte, statut: "ok", dureeMs: Date.now() - debut, ip, agent });
    return NextResponse.json({ reponse: texte }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    void journaliser({ question, reponse: "", statut: "erreur", dureeMs: Date.now() - debut, ip, agent });
    return NextResponse.json({ error: "assistant_indisponible" }, { status: 502 });
  }
}
