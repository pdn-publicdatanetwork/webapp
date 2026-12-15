import type { Metadata } from "next";
import { PageAnnuaire } from "./_annuaire";
import "./[organe]/commission.css";

// Rendu à la demande (pas de pré-rendu au build) : l'annuaire agrège la base
// D1, disponible dans le worker mais pas pendant le build GitHub Actions :
// un rendu au build produirait une page vide figée par le cache. Les données
// restent cachées une heure par unstable_cache (lib/data).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Commissions parlementaires : Assemblée nationale, Sénat, Parlement européen",
  description:
    "L'annuaire des commissions des trois chambres : composition en cours, présidence, mixité et thématique, avec une fiche détaillée par commission et un export CSV.",
  alternates: { canonical: "/commission" },
};

// /commission : l'annuaire transversal. Les onglets de chambre (sans
// rechargement), le filtre par type, la thématique, la recherche, le tri et
// l'export CSV vivent côté client ; les pages par chambre (/commission/an,
// /senat, /pe) ouvrent le même annuaire avec la chambre présélectionnée.
export default function Page() {
  return <PageAnnuaire />;
}
