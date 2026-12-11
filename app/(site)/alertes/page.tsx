import type { Metadata } from "next";
import "./alertes.css";
import ReglageAlertes from "./ReglageAlertes";
import ReseauxSociaux from "@/app/_components/ReseauxSociaux";

export const metadata: Metadata = {
  title: "Alertes par email",
  description: "Configurez vos alertes par e-mail : choisissez vos récapitulatifs (Daily ou Weekly), vos chambres et votre sélection personnalisée de parlementaires, groupes, partis et commissions. Désinscription en un clic.",
  alternates: { canonical: "/alertes" },
};

// Page /alertes, maquette dataparl-alertes-v6, recette du 12/12/2026 :
// titre, configuration directement dessous (le sous-titre « Configurer mes
// alertes », redondant, a été retiré), réseaux sociaux en bas via le
// composant commun. Les paragraphes introductifs, l'aperçu d'email, le
// compteur d'abonnés et les données de démonstration des versions
// précédentes ne reviennent pas.
export default function Alertes() {
  return (
    <>
      <h1><span className="surligne">Alertes</span> par e-mail</h1>
      <ReglageAlertes />
      <section className="alertes-bas" aria-labelledby="alertes-reseaux-titre">
        <h2 id="alertes-reseaux-titre">Lire le Daily sur les réseaux sociaux</h2>
        <ReseauxSociaux />
      </section>
    </>
  );
}
