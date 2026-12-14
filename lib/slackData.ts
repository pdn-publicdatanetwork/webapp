import "server-only";
import { boutonSuppression } from "./slackSuppression";
import { bouton, expedier, hashJeton, piedObligatoire } from "./mail";
import { randomToken } from "./tokens";
import { auditD1 } from "./adminD1";

// Données de l'espace équipe accessibles depuis Slack (onglet Accueil →
// section Données, et commande /sql en complément) : comptes, fiche compte,
// abonnés newsletter, clés API, enquête utilisateurs. Chaque liste permet
// de supprimer les lignes de test (bouton 🗑, confirmation Slack, DELETE
// réel, trace admin_audit).
// Migration D1 du 14/12/2026 : comptes et journal de connexions dans la
// base dataparl-accounts (vue comptes_utilisateurs, liaison
// DATAPARL_ACCOUNTS), le reste dans dataparl-services (liaison
// DATAPARL_SERVICES), plus aucun appel Supabase. La rubrique
// « téléchargements » est retirée : la table telechargements n'a pas été
// reprise dans D1.

type Bloc = Record<string, unknown>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PAR_PAGE = 15;

const entete = (texte: string): Bloc => ({ type: "header", text: { type: "plain_text", text: texte, emoji: true } });
const section = (texte: string): Bloc => ({ type: "section", text: { type: "mrkdwn", text: texte } });
const contexte = (texte: string): Bloc => ({ type: "context", elements: [{ type: "mrkdwn", text: texte }] });

function dh(iso: string | null | undefined): string {
  if (!iso) return "–";
  return new Date(iso).toLocaleString("fr-FR", {
    timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

type LiaisonServices = {
  DATAPARL_SERVICES?: {
    prepare(sql: string): {
      bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> };
    };
  };
};

async function baseServices(): Promise<NonNullable<LiaisonServices["DATAPARL_SERVICES"]>> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: LiaisonServices };
  const d1 = env.DATAPARL_SERVICES;
  if (!d1) throw new Error("donnees : liaison DATAPARL_SERVICES absente du worker (wrangler.jsonc)");
  return d1;
}

type LiaisonComptes = {
  DATAPARL_ACCOUNTS?: {
    prepare(sql: string): {
      bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> };
    };
  };
};

async function baseComptes(): Promise<NonNullable<LiaisonComptes["DATAPARL_ACCOUNTS"]>> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: LiaisonComptes };
  const d1 = env.DATAPARL_ACCOUNTS;
  if (!d1) throw new Error("donnees : liaison DATAPARL_ACCOUNTS absente du worker (wrangler.jsonc)");
  return d1;
}

function epuissantes(n: number): string {
  return "(" + new Array(n).fill("?").join(",") + ")";
}

// ::: Aide (commande /sql) ::::::::::::::::::::::::::::::::::

function aide(): Bloc[] {
  return [
    entete("🗃 /sql : requêtes préparées"),
    section(
      "• `/sql users [n° de page]` : comptes utilisateurs (les derniers inscrits d'abord)\n" +
      "• `/sql user <email ou id>` : fiche complète d'un compte (clés API, connexions, enquête)\n" +
      "• `/sql abonnes [adresse ou n° de page]` : abonnés aux alertes\n" +
      "• `/sql cles` : clés API et consommation\n" +
      "• `/sql survey [id]` : enquête utilisateurs (moyennes, ou le détail d'une réponse)",
    ),
    contexte("Les mêmes données sont aussi dans l'onglet Accueil de l'app, section Données. Les listes du Home tab proposent la suppression des lignes de test (bouton 🗑)."),
  ];
}

// ::: Comptes :::::::::::::::::::::::::::::::::::::::::::::::::

type Compte = { id: string; email: string; created_at: string; last_sign_in_at: string | null };

export async function comptes(page: number): Promise<Bloc[]> {
  const d1 = await baseComptes();
  const totalReponse = await d1.prepare("SELECT COUNT(*) AS n FROM comptes_utilisateurs").bind().all<{ n: number }>();
  const count = (totalReponse.results ?? [])[0]?.n ?? 0;
  const reponse = await d1
    .prepare("SELECT id, email, created_at, last_sign_in_at FROM comptes_utilisateurs ORDER BY created_at DESC LIMIT ? OFFSET ?")
    .bind(PAR_PAGE, page * PAR_PAGE).all<Compte>();
  const lignes = ((reponse.results ?? []) as Compte[]).map(
    (c) => `• ${c.email} : inscrit le ${dh(c.created_at)}, connexion ${dh(c.last_sign_in_at)}, \`${c.id.slice(0, 8)}\``,
  );
  const pages = Math.max(1, Math.ceil(count / PAR_PAGE));
  return [
    entete(`👥 Comptes : ${count} au total`),
    section(lignes.join("\n") || "Aucun compte sur cette page."),
    contexte(`Fiche complète : bouton 🔍 Fiche compte de l'accueil, page ${page + 1}/${pages}, /sql users <n°> pour changer de page. La suppression complète d'un compte passe par l'espace équipe : comptes_utilisateurs est une vue.`),
  ];
}

// ::: Fiche d'un compte :::::::::::::::::::::::::::::::::::::::

export async function fiche(q: string): Promise<Bloc[]> {
  const d1c = await baseComptes();
  let id = q;
  if (!UUID.test(q)) {
    const cherche = await d1c
      .prepare("SELECT id, email FROM comptes_utilisateurs WHERE lower(email) = lower(?) LIMIT 1")
      .bind(q).all<{ id: string; email: string }>();
    const c = (cherche.results ?? [])[0];
    if (!c) throw new Error(`Aucun compte pour « ${q} » : vérifie l'adresse ou l'identifiant.`);
    id = c.id;
  }
  const liste = await d1c
    .prepare("SELECT id, email, created_at, last_sign_in_at, user_metadata FROM comptes_utilisateurs WHERE id = ? LIMIT 1")
    .bind(id).all<{ id: string; email: string; created_at: string; last_sign_in_at: string | null; user_metadata: string | null }>();
  const u = (liste.results ?? [])[0];
  if (!u) throw new Error("Compte introuvable.");
  let meta: Record<string, string> = {};
  try { meta = JSON.parse(u.user_metadata ?? "{}") as Record<string, string>; } catch { meta = {}; }
  const nom = [meta.prenom, meta.nom].filter(Boolean).join(" ") || meta.full_name || meta.name || "–";

  const d1s = await baseServices();
  const vuesReponse = await d1s.prepare("SELECT COUNT(*) AS n FROM pages_vues WHERE user_id = ?").bind(id).all<{ n: number }>();
  const nbVues = (vuesReponse.results ?? [])[0]?.n ?? 0;
  const [clesReponse, connexionsReponse, enqueteReponse] = await Promise.all([
    d1s.prepare("SELECT id, nom, prefixe, quota_jour, last_used_at, revoked_at FROM api_keys WHERE user_id = ? ORDER BY last_used_at IS NULL, last_used_at DESC").bind(id)
      .all<{ id: string; nom: string; prefixe: string; quota_jour: number; last_used_at: string | null; revoked_at: string | null }>(),
    d1c.prepare("SELECT le, ip, appareil, fournisseur FROM journal_connexions WHERE user_id = ? ORDER BY le DESC LIMIT 5").bind(id)
      .all<{ le: string; ip: string; appareil: string | null; fournisseur: string | null }>(),
    d1s.prepare("SELECT id, repondu_le, note_global FROM survey_reponses WHERE user_id = ? ORDER BY cree_le DESC LIMIT 3").bind(id)
      .all<{ id: string; repondu_le: string | null; note_global: number | null }>(),
  ]);
  const cles = clesReponse.results ?? [];
  const connexions = connexionsReponse.results ?? [];
  const enquete = enqueteReponse.results ?? [];

  const blocsCles = cles.map((c) => `• \`${c.prefixe}…\` ${c.nom} : quota ${c.quota_jour}/j, dernier appel ${dh(c.last_used_at)}${c.revoked_at ? ", *révoquée*" : ""}`);
  const blocsConn = connexions.map((c) => `• ${dh(c.le)} : \`${c.ip}\` ${c.appareil ?? ""}${c.fournisseur ? ", " + c.fournisseur : ""}`);
  const blocsEnquete = enquete.map((e) => `• ${e.repondu_le ? `répondue le ${dh(e.repondu_le)}, \`${e.id.slice(0, 8)}\`` : "invitation en attente"}${e.repondu_le && e.note_global !== null ? `, note ${e.note_global}/5` : ""}`);

  const morceaux: Bloc[] = [
    entete(`👤 ${u.email}`),
    section(`*Nom :* ${nom}\n*Créé le :* ${dh(u.created_at)}\n*Dernière connexion :* ${dh(u.last_sign_in_at)}\n*Pages vues :* ${nbVues}\n*Id :* \`${u.id}\``),
  ];
  if (blocsCles.length) morceaux.push(section(`*🔑 Clés API*\n${blocsCles.join("\n")}`));
  if (blocsConn.length) morceaux.push(section(`*🖥 Dernières connexions*\n${blocsConn.join("\n")}`));
  if (blocsEnquete.length) morceaux.push(section(`*📋 Enquête*\n${blocsEnquete.join("\n")}`));
  morceaux.push(contexte("Fiche équivalente à l'espace équipe, lecture seule"));
  return morceaux;
}

// ::: Abonnés ::::::::::::::::::::::::::::::::::::::::::::::::

type Abonne = { id: string; email: string; confirmed: number; subscribed_at: string; unsubscribed_at: string | null };

export async function abonnes(arg: string): Promise<Bloc[]> {
  const page = /^\d+$/.test(arg) ? Number(arg) : 0;
  const q = /^\d+$/.test(arg) ? "" : arg.toLowerCase().replace(/[%,()*]/g, "");
  const d1 = await baseServices();
  const filtre = q ? " WHERE lower(email) LIKE '%' || ? || '%'" : "";
  const totalReponse = await d1.prepare("SELECT COUNT(*) AS n FROM newsletter_subscribers" + filtre).bind(...(q ? [q] : [])).all<{ n: number }>();
  const count = (totalReponse.results ?? [])[0]?.n ?? 0;
  const reponse = await d1
    .prepare("SELECT id, email, confirmed, subscribed_at, unsubscribed_at FROM newsletter_subscribers" + filtre + " ORDER BY subscribed_at DESC LIMIT ? OFFSET ?")
    .bind(...(q ? [q, PAR_PAGE, page * PAR_PAGE] : [PAR_PAGE, page * PAR_PAGE])).all<Abonne>();
  const liste = (reponse.results ?? []) as Abonne[];
  const emails = liste.map((x) => x.email);
  const al = new Map<string, { email: string; frequence: string; active: number }>();
  if (emails.length) {
    const alertesReponse = await d1
      .prepare("SELECT email, frequence, active FROM alert_subscriptions WHERE lower(email) IN " + epuissantes(emails.length))
      .bind(...emails.map((e: string) => e.toLowerCase())).all<{ email: string; frequence: string; active: number }>();
    (alertesReponse.results ?? []).forEach((x) => al.set(x.email, x));
  }
  const pages = Math.max(1, Math.ceil((count || 1) / PAR_PAGE));
  const blocs: Bloc[] = [
    entete(`📬 Abonnés : ${count} au total`),
  ];
  if (!liste.length) {
    blocs.push(section("Aucun abonné."));
  } else {
    liste.slice(0, 10).forEach((a) => {
      const etat = a.unsubscribed_at ? "désinscrit" : a.confirmed ? "confirmé" : "en attente";
      const alr = al.get(a.email) ?? al.get(a.email.toLowerCase());
      blocs.push(section(`• ${a.email} : *${etat}*, inscrit le ${dh(a.subscribed_at)}${alr ? `, alerte ${alr.active ? "" : "(inactive) "}${alr.frequence}` : ""}`));
      blocs.push(boutonSuppression("abonne", a.id));
    });
    if (liste.length > 10) blocs.push(contexte("Boutons de suppression pour les 10 premiers de la page : change de page pour les suivants."));
  }
  blocs.push(contexte(`Filtre par adresse : /sql abonnes <adresse>, page ${page + 1}/${pages}`));
  return blocs;
}

// ::: Clés API :::::::::::::::::::::::::::::::::::::::::::::::

export async function cles(): Promise<Bloc[]> {
  const d1 = await baseServices();
  const reponse = await d1
    .prepare("SELECT id, user_id, nom, prefixe, quota_jour, created_at, last_used_at, revoked_at FROM api_keys ORDER BY created_at DESC LIMIT 500")
    .bind().all<{ id: string; user_id: string; nom: string; prefixe: string; quota_jour: number; created_at: string; last_used_at: string | null; revoked_at: string | null }>();
  const liste = reponse.results ?? [];
  const affichees = liste.slice(0, 10);
  const depuis = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
  const usage = new Map<string, { total: number; jour: number }>();
  const email = new Map<string, string>();
  if (affichees.length) {
    const ids = [...new Set(affichees.map((c) => c.id))];
    const usageReponse = await d1
      .prepare("SELECT key_id, jour, requetes FROM api_usage WHERE key_id IN " + epuissantes(ids.length) + " AND jour >= ?")
      .bind(...ids, depuis).all<{ key_id: string; jour: string; requetes: number }>();
    for (const u of usageReponse.results ?? []) {
      const e = usage.get(u.key_id) ?? { total: 0, jour: 0 };
      e.total += u.requetes;
      usage.set(u.key_id, e);
    }
    const aujourdhui = new Date().toISOString().slice(0, 10);
    const usageJourReponse = await d1
      .prepare("SELECT key_id, requetes FROM api_usage WHERE key_id IN " + epuissantes(ids.length) + " AND jour = ?")
      .bind(...ids, aujourdhui).all<{ key_id: string; requetes: number }>();
    (usageJourReponse.results ?? []).forEach((u) => {
      const e = usage.get(u.key_id) ?? { total: 0, jour: 0 };
      e.jour = u.requetes;
      usage.set(u.key_id, e);
    });
    const users = [...new Set(affichees.map((c) => c.user_id))];
    const d1c = await baseComptes();
    const profilsReponse = await d1c
      .prepare("SELECT id, email FROM comptes_utilisateurs WHERE id IN " + epuissantes(users.length))
      .bind(...users).all<{ id: string; email: string }>();
    (profilsReponse.results ?? []).forEach((p) => email.set(p.id, p.email));
  }
  const blocs: Bloc[] = [entete(`🔑 Clés API : ${liste.length}`)];
  if (!liste.length) {
    blocs.push(section("Aucune clé."));
  } else {
    affichees.forEach((c) => {
      const u = usage.get(c.id);
      const n30 = u?.total ?? 0;
      const nj = u?.jour ?? 0;
      blocs.push(section(`• \`${c.prefixe}…\` ${c.nom} : ${email.get(c.user_id) ?? "sans compte"}, ${nj} req. aujourd'hui, ${n30} sur 30 j, quota ${c.quota_jour}/j${c.revoked_at ? ", *révoquée*" : ""}`));
      blocs.push(boutonSuppression("cle", c.id));
    });
    if (liste.length > 10) blocs.push(contexte("Boutons de suppression pour les 10 premières clés : " + liste.length + " au total (révocation durable avec historique : dans l'espace équipe)."));
  }
  blocs.push(contexte("Supprimer retire définitivement la clé (nettoyage de tests). Révoquer temporairement ou changer un quota : espace équipe → Utilisateurs → Clés API."));
  return blocs;
}

// ::: Enquête ::::::::::::::::::::::::::::::::::::::::::::::::

type Reponse = {
  id: string; email: string; note_experience: number | null; note_contenu: number | null;
  note_global: number | null; commentaire: string | null; cree_le: string; repondu_le: string | null;
};

// Renvoie l'invitation à l'enquête : même logique que l'espace équipe :
// nouvelle ligne avec un nouveau jeton, puis e-mail depuis
// enquetes@dataparl.fr. Auditée au nom slack:<pseudo>.
export async function inviterEnquete(qui: string, id: string): Promise<{ ok: true; message: string } | { ok: false; erreur: string }> {
  if (!id) return { ok: false, erreur: "invitation inconnue" };
  const d1 = await baseServices();
  let ligneId = id;
  if (!UUID.test(id)) {
    const cherche = await d1
      .prepare("SELECT id FROM survey_reponses WHERE replace(id, '-', '') LIKE ? || '%' LIMIT 1")
      .bind(id.replace(/-/g, "").toLowerCase()).all<{ id: string }>();
    ligneId = (cherche.results ?? [])[0]?.id ?? "";
    if (!ligneId) return { ok: false, erreur: "invitation introuvable" };
  }
  const ligneReponse = await d1
    .prepare("SELECT email, user_id, repondu_le FROM survey_reponses WHERE id = ? LIMIT 1")
    .bind(ligneId).all<{ email: string; user_id: string | null; repondu_le: string | null }>();
  const r = (ligneReponse.results ?? [])[0];
  if (!r) return { ok: false, erreur: "invitation introuvable" };
  if (r.repondu_le) return { ok: false, erreur: "déjà répondue : pas besoin de renvoyer" };
  const jeton = randomToken(24);
  const maintenant = new Date().toISOString();
  await d1
    .prepare("INSERT INTO survey_reponses (id, user_id, email, jeton_hash, cree_le) VALUES (?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), r.user_id, r.email, hashJeton(jeton), maintenant).all();
  const url = "https://forms.dataparl.fr/avis?j=" + jeton;
  const res = await expedier({
    from: "enquetes@dataparl.fr", to: [r.email], subject: "Ton avis sur DataParl'", titre: "Ton avis compte",
    corpsHtml: [
      "<p>Bonjour,</p>",
      "<p>La dernière fois, notre questionnaire n'a malheureusement pas abouti à cause d'un problème de notre côté — il est corrigé depuis. Si tu as 2 minutes, ton avis nous aiderait beaucoup à améliorer DataParl'.</p>",
      bouton(url, "Donner mon avis (2 min)"),
      '<p style="color:#4A5670">Si le bouton ne fonctionne pas, copie-colle ce lien : <a href="' + url + '" style="color:#4A5670">' + url + "</a></p>",
    ].join(""),
    text: ["Bonjour,", "", "La dernière fois, notre questionnaire n'a malheureusement pas abouti à cause d'un problème de notre côté — il est corrigé depuis. Si tu as 2 minutes, ton avis nous aiderait beaucoup à améliorer DataParl'.", "", url, "", "Merci !", "L'équipe DataParl'"].join("\n"),
    type: "transactionnel", pied: piedObligatoire(),
  });
  if (!res.ok) {
    await d1.prepare("DELETE FROM survey_reponses WHERE jeton_hash = ?").bind(hashJeton(jeton)).all();
    return { ok: false, erreur: "e-mail non envoyé : " + res.error };
  }
  try {
    await auditD1("", "slack:" + qui, "enquete.inviter", r.email, {}, maintenant);
  } catch { /* audit best-effort */ }
  return { ok: true, message: "✅ Invitation renvoyée à " + r.email + "." };
}

export async function enquete(id: string): Promise<Bloc[]> {
  const d1 = await baseServices();
  if (id) {
    const requete = UUID.test(id)
      ? d1.prepare("SELECT id, email, note_experience, note_contenu, note_global, commentaire, cree_le, repondu_le FROM survey_reponses WHERE id = ? LIMIT 1").bind(id)
      : d1.prepare("SELECT id, email, note_experience, note_contenu, note_global, commentaire, cree_le, repondu_le FROM survey_reponses WHERE replace(id, '-', '') LIKE ? || '%' LIMIT 1").bind(id.replace(/-/g, "").toLowerCase());
    const reponse = await requete.all<Reponse>();
    const r = (reponse.results ?? [])[0];
    if (!r) throw new Error("Réponse introuvable : liste complète via /sql survey ou l'accueil.");
    const NOTE = (n: number | null) => (n === null ? "–" : `${n}/5`);
    const blocs: Bloc[] = [
      entete("📋 Réponse à l'enquête"),
      section(
        `*Compte :* ${r.email}\n*Envoyée :* ${dh(r.cree_le)}\n*État :* ${r.repondu_le ? `répondue le ${dh(r.repondu_le)}` : "invitation sans réponse"}\n` +
        `*Expérience :* ${NOTE(r.note_experience)}, *Contenu :* ${NOTE(r.note_contenu)}, *Global :* ${NOTE(r.note_global)}\n` +
        (r.commentaire ? `*Commentaire :*\n> ${r.commentaire.replace(/\n/g, "\n> ")}` : "*Commentaire :* –"),
      ),
    ];
    if (!r.repondu_le) blocs.push({ type: "actions", elements: [
      { type: "button", text: { type: "plain_text", text: "✉️ Renvoyer l'invitation" }, style: "primary", action_id: "enquete_inviter", value: r.id },
    ] });
    blocs.push(boutonSuppression("enquete", r.id));
    blocs.push(contexte(`Id \`${r.id}\``));
    return blocs;
  }
  const reponse = await d1
    .prepare("SELECT id, email, note_experience, note_contenu, note_global, commentaire, cree_le, repondu_le FROM survey_reponses ORDER BY cree_le DESC LIMIT 500")
    .bind().all<Reponse>();
  const toutes = (reponse.results ?? []) as Reponse[];
  const repondues = toutes.filter((r) => r.repondu_le);
  const attente = toutes.filter((r) => !r.repondu_le);
  const moyenne = (f: (r: Reponse) => number | null) => {
    const v = repondues.map(f).filter((x): x is number => x !== null);
    return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : "–";
  };
  const blocs: Bloc[] = [
    entete(`📋 Enquête : ${repondues.length} réponse(s)`),
    section(
      `*${attente.length}* invitation(s) sans réponse\n` +
      `Note moyenne expérience : *${moyenne((r) => r.note_experience)}*, contenu : *${moyenne((r) => r.note_contenu)}*, global : *${moyenne((r) => r.note_global)}*`,
    ),
  ];
  if (attente.length) {
    blocs.push(section("*Invitations en attente (10 dernières) :*\n" + attente.slice(0, 10).map((r) => "• " + r.email + ", envoyée le " + dh(r.cree_le) + ", `" + r.id.slice(0, 8) + "`").join("\n")));
    attente.slice(0, 5).forEach((r) => {
      blocs.push({ type: "actions", elements: [
        { type: "button", text: { type: "plain_text", text: "✉️ Inviter " + (r.email.split("@")[0] || "?").slice(0, 20) }, style: "primary", action_id: "enquete_inviter", value: r.id },
        { type: "button", text: { type: "plain_text", text: "🗑" }, style: "danger", action_id: "supprimer_ligne", value: "enquete:" + r.id,
          confirm: { title: { type: "plain_text", text: "Supprimer ?" }, text: { type: "plain_text", text: "Ligne de test ou e-mail erroné : l'invitation sera définitivement supprimée." }, confirm: { type: "plain_text", text: "Supprimer" }, deny: { type: "plain_text", text: "Annuler" }, style: "danger" } },
      ] });
    });
  }
  if (repondues.length) {
    blocs.push(section("*Dernières réponses :*\n" + repondues.slice(0, 5).map(
      (r) => `• ${dh(r.repondu_le)} : ${r.email}, exp. ${r.note_experience ?? "–"}/5, contenu ${r.note_contenu ?? "–"}/5, global ${r.note_global ?? "–"}/5, \`${r.id.slice(0, 8)}\``,
    ).join("\n")));
    repondues.slice(0, 5).forEach((r) => blocs.push(boutonSuppression("enquete", r.id, "🗑 " + (r.email.split("@")[0] || "?").slice(0, 15))));
  }
  const derniersCommentaires = repondues.filter((r) => r.commentaire).slice(0, 3).map(
    (r) => `> *${r.email}* : ${String(r.commentaire).slice(0, 200)}`,
  );
  if (derniersCommentaires.length) blocs.push(section(`*Derniers commentaires*\n${derniersCommentaires.join("\n>\n")}`));
  blocs.push(contexte("Détail d'une réponse : /sql survey <id> (id court accepté). Renvoyer une invitation : bouton ✉️ (nouveaux jeton et e-mail). Suppression : nettoyage des lignes de test."));
  return blocs;
}

// ::: Aiguillage (commande /sql) :::::::::::::::::::::::::::::::

export async function executerSql(texte: string): Promise<Bloc[]> {
  const morceaux = texte.trim().split(/\s+/).filter(Boolean);
  const cmd = (morceaux[0] ?? "").toLowerCase();
  const arg = morceaux.slice(1).join(" ");
  switch (cmd) {
    case "":
    case "aide":
    case "help":
      return aide();
    case "users":
    case "comptes":
      return comptes(Math.max(Number(arg) || 0, 0));
    case "user":
    case "fiche":
      if (!arg) throw new Error("Indique un e-mail ou un identifiant : `/sql user <email ou id>`");
      return fiche(arg);
    case "abonnes":
    case "abonnés":
      return abonnes(arg);
    case "cles":
    case "clés":
    case "keys":
      return cles();
    case "telechargements":
    case "sheets":
      return [
        entete("⬇️ Téléchargements Sheets"),
        section("Les téléchargements Sheets ne sont plus suivis depuis la migration vers D1 : la rubrique a été retirée de la console."),
      ];
    case "survey":
    case "enquete":
    case "enquête":
      return enquete(arg.slice(0, 40));
    default:
      throw new Error(`Requête inconnue « ${morceaux[0]} » : tape \`/sql\` pour la liste.`);
  }
}

// Rubrique « Téléchargements » conservée comme entrée explicative : la
// table telechargements n'a pas été reprise dans D1 (voir l'en-tête du fichier).
export async function telechargements(_q = ""): Promise<Bloc[]> {
  return [
    entete("⬇️ Téléchargements Sheets"),
    section("Les téléchargements Sheets ne sont plus suivis depuis la migration vers D1 : la rubrique a été retirée de la console."),
  ];
}
