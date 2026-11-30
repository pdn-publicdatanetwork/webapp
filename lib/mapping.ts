// Réseau local d'une personne (« mapping individuel ») : construction pure
// des nœuds et arêtes du graphe biparti « personne centrale <-> employeurs »,
// toutes chambres confondues, affectations actuelles ET historiques.
// Une arête = une affectation documentée du parcours sourcé (une ligne des
// listes officielles), jamais une proximité : règle éditoriale absolue,
// une relation professionnelle n'est pas une proximité politique.
// Module pur (aucun « server-only », aucun accès réseau, aucun alias "@/…")
// : testé dans lib/mapping.test.ts, consommé côté client (ReseauCollab,
// page /mapping).

import { nomAffiche } from "./format.ts";

// Compatible structurellement avec NoeudReseau (app/_components/GrapheReseau).
// Le type n'est pas importé pour que ce module tourne dans node --test sans
// résoudre l'alias "@/app/…" hors Next.
export type NoeudMapping = {
  id: string;
  label: string;
  type: "structure" | "elu";
  groupe?: string;
  poids?: number;
  href?: string;
};

export type AreteMapping = { source: string; target: string; label: string };

// Format d'entrée : les périodes renvoyées par parcoursCollab (lib/parcours.ts,
// PeriodeEnrichie), champs optionnels tolérés.
export type PeriodeMapping = {
  chambre: string;
  debut: string;
  fin: string;
  en_cours: boolean;
  fonction?: string | null;
  groupe?: string | null;
  elu_nom?: string | null;
  elu?: { nom: string; slug: string | null } | null;
};

// Libellé d'une arête (affiché au survol) : fonction et période, sans jamais
// deviner ce que les sources ne disent pas.
export function libelleAffectation(p: PeriodeMapping): string {
  const periode = p.en_cours
    ? `depuis ${p.debut ? p.debut.slice(0, 4) : "une date inconnue"}`
    : `${p.debut ? p.debut.slice(0, 4) : "?"} à ${p.fin ? p.fin.slice(0, 4) : "?"}`;
  return p.fonction ? `${p.fonction}, ${periode}` : periode;
}

// Graphe d'une personne : un nœud central (la personne), un nœud par employeur
// connu (toutes chambres), une arête par affectation documentée. Les périodes
// en plusieurs exemplaires (imports successifs, cf. fiche collab) ne créent ni
// nœud ni arête dupliqués : la clé déduplique l'employeur, l'arête porte la
// fonction et la période exactes.
export function reseauPersonne(
  centre: { id: string; label: string },
  periodes: PeriodeMapping[],
): { noeuds: NoeudMapping[]; aretes: AreteMapping[] } {
  const employeurs = new Map<string, NoeudMapping>();
  const aretes: AreteMapping[] = [];
  const vues = new Set<string>();
  for (const p of periodes) {
    const nomEmployeur = p.elu?.nom
      || (p.elu_nom ? nomAffiche(p.elu_nom) : "groupe politique (groupement)");
    const cle = `${p.chambre}|${p.elu?.slug ?? p.elu_nom ?? "groupement"}`;
    if (!employeurs.has(cle)) {
      employeurs.set(cle, {
          id: cle,
          label: nomEmployeur,
          type: "elu",
          groupe: p.groupe || undefined,
          href: p.elu?.slug
            ? `/parlementaires/${encodeURIComponent(p.elu.slug)}`
            : undefined,
      });
    }
    const cleArete = `${cle}|${p.debut}|${p.fin}|${p.en_cours ? 1 : 0}`;
    if (!vues.has(cleArete)) {
      vues.add(cleArete);
      aretes.push({ source: centre.id, target: cle, label: libelleAffectation(p) });
    }
  }
  return {
    noeuds: [
      { id: centre.id, label: centre.label, type: "structure", poids: aretes.length },
      ...employeurs.values(),
    ],
    aretes,
  };
}

// Format d'entrée de la vue élu : les lignes renvoyées par parcoursElu
// (lib/parcours.ts, LigneEquipe).
export type LigneEquipeMapping = {
  chambre: string;
  debut: string;
  fin: string;
  en_cours: boolean;
  fonction?: string | null;
  collab: { nom: string; slug: string | null };
};

// Graphe d'une équipe : le centre est l'élu, les voisins ses collaborateurs
// (toutes chambres, toutes périodes). Mêmes règles que reseauPersonne : un
// nœud par personne, une arête par affectation documentée, aucune proximité.
// Le « groupe » du nœud est la chambre : la page /mapping colore les
// collaborateurs par chambre (COULEUR_CHAMBRE), pas par étiquette politique.
export function reseauEquipe(
  centre: { id: string; label: string },
  lignes: LigneEquipeMapping[],
): { noeuds: NoeudMapping[]; aretes: AreteMapping[] } {
  const collabs = new Map<string, NoeudMapping>();
  const aretes: AreteMapping[] = [];
  const vues = new Set<string>();
  for (const l of lignes) {
    const cle = l.collab.slug || l.collab.nom;
    if (!collabs.has(cle)) {
      collabs.set(cle, {
          id: cle,
          label: l.collab.nom,
          type: "elu",
          groupe: l.chambre,
          href: l.collab.slug ? `/collab/${encodeURIComponent(l.collab.slug)}` : undefined,
      });
    }
    const cleArete = `${cle}|${l.debut}|${l.fin}|${l.en_cours ? 1 : 0}`;
    if (!vues.has(cleArete)) {
      vues.add(cleArete);
      aretes.push({
          source: centre.id,
          target: cle,
          label: libelleAffectation({ ...l, elu: null }),
      });
    }
  }
  return {
    noeuds: [
      { id: centre.id, label: centre.label, type: "structure", poids: aretes.length },
      ...collabs.values(),
    ],
    aretes,
  };
}
