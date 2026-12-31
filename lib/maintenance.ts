// État public de la maintenance (table maintenance_etat, base D1
// dataparl-services) : lecture à chaque rafraîchissement, gardée 30 s en
// mémoire : la bascule depuis l'espace équipe ou la commande Slack est
// effective en moins de 30 s, sans redéploiement.
// Repli REST du projet Supabase auth (source unique jusqu'au 31/12/2026) :
// tant que le projet répond, il évite qu'une panne de la liaison D1 ne rouvre
// le site en pleine coupure.
// Filet de sécurité, revu le 13/12/2026 : MAINTENANCE_ACTIVE=1 ne force la
// maintenance que si AUCUNE des deux sources n'est lisible.
// En cas d'erreur de lecture : dernier état connu (défaut : site ouvert).
// IPs exemptées : maintenance_etat.ips_autorisees (IPv4/IPv6 exactes, ou
// préfixe avec « * ») : ces visiteurs traversent la maintenance.
import { AUTH_SUPABASE_KEY, AUTH_SUPABASE_URL } from "./env";

type Etat = { active: boolean; ips: string[] };

let cache: (Etat & { le: number; lu: boolean }) | null = null;
const DUREE_MS = 30_000;

let enCours: Promise<boolean> | null = null;

// Décision courante. « lu » : une source vient d'être lue, elle tranche.
// Sinon : le filet MAINTENANCE_ACTIVE, puis le dernier état connu.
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
// même cache 30 s que l'état. NB : quand aucune source n'est lisible, la liste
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

type LiaisonServices = {
  DATAPARL_SERVICES?: {
    prepare(sql: string): {
      bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> };
    };
  };
};

// Source 1 : D1 dataparl-services, la base qu'écrivent l'espace équipe et la
// commande Slack (lib/maintenanceAdmin.ts). null si la liaison manque ou si la
// lecture échoue : le repli prend la main.
async function lireD1(): Promise<Etat | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = getCloudflareContext() as unknown as { env: LiaisonServices };
    const d1 = env.DATAPARL_SERVICES;
    if (!d1) return null;
    const r = await d1
      .prepare("SELECT active, ips_autorisees FROM maintenance_etat WHERE id = 1")
      .bind()
      .all<{ active: unknown; ips_autorisees: string | null }>();
    const l = (r.results ?? [])[0];
    if (!l) return null;
    // D1 rend les booléens en texte quand la colonne a été importée ainsi
    // (même piège que les fiches collaborateurs, #375) : « false » est vrai en JS.
    const active = l.active === 1 || l.active === "1" || l.active === true || l.active === "true";
    let ips: string[] = [];
    try {
      const v = JSON.parse(l.ips_autorisees ?? "[]");
      if (Array.isArray(v)) ips = v.map(String);
    } catch {
      ips = [];
    }
    return { active, ips };
  } catch {
    return null;
  }
}

// Source 2 : REST du projet Supabase auth (repli).
async function lireSupabase(): Promise<Etat | null> {
  try {
    const r = await fetch(AUTH_SUPABASE_URL + "/rest/v1/maintenance_etat?id=eq.1&select=active,ips_autorisees", {
      headers: { apikey: AUTH_SUPABASE_KEY, Authorization: "Bearer " + AUTH_SUPABASE_KEY },
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });
    if (!r.ok) throw new Error(String(r.status));
    const l = (await r.json()) as { active: boolean; ips_autorisees: string[] | null }[];
    if (!l[0]) return null;
    return { active: l[0].active === true, ips: l[0].ips_autorisees ?? [] };
  } catch {
    return null;
  }
}

async function charger(): Promise<boolean> {
  const etat = (await lireD1()) ?? (await lireSupabase());
  cache = etat
    ? { le: Date.now(), active: etat.active, ips: etat.ips, lu: true }
    : { le: Date.now() - DUREE_MS + 10_000, active: cache?.active ?? false, ips: cache?.ips ?? [], lu: false }; // nouvel essai dans 10 s
  return decision();
}

export function oublierCacheMaintenance(): void { cache = null; }
