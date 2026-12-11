/**
 * Worker DataParl' Presse (presse.dataparl.fr)
 * API de l'espace presse : communiqués, reprises, abonnement, envoi individuel par e-mail (Resend), mesure first-party.
 * Les assets statiques sont servis par le binding ASSETS (wrangler.jsonc) ;
 * run_worker_first limite ce script aux chemins /api/*.
 */

interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  /* Clé d'envoi Resend restreinte au domaine dataparl.fr (ci_secrets, cloudflare_build_vars_presse). */
  RESEND_API_KEY?: string;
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

/* Échappement HTML pour les champs texte injectés dans le corps du mail. */
function echapperHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

function dateFr(d: unknown): string {
  const x = new Date(String(d || ""));
  if (isNaN(x.getTime())) return "";
  return x.getDate() + " " + (MOIS[x.getMonth()] || "") + " " + x.getFullYear();
}

/* E-mail d'un communiqué : HTML sobre aux couleurs de la marque, sans asset externe. */
function corpsMailCommunique(cp: Record<string, unknown>): { sujet: string; html: string; texte: string } {
  const sujet = String(cp["titre"] || "Communiqué DataParl’");
  const date = dateFr(cp["date_publication"]);
  const points = Array.isArray(cp["points"]) ? (cp["points"] as unknown[]).map((p) => String(p)) : [];
  const pointsHtml = points.map((p) => "<li>" + echapperHtml(p) + "</li>").join("");
  const html =
    '<!doctype html><html lang="fr"><body style="margin:0;padding:24px;background:#f2f1e9;font-family:Georgia,serif;color:#071A41">' +
    '<table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #d9d7cd">' +
    '<tr><td style="background:#071A41;padding:18px 24px"><span style="font-size:20px;font-weight:bold;color:#FFD23F">DataParl’</span> <span style="color:#ffffff;font-size:14px">Espace presse</span></td></tr>' +
    '<tr><td style="padding:24px">' +
    (date ? '<p style="font-size:13px;color:#5d7396;margin:0 0 18px">Communiqué du ' + date + "</p>" : "") +
    '<h1 style="font-size:24px;margin:0 0 12px">' + echapperHtml(sujet) + "</h1>" +
    '<p style="font-size:16px;line-height:1.5">' + echapperHtml(String(cp["chapo"] || "")) + "</p>" +
    (pointsHtml ? '<ul style="padding-left:20px;font-size:15px;line-height:1.6">' + pointsHtml + "</ul>" : "") +
    '<div style="font-size:15px;line-height:1.6">' + String(cp["corps_html"] || "") + "</div>" +
    '<p style="margin:24px 0 0"><a href="https://presse.dataparl.fr/#communiques" style="background:#FFD23F;color:#071A41;padding:10px 16px;text-decoration:none;font-family:Arial,sans-serif;font-size:14px">Voir l’espace presse en ligne</a></p>' +
    "</td></tr>" +
    '<tr><td style="padding:16px 24px;background:#f2f1e9;font-family:Arial,sans-serif;font-size:12px;color:#5d7396">' +
    "Vous recevez ce message à votre demande depuis presse.dataparl.fr. Aucun abonnement n’a été créé. Contact presse : presse@dataparl.fr." +
    "</td></tr></table></body></html>";
  const texteBrut =
    sujet + "\n" + (date ? "Communiqué du " + date + "\n\n" : "\n") +
    String(cp["chapo"] || "") + "\n\n" +
    points.map((p) => "- " + p).join("\n") + "\n\n" +
    String(cp["corps_html"] || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() +
    "\n\nVous recevez ce message à votre demande depuis presse.dataparl.fr. Aucun abonnement n’a été créé.";
  return { sujet, html, texte: texteBrut };
}

/* Envoi réel via Resend ; renvoie true si l'API a accepté le message. */
async function envoyerCommunique(env: Env, cp: Record<string, unknown>, email: string): Promise<boolean> {
  if (!env.RESEND_API_KEY) return false;
  const m = corpsMailCommunique(cp);
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: "Bearer " + env.RESEND_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({
        from: "DataParl’ Presse <presse@dataparl.fr>",
        to: [email],
        subject: m.sujet,
        html: m.html,
        text: m.texte,
      }),
    });
    return r.status >= 200 && r.status < 300;
  } catch {
    return false;
  }
}

/* URL référencable d'un communiqué (presse.dataparl.fr/communique/<slug>) :
   app shell + métadonnées complètes (titre, description, canonique, Open Graph,
   Twitter Card, JSON-LD NewsArticle avec le texte intégral dans articleBody),
   contenu visible du communiqué dans le HTML initial (bloc caché #cp-seo) et
   slug injecté pour que l'interface ouvre le bon communiqué sans fragment #.
   Image Open Graph propre à chaque communiqué (colonnes visuel_og_* de la
   table presse_communiques) : aucune image codée en dur, colonnes vides =
   aucune balise image. Slug inconnu : 404 (jamais de redirection à fragment,
   compatible avec les exigences des crawlers). Les liens en #communique/<slug>
   continuent de fonctionner côté client. Toute exception est capturée et
   journalisée (observability) : repli sur l'app shell, jamais d'erreur 1101. */

function echapHtml(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/* corps_html vers texte plein pour articleBody (contenu dans le HTML initial). */
function texteIntegral(corps: string): string {
  return corps
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&rsquo;|&#8217;/g, "’")
    .replace(/&laquo;\s?/g, "« ")
    .replace(/\s?&raquo;/g, " »")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/* App shell de l'espace presse (asset index.html), ou null si indisponible. */
async function assetPresse(env: Env, origine: string): Promise<string | null> {
  try {
    const asset = await env.ASSETS.fetch(new Request(origine + "/index.html"));
    if (!asset.ok) return null;
    return await asset.text();
  } catch {
    return null;
  }
}

/* Page d'état (404, 503) : app shell quand il est disponible, texte sec sinon. */
function pageEtat(html: string | null, titre: string, statut: number): Response {
  const sortie = html
    ? html.replace("<title>DataParl’ : Espace presse</title>", "<title>" + titre + "</title>")
    : '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>' +
      titre +
      "</title></head><body><p>" +
      titre +
      "</p></body></html>";
  return new Response(sortie, {
    status: statut,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
    },
  });
}

async function pageCommunique(env: Env, slug: string, origine: string): Promise<Response> {
  const html = await assetPresse(env, origine);
  if (html === null) {
    return pageEtat(null, "Espace presse momentanément indisponible", 503);
  }
  try {
    const r = await sbSelect(
      env,
      "presse_communiques",
      "select=slug,titre,chapo,points,corps_html,date_publication,visuel_og_url,visuel_og_alt,visuel_og_largeur,visuel_og_hauteur&statut=eq.publie&slug=eq." +
        encodeURIComponent(slug) +
        "&limit=1",
    );
    const liste = Array.isArray(r.data) ? (r.data as Record<string, unknown>[]) : [];
    if (r.status !== 200 || liste.length === 0) {
      return pageEtat(html, "Communiqué introuvable | DataParl’ Presse", 404);
    }
    const c = liste[0];
    const titre = typeof c.titre === "string" ? c.titre : "Communiqué de presse";
    const chapo = typeof c.chapo === "string" ? c.chapo : "";
    const corps = typeof c.corps_html === "string" ? c.corps_html : "";
    const visuel = typeof c.visuel_og_url === "string" && c.visuel_og_url ? c.visuel_og_url : "";
    const visuelAlt = typeof c.visuel_og_alt === "string" ? c.visuel_og_alt : "";
    const largeur = typeof c.visuel_og_largeur === "number" ? c.visuel_og_largeur : 0;
    const hauteur = typeof c.visuel_og_hauteur === "number" ? c.visuel_og_hauteur : 0;
    const urlCp = origine + "/communique/" + slug;
    const jsonld = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "NewsArticle",
      headline: titre,
      description: chapo,
      articleBody: texteIntegral(corps),
      datePublished: c.date_publication,
      ...(visuel ? { image: [visuel] } : {}),
      mainEntityOfPage: urlCp,
      publisher: { "@type": "Organization", name: "DataParl’" },
    });
    const metas = [
      '<link rel="canonical" href="' + urlCp + '">',
      '<meta name="description" content="' + echapHtml(chapo) + '">',
      '<meta property="og:site_name" content="DataParl’">',
      '<meta property="og:type" content="article">',
      '<meta property="og:title" content="' + echapHtml(titre) + '">',
      '<meta property="og:description" content="' + echapHtml(chapo) + '">',
      '<meta property="og:url" content="' + urlCp + '">',
      ...(visuel
        ? [
            '<meta property="og:image" content="' + echapHtml(visuel) + '">',
            ...(visuelAlt ? ['<meta property="og:image:alt" content="' + echapHtml(visuelAlt) + '">'] : []),
            ...(largeur ? ['<meta property="og:image:width" content="' + largeur + '">'] : []),
            ...(hauteur ? ['<meta property="og:image:height" content="' + hauteur + '">'] : []),
            '<meta name="twitter:image" content="' + echapHtml(visuel) + '">',
            ...(visuelAlt ? ['<meta name="twitter:image:alt" content="' + echapHtml(visuelAlt) + '">'] : []),
          ]
        : []),
      '<meta name="twitter:card" content="summary_large_image">',
      '<meta name="twitter:title" content="' + echapHtml(titre) + '">',
      '<meta name="twitter:description" content="' + echapHtml(chapo) + '">',
      '<script type="application/ld+json">' + jsonld.replace(/</g, "\\u003c") + "</script>",
      "<script>window.__cpSlug=" + JSON.stringify(slug) + ";</script>",
    ].join("");
    /* Contenu visible dans le HTML initial (bloc caché, l'app affiche la vraie
       mise en page) : titre, date, chapo, points, corps intégral. */
    const dateCp = typeof c.date_publication === "string" ? c.date_publication.slice(0, 10) : "";
    const points = Array.isArray(c.points)
      ? (c.points as unknown[]).map((t) => "<li>" + echapHtml(typeof t === "string" ? t : "") + "</li>").join("")
      : "";
    const contenuSeo = [
      '<div hidden id="cp-seo">',
      "<h1>" + echapHtml(titre) + "</h1>",
      dateCp ? "<p>" + dateCp + "</p>" : "",
      chapo ? "<p>" + echapHtml(chapo) + "</p>" : "",
      points ? "<ul>" + points + "</ul>" : "",
      corps,
      "</div>",
    ]
      .filter(Boolean)
      .join("");
    const sortie = html
      .replace("<title>DataParl’ : Espace presse</title>", "<title>" + echapHtml(titre) + " | DataParl’ Presse</title>")
      .replace('<meta content="noindex" name="robots"/>', '<meta content="index, follow" name="robots"/>')
      .replace("</head>", metas + "</head>")
      .replace("</body>", contenuSeo + "</body>");
    return new Response(sortie, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" },
    });
  } catch (e) {
    console.error("presse /communique/" + slug, e);
    /* Repli dégradé : app shell sans métadonnées plutôt qu'une exception
       non gérée (erreur 1101 visible côté internautes). */
    return new Response(html, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" },
    });
  }
}

async function sitemapPresse(env: Env, origine: string): Promise<Response> {
  const entete =
    '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">';
  try {
    const r = await sbSelect(
      env,
      "presse_communiques",
      "select=slug,date_publication&statut=eq.publie&order=date_publication.desc&limit=200",
    );
    const liste = Array.isArray(r.data) ? (r.data as Record<string, unknown>[]) : [];
    const items = liste
      .map(
        (c) =>
          "<url><loc>" +
          origine +
          "/communique/" +
          String(c.slug) +
          "</loc>" +
          (c.date_publication ? "<lastmod>" + String(c.date_publication) + "</lastmod>" : "") +
          "</url>",
      )
      .join("");
    return new Response(entete + items + "</urlset>", {
      status: 200,
      headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" },
    });
  } catch (e) {
    console.error("presse /sitemap.xml", e);
    return new Response(entete + "</urlset>", {
      status: 503,
      headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "no-store" },
    });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/sitemap.xml") {
      return sitemapPresse(env, url.origin);
    }

    if (request.method === "GET" && url.pathname.startsWith("/communique/")) {
      let slug = url.pathname.slice("/communique/".length);
      try {
        slug = decodeURIComponent(slug);
      } catch {
        slug = "";
      }
      slug = slug.replace(/\/+$/, "");
      if (!RE_SLUG.test(slug)) return env.ASSETS.fetch(request);
      return pageCommunique(env, slug, url.origin);
    }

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
          "select=slug,titre,chapo,tags,visuel_svg,date_publication&statut=eq.publie&order=date_publication.desc,cree_le.desc&limit=24",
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

      /* POST /api/envoi-cp : envoi individuel d'un communiqué par e-mail (Resend) */
      if (request.method === "POST" && url.pathname === "/api/envoi-cp") {
        if (!autorise("envoi:" + ip, 8, 3600_000)) return json({ statut: "ralenti" }, 429);
        const data = await corpsJson(request);
        if (!data) return json({ statut: "invalide" }, 400);
        if (texte(data["site"], 200) !== "") return json({ statut: "ok" });
        const slug = texte(data["slug"], 120);
        const email = texte(data["email"], 254);
        if (!RE_SLUG.test(slug) || !email) return json({ statut: "invalide" }, 400);
        const r = await sbRpc(env, "presse_envoi_traiter", { p_slug: slug, p_email: email });
        const rep = (r.data ?? {}) as { statut?: string; id?: string };
        if (r.status !== 200 || rep.statut === "invalide" || rep.statut === "inconnu") {
          return json({ statut: "invalide" }, 400);
        }
        if (rep.statut === "deja") return json({ statut: "ok", envoi: "deja" });
        if (rep.statut !== "cree" || !rep.id) return json({ statut: "invalide" }, 400);
        if (!env.RESEND_API_KEY) return json({ statut: "ok", envoi: "non_actif" });
        const c = await sbSelect(
          env,
          "presse_communiques",
          "select=titre,chapo,points,corps_html,date_publication&statut=eq.publie&slug=eq." + encodeURIComponent(slug) + "&limit=1",
        );
        const liste = Array.isArray(c.data) ? (c.data as Record<string, unknown>[]) : [];
        if (c.status !== 200 || liste.length === 0) {
          await sbRpc(env, "presse_envoi_statut", { p_id: rep.id, p_statut: "echec" });
          return json({ statut: "ok", envoi: "echec" });
        }
        const envoye = await envoyerCommunique(env, liste[0], email);
        await sbRpc(env, "presse_envoi_statut", { p_id: rep.id, p_statut: envoye ? "envoye" : "echec" });
        return json({ statut: "ok", envoi: envoye ? "envoye" : "echec" });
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
