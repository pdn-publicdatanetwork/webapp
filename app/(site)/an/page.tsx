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
  title: "Assemblée nationale",
  description: "Tout DataParl' sur l'Assemblée nationale : mouvements des collaborateurs, députés, groupes, renouvellement et mixité des équipes.",
  alternates: { canonical: "/an" },
};

export default function Page() {
  return <LandingChambre chambre="assemblee" />;
}
