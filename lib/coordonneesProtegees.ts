import "server-only";

// Accès protégé aux coordonnées des parlementaires (refonte de la fiche du
// 14/12/2026). Deux responsabilités, les seules qui lisent jamais la table
// parlementaires_contacts_valeurs :
// - valeur d'une coordonnée (e-mail) : renvoyée uniquement par
//   /api/coordonnees après connexion + Turnstile + quotas ;
// - journal des consultations (coordonnees_consultations) : quotas
//   3/minute, 10/heure, 30/jour et autorisation de 5 minutes par coordonnée.
//
// Les téléphones ne sont pas stockés (minimisation RGPD) : la réponse de
// l'API est l'URL de la page qui publie le numéro, jamais le numéro.

// Type local minimal (même approche que lib/comptesD1.ts) : seuls
// prepare/bind/all/run sont utilisés.
type LiaisonData = {
  DATAPARL_DATA?: {
    prepare(sql: string): {
      bind(...params: unknown[]): {
        all<T = unknown>(): Promise<{ results?: T[] }>;
        run(): Promise<unknown>;
      };
    };
  };
};

// Hors Workers, getCloudflareContext jette : erreur explicite, jamais de
// repli silencieux vers un autre backend.
async function base(): Promise<NonNullable<LiaisonData["DATAPARL_DATA"]>> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: LiaisonData };
  const b = env.DATAPARL_DATA;
  if (!b) throw new Error("Liaison DATAPARL_DATA absente");
  return b;
}

const AUTORISATION_MS = 5 * 60_000; // autorisation temporaire : 5 minutes
const QUOTAS: [fenetreMs: number, max: number][] = [
  [60_000, 3],
  [3_600_000, 10],
  [86_400_000, 30],
];

// Une vérification humaine réussie ouvre l'accès à UNE coordonnée pendant
// 5 minutes : dans cette fenêtre, l'API n'exige pas un nouveau jeton Turnstile.
export async function autorisationRecente(compte: string, contactId: string): Promise<boolean> {
  const b = await base();
  const r = await b
    .prepare("SELECT 1 AS ok FROM coordonnees_consultations WHERE compte = ? AND contact_id = ? AND date > ? LIMIT 1")
    .bind(compte, contactId, new Date(Date.now() - AUTORISATION_MS).toISOString())
    .all();
  return (r.results?.length ?? 0) > 0;
}

// Quotas par compte, du plus court au plus long. Chaque consultation compte,
// y compris dans la fenêtre d'autorisation de 5 minutes.
export async function depasseQuota(compte: string): Promise<boolean> {
  const b = await base();
  for (const [fenetre, max] of QUOTAS) {
    const r = await b
      .prepare("SELECT COUNT(*) AS n FROM coordonnees_consultations WHERE compte = ? AND date > ?")
      .bind(compte, new Date(Date.now() - fenetre).toISOString())
      .all<{ n: number }>();
    if ((r.results?.[0]?.n ?? 0) >= max) return true;
  }
  return false;
}

// Journalisation : identifiant du compte, coordonnée, date (l'URL d'origine
// n'est pas journalisée, l'objet est l'audit anti-abus, pas le profilage).
export async function journaliser(compte: string, contactId: string): Promise<void> {
  const b = await base();
  await b
    .prepare("INSERT INTO coordonnees_consultations (compte, contact_id, date) VALUES (?, ?, ?)")
    .bind(compte, contactId, new Date().toISOString())
    .run();
}

// Valeur protégée (e-mail) d'une coordonnée. Appelée uniquement par
// /api/coordonnees, jamais par la fiche.
export async function valeurProtegee(contactId: string): Promise<string | null> {
  const b = await base();
  const r = await b
    .prepare("SELECT valeur FROM parlementaires_contacts_valeurs WHERE contact_id = ?")
    .bind(contactId)
    .all<{ valeur: string }>();
  return r.results?.[0]?.valeur ?? null;
}
