import type { Metadata } from "next";
import "./alertes.css";
import ReglageAlertes from "./ReglageAlertes";

export const metadata: Metadata = {
  title: "Alertes par email",
  description: "Configurez vos alertes par e-mail : choisissez vos récapitulatifs (Daily ou Weekly), vos chambres et votre sélection personnalisée de parlementaires, groupes, partis et commissions. Désinscription en un clic.",
  alternates: { canonical: "/alertes" },
};

// Page /alertes, design v6 de la maquette dataparl-alertes-v6 : titre, accès
// direct à la configuration (formulaire à gauche, récapitulatif à droite),
// puis les réseaux sociaux en bas. Sans les paragraphes introductifs,
// l'aperçu d'email et le compteur d'abonnés des versions précédentes.
export default function Alertes() {
  return (
    <>
      <h1><span className="surligne">Alertes</span> par e-mail</h1>
      <section aria-labelledby="alertes-config-titre">
        <h2 id="alertes-config-titre">Configurer mes alertes</h2>
        <ReglageAlertes />
      </section>
      <section className="alertes-bas" aria-labelledby="alertes-reseaux-titre">
        <h2 id="alertes-reseaux-titre">Lire le Daily sur les réseaux sociaux</h2>
        <p className="meta">Retrouvez également les publications de DataParl&apos; sur vos réseaux.</p>
        <nav className="alertes-reseaux" aria-label="Le Daily sur les réseaux sociaux">
          <a href="https://x.com/DataParl_fr" target="_blank" rel="noopener noreferrer" aria-label="X (Twitter)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.41l-5.8-7.58-6.64 7.58H.47l8.6-9.83L0 1.15h7.59l5.24 6.93 6.07-6.93zm-1.29 19.5h2.04L6.49 3.24H4.3l13.31 17.41z"/></svg>
          </a>
          <a href="https://bsky.app/profile/dataparl.bsky.social" target="_blank" rel="noopener noreferrer" aria-label="Bluesky">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 10.85c-1.63-3.13-6.15-8.73-10.3-5.9C-1.9 7.4.63 12.6 3.4 14.7c.3 1.7 1.6 3.25 3.7 4.35-1.1.4-2.2.6-3.2.6-2.1 0-4.9-1-4.9-1s2.7 3.8 6.6 3.8c3.4 0 6.2-2.4 6.4-2.6.2.2 3 2.6 6.4 2.6 3.9 0 6.6-3.8 6.6-3.8s-2.8 1-4.9 1c-1 0-2.1-.2-3.2-.6 2.1-1.1 3.4-2.65 3.7-4.35 3.2-2.1 5.3-7.3 1.7-9.75-4.15-2.83-8.67 2.77-10.3 5.9z"/></svg>
          </a>
          <a href="https://t.me/s/dataparl_daily" target="_blank" rel="noopener noreferrer" aria-label="Telegram">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M23.9 3.6c-.3-2.2-2.6-2.5-3.9-2.1C16.7 2.7 5.6 6.9 2 8.3c-1.2.5-2.1 1.5-2 2.9.1 1.2 1 2 2.1 2.3l4.4 1.4c.4 1.2 1.6 5 1.9 5.9.1.4.4 1 .9 1.1.5.2 1.1 0 1.5-.4l2.6-2.5 4.5 3.3c1.3.9 3.2.2 3.5-1.4l2.5-17.3z"/></svg>
          </a>
        </nav>
      </section>
    </>
  );
}
