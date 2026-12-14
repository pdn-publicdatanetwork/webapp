import "server-only";

// Accès à la base D1 dataparl-accounts (table comptes) : réconciliation des
// sessions Firebase (programme V5, phase 5). La chaîne d'authentification ne
// passe plus par auth.users Supabase : le REST du projet auth est en 402
// depuis le 11/12 et chaque nouvelle connexion par la porte auth.dataparl.fr
// échouait. L'identifiant (uuid d'origine Postgres) est conservé à
// l'identique : les clés user_id des tables métier ne bougent pas. Les uuids
// historiques sont importés dans D1 par le workflow « Import comptes vers D1
// accounts » AVANT le merge de la bascule.

export type CompteD1 = {
  id: string;
  email: string;
  prenom: string;
  nom: string;
  fournisseur_dernier: string;
  fournisseurs: string;
  derniere_connexion: string;
  banni_jusqua: string;
  desactive: number;
  cree_le: string;
};

// Type local minimal (même approche que la liaison DATAPARL_DATA du chantier
// 4 dans lib/data.ts) : seuls prepare/bind/all sont utilisés.
type LiaisonComptes = {
  DATAPARL_ACCOUNTS?: {
    prepare(sql: string): {
      bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> };
    };
  };
};

// Hors Workers, getCloudflareContext jette : erreur explicite, jamais de
// repli silencieux vers un autre backend.
async function base(): Promise<NonNullable<LiaisonComptes["DATAPARL_ACCOUNTS"]>> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: LiaisonComptes };
  const d1 = env.DATAPARL_ACCOUNTS;
  if (!d1) throw new Error("comptes : liaison DATAPARL_ACCOUNTS absente du worker (wrangler.jsonc)");
  return d1;
}

const CHAMPS =
  "id, email, prenom, nom, fournisseur_dernier, fournisseurs," +
  " derniere_connexion, banni_jusqua, desactive, cree_le";

export async function compteD1ParEmail(email: string): Promise<CompteD1 | null> {
  const d1 = await base();
  const reponse = await d1
    .prepare("SELECT " + CHAMPS + " FROM comptes WHERE email = ? LIMIT 1")
    .bind(email.trim().toLowerCase())
    .all<CompteD1>();
  return (reponse.results ?? [])[0] ?? null;
}

// Lecture par identifiant (les notifications de sécurité reçoivent le
// user_id de la session, pas l'adresse).
export async function compteD1ParId(id: string): Promise<CompteD1 | null> {
  const d1 = await base();
  const reponse = await d1
    .prepare("SELECT " + CHAMPS + " FROM comptes WHERE id = ? LIMIT 1")
    .bind(id)
    .all<CompteD1>();
  return (reponse.results ?? [])[0] ?? null;
}

// Création d'un compte (nouvel arrivant) : uuid frais, les uuids historiques
// étant importés à l'identique. La course concurrentielle (double soumission
// de la porte) se résout par ON CONFLICT DO NOTHING puis relecture : la
// première écriture gagne, la seconde retrouve le compte existant.
export async function creerCompteD1(email: string, prenom: string, nom: string): Promise<CompteD1 | null> {
  const d1 = await base();
  await d1
    .prepare("INSERT INTO comptes (id, email, prenom, nom) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING")
    .bind(crypto.randomUUID(), email.trim().toLowerCase(), prenom.slice(0, 60), nom.slice(0, 60))
    .all();
  return compteD1ParEmail(email);
}

// « Dernière connexion » + fournisseur (colonne « Dernière connexion » de la
// liste admin). Best effort côté appelant : un échec n'est pas bloquant, la
// colonne repart au passage suivant (même sémantique que l'ancien rpc
// maj_derniere_connexion).
export async function majConnexionD1(id: string, fournisseur: string | null): Promise<void> {
  const d1 = await base();
  await d1
    .prepare("UPDATE comptes SET derniere_connexion = ?, fournisseur_dernier = ? WHERE id = ?")
    .bind(new Date().toISOString(), fournisseur ?? "", id)
    .all();
}

// Complète l'identité si le prénom/nom manquait (première connexion d'un
// compte importé sans prénom/nom). Les valeurs non vides existantes gagnent.
export async function majIdentiteD1(id: string, prenom: string, nom: string): Promise<void> {
  const d1 = await base();
  await d1
    .prepare("UPDATE comptes SET prenom = ?, nom = ? WHERE id = ?")
    .bind(prenom.slice(0, 60), nom.slice(0, 60), id)
    .all();
}
