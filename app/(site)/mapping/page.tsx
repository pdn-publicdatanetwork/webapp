import type { Metadata } from "next";
import CarteGlobale from "./CarteGlobale";
import MappingRecherche from "./MappingRecherche";

// Page /mapping : vue réseau d'une personne (mapping individuel), élus comme
// collaborateurs. Les réseaux complets sont réservés aux comptes : la page
// n'est pas indexée (arbitrage mapping du 30/11/2026).
export const metadata: Metadata = {
  title: "Mapping",
  description: "Qui travaille avec qui, pour qui, depuis quand : les relations professionnelles documentées entre élus et collaborateurs parlementaires.",
  robots: { index: false, follow: false },
};

export default function PageMapping() {
  return (
    <>
      <p className="meta" style={{ marginBottom: 0 }}>Exploration des relations parlementaires</p>
      <h1>Mapping</h1>
      <p className="lead">
        Qui travaille avec qui, pour qui, depuis quand. Les réseaux complets sont réservés aux comptes DataParl&apos;
        gratuits : chaque trait est une affectation documentée, d&apos;après les listes officielles.
      </p>
      <MappingRecherche />
      <CarteGlobale />
      <p className="meta" style={{ marginTop: 24 }}>
        Une relation professionnelle n&apos;est jamais une proximité politique ou personnelle. Les homonymies ne sont pas
        distinguées. Pour rectifier une information : <a href="/contact?suite=rgpd">formulaire de contact</a>.
      </p>
    </>
  );
}
