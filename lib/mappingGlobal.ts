// Carte globale du mapping (phase « vue mondiale ») : construction pure du
// graphe « collaborateurs <-> élus » à l'échelle du référentiel entier, à
// partir des affectations documentées. Module pur (aucun « server-only »,
// aucun accès réseau, aucun alias « @/… ») : testé dans
// lib/mappingGlobal.test.ts, consommé par app/api/mapping/global.
//
// Règles éditoriales héritées du mapping individuel :
// - une arête collaborateur -> élu = une affectation documentée (une ligne
//   des listes officielles), jamais une proximité ;
// - une arête collaborateur <-> collaborateur n'existe que si les deux ont
//   travaillé SIMULTANÉMENT pour le même élu (successifs != simultanés,
//   la temporalité reste sans ambiguïté) ;
// - aucun libellé d'interprétation : la légende porte le cadrage.

import { nomAffiche } from "./format.ts";

// Ligne de la table « periodes » (colonnes utiles seulement).
export type AffectationGlobale = {
  collab_id: string;
  chambre: string;
  elu_id: string | null;
  elu_nom: string;
  debut: string;
  fin: string;
  en_cours: boolean;
};

// Ligne de la table « collaborateurs » (colonnes utiles seulement).
export type CollabGlobal = { collab_id: string; slug: string; prenom: string; nom: string };

// Ligne de la table « parlementaires » (pour le lien vers la fiche élu).
export type ParlementaireGlobal = { chambre: string; elu_id: string; slug: string | null };

export type NoeudCollab = { id: string; label: string; href?: string; degre: number };
export type NoeudEluGlobal = { id: string; label: string; href?: string; chambre: string; degre: number };

export type GrapheGlobal = {
  // id = collab_id (slug public en href), degre = nombre d'employeurs documentés.
  collabs: NoeudCollab[];
  // id = « chambre|elu_id », degre = nombre de collaborateurs documentés.
  elus: NoeudEluGlobal[];
  // Paires d'indices, à plat : [iCollab, iElu, iCollab, iElu, ...].
  aretesCE: number[];
  // Paires d'indices de collabs, à plat : [iA, iB, iA, iB, ...].
  // Une seule arête par paire, même si plusieurs employeurs en commun.
  aretesCC: number[];
  stats: { collabs: number; elus: number; liensCE: number; liensCC: number };
};

// Deux affectations se chevauchent-elles dans le temps ? Une affectation en
// cours n'a pas de fin ; « début » et « fin » sont des dates ISO comparables
// lexicographiquement. Le vide (fin inconnue non en cours) est traité comme
// une fin inconnue : seul le recoupement certain crée une arête.
function chevauche(a: AffectationGlobale, b: AffectationGlobale): boolean {
  const finA = a.en_cours || !a.fin ? "9999-12-31" : a.fin;
  const finB = b.en_cours || !b.fin ? "9999-12-31" : b.fin;
  return a.debut <= finB && b.debut <= finA;
}

export function grapheGlobal(
  affectations: AffectationGlobale[],
  collabs: CollabGlobal[],
  parlementaires: ParlementaireGlobal[],
): GrapheGlobal {
  // Index des collaborateurs : id -> position dans collabs.
  const posCollab = new Map<string, number>();
  const nomsCollab = new Map<string, NoeudCollab>();
  for (const c of collabs) {
    if (posCollab.has(c.collab_id)) continue;
    posCollab.set(c.collab_id, posCollab.size);
    nomsCollab.set(c.collab_id, {
      id: c.collab_id,
      label: nomAffiche(`${c.prenom} ${c.nom}`.trim()) || c.slug,
      href: c.slug ? `/collab/${encodeURIComponent(c.slug)}` : undefined,
      degre: 0,
    });
  }

  // Slug public par employeur (chambre + elu_id) pour le lien vers la fiche.
  const slugParEmployeur = new Map<string, string | null>();
  for (const p of parlementaires) slugParEmployeur.set(`${p.chambre}|${p.elu_id}`, p.slug);

  // Une arête collaborateur -> employeur par affectation documentée,
  // dédupliquée par paire (périodes multiples : une seule arête, le détail
  // des périodes reste sur les fiches).
  const posElu = new Map<string, number>();
  const elus: NoeudEluGlobal[] = [];
  const aretesCE: number[] = [];
  const vuesCE = new Set<string>();
  // Affectations groupées par employeur, pour repérer les collègues
  // simultanés.
  const parEmployeur = new Map<string, { collab_id: string; periode: AffectationGlobale }[]>();
  // Collaborateurs absents du référentiel (lignes orphelines) : sous garde.
  const orphelins = new Map<string, AffectationGlobale[]>();

  for (const a of affectations) {
    if (!posCollab.has(a.collab_id)) {
      if (!orphelins.has(a.collab_id)) orphelins.set(a.collab_id, []);
      orphelins.get(a.collab_id)!.push(a);
      continue;
    }
    const cleEmployeur = `${a.chambre}|${a.elu_id ?? a.elu_nom}`;
    if (!a.elu_id) continue; // groupement sans élu identifié : pas de nœud.
    if (!posElu.has(cleEmployeur)) {
      posElu.set(cleEmployeur, elus.length);
      elus.push({
        id: cleEmployeur,
        label: nomAffiche(a.elu_nom),
        href: slugParEmployeur.get(cleEmployeur)
          ? `/parlementaires/${encodeURIComponent(slugParEmployeur.get(cleEmployeur)!)}`
          : undefined,
        chambre: a.chambre,
        degre: 0,
      });
    }
    const iE = posElu.get(cleEmployeur)!;
    const cleArete = `${a.collab_id}|${cleEmployeur}`;
    if (!vuesCE.has(cleArete)) {
      vuesCE.add(cleArete);
      aretesCE.push(posCollab.get(a.collab_id)!, iE);
      nomsCollab.get(a.collab_id)!.degre += 1;
      elus[iE].degre += 1;
    }
    const g = parEmployeur.get(cleEmployeur) ?? [];
    g.push({ collab_id: a.collab_id, periode: a });
    parEmployeur.set(cleEmployeur, g);
  }

  // Collègues simultanés : deux collaborateurs du même élu dont les périodes
  // se chevauchent. Une arête par paire, même avec plusieurs employeurs en
  // commun. Les affectations successives ne créent jamais d'arête.
  const vuesCC = new Set<string>();
  const aretesCC: number[] = [];
  for (const equipe of parEmployeur.values()) {
    for (let i = 0; i < equipe.length; i++) {
      for (let j = i + 1; j < equipe.length; j++) {
        if (!chevauche(equipe[i].periode, equipe[j].periode)) continue;
        const a = posCollab.get(equipe[i].collab_id)!;
        const b = posCollab.get(equipe[j].collab_id)!;
        const cle = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (vuesCC.has(cle)) continue;
        vuesCC.add(cle);
        aretesCC.push(a, b);
      }
    }
  }

  return {
    collabs: [...nomsCollab.values()],
    elus,
    aretesCE,
    aretesCC,
    stats: {
      collabs: nomsCollab.size,
      elus: elus.length,
      liensCE: aretesCE.length / 2,
      liensCC: aretesCC.length / 2,
    },
  };
}
