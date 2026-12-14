import "server-only";
import { auditD1 } from "./adminD1";
import { boutonSuppression } from "./slackSuppression";

// Console Slack « CRM » : fiche 360° par e-mail (compte, messages contact,
// newsletter, alertes, enquête, suivi) et édition du suivi (statut, tags,
// note) dans crm_contacts. Identique à l'admin /admin/crm et à l'API
// /api/admin/crm : même table, mêmes statuts, même audit admin_audit
// (au nom « slack:<pseudo> »).
// Migration du 14/12/2026 : crm_contacts, contact_messages, newsletter,
// alertes et enquête dans la base D1 dataparl-services (liaison
// DATAPARL_SERVICES), comptes dans dataparl-accounts (vue
// comptes_utilisateurs), audit via lib/adminD1. Plus aucun appel Supabase.

type Bloc = Record<string, unknown>;
type BaseD1 = { prepare(sql: string): { bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> } } };

export const CRM_STATUTS = ["nouveau", "a_contacter", "en_cours", "repondu", "vip", "archive"];

const LIBELLE: Record<string, string> = {
  nouveau: "Nouveau", a_contacter: "À contacter", en_cours: "En cours",
  repondu: "Répondu", vip: "VIP", archive: "Archivé",
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const NB_MAX = 150;

function dh(iso: string | null | undefined): string {
  if (!iso) return "–";
  return new Date(iso).toLocaleString("fr-FR", {
    timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

type Liaisons = {
  DATAPARL_SERVICES?: BaseD1;
  DATAPARL_ACCOUNTS?: BaseD1;
};

async function liaisons(): Promise<{ services: BaseD1; comptes: BaseD1 }> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: Liaisons };
  const services = env.DATAPARL_SERVICES;
  const comptes = env.DATAPARL_ACCOUNTS;
  if (!services) throw new Error("liaison DATAPARL_SERVICES absente du worker (wrangler.jsonc)");
  if (!comptes) throw new Error("liaison DATAPARL_ACCOUNTS absente du worker (wrangler.jsonc)");
  return { services, comptes };
}

// Lecture de liste tolérante aux pannes : une table absente ou une erreur
// ne casse pas la liste des contacts (repli sur liste vide).
async function sel<T>(base: Promise<BaseD1>, sql: string, params: unknown[]): Promise<T[]> {
  try {
    const r = await (await base).prepare(sql).bind(...params).all<T>();
    return r.results ?? [];
  } catch { return []; }
}

// user_metadata : texte JSON côté D1 (vue comptes_utilisateurs).
function metaCompte(m: unknown): Record<string, string> {
  if (!m) return {};
  if (typeof m === "object") return m as Record<string, string>;
  try {
    const j = JSON.parse(String(m));
    return typeof j === "object" && j ? (j as Record<string, string>) : {};
  } catch { return {}; }
}

function parseTags(t: string | null): string[] | null {
  if (t === null) return null;
  try {
    const a = JSON.parse(t);
    return Array.isArray(a) ? a.filter((x) => typeof x === "string") : null;
  } catch { return null; }
}

export type SuiviCrm = { statut: string | null; tags: string[] | null; note: string | null };

export async function crmCourant(email: string): Promise<SuiviCrm | null> {
  const lignes = await sel<{ statut: string; tags: string | null; note: string | null }>(
    liaisons().then((l) => l.services),
    "SELECT statut, tags, note FROM crm_contacts WHERE lower(email) = ? LIMIT 1",
    [email.toLowerCase()],
  );
  const l = lignes[0];
  return l ? { statut: l.statut, tags: parseTags(l.tags), note: l.note } : null;
}

// Modal de recherche (Home tab, section CRM) : liste déroulante filtrable
// (le select Slack se filtre en tapant) des contacts connus (suivi CRM
// récent, comptes récents, derniers messages contact), plus un champ
// libre pour une adresse absente de la liste.
export async function modalRechercheCrm(): Promise<Record<string, unknown>> {
  const l = await liaisons();
  const services = Promise.resolve(l.services);
  const comptes = Promise.resolve(l.comptes);
  const [crm, compteLignes, contacts] = await Promise.all([
    sel<{ email: string; statut: string | null }>(services, "SELECT email, statut FROM crm_contacts ORDER BY maj_le DESC LIMIT 100", []),
    sel<{ email: string; user_metadata: unknown }>(comptes, "SELECT email, user_metadata FROM comptes_utilisateurs ORDER BY created_at DESC LIMIT 100", []),
    sel<{ email: string }>(services, "SELECT email FROM contact_messages ORDER BY created_at DESC LIMIT 50", []),
  ]);
  const vus = new Set<string>();
  const options: { text: { type: "plain_text"; text: string }; value: string }[] = [];
  const ajouter = (email: string, etiquette: string) => {
    const e = (email ?? "").trim().toLowerCase();
    if (!EMAIL_RE.test(e) || vus.has(e) || options.length >= NB_MAX) return;
    vus.add(e);
    const t = (etiquette ? etiquette + " : " : "") + e;
    options.push({ text: { type: "plain_text", text: t.slice(0, 75) }, value: e });
  };
  crm.forEach((r) => ajouter(r.email, "🎯 " + (LIBELLE[r.statut ?? "nouveau"] ?? r.statut ?? "Suivi")));
  compteLignes.forEach((r) => {
    const meta = metaCompte(r.user_metadata);
    const nom = [meta.prenom, meta.nom].filter(Boolean).join(" ");
    ajouter(r.email, nom ? "👤 " + nom : "👤 Compte");
  });
  contacts.forEach((r) => ajouter(r.email, "✉️ Contact"));
  const blocs: Bloc[] = [];
  if (options.length) {
    blocs.push({ type: "input", optional: true, block_id: "liste", element: { type: "static_select", action_id: "v", placeholder: { type: "plain_text", text: "Tape pour filtrer (" + options.length + " contacts)" }, options }, label: { type: "plain_text", text: "Dans la liste" } });
  }
  blocs.push({ type: "input", optional: true, block_id: "q", element: { type: "plain_text_input", action_id: "v", placeholder: { type: "plain_text", text: "adresse e-mail absente de la liste" } }, label: { type: "plain_text", text: options.length ? "Ou saisis une adresse" : "Adresse e-mail" } });
  blocs.push({ type: "context", elements: [{ type: "mrkdwn", text: "Vue 360° : compte, messages contact, newsletter, alertes, enquête et suivi CRM. Équivalent de /admin/crm/<email>." }] });
  return {
    type: "modal", callback_id: "crm_recherche",
    title: { type: "plain_text", text: "Fiche contact" },
    submit: { type: "plain_text", text: "Chercher" },
    close: { type: "plain_text", text: "Annuler" },
    blocks: blocs,
  };
}

// Modal d'édition du suivi (statut, tags, note). L'e-mail voyage dans
// private_metadata : jamais dans un bloc visible.
export function modalSuivi(email: string, courant: SuiviCrm | null): Record<string, unknown> {
  const options = CRM_STATUTS.map((s) => ({ text: { type: "plain_text", text: LIBELLE[s] }, value: s }));
  const statutCourant = courant?.statut && CRM_STATUTS.includes(courant.statut) ? courant.statut : "nouveau";
  return {
    type: "modal", callback_id: "crm_maj",
    private_metadata: JSON.stringify({ email: email.toLowerCase().slice(0, 200) }),
    title: { type: "plain_text", text: "Suivi CRM" },
    submit: { type: "plain_text", text: "Enregistrer" },
    close: { type: "plain_text", text: "Annuler" },
    blocks: [
      { type: "input", block_id: "statut", element: { type: "static_select", action_id: "v", options, initial_option: { text: { type: "plain_text", text: LIBELLE[statutCourant] }, value: statutCourant } }, label: { type: "plain_text", text: "Statut" } },
      { type: "input", optional: true, block_id: "tags", element: { type: "plain_text_input", action_id: "v", initial_value: (courant?.tags ?? []).join(", "), placeholder: { type: "plain_text", text: "ex. presse, partenaire (séparés par des virgules)" } }, label: { type: "plain_text", text: "Tags (facultatifs)" } },
      { type: "input", optional: true, block_id: "note", element: { type: "plain_text_input", action_id: "v", multiline: true, max_length: 4000, initial_value: courant?.note ?? "" }, label: { type: "plain_text", text: "Note (facultative)" } },
      { type: "context", elements: [{ type: "mrkdwn", text: "Enregistré dans le suivi CRM (" + email.toLowerCase() + "), visible dans l'admin." }] },
    ],
  };
}

// Fiche 360° d'une personne (Home tab → CRM → Fiche contact).
export async function ficheCrm(q: string): Promise<Bloc[]> {
  const email = q.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Error("Indique une adresse e-mail valide.");
  const l = await liaisons();
  const services = Promise.resolve(l.services);
  const comptes = Promise.resolve(l.comptes);
  const [compteLignes, msgs, nl, al, sv, suiviLignes] = await Promise.all([
    sel<{ id: string; email: string; created_at: string; last_sign_in_at: string | null; user_metadata: unknown }>(comptes, "SELECT id, email, created_at, last_sign_in_at, user_metadata FROM comptes_utilisateurs WHERE lower(email) = ? LIMIT 1", [email]),
    sel<{ sujet: string | null; statut: string | null; created_at: string; repondu_at: string | null }>(services, "SELECT sujet, statut, created_at, repondu_at FROM contact_messages WHERE lower(email) = ? ORDER BY created_at DESC LIMIT 10", [email]),
    sel<{ confirmed: number; unsubscribed_at: string | null; subscribed_at: string }>(services, "SELECT confirmed, unsubscribed_at, subscribed_at FROM newsletter_subscribers WHERE lower(email) = ? LIMIT 5", [email]),
    sel<{ frequence: string; active: number }>(services, "SELECT frequence, active FROM alert_subscriptions WHERE lower(email) = ? LIMIT 20", [email]),
    sel<{ repondu_le: string | null; note_global: number | null }>(services, "SELECT repondu_le, note_global FROM survey_reponses WHERE lower(email) = ? ORDER BY cree_le DESC LIMIT 5", [email]),
    sel<{ statut: string; tags: string | null; note: string | null; maj_le: string | null }>(services, "SELECT statut, tags, note, maj_le FROM crm_contacts WHERE lower(email) = ? LIMIT 1", [email]),
  ]);
  const u = compteLignes[0];
  const suivi = suiviLignes[0] ? { statut: suiviLignes[0].statut, tags: parseTags(suiviLignes[0].tags), note: suiviLignes[0].note, maj_le: suiviLignes[0].maj_le } : null;
  if (!u && !msgs.length && !nl.length && !al.length && !sv.length && !suivi) {
    throw new Error("Aucune trace de cette adresse : compte, messages, abonnements, enquête ou suivi.");
  }

  const meta = u ? metaCompte(u.user_metadata) : {};
  const nom = [meta.prenom, meta.nom].filter(Boolean).join(" ") || meta.full_name || meta.name || "";
  let identite = u
    ? "*Compte :* oui" + (nom ? " (" + nom + ")" : "") + ", inscrit le " + dh(u.created_at) + ", dernière connexion " + dh(u.last_sign_in_at)
    : "*Compte :* aucun";
  if (nl.length) {
    const etat = nl.some((n) => n.confirmed === 1 && !n.unsubscribed_at) ? "abonné(e)" : nl[0].unsubscribed_at ? "désinscrit(e)" : "en attente de confirmation";
    identite += "\n*Newsletter :* " + etat + " (depuis " + dh(nl[0].subscribed_at) + ")";
  }
  if (al.length) identite += "\n*Alertes :* " + al.map((a) => (a.active === 1 ? "" : "(inactive) ") + a.frequence).join(", ");
  if (sv.length) identite += "\n*Enquête :* " + (sv[0].repondu_le ? "répondue le " + dh(sv[0].repondu_le) + ", note " + (sv[0].note_global ?? "–") + "/5" : "invitation sans réponse");

  const morceaux: Bloc[] = [
    // En-tête en mrkdwn (le bloc header est limité à 24 caractères :
    // une adresse e-mail le dépasserait et le modal serait rejeté).
    { type: "section", text: { type: "mrkdwn", text: "*👤 " + (u?.email ?? email) + "*" } },
    { type: "section", text: { type: "mrkdwn", text: identite } },
  ];
  if (msgs.length) {
    morceaux.push({ type: "section", text: { type: "mrkdwn", text: "*✉️ Messages contact (" + msgs.length + ") :*\n" + msgs.map((m) => "• " + dh(m.created_at) + " : " + (m.sujet || "(sans objet)").slice(0, 100) + (m.repondu_at ? " (répondu)" : " *sans réponse*")).join("\n") } });
  }
  if (suivi) {
    morceaux.push({ type: "section", text: { type: "mrkdwn", text: "*🎯 Suivi CRM :* " + (LIBELLE[suivi.statut ?? "nouveau"] ?? suivi.statut) + (suivi.maj_le ? ", maj " + dh(suivi.maj_le) : "") + (suivi.tags?.length ? "\n*Tags :* " + suivi.tags.join(", ") : "") + (suivi.note ? "\n*Note :* " + suivi.note.slice(0, 600) : "") } });
  }
  morceaux.push({ type: "actions", elements: [
    { type: "button", text: { type: "plain_text", text: "🎯 Modifier le suivi" }, action_id: "crm_editer", value: email },
  ] });
  if (suivi) morceaux.push(boutonSuppression("crm", email, "🗑 Supprimer le suivi"));
  return morceaux;
}

// Enregistre le suivi (statut, tags, note) : upsert crm_contacts + audit.
export async function majCrm(
  qui: string, email: string, statut: string | undefined, tags: string[] | undefined, note: string | undefined,
): Promise<{ ok: true } | { ok: false; erreur: string }> {
  const e = email.trim().toLowerCase();
  if (!EMAIL_RE.test(e)) return { ok: false, erreur: "adresse e-mail invalide" };
  if (statut && !CRM_STATUTS.includes(statut)) return { ok: false, erreur: "statut inconnu" };
  const d1 = (await liaisons()).services;
  const existanteR = await sel<{ statut: string; tags: string | null; note: string | null; cree_le: string }>(Promise.resolve(d1), "SELECT statut, tags, note, cree_le FROM crm_contacts WHERE email = ? LIMIT 1", [e]);
  const existante = existanteR[0];
  const nouveauStatut = statut !== undefined ? statut : existante?.statut ?? "nouveau";
  const nouveauxTags = tags !== undefined
    ? tags.map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 20)
    : parseTags(existante?.tags ?? null) ?? [];
  const nouvelleNote = note !== undefined ? (note.trim() ? note.trim().slice(0, 4000) : null) : existante?.note ?? null;
  const maintenant = new Date().toISOString();
  try {
    await d1.prepare(
      "INSERT INTO crm_contacts (email, statut, tags, note, cree_le, maj_le, maj_par) VALUES (?, ?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT(email) DO UPDATE SET statut = excluded.statut, tags = excluded.tags, note = excluded.note, maj_le = excluded.maj_le, maj_par = excluded.maj_par")
      .bind(e, nouveauStatut, JSON.stringify(nouveauxTags), nouvelleNote, existante?.cree_le ?? maintenant, maintenant, "slack:" + qui).all();
  } catch (err) {
    return { ok: false, erreur: "crm_contacts : " + (err instanceof Error ? err.message : "erreur inconnue") };
  }
  try {
    await auditD1("", "slack:" + qui, "crm.maj", e, { statut, tags }, maintenant);
  } catch { /* audit best-effort */ }
  return { ok: true };
}
