import { NextResponse } from "next/server";
import { verifierJetonsOidc } from "@/lib/oidcGitHub";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// État de fraîcheur des 4 bases D1 pour le workflow « Fraîcheur D1 » :
// dernier écrit par base + drapeau « frais », requêtes validées sur les
// bases réelles le 22/12/2026. SANS jeton Cloudflare (revue du 22/12 au
// soir) : le workflow prouve son identité par un jeton OIDC GitHub éphémère
// (audience « dataparl-ci », ref main uniquement, workflow en liste
// blanche), les lectures passent par les liaisons D1 du worker. Les seuils
// vivent dans les requêtes SQL (2,5 jours pour les collectes, 1,5 jour pour
// les vues fraîches), la politique d'alerte (verdict, heartbeat Better
// Stack) reste dans le workflow.
// « Frais » signifie seulement que des données récentes y sont écrites : ce
// n'est ni un test fonctionnel ni une preuve d'exactitude. La base analytics
// est volontairement incluse : gelée depuis le 14/12 (chantier 09), son écart
// doit rester visible chaque jour.

const DEPOT = "pdn-publicdatanetwork/webapp";
const WORKFLOWS_AUTORISES = [".github/workflows/fraicheur-d1.yml"];

type LiaisonD1 = {
  prepare(sql: string): { all<T = unknown>(): Promise<{ results?: T[] }> };
};
type Liaisons = {
  DATAPARL_DATA?: LiaisonD1;
  DATAPARL_SERVICES?: LiaisonD1;
  DATAPARL_ACCOUNTS?: LiaisonD1;
  DATAPARL_ANALYTICS?: LiaisonD1;
};

type Releve = { dernier: string | null; frais: 0 | 1 };

async function relever(d1: LiaisonD1 | undefined, sql: string): Promise<Releve | null> {
  if (!d1) return null;
  try {
    const r = await d1.prepare(sql).all<{ dernier: string | null; frais: number }>();
    const l = (r.results ?? [])[0];
    if (!l) return null;
    return { dernier: l.dernier ?? null, frais: l.frais === 1 ? 1 : 0 };
  } catch (e) {
    // Jamais invisible : la base concernée apparaît « requete impossible »
    // dans le verdict quotidien.
    console.error("etat-d1 : requête impossible", String(e).slice(0, 200));
    return null;
  }
}

export async function GET(req: Request) {
  const jetons = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const verdict = await verifierJetonsOidc(jetons, DEPOT, WORKFLOWS_AUTORISES);
  if (!verdict.ok) {
    console.error("etat-d1 : OIDC refusé (" + verdict.raison + ")");
    return NextResponse.json({ error: "non autorisé" }, { status: 401 });
  }
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: Liaisons };
  const [data, services, accounts, analytics] = await Promise.all([
    relever(
      env.DATAPARL_DATA,
      "select max(date) as dernier, (julianday('now') - julianday((select max(date) from runs))) < 2.5 as frais from runs"
    ),
    relever(
      env.DATAPARL_SERVICES,
      "select max(le) as dernier, (julianday('now') - julianday((select max(le) from vues_anonymes))) < 1.5 as frais from vues_anonymes"
    ),
    relever(
      env.DATAPARL_ACCOUNTS,
      "select max(le) as dernier, (julianday('now') - julianday((select max(le) from journal_connexions))) < 2.5 as frais from journal_connexions"
    ),
    relever(
      env.DATAPARL_ANALYTICS,
      "select max(jour) as dernier, (julianday('now') - julianday((select max(jour) from audience_jour))) < 2.5 as frais from audience_jour"
    ),
  ]);
  return NextResponse.json({ data, services, accounts, analytics });
}
