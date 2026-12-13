import "server-only";
import { createClient, type User } from "@supabase/supabase-js";
import { AUTH_SUPABASE_KEY, AUTH_SUPABASE_URL, FIREBASE_AUTH_PROJECT } from "./env";
import { authFirebase } from "./firebaseAuthAdmin";
import { compteD1ParEmail, creerCompteD1, type CompteD1 } from "./comptesD1";

// Identifie l'utilisateur d'un appel d'API à partir de son en-tête
// Authorization: Bearer <jeton>. Deux familles de jetons coexistent pendant
// la bascule vers Firebase (double-run) :
// - jeton GoTrue (JWT Supabase, aud = "authenticated") : vérifié comme avant ;
// - jeton Firebase (aud = "dataparl-auth") : vérifié par le SDK admin, puis
//   réconcilié avec le compte D1 dataparl-accounts (table comptes) par
//   e-mail. L'identifiant exposé est toujours l'uuid d'origine Postgres :
//   les tables et les clés étrangères ne bougent pas.

function audDuJeton(token: string): string | null {
  try {
    const charge = token.split(".")[1] ?? "";
    const json = JSON.parse(Buffer.from(charge.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    return typeof json.aud === "string" ? json.aud : null;
  } catch {
    return null;
  }
}

// Fournisseurs historiques du compte (colonne fournisseurs, importée de
// raw_app_meta_data puis complétée à la connexion).
function fournisseursListes(c: CompteD1): string[] {
  try {
    const f = JSON.parse(c.fournisseurs) as unknown;
    return Array.isArray(f) ? f.map(String) : [];
  } catch {
    return [];
  }
}

// Jeton Firebase → compte D1. La vérification du jeton ne révoque pas : les
// comptes suspendus sont refusés par banni_jusqua (verrou importé de
// l'ancien banned_until GoTrue). Exportée pour les routes de téléchargement
// CSV, qui vérifient le jeton du cookie de session (le même parcours que
// celui de l'en-tête Authorization), sans autre différence.
export async function utilisateurFirebase(token: string): Promise<User | null> {
  const claims = await authFirebase().verifyIdToken(token, false).catch(() => null);
  const email = claims?.email;
  if (!email) return null;

  // Un e-mail non vérifié côté Firebase ne doit jamais être réconcilié avec le
  // compte correspondant : un compte créé avec l'adresse d'un tiers ne doit
  // pas donner accès à son contenu (audit du 26/11).
  if (claims?.email_verified !== true) return null;
  let c: CompteD1 | null = null;
  try {
    // Nouvel arrivant Firebase : le compte est créé ici, sinon l'échange de
    // session (/api/auth/session) ne le verrait pas et le compte resterait
    // invisible côté admin (leçon du bug du 12/11 : inscrits Firebase sans
    // ligne auth.users). Le prénom/nom sont complétés par la route d'échange
    // à sa disposition.
    c = (await compteD1ParEmail(email)) ?? (await creerCompteD1(email, "", ""));
  } catch (e) {
    // Même sémantique que l'ancien chemin Supabase (erreurs avalées en
    // comptes introuvables) : l'appelant voit un visiteur non identifié au
    // lieu d'une erreur 500 sur toute route authentifiée.
    console.error(
      "userAuth : comptes D1 indisponibles (" + String((e as { message?: string })?.message ?? e).slice(0, 200) + ")"
    );
    return null;
  }
  if (!c) return null;
  if (c.banni_jusqua && Date.parse(c.banni_jusqua) > Date.now()) return null;
  // Fournisseur de la connexion (claims.firebase.sign_in_provider : google.com,
  // github.com, password, email…) : remonté pour majConnexionD1.
  const fb = (claims as { firebase?: { sign_in_provider?: string } } | null)?.firebase;
  return {
    id: c.id,
    aud: "authenticated",
    role: "authenticated",
    email: c.email,
    app_metadata: { provider: "firebase", providers: fournisseursListes(c) },
    user_metadata: c.prenom || c.nom ? { prenom: c.prenom, nom: c.nom } : {},
    banned_until: c.banni_jusqua || null,
    identities: [],
    created_at: c.cree_le,
    last_sign_in_at: c.derniere_connexion,
    fournisseur_connexion: fb?.sign_in_provider ?? null,
  } as unknown as User;
}

export async function utilisateur(req: Request): Promise<User | null> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token || token.startsWith("dp_")) return null; // une clé API n'est pas une session
  if (audDuJeton(token) === FIREBASE_AUTH_PROJECT) return utilisateurFirebase(token);
  const anon = createClient(AUTH_SUPABASE_URL, AUTH_SUPABASE_KEY, { auth: { persistSession: false } });
  const { data, error } = await anon.auth.getUser(token);
  if (error || !data.user?.email) return null;
  return data.user;
}

export function fournisseurs(user: User): string[] {
  const ids = (user.identities ?? []).map((i) => i.provider);
  const meta = (user.app_metadata?.providers as string[] | undefined) ?? [];
  return Array.from(new Set([...ids, ...meta]));
}

// Nom de fournisseur canonique (colonne « Connexion » de l'admin), depuis le
// sign_in_provider Firebase ; null pour les connexions GoTrue (gérées par
// GoTrue lui-même) ou inconnues.
export function fournisseurCanonique(user: User): string | null {
  const brut = (user as unknown as { fournisseur_connexion?: string | null }).fournisseur_connexion ?? null;
  if (!brut) return null;
  if (brut === "google.com") return "google";
  if (brut === "github.com") return "github";
  if (brut.startsWith("email")) return "email";
  return brut;
}
