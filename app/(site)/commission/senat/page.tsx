import type { Metadata } from "next";
import { PageAnnuaireChambre } from "../_annuaire";
import "../[organe]/commission.css";

export const revalidate = 86400;

export const metadata: Metadata = {
  title: "Commissions du Sénat : toutes les fiches",
  description:
    "Toutes les commissions du Sénat : composition en cours, présidence et mixité, avec une fiche détaillée par commission.",
  alternates: { canonical: "/commission/senat" },
};

export default function Page() {
  return <PageAnnuaireChambre chambre="senat" />;
}
