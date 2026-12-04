/**
 * Worker DataParl' Presse (presse.dataparl.fr)
 * API de l'espace presse : communiqués, reprises, abonnement, envoi individuel, mesure first-party.
 * Les assets statiques sont servis par le binding ASSETS (wrangler.jsonc) ;
 * run_worker_first limite ce script aux chemins /api/*.
 */

interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  /* Binding d'assets wrangler (type Fetcher déclaré localement : le tsconfig racine ne connait pas les types Cloudflare). */
  ASSETS: { fetch(request: Request): Promise<Response> };
}

interface Rapport {
  status: number;
  data: unknown;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

function sbBase(env: Env): string {
  return (env.SUPABASE_URL || "").replace(/\/+$/, "");
}

function sbHeaders(env: Env, extra: Record<string, string> = {}): Record<string, string> {
  return {
    apikey: env.SUPABASE_ANON_KEY,
    authorization: "Bearer " + env.SUPABASE_ANON_KEY,
    ...extra,
  };
}

async function sbRpc(env: Env, fn: string, body: Record<string, unknown>): Promise<Rapport> {
  const r = await fetch(sbBase(env) + "/rest/v1/rpc/" + fn, {
    method: "POST",
    headers: sbHeaders(env, { "content-type": "application/json", accept: "application/json" }),
    body: JSON.stringify(body),
  });
  const texte = await r.text();
  let data: unknown = texte;
  if (texte) {
    try {
      data = JSON.parse(texte);
    } catch {
      /* garde le texte brut */
    }
  } else {
    data = null;
  }
  return { status: r.status, data };
}

async function sbSelect(env: Env, table: string, params: string): Promise<Rapport> {
  const r = await fetch(sbBase(env) + "/rest/v1/" + table + "?" + params, {
    headers: sbHeaders(env, { accept: "application/json" }),
  });
  const texte = await r.text();
  let data: unknown = null;
  try {
    data = texte ? JSON.parse(texte) : null;
  } catch {
    data = null;
  }
  return { status: r.status, data };
}

async function sbInsert(env: Env, table: string, body: Record<string, unknown>): Promise<number> {
  const r = await fetch(sbBase(env) + "/rest/v1/" + table, {
    method: "POST",
    headers: sbHeaders(env, {
      "content-type": "application/json",
      accept: "application/json",
      prefer: "return=minimal",
    }),
    body: JSON.stringify(body),
  });
  await r.text();
  return r.status;
}

/* Limitation de débit : mémoire par isolate (best effort, sans stockage d'IP). */
const compteurs = new Map<string, number[]>();
function autorise(cle: string, max: number, fenetreMs: number): boolean {
  const maintenant = Date.now();
  const passes = (compteurs.get(cle) || []).filter((t) => maintenant - t < fenetreMs);
  if (passes.length >= max) {
    compteurs.set(cle, passes);
    return false;
  }
  passes.push(maintenant);
  compteurs.set(cle, passes);
  if (compteurs.size > 5000) compteurs.clear();
  return true;
}

function ipDemandeur(request: Request): string {
  return request.headers.get("cf-connecting-ip") || "inconnu";
}

async function corpsJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const texte = await request.text();
    if (texte.length > 4096) return null;
    const data = JSON.parse(texte);
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    return data as Record<string, unknown>;
  } catch {
    return null;
  }
}

function texte(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

const RE_SLUG = /^[a-z0-9-]{1,120}$/;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (!url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    const ip = ipDemandeur(request);
    const base = sbBase(env);
    if (!base || !env.SUPABASE_ANON_KEY) {
      return json({ erreur: "configuration incomplete" }, 503);
    }

    try {
      /* GET /api/communiques : liste des communiqués publiés */
      if (request.method === "GET" && url.pathname === "/api/communiques") {
        const r = await sbSelect(
          env,
          "presse_communiques",
          "select=slug,titre,chapo,tags,visuel_svg,date_publication&statut=eq.publie&order=date_publication.desc&limit=24",
        );
        if (r.status !== 200) return json({ erreur: "source indisponible" }, 502);
        return json({ communiques: r.data });
      }

      /* GET /api/communiques/{slug} : communiqué publié complet */
      if (request.method === "GET" && url.pathname.startsWith("/api/communiques/")) {
        const slug = decodeURIComponent(url.pathname.slice("/api/communiques/".length));
        if (!RE_SLUG.test(slug)) return json({ erreur: "introuvable" }, 404);
        const r = await sbSelect(
          env,
          "presse_communiques",
          "select=slug,titre,chapo,points,corps_html,tags,visuel_svg,date_publication&statut=eq.publie&slug=eq." +
            encodeURIComponent(slug) + "&limit=1",
        );
        const liste = Array.isArray(r.data) ? (r.data as unknown[]) : [];
        if (r.status !== 200 || liste.length === 0) return json({ erreur: "introuvable" }, 404);
        return json({ communique: liste[0] });
      }

      /* GET /api/reprises : reprises médiatiques visibles */
      if (request.method === "GET" && url.pathname === "/api/reprises") {
        const r = await sbSelect(
          env,
          "presse_reprises",
          "select=media,titre,url,extrait,date_publication&visible=eq.true&order=date_publication.desc&limit=50",
        );
        if (r.status !== 200) return json({ erreur: "source indisponible" }, 502);
        return json({ reprises: r.data });
      }

      /* POST /api/abonnement : inscription à la liste de diffusion */
      if (request.method === "POST" && url.pathname === "/api/abonnement") {
        if (!autorise("abo:" + ip, 5, 3600_000)) return json({ statut: "ralenti" }, 429);
        const data = await corpsJson(request);
        if (!data) return json({ statut: "invalide" }, 400);
        /* champ pot de miel : succès factice pour les robots */
        if (texte(data["site"], 200) !== "") return json({ statut: "ok" });
        const email = texte(data["email"], 254);
        const prenom = texte(data["prenom"], 100);
        const nom = texte(data["nom"], 100);
        const organisation = texte(data["organisation"], 200);
        if (!email || !organisation) return json({ statut: "invalide" }, 400);
        const r = await sbRpc(env, "presse_inscrire", {
          p_email: email,
          p_prenom: prenom,
          p_nom: nom,
          p_organisation: organisation,
        });
        if (r.status !== 200 || r.data === "invalide") return json({ statut: "invalide" }, 400);
        /* 'deja' renvoie 'ok' côté client : pas d'énumération d'adresses */
        return json({ statut: "ok" });
      }

      /* POST /api/envoi-cp : demande d'envoi individuel d'un communiqué */
      if (request.method === "POST" && url.pathname === "/api/envoi-cp") {
        if (!autorise("envoi:" + ip, 8, 3600_000)) return json({ statut: "ralenti" }, 429);
        const data = await corpsJson(request);
        if (!data) return json({ statut: "invalide" }, 400);
        if (texte(data["site"], 200) !== "") return json({ statut: "ok" });
        const slug = texte(data["slug"], 120);
        const email = texte(data["email"], 254);
        if (!RE_SLUG.test(slug) || !email) return json({ statut: "invalide" }, 400);
        const r = await sbRpc(env, "presse_envoi_cp", { p_slug: slug, p_email: email });
        if (r.status !== 200) return json({ statut: "invalide" }, 400);
        if (r.data === "invalide" || r.data === "inconnu") return json({ statut: "invalide" }, 400);
        if (r.data === "deja") return json({ statut: "ok" });
        return json({ statut: "ok" });
      }

      /* POST /api/desinscrire : désinscription par jeton */
      if (request.method === "POST" && url.pathname === "/api/desinscrire") {
        if (!autorise("desabo:" + ip, 20, 3600_000)) return json({ statut: "ralenti" }, 429);
        const data = await corpsJson(request);
        if (!data) return json({ statut: "invalide" }, 400);
        const jeton = texte(data["jeton"], 64);
        if (!/^[a-f0-9]{8,64}$/.test(jeton)) return json({ statut: "invalide" }, 400);
        const r = await sbRpc(env, "presse_desinscrire", { p_jeton: jeton });
        if (r.status !== 200) return json({ statut: "invalide" }, 400);
        return json({ statut: r.data === "ok" ? "ok" : "inconnu" });
      }

      /* POST /api/mesure : consultation first-party (si consentement donné) */
      if (request.method === "POST" && url.pathname === "/api/mesure") {
        if (!autorise("mesure:" + ip, 120, 60_000)) return json({ statut: "ralenti" }, 429);
        const data = await corpsJson(request);
        if (!data) return json({ statut: "invalide" }, 400);
        const chemin = texte(data["chemin"], 120);
        const cpSlug = texte(data["cp_slug"], 120);
        if (!/^[a-z0-9\/-]{1,120}$/.test(chemin)) return json({ statut: "invalide" }, 400);
        const corps: Record<string, unknown> = { chemin };
        if (cpSlug && RE_SLUG.test(cpSlug)) corps["cp_slug"] = cpSlug;
        const status = await sbInsert(env, "presse_consultations", corps);
        if (status !== 201) return json({ statut: "non enregistre" }, 502);
        return json({ statut: "ok" });
      }

      return json({ erreur: "introuvable" }, 404);
    } catch (e) {
      return json({ erreur: "erreur interne" }, 500);
    }
  },
};
