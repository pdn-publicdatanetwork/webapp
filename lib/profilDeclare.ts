import "server-only";

// Profil CV déclaré par un collaborateur associé à sa fiche : publication
// immédiate, éléments futurs publiés automatiquement à leur date d'effet
// (visible_a_partir_de), suppression douce (retiré du site, conservé en
// base comme sauvegarde interne, restaurable uniquement sur demande).
// Migration du 14/12/2026 : collab_declarations et associations_fiches dans
// la base D1 dataparl-services (liaison DATAPARL_SERVICES), plus aucun
// appel Supabase. La purge de la photo profil (ancien bucket Supabase
// photos-profils, mort avec le projet) n'a plus rien à nettoyer : aucune
// photo_url n'est peuplée en base ; si la photo revient sur un bucket R2,
// la purge se branchera ici.

const MAX_ELEMENTS = 100;
export const CATEGORIES = ["formation", "carriere", "autre_activite", "langues"] as const;
type Categorie = (typeof CATEGORIES)[number];

export type Declaration = {
  id: string; categorie: Categorie; libelle: string; precision_text: string | null;
  periode: string | null; etablissement: string | null; visible_a_partir_de: string | null;
};

// Garde-fous éditoriaux : catégories fixes, longueurs bornées, pas d'URL,
// pas de mention de tiers (e-mails, liens), max MAX_ELEMENTS par fiche.
function valider(d: { categorie: string; libelle: string; precision_text?: string | null; periode?: string | null }): string | null {
  if (!CATEGORIES.includes(d.categorie as Categorie)) return "catégorie inconnue";
  if (!d.libelle || d.libelle.length > 120) return "libellé invalide (1 à 120 caractères)";
  const tout = (d.libelle + " " + (d.precision_text ?? "")).toLowerCase();
  if (/https?:\/\/|www\.|@[a-z0-9.-]+\.[a-z]{2,}/.test(tout)) return "pas de lien ni d'adresse e-mail dans les éléments déclarés";
  if (d.precision_text && d.precision_text.length > 240) return "précision trop longue (240 max)";
  if (d.periode && d.periode.length > 60) return "période trop longue (60 max)";
  return null;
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

// Éléments visibles sur la fiche : non supprimés, date d'effet atteinte.
export async function declarationsVisibles(collabId: string): Promise<Declaration[]> {
  const d1 = await baseServices();
  const reponse = await d1.prepare("SELECT id, categorie, libelle, precision_text, periode, etablissement, visible_a_partir_de FROM collab_declarations WHERE collab_id = ? AND supprime_le IS NULL AND (visible_a_partir_de IS NULL OR visible_a_partir_de <= ?) ORDER BY (visible_a_partir_de IS NULL) DESC, visible_a_partir_de DESC, cree_le ASC LIMIT 100")
    .bind(collabId, new Date().toISOString().slice(0, 10)).all<Declaration>();
  return (reponse.results ?? []) as Declaration[];
}

export async function mesDeclarations(userId: string): Promise<(Declaration & { collab_id: string; supprime_le: string | null })[]> {
  const d1 = await baseServices();
  const reponse = await d1.prepare("SELECT id, collab_id, categorie, libelle, precision_text, periode, etablissement, visible_a_partir_de, supprime_le FROM collab_declarations WHERE user_id = ? ORDER BY cree_le ASC LIMIT 100")
    .bind(userId).all<Declaration & { collab_id: string; supprime_le: string | null }>();
  return (reponse.results ?? []) as (Declaration & { collab_id: string; supprime_le: string | null })[];
}

export async function ajouterDeclaration(userId: string, collabId: string, d: {
  categorie: string; libelle: string; precision_text?: string | null; periode?: string | null;
  etablissement?: string | null; visible_a_partir_de?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const err = valider(d);
  if (err) return { ok: false, error: err };
  const d1 = await baseServices();
  // Seule une association vérifiée permet de publier sur cette fiche.
  const verifieeReponse = await d1.prepare("SELECT COUNT(*) AS n FROM associations_fiches WHERE user_id = ? AND collab_id = ? AND statut = 'verifie'")
    .bind(userId, collabId).all<{ n: number }>();
  if (((verifieeReponse.results ?? [])[0]?.n ?? 0) === 0) return { ok: false, error: "fiche non associée à ce compte" };
  const totalReponse = await d1.prepare("SELECT COUNT(*) AS n FROM collab_declarations WHERE collab_id = ? AND supprime_le IS NULL")
    .bind(collabId).all<{ n: number }>();
  if (((totalReponse.results ?? [])[0]?.n ?? 0) >= MAX_ELEMENTS) return { ok: false, error: "trop d'éléments déclarés" };
  const maintenant = new Date().toISOString();
  await d1.prepare("INSERT INTO collab_declarations (id, user_id, collab_id, categorie, libelle, precision_text, periode, etablissement, visible_a_partir_de, cree_le, maj_le) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), userId, collabId, d.categorie, d.libelle, d.precision_text ?? null, d.periode ?? null, d.etablissement ?? null, d.visible_a_partir_de || null, maintenant, maintenant).all();
  return { ok: true };
}

export async function modifierDeclaration(userId: string, id: string, patch: {
  categorie?: string; libelle?: string; precision_text?: string | null;
  periode?: string | null; etablissement?: string | null; visible_a_partir_de?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  if (patch.categorie || patch.libelle) {
    const err = valider({
      categorie: patch.categorie ?? "formation", libelle: patch.libelle ?? "x",
      precision_text: patch.precision_text, periode: patch.periode,
    });
    if (err) return { ok: false, error: err };
  }
  try {
    const d1 = await baseServices();
    await d1.prepare("UPDATE collab_declarations SET categorie = COALESCE(?, categorie), libelle = COALESCE(?, libelle), precision_text = ?, periode = ?, etablissement = ?, visible_a_partir_de = ?, maj_le = ? WHERE id = ? AND user_id = ? AND supprime_le IS NULL")
      .bind(patch.categorie ?? null, patch.libelle ?? null, patch.precision_text ?? null, patch.periode ?? null, patch.etablissement ?? null, patch.visible_a_partir_de || null, new Date().toISOString(), id, userId).all();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "erreur inconnue" };
  }
}

// Suppression douce d'un élément : retiré du site, conservé en base
// (sauvegarde interne, restaurable sur demande de la personne).
export async function supprimerDeclaration(userId: string, id: string): Promise<void> {
  const maintenant = new Date().toISOString();
  await (await baseServices()).prepare("UPDATE collab_declarations SET supprime_le = ?, maj_le = ? WHERE id = ? AND user_id = ? AND supprime_le IS NULL")
    .bind(maintenant, maintenant, id, userId).all();
}

// « Tout supprimer » : la rubrique Profil CV disparaît immédiatement de la
// fiche visible ; contenu conservé en base, restaurable sur demande.
export async function supprimerProfil(userId: string): Promise<void> {
  const maintenant = new Date().toISOString();
  await (await baseServices()).prepare("UPDATE collab_declarations SET supprime_le = ?, maj_le = ? WHERE user_id = ? AND supprime_le IS NULL")
    .bind(maintenant, maintenant, userId).all();
}

// Retrait de la fiche quand le lien compte-fiche est rompu :
// dissociation admin ou suppression du compte (promesse affichée dans
// « Ma fiche » et « Données et confidentialité »). Les déclarations
// partent en suppression douce (sauvegarde interne). Photo : rien à
// purger (voir l'en-tête du fichier).
export async function retirerFicheCollab(userId: string, collabId: string): Promise<void> {
  if (!collabId) return;
  const maintenant = new Date().toISOString();
  await (await baseServices()).prepare("UPDATE collab_declarations SET supprime_le = ?, maj_le = ? WHERE user_id = ? AND collab_id = ? AND supprime_le IS NULL")
    .bind(maintenant, maintenant, userId, collabId).all();
}
