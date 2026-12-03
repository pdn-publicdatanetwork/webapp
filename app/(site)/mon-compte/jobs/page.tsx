import type { Metadata } from "next";
import CapsuleV6 from "@/app/_components/CapsuleV6";

export const metadata: Metadata = { title: "DataParl' Jobs", robots: { index: false, follow: false } };

// Rubrique Jobs du centre de compte my.dataparl.fr (v6) : les fonctions de
// DataParl' Jobs présentées dans la charte du compte ; chaque ligne mène au
// service correspondant sur jobs.dataparl.fr (l'onglet y est présélectionné
// grâce au paramètre ?onglet=, que le middleware jobs laisse passer).

export default function JobsDuCompte() {
  const lignes = [
    { titre: "Suivi des candidatures", resume: "Tes candidatures aux offres de collaborateur parlementaire", href: "https://jobs.dataparl.fr/mon-compte?onglet=candidatures" },
    { titre: "Mes alertes Jobs", resume: "Les nouvelles offres qui t'intéressent, par e-mail", href: "https://jobs.dataparl.fr/mon-compte?onglet=alertes" },
    { titre: "Mon profil et mon CV", resume: "Compétences et matching IA avec les offres", href: "https://jobs.dataparl.fr/mon-compte?onglet=profil" },
    { titre: "Parcourir les offres", resume: "Toutes les offres publiées sur DataParl' Jobs", href: "https://jobs.dataparl.fr/" },
    { titre: "Analyser mon CV avec le matching IA", resume: "Extraire tes compétences et trouver les offres qui correspondent", href: "https://jobs.dataparl.fr/matching" },
  ];
  return (
    <CapsuleV6>
      <h1>DataParl&apos; <mark>Jobs</mark></h1>
      <p className="muted">Tes candidatures, tes alertes et ton profil de collaborateur parlementaire. <a href="/">Retour au compte</a>.</p>
      <section>
        {lignes.map((l) => (
          <a key={l.titre} className="item" href={l.href}>
            <span>
              <strong>{l.titre}</strong>
              <small>{l.resume}</small>
            </span>
            <b aria-hidden="true">↗</b>
          </a>
        ))}
      </section>
    </CapsuleV6>
  );
}
