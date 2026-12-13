"use client";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { cookieStorage } from "./cookieStorage";
import { AUTH_FIREBASE_ACTIF, AUTH_SUPABASE_KEY, AUTH_SUPABASE_URL } from "./env";
import { deconnexionFirebase, sessionFirebaseSynthese } from "./sessionFirebase";

// Session et déconnexion côté navigateur. Depuis la sortie de Supabase
// (suppression du projet dataparl-auth), la session servie aux composants
// est celle de Firebase : cookie dp-firebase du domaine .dataparl.fr,
// synthétisée au format supabase-js pour ne patcher aucun lecteur. Le client
// GoTrue historique reste monté uniquement derrière le flag d'urgence
// (AUTH_FIREBASE_ACTIF à faux) : c'est le retour arrière si la porte
// Firebase devait être coupée.

let client: SupabaseClient | null = null;

export function authBrowser(): SupabaseClient {
  if (!client) {
    client = createClient(AUTH_SUPABASE_URL, AUTH_SUPABASE_KEY, {
      auth: { flowType: "pkce", persistSession: true, detectSessionInUrl: true, storage: cookieStorage, storageKey: "dp-auth" },
    });
  }
  return client;
}

// Session avec un jeton à jour (jeton() de la Porte, pages du compte). En
// prod (flag actif), seule la session Firebase existe : plus aucun appel au
// projet Supabase, supprimé.
export async function sessionActuelle(): Promise<Session | null> {
  if (AUTH_FIREBASE_ACTIF) return sessionFirebaseSynthese();
  const { data } = await authBrowser().auth.getSession();
  const s = data.session;
  if (!s) return null;
  if (s.expires_at && s.expires_at * 1000 < Date.now() + 60_000) {
    const { data: r } = await authBrowser().auth.refreshSession();
    return r.session ?? s;
  }
  return s;
}

// Déconnexion : supprime la session Firebase ; avec le GoTrue historique
// (flag d'urgence), on nettoie aussi l'ancien cookie dp-auth.
export async function deconnexion(): Promise<void> {
  if (!AUTH_FIREBASE_ACTIF) {
    try {
      await authBrowser().auth.signOut();
    } catch {}
  }
  await deconnexionFirebase();
}
