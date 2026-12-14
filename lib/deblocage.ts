import "server-only";
import { randomBytes } from "node:crypto";
import { APPLIXIR_API_KEY, DUREE_DEBLOCAGE_H } from "./env";
import { baseEquipe } from "./adminD1";

// Déblocage de contenus (fiche collaborateur, biographie, historique
// d'équipe) par une vidéo publicitaire. Le serveur est seul juge : le
// contenu n'est jamais envoyé avant qu'un rappel signé d'AppLixir (webhook)
// ait enregistré le déblocage. Le signal « vidéo
// terminée » du navigateur ne sert qu'à déclencher la vérification.
// Exception no-fill (règle du 31/10/2026) : si AppLixir n'a aucune vidéo
// à proposer, le contenu est débloqué quand même. Jamais de blocage dur
// faute de publicité.
// Migration du 14/12/2026 : staff dans dataparl-accounts (liaison
// DATAPARL_ACCOUNTS via lib/adminD1), deblocages / pub_demandes /
// pub_rappels dans dataparl-services (liaison DATAPARL_SERVICES), lignes
// du projet Supabase restaurées depuis la sauvegarde du 12/12. Plus
// aucun appel Supabase.

// Cibles de déblocage : identifiant court d'un collaborateur (8 chiffres
// hexadécimaux, format historique), « bio:<personne_id> » pour la biographie
// complète d'un élu, « equipe:<personne_id> » pour l'historique de ses
// collaborateurs, « feuille:<id> » pour une feuille du tableur DataParl'
// Sheets, « mapping:global » pour la carte globale du mapping. La colonne
// collab_id sert de stockage pour toutes.
import { FEUILLES } from "./sheets";

export const cibleValide = (c: string) =>
  c === "mapping:global" ||
  /^(?:[0-9a-f]{8}|(?:bio|equipe):[A-Z]?[A-Za-z0-9]{1,20})$/.test(c) ||
  (c.startsWith("feuille:") && FEUILLES.some((f) => f.id === c.slice(8)));

export function pubActive(): boolean {
  return !!(APPLIXIR_API_KEY && process.env.APPLIXIR_SECRET);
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
  if (!d1) throw new Error("liaison DATAPARL_SERVICES absente du worker (wrangler.jsonc)");
  return d1;
}

// L'équipe (rôle actif) n'a pas à regarder de publicité.
export async function estDebloque(userId: string, cible: string): Promise<{ ok: boolean; expire_le?: string }> {
  if (!pubActive()) return { ok: true };
  const [staffR, debR] = await Promise.all([
    (await baseEquipe()).prepare("SELECT actif FROM staff WHERE user_id = ? LIMIT 1").bind(userId).all<{ actif: number }>(),
    (await baseServices()).prepare("SELECT expire_le FROM deblocages WHERE user_id = ? AND collab_id = ? AND expire_le > ? ORDER BY expire_le DESC LIMIT 1")
      .bind(userId, cible, new Date().toISOString()).all<{ expire_le: string }>(),
  ]);
  if ((staffR.results ?? [])[0]?.actif) return { ok: true };
  const d = (debR.results ?? [])[0];
  return d ? { ok: true, expire_le: d.expire_le } : { ok: false };
}

// Demande de vidéo : jeton opaque transmis au lecteur, rattaché côté serveur au compte et à la fiche.
export async function creerDemande(userId: string, cible: string): Promise<string> {
  const jeton = randomBytes(16).toString("hex");
  await (await baseServices()).prepare("INSERT INTO pub_demandes (jeton, user_id, collab_id, cree_le) VALUES (?, ?, ?, ?)")
    .bind(jeton, userId, cible, new Date().toISOString()).all();
  return jeton;
}

export async function demandeDe(jeton: string): Promise<{ userId: string; cible: string } | null> {
  const depuis = new Date(Date.now() - 2 * 3600_000).toISOString(); // une demande vaut 2 heures
  const r = await (await baseServices()).prepare("SELECT user_id, collab_id FROM pub_demandes WHERE jeton = ? AND cree_le > ? LIMIT 1")
    .bind(jeton, depuis).all<{ user_id: string; collab_id: string }>();
  const d = (r.results ?? [])[0];
  return d ? { userId: d.user_id, cible: d.collab_id } : null;
}

// Jeton de la demande la plus récente (moins de 10 minutes) pour ce compte
// et cette cible : preuve qu'une tentative de lecture a bien été lancée
// avant d'accorder un déblocage no-fill.
export async function jetonDemandeRecente(userId: string, cible: string): Promise<string | null> {
  const depuis = new Date(Date.now() - 10 * 60_000).toISOString();
  const r = await (await baseServices()).prepare("SELECT jeton FROM pub_demandes WHERE user_id = ? AND collab_id = ? AND cree_le > ? ORDER BY cree_le DESC LIMIT 1")
    .bind(userId, cible, depuis).all<{ jeton: string }>();
  return (r.results ?? [])[0]?.jeton ?? null;
}

export async function enregistrerDeblocage(userId: string, cible: string, tid: string): Promise<"ok" | "deja"> {
  const expire = new Date(Date.now() + DUREE_DEBLOCAGE_H * 3600_000).toISOString();
  try {
    await (await baseServices()).prepare("INSERT INTO deblocages (user_id, collab_id, tid, expire_le, cree_le) VALUES (?, ?, ?, ?, ?)")
      .bind(userId, cible, tid, expire, new Date().toISOString()).all();
  } catch (e) {
    // même vue déjà comptée (rejeu) : contrainte UNIQUE (user_id, collab_id, tid)
    if (e instanceof Error && /UNIQUE constraint failed/i.test(e.message)) return "deja";
    throw e;
  }
  return "ok";
}

export async function journaliserRappel(valide: boolean, motif: string, userRef: string, tid: string): Promise<void> {
  await (await baseServices()).prepare("INSERT INTO pub_rappels (recu_le, valide, motif, user_ref, tid) VALUES (?, ?, ?, ?, ?)")
    .bind(new Date().toISOString(), valide ? 1 : 0, motif, userRef.slice(0, 120), tid.slice(0, 120)).all();
}
