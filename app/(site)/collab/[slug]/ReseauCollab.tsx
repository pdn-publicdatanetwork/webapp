"use client";
import GrapheReseau from "@/app/_components/GrapheReseau";
import { COULEUR_PARTI } from "@/lib/couleurs";
import { reseauPersonne, type PeriodeMapping } from "@/lib/mapping";

// Réseau local du collaborateur (« mapping individuel ») : toutes chambres et
// toutes périodes confondues, d'après les affectations du parcours sourcé.
// Réservé aux comptes : rendu par ParcoursCollab, derrière la même barrière
// que le parcours complet. Une arête = une affectation documentée (fonction et
// période au survol), jamais une proximité : règle éditoriale absolue.
export default function ReseauCollab({ nom, periodes }: { nom: string; periodes: PeriodeMapping[] }) {
  const reseau = reseauPersonne({ id: "centre", label: nom }, periodes);
  const employeurs = reseau.noeuds.filter((x) => x.type === "elu").length;
  // Un seul employeur connu : le graphe n'apporte rien, la liste du parcours
  // suffit. Pas d'espace réservé (même logique que la section PE actuelle).
  if (employeurs < 2) return null;
  return (
    <section>
      <h3>Le réseau des employeurs</h3>
      <p className="meta" style={{ marginTop: 0 }}>
        {employeurs} employeurs connus, toutes chambres et toutes périodes confondues, d&apos;après les listes
        officielles. Chaque trait est une affectation documentée (fonction et période au survol) : une relation
        professionnelle n&apos;est jamais une proximité politique.
      </p>
      <GrapheReseau
        noeuds={reseau.noeuds}
        aretes={reseau.aretes}
        nomsElus
        couleursGroupe={COULEUR_PARTI}
        libelleStructures={nom}
      />
    </section>
  );
}
