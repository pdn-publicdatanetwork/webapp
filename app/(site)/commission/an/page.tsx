import type { Metadata } from "next";
import { PageAnnuaireChambre } from "../_annuaire";
import "../[organe]/commission.css";

export const revalidate = 86400;

export const metadata: Metadata = {
  title: "Commissions de l'Assemblée nationale : toutes les fiches",
  description:
    "Toutes les commissions de l'Assemblée nationale : composition en cours, présidence et mixité, avec une fiche détaillée par commission.",
  alternates: { canonical: "/commission/an" },
};

export default function Page() {
  return <PageAnnuaireChambre chambre="assemblee" />;
}
