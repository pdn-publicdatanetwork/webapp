import type { Metadata } from "next";
import ListeMouvements from "@/app/_components/ListeMouvements";
import { notFound } from "next/navigation";
import { derniersMouvements, type Mouvement } from "@/lib/data";
import Onglets from "../Onglets";
import Recherche from "../Recherche";

// Page dynamique (et non ISR) : sur Cloudflare Workers, l'entree du cache
// incremental R2 (PR #191) n'est jamais revalidee, une page ISR ne rend
// qu'une fois par deploiement puis sert indefiniment ce rendu (constat du
// 10/12/2026 : « les 15 derniers mouvements » figes au dernier
// deploiement). Comme la home, rendu a chaque requete ; fraicheur des
// donnees assuree par le TTL unstable_cache de dataQuery.
export const dynamic = "force-dynamic";

const PAGES = {
  parlement: { titre: "Les trois chambres", chambre: undefined },
  assemblee: { titre: "Assemblée nationale", chambre: "assemblee" },
  senat: { titre: "Sénat", chambre: "senat" },
  europarl: { titre: "Parlement européen", chambre: "europarl" },
} as const;

type Slug = keyof typeof PAGES;

export async function generateMetadata({ params }: { params: Promise<{ chambre: string }> }): Promise<Metadata> {
  const { chambre } = await params;
  const page = PAGES[chambre as Slug];
  return { title: page ? `Mouvements : ${page.titre}` : "Mouvements", alternates: { canonical: `/mouvements/${chambre}` } };
}

export default async function MouvementsChambre({ params }: { params: Promise<{ chambre: string }> }) {
  const { chambre } = await params;
  const page = PAGES[chambre as Slug];
  if (!page) notFound();
  // Aperçu libre : les 15 derniers mouvements, sans compte. La recherche
  // complète (filtres, historique depuis 2015) reste réservée aux comptes.
  const apercu: Mouvement[] = await derniersMouvements(15, page.chambre).catch(() => []);
  return (
    <>
      <h1>Mouvements : <span className="surligne">{page.titre}</span></h1>
      <Onglets actif={chambre} />
      {apercu.length > 0 && (
        <>
          <div className="apercu-libre">
            <h2 style={{ margin: "0 0 8px" }}>Les 15 derniers mouvements</h2>
          </div>
          <ListeMouvements mouvements={apercu} />
        </>
      )}
      <Recherche chambre={page.chambre} />
    </>
  );
}
