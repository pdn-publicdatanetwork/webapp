import "server-only";
import { appareilDe, masquerIp, sourceDe } from "@/lib/liens";

// Liens courts sur D1 : la table `liens` vit dans la base dataparl-services
// depuis le 23 decembre 2026. L'API REST Supabase repond 402 en prod depuis
// le 11 decembre 2026, ce qui coupait toutes les routes /l et /lk : la lecture
// echouait et chaque clic etait renvoye vers l'accueil sans etre journalise.

export type LienD1 = {
  code: string;
  destination: string;
  titre: string;
  actif: number;
  og_titre: string | null;
  og_description: string | null;
  og_image: string | null;
  og_image_alt: string | null;
  og_largeur: number | null;
  og_hauteur: number | null;
};

type LiaisonServices = {
  DATAPARL_SERVICES?: {
    prepare(sql: string): {
      bind(...params: unknown[]): {
        all<T = unknown>(): Promise<{ results?: T[] }>;
        run(): Promise<unknown>;
      };
    };
  };
};

async function base() {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: LiaisonServices };
  const d1 = env.DATAPARL_SERVICES;
  if (!d1) throw new Error("liens : liaison DATAPARL_SERVICES absente du worker (wrangler.jsonc)");
  return d1;
}

export async function lienParCode(code: string): Promise<LienD1 | null> {
  const d1 = await base();
  const reponse = await d1
    .prepare(
      "SELECT code, destination, titre, actif, og_titre, og_description, og_image, og_image_alt, og_largeur, og_hauteur FROM liens WHERE code = ? LIMIT 1"
    )
    .bind(code)
    .all<LienD1>();
  return (reponse.results ?? [])[0] ?? null;
}

export async function journaliserClic(code: string, req: Request): Promise<void> {
  try {
    const h = req.headers;
    const u = new URL(req.url);
    const d1 = await base();
    await d1
      .prepare(
        "INSERT INTO liens_clics (code, le, ip, pays, source, referent, utm_source, appareil) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      )
      .bind(
        code,
        new Date().toISOString(),
        masquerIp(h.get("x-forwarded-for")),
        h.get("x-vercel-ip-country"),
        sourceDe(h.get("referer"), u.searchParams.get("utm_source")),
        (h.get("referer") ?? "").slice(0, 300) || null,
        u.searchParams.get("utm_source")?.slice(0, 60) ?? null,
        appareilDe(h.get("user-agent")),
      )
      .run();
  } catch (e) {
    console.error("lien tracé", e instanceof Error ? e.message : String(e));
  }
}
