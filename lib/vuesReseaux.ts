// Journal des vues des pages mentionnant les canaux WhatsApp et Telegram
// (DataParl' Daily) : chaque consultation de ces pages est enregistrée côté
// serveur : horodatage, adresse IP, navigateur, page d'origine : dans la table
// `vues_reseaux` de la base D1 dataparl-services (depuis le tour 19 du
// 14/12/2026 ; l'ancienne table vivait dans le projet Supabase auth, dont le
// REST est resté en 402 du 11/12 à sa suppression). Consultation réservée à
// l'admin (Journal → Vues canaux) ; conservation 13 mois (durée CNIL des logs
// techniques), purge automatique déclenchée ici.
//
// Utilisé depuis proxy.ts (middleware) : pas d'import "server-only", liaison
// D1 obtenue par getCloudflareContext en import dynamique (compatible Edge),
// silencieux si le contexte n'est pas disponible : même contrat qu'avant,
// le journal ne lève jamais et ne doit pas casser la page.

export const CHEMINS_RESEAUX = [
  "/daily", // canaux Telegram et WhatsApp + archives jour par jour
  "/a-propos", // présentation des canaux
  "/desinscription/wa", // désinscription du Daily WhatsApp
] as const;

export function estPageReseaux(path: string): boolean {
  return CHEMINS_RESEAUX.some((c) => path === c || path.startsWith(`${c}/`));
}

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
  if (!d1) throw new Error("liaison DATAPARL_SERVICES absente");
  return d1;
}

type Vue = { chemin: string; ip: string; userAgent: string; referer: string };

// Enregistre une vue. Ne lève jamais : le journal ne doit pas casser la page.
export async function journaliserVueReseaux(vue: Vue): Promise<void> {
  try {
    const d1 = await base();
    await d1
      .prepare("INSERT INTO vues_reseaux (chemin, ip, user_agent, referer, le) VALUES (?, ?, ?, ?, ?)")
      .bind(vue.chemin.slice(0, 300), vue.ip || null, vue.userAgent || null, vue.referer || null, new Date().toISOString())
      .all();
    // Purge : au-delà de 13 mois, effacé. Lancée environ une fois sur 50
    // vues : largement suffisant à ce volume, jamais coûteux.
    if (Math.random() < 0.02) {
      await d1
        .prepare("DELETE FROM vues_reseaux WHERE le < ?")
        .bind(new Date(Date.now() - 13 * 30.44 * 86400_000).toISOString())
        .all();
    }
  } catch {
    // silencieux : le traçage ne doit jamais bloquer la navigation
  }
}
