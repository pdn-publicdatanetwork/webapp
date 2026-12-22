import { NextResponse } from "next/server";
import { verifierJetonsOidc } from "@/lib/oidcGitHub";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Référentiel des élus actifs (base D1 dataparl-data) pour le workflow
// « Permanences ». Équivalent de l'export wrangler
//   npx wrangler d1 execute dataparl-data --remote --json --command "select …"
// mais SANS jeton Cloudflare (revue du 22/12 au soir) : le workflow prouve
// son identité par un jeton OIDC GitHub éphémère (audience « dataparl-ci »,
// ref main uniquement, workflow en liste blanche), la lecture passe par la
// liaison DATAPARL_DATA du worker. Même architecture zéro-secret GitHub que
// la route /api/cron/ci-jeton.
// Piège vérifié : la colonne « actif » stocke les textes 'true'/'false', pas
// 1/0 (1003 élus actifs le 22/12/2026).

const DEPOT = "pdn-publicdatanetwork/webapp";
const WORKFLOWS_AUTORISES = [".github/workflows/permanences.yml"];

type LiaisonData = {
  DATAPARL_DATA?: {
    prepare(sql: string): { all<T = unknown>(): Promise<{ results?: T[] }> };
  };
};

type Elu = {
  chambre: string;
  elu_id: string;
  slug: string;
  civilite: string;
  prenom: string;
  nom: string;
  groupe: string;
  url_officielle: string | null;
};

export async function GET(req: Request) {
  const jetons = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const verdict = await verifierJetonsOidc(jetons, DEPOT, WORKFLOWS_AUTORISES);
  if (!verdict.ok) {
    // Refus visible dans les logs du Worker, jamais silencieux.
    console.error("referentiel-elus : OIDC refusé (" + verdict.raison + ")");
    return NextResponse.json({ error: "non autorisé" }, { status: 401 });
  }
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: LiaisonData };
  const d1 = env.DATAPARL_DATA;
  if (!d1) throw new Error("liaison DATAPARL_DATA absente du worker (wrangler.jsonc)");
  const r = await d1
    .prepare(
      "select chambre, elu_id, slug, civilite, prenom, nom, groupe, url_officielle " +
        "from parlementaires where actif = 'true' order by elu_id"
    )
    .all<Elu>();
  const results = r.results ?? [];
  if (!results.length) throw new Error("référentiel des élus actifs vide");
  return NextResponse.json({ results });
}
