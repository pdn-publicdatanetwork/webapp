import { NextResponse, type NextRequest } from "next/server";
import { cheminsInactifs } from "./lib/pagesEtat";
import { estInactif } from "./lib/pagesRegistre";
import { ipExempteeMaintenance, maintenanceActive } from "./lib/maintenance";
import { estPageReseaux, journaliserVueReseaux } from "./lib/vuesReseaux";

// Routage par sous-domaine (un seul déploiement pour tous les hôtes) :
//   www.dataparl.fr         site public
//   dataparl.fr             -> redirection 308 vers www ; exception
//                           /ads.txt, servi tel quel (voir le matcher)
//   api.dataparl.fr         en pause le 17/11/2026 (code archivé dans le repo
//                           dataparl-suite, dossier api-archive) : /contact ->
//                           forms.dataparl.fr (308), /mon-espace-api ->
//                           my.dataparl.fr (308), le reste -> www.dataparl.fr (308)
//   jobs.dataparl.fr        DataParl' Jobs sans préfixe : / -> /jobs,
//                           /proposer et /old-jobs -> /jobs/*, /<uuid>_<slug>
//                           -> /jobs/<slug> ; /sitemap, /informations-legales,
//                           /connexion et /api/* servis tels quels
//   admin.dataparl.fr       /x -> /admin/x, sauf /connexion et /api/*
//   webmail.dataparl.fr    /x -> /webmail/x, sauf /connexion et /api/*
//   mail.dataparl.fr        /lire/<jeton> (version en ligne des emails) et
//                           pages de consentement (/preferences, /desinscription,
//                           /api/desinscription), le reste -> www
//   link.dataparl.fr        /<code> -> /l/<code> (liens tracés), le reste -> www
//   media.dataparl.fr       photos des élus et des ministres (/an|senat|pe|gouv)/…,
//                           photos de profil déclarées des collaborateurs
//                           (/cldb/<collab_id>.<ext>), le tableur DataParl' Sheets
//                           (/sheets/*, /search), l'export SVG du réseau
//                           (/assets/pe/reseau) et les exports CSV
//                           (/assets/collab/{an,senat,pe}.csv) ; tout autre
//                           chemin : message de 15 s puis bascule vers www
//                           NB : les fichiers du bucket « assets » sont servis
//                           par /assets/* (dépôt admin.dataparl.fr/assets).
//   raw.dataparl.fr        /schemas/*.json (schémas de données bruts) ; le reste -> www
//   forms.dataparl.fr      les formulaires DataForm' détachés du site :
//                           /contact (racine -> /contact), /avis -> /enquete
//                           (questionnaire d'avis, jeton ?j=), /connexion ->
//                           porte auth ; le reste -> www
//   survey.dataparl.fr     ancien domaine du questionnaire -> forms.dataparl.fr/avis
//                           (308, jeton conservé) ; /api/* servi tel quel ; le reste -> www
//   drive.dataparl.fr      ancien domaine du tableur -> media (308)
// Sur www, tout /jobs part vers jobs.dataparl.fr (sans le préfixe)
// Sur www : une page désactivée dans l'admin (Plan du site) répond 404.
// Anciens domaines (cavaparlement.eu, dataparl.com) : redirection 308 vers la
// même adresse sur dataparl.fr. Exceptions, servies telles quelles pendant la
// transition : /api/* (webhooks, formulaires déjà ouverts) et l'API /v1 sur
// api.cavaparlement.eu (clients existants).
// Sur admin, webmail et mail : pas d'indexation, pas d'intégration en iframe,
// pas de Referer transmis.
// Tout autre hôte (localhost, aperçus Vercel) : pas de réécriture.
// /ads.txt : fichier statique racine servi hors proxy (voir le matcher),
// comme robots.txt et sitemap.xml. Les crawlers publicitaires (Google,
// acheteurs programmatiques) doivent toujours pouvoir le lire : le 503 de
// la fenêtre de maintenance du 11/11 l'a marqué « introuvable » dans la
// console AdSense (alerte « risque de perte de revenus »).
// auth.dataparl.fr : porte unique de connexion (Firebase Hosting, hors
// de ce déploiement) ; les /connexion de www, api, media et jobs y renvoient.
//   my.dataparl.fr          capsule « Mon espace » : / = la vue d'ensemble
//                           (cartes profil, API, emploi + navigation du
//                           compte), sections aux adresses courtes (/profil,
//                           /securite, /api, /emploi, /fiche, /alertes,
//                           /donnees) et chemins canoniques (/mon-compte/*,
//                           /mon-espace-api, /jobs), /preferences,
//                           /desinscription ; le reste -> www.

const DOMAINE = "dataparl.fr";
const ANCIENS = ["cavaparlement.eu", "dataparl.com"];

// Slug d'offre DataParl' Jobs : <uuid>_<chambre>_<Prénom>_<NOM>_<intitulé>.
const SLUG_OFFRE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(_|$)/i;

// Anciennes adresses de l'espace admin -> nouvelles (réorganisation d'octobre 2026).
const REDIRECTIONS_ADMIN: [avant: string, apres: string][] = [
  ["/communication", "/presse"],
  ["/abonnes", "/users/abonnes"],
  ["/cles", "/users/api-keys"],
];
function nouvelCheminAdmin(p: string): string | null {
  for (const [avant, apres] of REDIRECTIONS_ADMIN) {
    if (p === avant || p.startsWith(`${avant}/`)) return apres + p.slice(avant.length);
  }
  return null;
}

// Ancien hôte -> nouvel hôte équivalent, ou null.
function nouvelHote(host: string): string | null {
  for (const ancien of ANCIENS) {
    if (host === ancien) return `www.${DOMAINE}`;
    if (host.endsWith(`.${ancien}`)) return `${host.slice(0, -ancien.length - 1)}.${DOMAINE}`;
  }
  return null;
}

function vers(req: NextRequest, host: string, pathname: string, status: 307 | 308) {
  const url = req.nextUrl.clone();
  url.protocol = "https:";
  url.host = host;
  url.port = "";
  url.pathname = pathname;
  return NextResponse.redirect(url, status);
}

// ── Anti-CSRF (R38, guide ANSSI « Maîtriser les standards de sécurité côté
// navigateur ») ────────────────────────────────────────────────────────────
// Vérification serveur de l'origine des requêtes mutantes (POST/PUT/PATCH/
// DELETE) vers /api/* : un site tiers ne peut plus déclencher ces requêtes
// avec les cookies du visiteur (SameSite=Lax protège déjà les POST, mais pas
// les navigateurs anciens ni les sous-domaines compromis).
// Deux signaux, tous deux impossible à spoofing côté client :
//   - Sec-Fetch-Site (en-tête Navigateur Fetch Metadata) : « cross-site »
//     suffit à rejeter ;
//   - Origin : doit être l'hôte de la requête ou un domaine autorisé
//     (dataparl.fr et les anciens domaines cavaparlement.eu / dataparl.com,
//     encore servis pendant la transition).
// Une requête sans Origin NI Sec-Fetch-Site vient d'un client non-navigateur
// (curl, webhook, script serveur) : elle passe.
// Les routes machine-à-machine (webhooks Slack/Notion/Resend/Applixir, cron,
// revalidation, commande Slack de maintenance, rapports CSP) sont exclues :
// elles reçoivent des appels tiers légitimes.
const METHODES_MUTANTES = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const API_MACHINE = [
  /^\/api\/webhooks\//,
  /^\/api\/slack\//,
  /^\/api\/cron\//,
  /^\/api\/revalidate$/,
  /^\/api\/maintenance\/slack$/,
  /^\/api\/csp-rapport$/,
];
const DOMAINES_ORIGINE = [DOMAINE, ...ANCIENS];

function origineRequeteValide(req: NextRequest): boolean {
  const secFetchSite = req.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site") return false;
  const origine = req.headers.get("origin");
  if (!origine) return true; // client non-navigateur ou requête même origine sans Origin
  let hote: string;
  try {
    hote = new URL(origine).hostname.toLowerCase();
  } catch {
    return false; // Origin malformée : par prudence, on rejette
  }
  // Même origine (aperçus Vercel, localhost, tests) ou domaine autorisé.
  const hoteRequete = (req.headers.get("host") ?? "").split(":")[0].toLowerCase();
  if (hote === hoteRequete) return true;
  return DOMAINES_ORIGINE.some((d) => hote === d || hote.endsWith(`.${d}`));
}

function protege(res: NextResponse): NextResponse {
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("Referrer-Policy", "no-referrer");
  res.headers.set("X-Content-Type-Options", "nosniff");
  return res;
}

export async function proxy(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").split(":")[0].toLowerCase();
  const path = req.nextUrl.pathname;

  // Anti-CSRF (R38) : rejet des requêtes mutantes cross-site vers /api/*.
  if (METHODES_MUTANTES.has(req.method) && path.startsWith("/api/") &&
      !API_MACHINE.some((r) => r.test(path)) && !origineRequeteValide(req)) {
    return new NextResponse("Requête refusée : origine non autorisée.\n", {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  // ── Porte unique auth.dataparl.fr ─────────────────────────────────────────
  // /connexion des sites publics (www, media, jobs) renvoie à la porte
  // unique hébergée sur auth.dataparl.fr (Firebase Hosting), avec la
  // destination (?suite=) et l'hôte d'origine (?hote=) pour le retour après
  // connexion. Exceptions : les liens magiques en vol (paramètres oobCode /
  // mode / apiKey, finalisés par la porte React qui reste en place) et
  // ?equipe=1 (flux GoTrue Slack de l'espace équipe). admin.dataparl.fr garde
  // sa porte locale (Slack, second facteur).
  if (path === "/connexion" &&
      (host === `www.${DOMAINE}` || host === `media.${DOMAINE}` ||
       host === `jobs.${DOMAINE}` || host === `my.${DOMAINE}`) &&
      !["oobCode", "mode", "apiKey"].some((p) => req.nextUrl.searchParams.has(p)) &&
      req.nextUrl.searchParams.get("equipe") !== "1") {
    const suiteBrute = req.nextUrl.searchParams.get("suite") ?? "";
    const suite = suiteBrute.startsWith("/") && !suiteBrute.startsWith("//") && !suiteBrute.includes("\\")
      ? suiteBrute
      : host === `jobs.${DOMAINE}` ? "/" : "/mon-compte";
    return NextResponse.redirect(`https://auth.${DOMAINE}/?hote=${host}&suite=${encodeURIComponent(suite)}`, 302);
  }

  // ── Journal des pages WhatsApp/Telegram ────────────────────────────────────
  // Les pages qui affichent les liens des canaux (Daily Telegram/WhatsApp) sont
  // consultées par des visiteurs sans compte : chaque vue est enregistrée
  // (heure, IP, navigateur, provenance) dans la table vues_reseaux, visible
  // dans l'admin → Journal → Vues canaux. Conservation 13 mois. Silencieux :
  // une erreur d'écriture ne bloque jamais la page.
  if (host === `www.${DOMAINE}` && estPageReseaux(path)) {
    const xff = req.headers.get("x-forwarded-for") ?? "";
    await journaliserVueReseaux({
      chemin: path,
      ip: (xff.split(",")[0] || req.headers.get("x-real-ip") || "").trim().slice(0, 60),
      userAgent: (req.headers.get("user-agent") ?? "").slice(0, 300),
      referer: (req.headers.get("referer") ?? "").slice(0, 300),
    });
  }

  // ── Mode maintenance ──────────────────────────────────────────────────────
  // Pilotée par la table maintenance_etat (bascule depuis l'admin ou la
  // commande Slack /maintenance, effective en ≤ 30 s, sans redéploiement) ;
  // MAINTENANCE_ACTIVE=1 (Vercel) force la coupure en dernier recours.
  // Une IP listée dans maintenance_etat.ips_autorisees (exacte, ou préfixe avec
  // « * ») passe outre : travail sur le site pendant la coupure.
  // Passe tout le public (www, api, media, jobs, raw, mail, link, survey…)
  // sur la page /maintenance, SAUF :
  //   - l'espace équipe : admin.dataparl.fr et webmail.dataparl.fr (et /api) ;
  //   - la page de contact et son API (/contact, /api/contact) ;
  //   - le webhook mail (/api/mail/*, réception Resend qui alimente le webmail) ;
  //   - les appels machine-à-machine planifiés (/api/cron/* : alertes Jobs,
  //     alertes, ci-jeton) : la collecte GitHub Actions ne doit jamais être coupée
  //     par une maintenance (un 307 vers /maintenance ferait échouer les
  //     alertes des runs planifiés) ;
  //   - les assets techniques (_next, icônes) pour un rendu correct de la page.
  const xffMaintenance = req.headers.get("x-forwarded-for") ?? "";
  const ipMaintenance = (xffMaintenance.split(",")[0] || req.headers.get("x-real-ip") || "").trim();
  if (await maintenanceActive() && !(await ipExempteeMaintenance(ipMaintenance))) {
    // Espace équipe + liens cliquables depuis les emails (mail/lire/<jeton>,
    // link/<code>) : les destinataires doivent pouvoir ouvrir les messages.
    const equipe = host === `admin.${DOMAINE}` || host === `webmail.${DOMAINE}` ||
      host === `mail.${DOMAINE}` || host === `link.${DOMAINE}`;
    const technique = path.startsWith("/_next/") || path === "/maintenance" ||
      path === "/favicon.ico" || path === "/icon.svg" || path === "/apple-icon" ||
      path === "/robots.txt" || path === "/manifest.webmanifest";
    const autorise = equipe || technique ||
      path === "/contact" || path === "/api/contact" ||
      // Appels machine-à-machine planifiés (alertes Jobs, alertes, ci-jeton) : jamais
      // coupés par la maintenance (même logique que /api/mail/*).
      path.startsWith("/api/cron/") ||
      // « Prévenez-moi du retour » : inscription + lien de confirmation.
      path === "/api/maintenance/prevenir" ||
      // Commande Slack de bascule : doit rester joignable pour rouvrir le site.
      path === "/api/maintenance/slack" ||
      // Pages légales requises par le formulaire de contact (politique de
      // confidentialité et mentions) : elles restent consultables.
      path === "/informations-legales" || path.startsWith("/informations-legales/") ||
      path === "/api/mail" || path.startsWith("/api/mail/");
    if (!autorise) {
      // Redirection (et non réécriture) vers /maintenance : la page vit dans le
      // Worker de secours dataparl-maintenance (interception dans worker.ts via
      // la liaison de service MAINTENANCE), qui affiche les actus de maintenance
      // en direct (motif, retour prévu, maintenance_etat).
      const url = req.nextUrl.clone();
      url.pathname = "/maintenance";
      url.search = "";
      const res2 = NextResponse.redirect(url, 307);
      res2.headers.set("Retry-After", "3600");
      return res2;
    }
  }


  const cible = nouvelHote(host);
  if (cible) {
    if (path.startsWith("/api/")) return NextResponse.next();
    if (host === "api.cavaparlement.eu" && (path === "/v1" || path.startsWith("/v1/"))) {
      const url = req.nextUrl.clone();
      url.pathname = `/api${path}`;
      return NextResponse.rewrite(url);
    }
    return vers(req, cible, path, 308);
  }
  if (host === DOMAINE) return vers(req, `www.${DOMAINE}`, path, 308);

  // /presse : l'espace presse vit sur son propre domaine (worker dataparl-presse,
  // presse.dataparl.fr). La redirection vaut pour dataparl.fr et www.dataparl.fr ;
  // le site presse est monopage (ancres #communiques, #revue…), tout chemin
  // /presse revient donc à sa racine. admin.dataparl.fr/presse (back-office) n'est
  // pas concerné : ce bloc n'attrape que l'apex et www.
  if ((host === DOMAINE || host === `www.${DOMAINE}`) && (path === "/presse" || path.startsWith("/presse/"))) {
    return vers(req, `presse.${DOMAINE}`, "/", 308);
  }

  // api.dataparl.fr : site et API mis en pause le 17/11/2026 (recentrage sur
  // les sujets prioritaires ; code archivé dans le repo dataparl-suite, dossier
  // api-archive). Les adresses avec une destination dédiée continuent de
  // rediriger : /contact vers forms (DataForm') et /mon-espace-api vers my
  // (espace clé API personnel). Tout le reste revient vers l'accueil www en
  // 308 : retirer ce bloc (et le DNS) quand les liens externes seront éteints.
  if (host === `api.${DOMAINE}`) {
    if (path === "/contact") return vers(req, `forms.${DOMAINE}`, path, 308);
    if (path === "/mon-espace-api" || path.startsWith("/mon-espace-api/")) {
      return vers(req, `my.${DOMAINE}`, path, 308);
    }
    return vers(req, `www.${DOMAINE}`, "/", 308);
  }

  // jobs.dataparl.fr : DataParl' Jobs vit à la racine, sans préfixe /jobs.
  if (host === `jobs.${DOMAINE}`) {
    if (path === "/" || path === "") {
      const url = req.nextUrl.clone();
      url.pathname = "/jobs";
      return NextResponse.rewrite(url);
    }
    if (path === "/proposer" || path === "/old-jobs" || SLUG_OFFRE.test(path.slice(1))) {
      const url = req.nextUrl.clone();
      url.pathname = `/jobs${path}`;
      return NextResponse.rewrite(url);
    }
    // Liens internes en /jobs/x : canonicalisation vers /x.
    if (path === "/jobs" || path.startsWith("/jobs/")) {
      const cibleJobs = path === "/jobs" ? "/" : path.slice("/jobs".length) || "/";
      return vers(req, `jobs.${DOMAINE}`, cibleJobs, 308);
    }
    // Sitemap, informations légales, CGU Jobs, connexion, API : servis tels quels.
    return NextResponse.next();
  }

  // mail.cavaparlement.eu : uniquement les versions en ligne des emails.
  if (host === `mail.${DOMAINE}`) {
    if (path.startsWith("/lire/")) return protege(NextResponse.next());
    // Pages de consentement (préférences, désinscription) et leur API : les
    // liens des emails — pied des alertes et mailings, en-tête
    // List-Unsubscribe des webmails — pointent sur cet hôte, comme les
    // versions en ligne (/lire/).
    if (path === "/preferences" || path.startsWith("/preferences/") ||
        path === "/desinscription" || path.startsWith("/desinscription/") ||
        path === "/api/desinscription") return protege(NextResponse.next());
    // Favicon du domaine : Σ' blanc sur rouge, servi depuis /mail/*.
    if (path === "/icon.svg" || path === "/apple-icon") {
      const url = req.nextUrl.clone();
      url.pathname = `/mail${path}`;
      return protege(NextResponse.rewrite(url));
    }
    return vers(req, `www.${DOMAINE}`, "/", 307);
  }

  // media.dataparl.fr : les photos des élus et des groupes, le tableur
  // DataParl' Sheets (/sheets/*, /search), l'export SVG du réseau des
  // structures (/assets/pe/reseau ; l'ancien chemin /assets/collab-reseau
  // redirige en 308), les exports CSV bruts des collaborateurs par chambre
  // (/assets/collab/{an,senat,pe}.csv, publiés aussi sur data.gouv.fr) et les
  // fichiers du bucket public Supabase « assets » (/assets/*, déposés depuis
  // admin.dataparl.fr/assets). Tout autre chemin affiche un message pendant
  // 15 secondes avant la bascule vers www.dataparl.fr.
  if (host === `media.${DOMAINE}`) {
    // Logos territoriaux (contours SVG des départements) et des partis :
    // fichiers statiques du dépôt (public/media/logos/...), donc relus à
    // chaque déploiement et jamais depuis le bucket admin, où le SVG est
    // interdit (audit du 26/11). Servis à l'identique sur www par
    // /media/logos/... (assets statiques).
    if (/^\/logos\/(departements\/[a-zA-Z0-9]{1,3}|partis\/[a-z0-9-]+)\.svg$/.test(path)) {
      const url = req.nextUrl.clone();
      url.pathname = "/media" + path;
      return NextResponse.rewrite(url);
    }
    if (/^\/(an|senat|pe|gouv)\/[^/]+\.png$/.test(path)) {
      const url = req.nextUrl.clone();
      // Ouverture directe dans un navigateur (pas une <img> du site, pas une aperçu
      // de lien) : page de crédit, à la même adresse. Jamais pour une demande d'image.
      const accept = req.headers.get("accept") ?? "";
      let interne = false;
      try { const r = new URL(req.headers.get("referer") ?? ""); interne = r.hostname === DOMAINE || r.hostname.endsWith(`.${DOMAINE}`); } catch { /* pas de Referer */ }
      // Les robots d'aperçu des réseaux (facebookexternalhit, Discordbot,
      // X, Telegram, WhatsApp, Slack, LinkedIn…) réclament l'og:image avec un
      // Accept « text/html » : leur servir la page de crédit casserait l'aperçu
      // (photo manquante sur Facebook, Discord, LinkedIn…). Seul un navigateur
      // humain voit la page de crédit.
      const robotApercu = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram|discord|slack|linkedin|pinterest|skype|validator|headless|curl|wget|python/i.test(req.headers.get("user-agent") ?? "");
      if (accept.includes("text/html") && !interne && !robotApercu) {
        url.pathname = "/photo-credit";
        url.search = `?img=${encodeURIComponent(path.slice(1))}`;
        const res = NextResponse.rewrite(url);
        res.headers.set("Cache-Control", "no-store");
        res.headers.set("X-Robots-Tag", "noindex");
        return res;
      }
      url.pathname = `/media${path}`;
      return NextResponse.rewrite(url);
    }
    // media.dataparl.fr/groupes/<sigle>-<chambre>-<législature>.png : logos des groupes.
    if (/^\/groupes\/[a-z0-9-]+-(an|senat|pe)-[IVXLC]+e\.png$/.test(path)) {
      const url = req.nextUrl.clone();
      url.pathname = `/media${path}`;
      return NextResponse.rewrite(url);
    }
    // media.dataparl.fr/cldb/<collab_id>.<ext> : photo de profil déclarée par
    // un collaborateur (Ma fiche), servie par la webapp depuis le bucket
    // photos-profils. L'intéressé peut la remplacer ou la retirer à tout
    // moment (la route répond alors 404).
    if (/^\/cldb\/[0-9a-f]{8}\.(png|jpe?g|webp)$/.test(path)) {
      const url = req.nextUrl.clone();
      url.pathname = `/media${path}`;
      return NextResponse.rewrite(url);
    }
    if (path.startsWith("/photo-credit")) return vers(req, `www.${DOMAINE}`, "/", 307);
    // media.dataparl.fr/assets/collab/{an,senat,pe}.csv : export CSV brut des
    // collaborateurs d'une chambre, généré par la webapp (app/assets/collab).
    // media.dataparl.fr/assets/{collab,parl}/<slug>.csv : exports CSV bruts publiés sur
// data.gouv.fr (jeux « Collaborateurs parlementaires » et « Parlementaires
// français »), générés par la webapp (app/assets/{collab,parl}) — verrouillés
// par compte dans les routes elles-mêmes.
if (/^\/assets\/(collab|parl)\/[a-z0-9-]+(\.csv)?$/.test(path)) return NextResponse.next();
    // media.dataparl.fr/assets/pe/reseau : export SVG du réseau des
    // structures et de leurs eurodéputés (généré par la webapp, avec logo).
    if (path === "/assets/pe/reseau" || path === "/assets/pe/reseau.svg") {
      const url = req.nextUrl.clone();
      if (path.endsWith(".svg")) {
        url.pathname = "/assets/pe/reseau";
        return NextResponse.rewrite(url);
      }
      return NextResponse.next();
    }
    // Ancien chemin de l'export SVG : redirection 308 vers le nouveau.
    if (path === "/assets/collab-reseau" || path === "/assets/collab-reseau.svg") {
      return vers(req, host, "/assets/pe/reseau", 308);
    }
    // media.dataparl.fr/assets/… : fichiers du bucket public Supabase « assets »
    // (logos, visuels déposés depuis l'admin : admin.dataparl.fr/assets). Les
    // exports CSV et l'export SVG du réseau sont gérés plus haut (routes app).
    if (path === "/assets" || path.startsWith("/assets/")) {
      const url = req.nextUrl.clone();
      url.pathname = `/media${path}`;
      return NextResponse.rewrite(url);
    }
    // Favicon du domaine : Σ' bleu encre sur blanc, servi depuis /media/*.
    if (path === "/icon.svg" || path === "/apple-icon") {
      const url = req.nextUrl.clone();
      url.pathname = `/media${path}`;
      return protege(NextResponse.rewrite(url));
    }
    const autorise =
      path === "/sheets" || path.startsWith("/sheets/") ||
      path === "/search" ||
      path === "/connexion" ||
      path.startsWith("/api/") ||
      path.startsWith("/_next/") ||
      path.startsWith("/preferences") ||
      path.startsWith("/desinscription");
    if (autorise) return NextResponse.next();
    // Message de 15 secondes, puis bascule automatique vers www.
    const url = req.nextUrl.clone();
    url.pathname = "/redirection-media";
    url.search = `?vers=${encodeURIComponent(path + req.nextUrl.search)}`;
    const res = protege(NextResponse.rewrite(url));
    res.headers.set("Cache-Control", "no-store");
    return res;
  }

  if (host === `link.${DOMAINE}`) {
    if (/^\/[a-z0-9][a-z0-9-]{1,39}$/.test(path)) {
      const url = req.nextUrl.clone();
      url.pathname = `/l${path}`;
      return protege(NextResponse.rewrite(url));
    }
    if (path.startsWith("/l/")) return protege(NextResponse.next());
    return vers(req, `www.${DOMAINE}`, "/", 307);
  }

  // raw.dataparl.fr : les fichiers bruts publics (schémas de données
  // référencés sur data.gouv.fr, servis depuis public/schemas). Le reste du
  // domaine n'existe pas : tout revient vers www.dataparl.fr (même chemin).
  if (host === `raw.${DOMAINE}`) {
    if (path.startsWith("/schemas/") && path.endsWith(".json")) return NextResponse.next();
    // Favicon du domaine : Σ' bleu encre sur blanc, servi depuis /raw/*.
    if (path === "/icon.svg" || path === "/apple-icon") {
      const url = req.nextUrl.clone();
      url.pathname = `/raw${path}`;
      return protege(NextResponse.rewrite(url));
    }
    return vers(req, `www.${DOMAINE}`, path, 308);
  }

  // drive.dataparl.fr : ancien domaine du tableur. Tout revient vers
  // media.dataparl.fr (le tableur vit sur media.dataparl.fr/sheets).
  if (host === `drive.${DOMAINE}`) return vers(req, `media.${DOMAINE}`, path, 308);

  // forms.dataparl.fr : la maison des formulaires DataForm' (contact, avis),
  // pages détachées du site public (groupe (forms) : ni en-tête, ni recherche,
  // ni pied de page du site). Tout autre chemin revient vers www.
  if (host === `forms.${DOMAINE}`) {
    // Racine : le formulaire de contact est la page d'accueil du domaine.
    if (path === "/" || path === "") return vers(req, host, "/contact", 308);
    // « Ton avis sur DataParl' » : invitation par jeton ?j=…, jamais indexée.
    if (path === "/avis") {
      const url = req.nextUrl.clone();
      url.pathname = "/enquete";
      return protege(NextResponse.rewrite(url));
    }
    // Connexion : la porte unique auth.dataparl.fr, retour au formulaire.
    if (path === "/connexion") {
      return NextResponse.redirect(`https://auth.${DOMAINE}/?hote=${host}&suite=${encodeURIComponent("/contact")}`, 302);
    }
    // Le formulaire de contact et les API (contact, enquete) : servis tels quels.
    if (path === "/contact" || path.startsWith("/api/")) return NextResponse.next();
    // Favicon du domaine : Σ' bleu encre sur blanc, servi depuis /enquete/*.
    if (path === "/icon.svg" || path === "/apple-icon") {
      const url = req.nextUrl.clone();
      url.pathname = `/enquete${path}`;
      return protege(NextResponse.rewrite(url));
    }
    return vers(req, `www.${DOMAINE}`, path, 308);
  }

  // survey.dataparl.fr : ancienne adresse du questionnaire d'avis. Tout vient
  // de forms.dataparl.fr (308 en conservant le jeton ?j=…) ; le reste du
  // domaine revient vers www. Jamais indexé.
  if (host === `survey.${DOMAINE}`) {
    // Les API du questionnaire (enregistrement des réponses) sont servies
    // telles quelles : sans ça, le POST du formulaire suivrait une 308 et
    // n'atteindrait jamais l'API (0 réponse enregistrée depuis le 07/10).
    if (path.startsWith("/api/")) return NextResponse.next();
    if (path === "/" || path === "") return vers(req, `forms.${DOMAINE}`, "/avis", 308);
    // Favicon du domaine : Σ' bleu encre sur blanc, servi depuis /enquete/*.
    if (path === "/icon.svg" || path === "/apple-icon") {
      const url = req.nextUrl.clone();
      url.pathname = `/enquete${path}`;
      return protege(NextResponse.rewrite(url));
    }
    return vers(req, `www.${DOMAINE}`, "/", 308);
  }

  for (const espace of ["admin", "webmail"] as const) {
    if (host !== `${espace}.${DOMAINE}`) continue;
    let res: NextResponse;
    if (path.startsWith("/api/") || path.startsWith(`/${espace}`) || path === "/connexion" ||
        path === "/icon.svg" || path === "/apple-icon") res = NextResponse.next();
    else {
      const nouveau = espace === "admin" ? nouvelCheminAdmin(path) : null;
      if (nouveau) return protege(vers(req, `admin.${DOMAINE}`, nouveau || "/", 308));
      const url = req.nextUrl.clone();
      url.pathname = `/${espace}${path === "/" ? "" : path}`;
      res = NextResponse.rewrite(url);
    }
    return protege(res);
  }

  // my.dataparl.fr : espace personnel, même application (donc même charte et
  // même pied de page) que www. Le centre de compte y vit à la racine,
  // l'espace API personnel devient une rubrique (/mon-espace-api, la même
  // page que api.dataparl.fr/mon-espace-api). Tout autre chemin revient vers
  // www : pas de contenu dupliqué sur ce sous-domaine. Comme sur www, les
  // pages personnelles ne sont jamais indexées.
  if (host === `my.${DOMAINE}`) {
    // Racine : la capsule « Mon espace » (cartes profil, API, emploi puis
    // navigation du compte) — my.dataparl.fr/ EST la capsule.
    if (path === "/" || path === "") {
      const url = req.nextUrl.clone();
      url.pathname = "/capsule";
      const res = NextResponse.rewrite(url);
      res.headers.set("X-Robots-Tag", "noindex, nofollow");
      return res;
    }
    // Adresses courtes des sections de la capsule (liens profonds).
    const COURTS_MY: Record<string, string> = {
      "/profil": "/mon-compte/informations",
      "/securite": "/mon-compte/securite",
      "/communications": "/mon-compte/communications",
      "/alertes": "/mon-compte/alertes",
      "/fiche": "/mon-compte/ma-fiche",
      "/donnees": "/mon-compte/preferences",
      "/api": "/mon-espace-api",
      "/emploi": "/mon-compte/jobs",
    };
    if (COURTS_MY[path]) {
      const url = req.nextUrl.clone();
      url.pathname = COURTS_MY[path];
      const res = NextResponse.rewrite(url);
      res.headers.set("X-Robots-Tag", "noindex, nofollow");
      return res;
    }
    // Rubrique Jobs : présentation des fonctions Jobs dans la charte du compte.
    if (path === "/jobs") {
      const url = req.nextUrl.clone();
      url.pathname = "/mon-compte/jobs";
      const res = NextResponse.rewrite(url);
      res.headers.set("X-Robots-Tag", "noindex, nofollow");
      return res;
    }
    // Adresse historique : le centre de compte vit à la racine de my.
    if (path === "/mon-compte") return vers(req, host, "/", 308);
    // « Demander ma clé » (GestionCles) : le formulaire vit sur le site API.
    if (path === "/request-access") return vers(req, `api.${DOMAINE}`, path, 308);
    if (path === "/icon.svg" || path === "/apple-icon" ||
        path === "/capsule" || path.startsWith("/capsule/") ||
        path.startsWith("/mon-compte/") ||
        path === "/mon-espace-api" || path.startsWith("/mon-espace-api/") ||
        path.startsWith("/preferences") || path.startsWith("/desinscription") ||
        // Connexion par clé d'accès (reliée à la porte) : servie sur my comme
        // sur www, sans rebond, l'hôte est autorisé dans lib/passkeys.ts.
        path === "/connexion-cle" || path.startsWith("/connexion-cle/") ||
        path.startsWith("/api/") || path.startsWith("/_next/")) {
      const res = NextResponse.next();
      res.headers.set("X-Robots-Tag", "noindex, nofollow");
      return res;
    }
    return vers(req, `www.${DOMAINE}`, path, 308);
  }

  if (host === `www.${DOMAINE}`) {
    // Contact unifié (DataForm') : le formulaire vit sur son domaine dédié,
    // détaché du site (forms.dataparl.fr), paramètres conservés.
    if (path === "/contact") return vers(req, `forms.${DOMAINE}`, path, 308);
    // Espaces privés servis sur www (connexion, compte, préférences,
    // désinscription) : robots.txt les exclut déjà du crawl ; l'en-tête HTTP
    // X-Robots-Tag verrouille l'indexation même si un lien fuit ailleurs.
    if (path === "/mon-compte" || path === "/capsule") return vers(req, `my.${DOMAINE}`, "/", 308);
    if (path.startsWith("/mon-compte/")) return vers(req, `my.${DOMAINE}`, path, 308);
    if (path === "/mon-espace-api" || path.startsWith("/mon-espace-api/")) {
      return vers(req, `my.${DOMAINE}`, path, 308);
    }
    if (path === "/connexion" ||
        path.startsWith("/preferences") || path.startsWith("/desinscription")) {
      const res = NextResponse.next();
      res.headers.set("X-Robots-Tag", "noindex, nofollow");
      return res;
    }

    // DataParl' Jobs vit sur son sous-domaine, sans le préfixe /jobs.
    if (path === "/jobs" || path.startsWith("/jobs/")) {
      const cibleJobs = path === "/jobs" ? "/" : path.slice("/jobs".length) || "/";
      return vers(req, `jobs.${DOMAINE}`, cibleJobs, 308);
    }
    // Le tableur vit sur media.dataparl.fr.
    if (path === "/sheets" || path.startsWith("/sheets/") || path === "/search") {
      return vers(req, `media.${DOMAINE}`, path, 308);
    }
    // Les pages structures du Parlement européen vivent sous /collab/pe/ :
    // les anciens chemins redirigent en 308 (fiches comprises).
    for (const ancien of ["tiers-payants", "prestataires", "reseau"] as const) {
      if (path === "/collab/" + ancien || path.startsWith("/collab/" + ancien + "/")) {
        return vers(req, host, "/collab/pe/" + path.slice("/collab/".length), 308);
      }
    }
    // Anciens formats d'URL de fiche parlementaire avec suffixe de chambre ou
    // de législature (ex. /parlementaires/124760-0, /parlementaires/PA720334-8)
    // découverts par Google : redirection 308 vers la fiche sans suffixe, au
    // lieu d'un 404 (Search Console : « Introuvable (404) »).
    const suffixeFiche = path.match(/^\/parlementaires\/([^/]+)-\d+$/);
    if (suffixeFiche) return vers(req, host, "/parlementaires/" + suffixeFiche[1], 308);
    if (path.startsWith("/admin")) {
      const cible = (path.replace(/^\/admin/, "") || "/").replace(/\/$/, "") || "/";
      return protege(vers(req, `admin.${DOMAINE}`, nouvelCheminAdmin(cible) ?? cible, 307));
    }
    if (path.startsWith("/webmail")) return protege(vers(req, `webmail.${DOMAINE}`, path.replace(/^\/webmail/, "") || "/", 307));
  }

  // Pages désactivées ou en brouillon (site public et environnements de test).
  if (!path.startsWith("/api/") && !path.startsWith("/admin") && !path.startsWith("/webmail") && path !== "/" && !path.startsWith("/media/") && !/\.[a-z0-9]{2,5}$/i.test(path)) {
    if (estInactif(path, await cheminsInactifs())) {
      const url = req.nextUrl.clone();
      url.pathname = "/page-desactivee";
      return NextResponse.rewrite(url, { status: 404 });
    }
  }

  return NextResponse.next();
}

export const config = {
  // ads.txt exclu du proxy : servi comme fichier statique sur tous les
  // hôtes, la demande ne passe ni par la base (maintenance, vues) ni par
  // le mode maintenance, qui l'aurait réécrite en page HTML. Le crawler
  // AdSense recrawl toutes les 24 h ; l'apex reste en 308 vers www
  // (redirection au niveau Vercel, que la documentation Google décrit
  // comme valide pour le crawl de ads.txt).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|ads.txt).*)"],
};

