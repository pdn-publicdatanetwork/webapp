import "server-only";
import { auditD1 } from "./adminD1";

// Console Slack : suppression d'une ligne dans les rubriques de données.
// Pensée pour nettoyer les lignes de test. Cible une liste blanche de
// tables, un vrai DELETE, et une trace admin_audit au nom « slack:<pseudo> ».
// Les comptes utilisateurs ne sont pas concernés : leur suppression
// complète passe par l'espace équipe (dépendances multiples).
// Migration D1 du 14/12/2026 : les tables vivent dans la base
// dataparl-services (liaison DATAPARL_SERVICES), l'audit dans
// dataparl-accounts (lib/adminD1 auditD1), plus aucun appel Supabase.
// La rubrique « téléchargements » est retirée : la table telechargements
// n'a pas été reprise dans D1 (les téléchargements Sheets ne sont plus
// suivis depuis la migration, l'ancien /sql telechargements répond un
// message explicite).

type Bloc = Record<string, unknown>;

type Cible = "enquete" | "abonne" | "cle" | "crm" | "journal";

const TABLES: Record<Cible, { table: string; colonne: string; libelle: string }> = {
  enquete: { table: "survey_reponses", colonne: "id", libelle: "réponse/invitation à l'enquête" },
  abonne: { table: "newsletter_subscribers", colonne: "id", libelle: "abonné(e) newsletter" },
  cle: { table: "api_keys", colonne: "id", libelle: "clé API" },
  crm: { table: "crm_contacts", colonne: "email", libelle: "suivi CRM" },
  journal: { table: "associations_journal", colonne: "id", libelle: "ligne de journal" },
};

type LiaisonServices = {
  DATAPARL_SERVICES?: {
    prepare(sql: string): {
      bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> };
    };
  };
};

async function base(): Promise<NonNullable<LiaisonServices["DATAPARL_SERVICES"]>> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: LiaisonServices };
  const d1 = env.DATAPARL_SERVICES;
  if (!d1) throw new Error("suppression : liaison DATAPARL_SERVICES absente du worker (wrangler.jsonc)");
  return d1;
}

// Bouton de suppression (avec confirmation native Slack) : value = "cible:id".
export function boutonSuppression(cible: Cible, id: string, texte = "🗑 Supprimer"): Bloc {
  return { type: "actions", elements: [{ type: "button", style: "danger", text: { type: "plain_text", text: texte.slice(0, 75) }, action_id: "supprimer_ligne", value: (cible + ":" + id).slice(0, 190),
    confirm: { title: { type: "plain_text", text: "Supprimer ?" }, text: { type: "plain_text", text: "Cette ligne sera définitivement supprimée. Action tracée dans l'audit." }, confirm: { type: "plain_text", text: "Supprimer" }, deny: { type: "plain_text", text: "Annuler" }, style: "danger" } }] };
}

export async function supprimerLigne(qui: string, valeur: string): Promise<{ ok: true; message: string } | { ok: false; erreur: string }> {
  const sep = valeur.indexOf(":");
  if (sep <= 0) return { ok: false, erreur: "cible illisible" };
  const cible = valeur.slice(0, sep) as Cible;
  const id = valeur.slice(sep + 1).slice(0, 200);
  const c = TABLES[cible];
  if (!c || !id) return { ok: false, erreur: "rubrique inconnue ou ligne vide" };
  const d1 = await base();
  await d1.prepare("DELETE FROM " + c.table + " WHERE " + c.colonne + " = ?").bind(id).all();
  try {
    await auditD1("", "slack:" + qui, "slack.suppression", c.table, { rubrique: cible, ligne: id }, new Date().toISOString());
  } catch { /* audit best-effort */ }
  return { ok: true, message: "🗑️ " + c.libelle + " supprimé(e) (" + String(id).slice(0, 50) + ")." };
}
