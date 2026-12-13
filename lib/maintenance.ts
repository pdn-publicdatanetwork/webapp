// État public de la maintenance (table maintenance_etat, dataparl-auth) :
// lecture avec la clé publique, gardée 30 s en mémoire : la bascule depuis
// l'admin ou Slack est effective en moins de 30 s, sans redéploiement.
// Filet de sécurité, revu le 13/12/2026 : MAINTENANCE_ACTIVE=1 force la
// maintenance UNIQUEMENT quand la table est illisible (incident du
// 11-12/12 : REST auth en 402, la table ne pouvait plus dire « ouvert »).
// Quand la table répond, c'est elle qui tranche : le drapeau de déploiement
// ne peut plus contredire une réouverture demandée depuis l'admin ou Slack.
// En cas d'erreur de lecture : dernier état connu (défaut : site ouvert).
// IPs exemptées : maintenance_etat.ips_autorisees (IPv4/IPv6 exactes, ou
// préfixe avec « * ») : ces visiteurs traversent la maintenance.
import { AUTH_SUPABASE_KEY, AUTH_SUPABASE_URL } from "./env";

let cache: { le: number; active: boolean; ips: string[]; lu: boolean } | null = null;
const DUREE_MS = 30_000;

let enCours: Promise<boolean> | null = null;

// Décision courante. « lu » : la table vient d'être lue, elle tranche.
// Sinon : le filet MAINTENANCE_ACTIVE (posé au déploiement), puis le
// dernier état connu.
function decision(): boolean {
  if (cache?.lu) return cache.active;
  return process.env.MAINTENANCE_ACTIVE === "1" || cache?.active === true;
}

export function maintenanceActive(): Promise<boolean> {
  if (cache && Date.now() - cache.le < DUREE_MS) return Promise.resolve(decision());
  enCours ??= charger().finally(() => { enCours = null; });
  return enCours;
}

// L'IP du visiteur est-elle exemptée de la maintenance ? Les IPs suivent le
// même cache 30 s que l'état. NB : quand la table est illisible, la liste
// des IPs est le dernier état connu (souvent vide) : le filet
// MAINTENANCE_ACTIVE=1 n'exempte personne, la coupure est totale.
export async function ipExempteeMaintenance(ip: string): Promise<boolean> {
  if (!ip) return false;
  await maintenanceActive(); // garantit un cache chargé (ou le défaut vide)
  const ips = cache?.ips ?? [];
  const mienne = ip.trim().toLowerCase();
  return ips.some((e) => {
    const entree = e.trim().toLowerCase();
    if (entree.endsWith("*")) return mienne.startsWith(entree.slice(0, -1));
    return mienne === entree;
  });
}

async function charger(): Promise<boolean> {
  try {
    const r = await fetch(`${AUTH_SUPABASE_URL}/rest/v1/maintenance_etat?id=eq.1&select=active,ips_autorisees`, {
      headers: { apikey: AUTH_SUPABASE_KEY, Authorization: `Bearer ${AUTH_SUPABASE_KEY}` }, cache: "no-store", signal: AbortSignal.timeout(1500),
    });
    if (!r.ok) throw new Error(String(r.status));
    const l = (await r.json()) as { active: boolean; ips_autorisees: string[] | null }[];
    cache = { le: Date.now(), active: l[0]?.active === true, ips: l[0]?.ips_autorisees ?? [], lu: true };
  } catch {
    cache = { le: Date.now() - DUREE_MS + 10_000, active: cache?.active ?? false, ips: cache?.ips ?? [], lu: false }; // nouvel essai dans 10 s
  }
  return decision();
}

export function oublierCacheMaintenance(): void { cache = null; }
