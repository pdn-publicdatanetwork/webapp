import type { Metadata } from "next";
import Link from "next/link";
import { annuaireChambre, SectionAnnuaire } from "./_annuaire";
import "./[organe]/commission.css";

// Rendu à la demande (pas de pré-rendu au build) : les pages d'annuaire
// agrègent la base D1, disponible dans le worker mais pas pendant le build
// GitHub Actions : un rendu au build produirait une page vide figée par le
// cache. Les données restent cachées une heure par unstable_cache (lib/data).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Commissions parlementaires : Assemblée nationale, Sénat, Parlement européen",
  description:
    "Toutes les commissions parlementaires de l'Assemblée nationale, du Sénat et du Parlement européen : composition en cours, présidence et mixité, avec une fiche détaillée par commission.",
  alternates: { canonical: "/commission" },
};

// /commission : l'annuaire des commissions des trois chambres. Les
// commissions permanentes dans l'ordre institutionnel, chaque ligne menant à
// la fiche (membres, bureau, historique, collaborateurs). Les autres organes
// suivis (commissions d'enquête, spéciales, délégations, offices, missions)
// sont listés sur les pages par chambre : /commission/an, /senat, /pe.
const CHAMBRES = ["assemblee", "senat", "europarl"] as const;

export default async function IndexCommissions() {
  const parChambre = await Promise.all(CHAMBRES.map((c) => annuaireChambre(c).catch(() => null)));
  return (
    <div className="page-annuaire-commissions">
      <h1>Commissions parlementaires</h1>
      <p className="lead">
        Une fiche par commission des trois chambres : sa composition, son bureau, sa mixité et
        les collaborateurs de ses membres. Les chiffres datent de la dernière synchronisation des données.
      </p>
      <p className="meta">
        Par chambre : <Link href="/commission/an">Assemblée nationale</Link>,
        <Link href="/commission/senat"> Sénat</Link>,
        <Link href="/commission/pe"> Parlement européen</Link>
        {" "}(avec les commissions d&apos;enquête et les autres organes suivis).
      </p>
      {CHAMBRES.map((c, i) => (
        <SectionAnnuaire key={c} chambre={c} data={parChambre[i]} />
      ))}
    </div>
  );
}
