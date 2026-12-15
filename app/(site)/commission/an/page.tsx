import type { Metadata } from "next";
import { PageAnnuaire } from "../_annuaire";
import "../[organe]/commission.css";

// Rendu à la demande (pas de pré-rendu au build) : l'annuaire agrège la base
// D1, disponible dans le worker mais pas pendant le build GitHub Actions :
// un rendu au build produirait une page vide figée par le cache. Les données
// restent cachées une heure par unstable_cache (lib/data).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Commissions de l'Assemblée nationale : toutes les fiches",
  description:
    "Toutes les commissions de l'Assemblée nationale : composition en cours, présidence et mixité, avec une fiche détaillée par commission. Recherche, filtres et export CSV.",
  alternates: { canonical: "/commission/an" },
};

// /commission/an : l'annuaire transversal ouvert sur cette chambre
// (l'onglet de chambre est présélectionné, les autres restent accessibles).
export default function Page() {
  return <PageAnnuaire chambre="assemblee" />;
}
