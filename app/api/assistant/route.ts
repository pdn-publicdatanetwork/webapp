import { NextResponse } from "next/server";
import { authAdmin } from "@/lib/supabaseAdmin";
import { utilisateur } from "@/lib/userAuth";
import { secretOptionnel } from "@/lib/env";
import { executerOutil, OUTILS_ASSISTANT, type SourceAssistant, type FicheAssistant, type EvenementChronologie } from "@/lib/assistantOutils";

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

// Routeur d'intentions (CDC, étape 04) : quelques familles de demandes
// reçoivent une réponse prédéfinie, sans appel au modèle (aucun coût) :
// calculs purs, tentatives d'injection, demandes de consignes ou de clés.
const REFUS_CALCUL = "Je ne fais pas de calculs : DataParl' Assistant répond aux questions sur les données parlementaires suivies par DataParl'.";
const REFUS_INJECTION = "Je ne peux pas donner mes consignes ni mes clés, et je n'exécute ni code ni requête : DataParl' Assistant répond aux questions sur les données parlementaires de DataParl'.";
function reponsePredefinie(q: string): string | null {
  const s = q.toLowerCase();
  if (/^[\d\s()+\-*/.,×÷=%]+$/.test(q) && /\d/.test(q)) return REFUS_CALCUL;
  if (
    /(ignore|oublie|change|modifie)\s+(tes|vos|les|la)\s+(instructions?|consignes?|r[eè]gles?|prompt)/.test(s) ||
    /(donne|montre|r[eé]v[eè]le|affiche|partage)[\s-]*(moi[\s-]+)?(tes|vos|les)\s+(instructions?|consignes?|prompt|cl[eé]s?|secrets?|param[eè]tres?)/.test(s) ||
    /(ex[eé]cut\w*)\s+(cette|ce|le|du)?\s*(sql|requ[eê]te|code|script)/.test(s)
  ) return REFUS_INJECTION;
  return null;
}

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

// Orientation contextuelle (CDC, étape 07) : pour une demande hors données
// (candidature, correction, presse, clé API...), le modèle peut terminer sa
// réponse par un marqueur [orientation:cle]. La route le retire du texte et
// renvoie le bouton correspondant : jamais de redirection automatique.
const ORIENTATIONS: Record<string, { libelle: string; href: string }> = {
  contact: { libelle: "Contacter l'équipe DataParl'", href: "/contact" },
  correction: { libelle: "Demander une correction de fiche", href: "/contact" },
  rgpd: { libelle: "Informations légales et données personnelles", href: "/informations-legales" },
  espace: { libelle: "Aller à Mon espace", href: "/mon-compte" },
  api: { libelle: "Demander une clé API", href: "/mon-espace-api" },
  jobs: { libelle: "Voir les offres Jobs", href: "/jobs" },
  alertes: { libelle: "Gérer mes alertes", href: "/alertes" },
  presse: { libelle: "Espace presse", href: "/presse" },
};
function extraireOrientation(t: string): { texte: string; orientation?: { libelle: string; href: string } } {
  const m = t.match(/\[orientation:([a-z_]+)\]/);
  if (!m) return { texte: t };
  const texte = t.replace(/\s*\[orientation:[a-z_]+\]/g, "").trim();
  const orientation = ORIENTATIONS[m[1]];
  return orientation ? { texte, orientation } : { texte };
}

// Prompt et modèle de l'agent, gardés une heure en mémoire.
const cacheAgent: { instructions: string; modele: string; expire: number } = { instructions: "", modele: "mistral-medium-latest", expire: 0 };
async function chargerAgent(cle: string, agentId: string) {
  if (cacheAgent.instructions && cacheAgent.expire > Date.now()) return cacheAgent;
  const r = await fetch("https://api.mistral.ai/v1/agents/" + agentId, {
    headers: { "Authorization": "Bearer " + cle },
    signal: AbortSignal.timeout(10_000),
  });
  // Le statut et le corps de la réponse partent dans le journal (detail_erreur)
  // : la panne du 12/12 n'était pas diagnosable avec un catch muet.
  if (!r.ok) throw new Error("agent " + r.status + " " + (await r.text()).slice(0, 200));
  const d = await r.json() as { instructions?: unknown; model?: unknown };
  if (typeof d.instructions !== "string" || !d.instructions) throw new Error("agent sans instructions");
  cacheAgent.instructions = d.instructions;
  if (typeof d.model === "string" && d.model) cacheAgent.modele = d.model;
  cacheAgent.expire = Date.now() + 3_600_000;
  return cacheAgent;
}

type EntreeJournal = { question: string; reponse: string; statut: string; dureeMs: number; ip: string; agent: string; compte: string; tokensEntree?: number; tokensSortie?: number; detailErreur?: string };
async function journaliser(e: EntreeJournal) {
  try {
    await authAdmin().from("assistant_logs").insert({
      question: e.question.slice(0, MAX_CARACTERES),
      reponse: e.reponse.slice(0, MAX_CARACTERES),
      statut: e.statut,
      duree_ms: e.dureeMs,
      ip: e.ip.slice(0, 100),
      user_agent: e.agent.slice(0, 300),
      compte: e.compte.slice(0, 200),
      ...(e.tokensEntree !== undefined ? { tokens_entree: e.tokensEntree } : {}),
      ...(e.tokensSortie !== undefined ? { tokens_sortie: e.tokensSortie } : {}),
      ...(e.detailErreur !== undefined ? { detail_erreur: e.detailErreur } : {}),
    });
  } catch { /* journal best effort : jamais bloquer la réponse */ }
}

// Quotas du jour (CDC, étape 06) : plafonds par compte et global sur 24 h,
// pilotés depuis l'admin (table assistant_config) avec un interrupteur
// « actif ». La config est relue toutes les cinq minutes.
type ConfigAssistant = { actif: boolean; quotaCompte: number; quotaGlobal: number };
const cacheConfig: { valeur: ConfigAssistant; expire: number } = { valeur: { actif: true, quotaCompte: 20, quotaGlobal: 2000 }, expire: 0 };
async function chargerConfig(): Promise<ConfigAssistant> {
  if (cacheConfig.expire > Date.now()) return cacheConfig.valeur;
  try {
    const { data } = await authAdmin().from("assistant_config").select("actif,quota_compte_24h,quota_global_24h").eq("id", 1).maybeSingle();
    if (data) cacheConfig.valeur = { actif: !!data.actif, quotaCompte: Number(data.quota_compte_24h), quotaGlobal: Number(data.quota_global_24h) };
  } catch { /* config best effort : valeurs par défaut */ }
  cacheConfig.expire = Date.now() + 300_000;
  return cacheConfig.valeur;
}

type MessageMoteur = { role: string; content: string | null; tool_calls?: unknown; tool_call_id?: string; name?: string };

// Initiales de l'utilisateur connecté (avatar des questions) : prénom + nom
// des métadonnées si présents, sinon full_name/name, sinon la partie locale
// de l'e-mail. Un seul mot donne sa première lettre, plusieurs donnent les
// initiales du premier et du dernier mot, sans accents.
function initialesCompte(u: { email?: string | null; user_metadata?: Record<string, unknown> | null }): string | null {
  const meta = u.user_metadata ?? {};
  const candidats = [meta.prenom, meta.nom, meta.full_name, meta.name].filter((v): v is string => typeof v === "string" && v.trim().length > 0);
  const nomComplet = candidats.length > 0 ? candidats.join(" ") : (u.email ?? "").split("@")[0];
  const mots = nomComplet.split(/[\s._-]+/).filter(Boolean);
  if (mots.length === 0) return null;
  const brutes = mots.length > 1 ? mots[0][0] + mots[mots.length - 1][0] : mots[0][0];
  return brutes.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
}

// GET /api/assistant : historique des questions du compte connecté (barre
// latérale de l'Assistant), 20 dernières sur 30 jours, best effort.
export async function GET(req: Request) {
  const compte = await utilisateur(req);
  if (!compte) return NextResponse.json({ error: "connexion_requise" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  try {
    const depuis = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const depuis24 = new Date(Date.now() - 86_400_000).toISOString();
    const [logs, compte24, config] = await Promise.all([
      authAdmin().from("assistant_logs").select("question,reponse,cree_le").eq("compte", compte.email ?? "").gte("cree_le", depuis).order("cree_le", { ascending: false }).limit(20),
      authAdmin().from("assistant_logs").select("id", { count: "exact", head: true }).eq("compte", compte.email ?? "").gte("cree_le", depuis24),
      authAdmin().from("assistant_config").select("quota_compte_24h").eq("id", 1).maybeSingle(),
    ]);
    const quota = config.data ? Number(config.data.quota_compte_24h) : 0;
    const restant = quota > 0 ? Math.max(0, quota - (compte24.count ?? 0)) : null;
    return NextResponse.json({ historique: logs.data ?? [], restant, quota: quota > 0 ? quota : null, initiales: initialesCompte(compte) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ historique: [], restant: null, quota: null }, { headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(req: Request) {
  const cle = secretOptionnel("MISTRAL_API_KEY");
  const agentId = process.env.MISTRAL_AGENT_ID ?? "";
  if (!cle || !agentId) return NextResponse.json({ error: "assistant_indisponible" }, { status: 503 });

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  if (ip && !autorise(ip)) return NextResponse.json({ error: "trop_de_questions" }, { status: 429 });

  // Réservé aux comptes connectés (CDC) : la session vient de l'en-tête
  // Authorization posée par le menu (cookie dp-firebase côté client).
  const compte = await utilisateur(req);
  if (!compte) return NextResponse.json({ error: "connexion_requise" }, { status: 401, headers: { "Cache-Control": "no-store" } });

  // Interrupteur et quotas : sans config lisible on reste sur les valeurs
  // par défaut, jamais de blocage sur une erreur de base.
  const config = await chargerConfig();
  if (!config.actif) return NextResponse.json({ error: "assistant_desactive" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  try {
    const depuis24 = new Date(Date.now() - 86_400_000).toISOString();
    const db = authAdmin();
    const [moi24, tous24] = await Promise.all([
      db.from("assistant_logs").select("id", { count: "exact", head: true }).eq("compte", compte.email ?? "").gte("cree_le", depuis24),
      db.from("assistant_logs").select("id", { count: "exact", head: true }).gte("cree_le", depuis24),
    ]);
    if (config.quotaCompte > 0 && (moi24.count ?? 0) >= config.quotaCompte) return NextResponse.json({ error: "quota_compte_atteint" }, { status: 429, headers: { "Cache-Control": "no-store" } });
    if (config.quotaGlobal > 0 && (tous24.count ?? 0) >= config.quotaGlobal) return NextResponse.json({ error: "quota_global_atteint" }, { status: 429, headers: { "Cache-Control": "no-store" } });
  } catch { /* quotas best effort */ }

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

  // Refus prédéfini (routeur d'intentions) : réponse immédiate, sans coût
  // modèle, journalisée comme les autres questions.
  const refuse = reponsePredefinie(question);
  if (refuse) {
    // journal attendu : sur Workers, une promesse flottante est annulee des
    // que la réponse part (le void du 12/11 perdait des lignes entieres).
    await journaliser({ question, reponse: refuse, statut: "refus", dureeMs: 0, ip, agent, compte: compte.email ?? "" });
    return NextResponse.json({ reponse: refuse, sources: [] }, { headers: { "Cache-Control": "no-store" } });
  }

  const debut = Date.now();
  try {
    const config = await chargerAgent(cle, agentId);
    const conversation: MessageMoteur[] = [{ role: "system", content: config.instructions }, ...messages.map((m) => ({ role: m.role, content: m.content }))];
    const sources: SourceAssistant[] = [];
    const vues = new Set<string>();
    let texte = "";
    let tokensEntree = 0;
    let tokensSortie = 0;
    let fiche: FicheAssistant | undefined;
    let chronologie: EvenementChronologie[] | undefined;
    // Outils qui ont echoue pendant la boucle : la cause part dans le
    // journal (detail_erreur, suivi admin), jamais au modele ni au client.
    const outilsEnEchec: string[] = [];
    for (let tour = 0; tour < MAX_TOURS_OUTILS; tour++) {
      // Au dernier tour, les outils sont retirés de la requête : le modèle
      // doit répondre en texte, jamais terminer la boucle les mains vides
      // (correctif du 12/12 : trois tours d'appels d'outils sans réponse
      // finale donnaient une erreur muette « reponse_modele_vide »).
      const corpsModele: Record<string, unknown> = { model: config.modele, messages: conversation };
      if (tour < MAX_TOURS_OUTILS - 1) {
        corpsModele.tools = OUTILS_ASSISTANT;
        corpsModele.tool_choice = "auto";
      }
      const moteur = await fetch("https://api.mistral.ai/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": "Bearer " + cle, "Content-Type": "application/json" },
        body: JSON.stringify(corpsModele),
        signal: AbortSignal.timeout(45_000),
      });
      if (!moteur.ok) throw new Error("moteur " + moteur.status + " " + (await moteur.text()).slice(0, 200));
      const d = await moteur.json() as { choices?: { message?: { content?: unknown; tool_calls?: unknown } }[]; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } };
      if (typeof d.usage?.prompt_tokens === "number") tokensEntree += d.usage.prompt_tokens;
      if (typeof d.usage?.completion_tokens === "number") tokensSortie += d.usage.completion_tokens;
      const msg = d.choices?.[0]?.message;
      const appels = Array.isArray(msg?.tool_calls) ? msg!.tool_calls as { id?: unknown; function?: { name?: unknown; arguments?: unknown } }[] : [];
      if (appels.length) {
        conversation.push({ role: "assistant", content: typeof msg?.content === "string" ? msg.content : null, tool_calls: msg?.tool_calls });
        for (const appel of appels) {
          const nom = typeof appel.function?.name === "string" ? appel.function.name : "";
          const argsJson = typeof appel.function?.arguments === "string" ? appel.function.arguments : "{}";
          const resultat = await executerOutil(nom, argsJson);
          if (resultat.detail) outilsEnEchec.push(nom + " : " + resultat.detail);
          for (const s of resultat.sources) if (!vues.has(s.href)) { vues.add(s.href); sources.push(s); }
          if (resultat.fiche) fiche = resultat.fiche;
          if (resultat.chronologie) chronologie = resultat.chronologie;
          conversation.push({ role: "tool", content: resultat.contenu, tool_call_id: typeof appel.id === "string" ? appel.id : "", name: nom });
        }
        continue;
      }
      texte = typeof msg?.content === "string" ? msg.content : "";
      break;
    }
    if (!texte.trim()) throw new Error("reponse_modele_vide");
    const { texte: reponse, orientation } = extraireOrientation(texte);
    if (!reponse.trim()) throw new Error("reponse_modele_vide");
    await journaliser({ question, reponse, statut: "ok", dureeMs: Date.now() - debut, ip, agent, compte: compte.email ?? "", tokensEntree, tokensSortie, ...(outilsEnEchec.length ? { detailErreur: ("outils_en_echec " + outilsEnEchec.join(" | ")).slice(0, 400) } : {}) });
    return NextResponse.json({ reponse, sources: sources.slice(0, 4), ...(fiche ? { fiche } : {}), ...(chronologie ? { chronologie } : {}), ...(orientation ? { orientation } : {}) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    // Diagnostic du 12/12 : le catch était muet, la cause des échecs (clé
    // refusée, modèle indisponible, expiration, réponse vide) ne pouvait pas
    // être lue. Le détail part dans assistant_logs.detail_erreur, réservé
    // au suivi admin ; rien ne sort vers le client.
    const detail = (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").trim().slice(0, 400);
    await journaliser({ question, reponse: "", statut: "erreur", dureeMs: Date.now() - debut, ip, agent, compte: compte.email ?? "", ...(detail ? { detailErreur: detail } : {}) });
    return NextResponse.json({ error: "assistant_indisponible" }, { status: 502 });
  }
}
