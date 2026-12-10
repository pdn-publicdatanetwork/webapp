import type { Metadata } from "next";
import LandingChambre from "../LandingChambre";

// Page dynamique (et non ISR) : sur Cloudflare Workers, l'entree du cache
// incremental R2 (PR #191) n'est jamais revalidee, une page ISR ne rend
// qu'une fois par deploiement puis sert indefiniment ce rendu (constat du
// 10/12/2026 : compteur « mouvements ce mois-ci » et derniers mouvements
// de la chambre figes au dernier deploiement). Comme la home, rendu a
// chaque requete ; fraicheur des donnees assuree par les TTL unstable_cache
// de dataQuery.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Parlement européen",
  description: "Tout DataParl' sur le Parlement européen : mouvements des collaborateurs, eurodéputés, groupes, tiers payants, renouvellement et mixité des équipes.",
  alternates: { canonical: "/pe" },
};

export default function Page() {
  return <LandingChambre chambre="europarl" />;
}
