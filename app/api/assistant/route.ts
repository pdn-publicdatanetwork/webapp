import { NextResponse } from "next/server";
import { authAdmin } from "@/lib/supabaseAdmin";
import { secretOptionnel } from "@/lib/env";
import { executerOutil, OUTILS_ASSISTANT, type SourceAssistant } from "@/lib/assistantOutils";

export const dynamic = "force-dynamic";

// POST /api/assistant : relais vers le modèle de l'agent « dataparl-assistant »
// avec les outils lecture seule du site (lib/assistantOutils.ts), à la
// manière d'un aperçu IA : le modèle appelle un outil, le serveur exécute
// avec les fonctions métier du site (jamais de SQL arbitraire), et la
// réponse revient avec ses sources. Le prompt de l'agent reste la source
// de vérité : la route le lit depuis la plateforme (GET /v1/agents/<id>)
// et le garde une heure en mémoire, elle ne le duplique pas. Aucun message
// du moteur ni consigne ne sort du serveur ; les échanges sont journalisés
// dans assistant_logs (best effort).

const MAX_MESSAGES = 20;
const MAX_CARACTERES = 2_000;
const MAX_TOURS_OUTILS = 3;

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

// Prompt et modèle de l'agent, gardés une heure en mémoire.
const cacheAgent: { instructions: string; modele: string; expire: number } = { instructions: "", modele: "mistral-medium-latest", expire: 0 };
async function chargerAgent(cle: string, agentId: string) {
  if (cacheAgent.instructions && cacheAgent.expire > Date.now()) return cacheAgent;
  const r = await fetch("https://api.mistral.ai/v1/agents/" + agentId, {
    headers: { "Authorization": "Bearer " + cle },
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error("agent");
  const d = await r.json() as { instructions?: unknown; model?: unknown };
  if (typeof d.instructions !== "string" || !d.instructions) throw new Error("agent");
  cacheAgent.instructions = d.instructions;
  if (typeof d.model === "string" && d.model) cacheAgent.modele = d.model;
  cacheAgent.expire = Date.now() + 3_600_000;
  return cacheAgent;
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

type MessageMoteur = { role: string; content: string | null; tool_calls?: unknown; tool_call_id?: string; name?: string };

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
    const config = await chargerAgent(cle, agentId);
    // Consigne de présentation ajoutée côté serveur : le panneau du menu
    // affiche du texte brut, les liens des sources sont portés par la
    // réponse JSON et rendus par l'interface. Le prompt métier reste
    // intégralement au registre, ce rider ne porte que le rendu.
    const presentation = "\n\n## Présentation des réponses\n\nTes réponses s'affichent telles quelles dans une interface en texte brut : n'utilise aucune syntaxe Markdown (pas de gras, pas de titres, pas de liens entre crochets). Cite les sources par leur nom : l'interface affiche elle-même les liens des sources utilisées.";
    const conversation: MessageMoteur[] = [{ role: "system", content: config.instructions + presentation }, ...messages.map((m) => ({ role: m.role, content: m.content }))];
    const sources: SourceAssistant[] = [];
    const vues = new Set<string>();
    let texte = "";
    for (let tour = 0; tour < MAX_TOURS_OUTILS; tour++) {
      const moteur = await fetch("https://api.mistral.ai/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": "Bearer " + cle, "Content-Type": "application/json" },
        body: JSON.stringify({ model: config.modele, messages: conversation, tools: OUTILS_ASSISTANT, tool_choice: "auto" }),
        signal: AbortSignal.timeout(45_000),
      });
      if (!moteur.ok) throw new Error();
      const d = await moteur.json() as { choices?: { message?: { content?: unknown; tool_calls?: unknown } }[] };
      const msg = d.choices?.[0]?.message;
      const appels = Array.isArray(msg?.tool_calls) ? msg!.tool_calls as { id?: unknown; function?: { name?: unknown; arguments?: unknown } }[] : [];
      if (appels.length) {
        conversation.push({ role: "assistant", content: typeof msg?.content === "string" ? msg.content : null, tool_calls: msg?.tool_calls });
        for (const appel of appels) {
          const nom = typeof appel.function?.name === "string" ? appel.function.name : "";
          const argsJson = typeof appel.function?.arguments === "string" ? appel.function.arguments : "{}";
          const resultat = await executerOutil(nom, argsJson);
          for (const s of resultat.sources) if (!vues.has(s.href)) { vues.add(s.href); sources.push(s); }
          conversation.push({ role: "tool", content: resultat.contenu, tool_call_id: typeof appel.id === "string" ? appel.id : "", name: nom });
        }
        continue;
      }
      texte = typeof msg?.content === "string" ? msg.content : "";
      break;
    }
    if (!texte.trim()) throw new Error();
    void journaliser({ question, reponse: texte, statut: "ok", dureeMs: Date.now() - debut, ip, agent });
    return NextResponse.json({ reponse: texte, sources: sources.slice(0, 4) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    void journaliser({ question, reponse: "", statut: "erreur", dureeMs: Date.now() - debut, ip, agent });
    return NextResponse.json({ error: "assistant_indisponible" }, { status: 502 });
  }
}
