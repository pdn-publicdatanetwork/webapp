import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AUTH_SUPABASE_URL, DATA_SUPABASE_URL, secret } from "./env";

// Garde-fou du 25/11 : tous les appels supabase-js (GoTrue, écritures de la
// base data) passent par fetch. Un appel suspendu ne doit pas figer la
// requête du Worker www qui l'attend : pendant la panne du 25/11, des appels
// en attente ont tenu des réponses plusieurs minutes. Plafond aligné sur les
// lectures PostgREST de lib/data.ts (comptes et écritures : 10 s suffisent).
const DELAI_MS = 10_000;

function fetchAvecDelai(input: RequestInfo | URL, init?: RequestInit) {
  return fetch(input, { ...init, signal: AbortSignal.timeout(DELAI_MS) });
}

// Client service_role de dataparl-auth : uniquement côté serveur. La
// réconciliation des sessions Firebase ne passe plus par ici (elle lit la
// base D1 dataparl-accounts, cf. lib/comptesD1.ts) : ce client sert aux
// autres usages admin (suspensions, anti-abus, webmail…) tant que la sortie
// de Supabase n'est pas terminée.
let admin: SupabaseClient | null = null;

export function authAdmin(): SupabaseClient {
  if (!admin) {
    admin = createClient(AUTH_SUPABASE_URL, secret("AUTH_SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetchAvecDelai },
    });
  }
  return admin;
}

// Client service_role de la base de données `dataparl` (élus, mandats…) :
// écriture des tables éditées à la main depuis l'admin (bios, mandats_manuels,
// fonctions_manuelles). Uniquement côté serveur.
let data: SupabaseClient | null = null;

export function dataAdmin(): SupabaseClient {
  if (!data) {
    data = createClient(DATA_SUPABASE_URL, secret("DATA_SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetchAvecDelai },
    });
  }
  return data;
}
