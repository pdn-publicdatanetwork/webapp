import { CHAMBRE_COURTE, slugOrgane } from "@/lib/collectifs";
import { editorialOrgane, libellesCommission } from "@/lib/commissions";
import { prenomNomUsuel } from "@/lib/format";
import {
  affectationsOrganes, dateDerniereSync, LIBELLE_TYPE, parlementairesDesElus, rangFonction,
  type AffectationOrgane, type ChambreOrgane, type ParlementaireOrgane,
} from "@/lib/organesData";
import AnnuaireInteractif from "./_AnnuaireInteractif";

// Annuaire transversal des commissions (/commission, /commission/an, /senat,
// /pe) : les données sont agrégées côté serveur (une ligne par organe suivi,
// composition en cours : effectif, groupes distincts, mixité des membres,
// présidence avec photo et groupe), l'interface interactive (onglets de
// chambre et de type, recherche, thématique, tri, vues cartes et liste,
// export CSV) vit côté client pour changer de chambre sans recharger.
// Les commissions du référentiel viennent dans l'ordre institutionnel, les
// autres organes suivis (commissions d'enquête et spéciales, délégations,
// offices, missions) en second, par effectif. Les organes clos (plus aucune
// affectation en cours) ne sont pas listés : leurs fiches restent
// accessibles par lien direct.

export const CHAMBRES_ANNUAIRE: readonly ChambreOrgane[] = ["assemblee", "senat", "europarl"];

export type PresidentCommission = {
  nom: string;
  groupe: string | null;
  groupe_libelle: string | null;
  photo: string | null;
  slug: string | null;
};

export type LigneCommission = {
  chambre: string;
  libelle: string;
  href: string;
  // Clé du type d'organe en base (« commission », « commission_enquete », …)
  // et son libellé d'affichage, précalculé pour le composant client.
  type: string;
  typeLibelle: string;
  // Sigle institutionnel du Parlement européen (AFET, BUDG…) : les codes
  // changent chaque session au Sénat et ne sont pas publics à l'Assemblée.
  code: string;
  // Vient du référentiel éditorial (lib/commissions) et y est permanente :
  // l'onglet « Permanentes ». La commission des affaires européennes du
  // Sénat y figure sans être permanente au sens de son règlement.
  permanent: boolean;
  // Thématique éditoriale du référentiel (filtre et carte) : null pour les
  // organes hors référentiel.
  theme: string | null;
  // Position dans l'ordre institutionnel (celui du référentiel ; les
  // autres organes suivent, par effectif décroissant).
  ordre: number;
  effectif: number;
  groupes: number;
  femmes: number;
  hommes: number;
  president: PresidentCommission | null;
};

type OrganeEnCours = { libelle: string; type: string; code: string; membres: Map<string, AffectationOrgane> };

export async function annuaireChambre(chambre: string): Promise<LigneCommission[]> {
  // Pas de repli silencieux : si les affectations ne se chargent pas, on
  // laisse l'erreur remonter et la page affiche « indisponible » (une liste
  // vide ressemblerait à « aucune commission suivie », faux).
  const affectations = await affectationsOrganes(chambre);
  // Composition en cours uniquement : une ligne par membre, la fonction la
  // plus qualifiée l'emporte (même règle que la fiche d'un organe).
  const organes = new Map<string, OrganeEnCours>();
  for (const a of affectations) {
    if (a.fin) continue;
    const cle = slugOrgane(a.libelle);
    let o = organes.get(cle);
    if (!o) { o = { libelle: a.libelle, type: a.type, code: a.code, membres: new Map() }; organes.set(cle, o); }
    const k = a.elu_id || a.personne_id;
    const v = o.membres.get(k);
    if (!v
      || rangFonction(a.fonction) < rangFonction(v.fonction)
      || (rangFonction(a.fonction) === rangFonction(v.fonction) && (a.debut || "") > (v.debut || ""))) {
      o.membres.set(k, a);
    }
  }
  if (!organes.size) return [];

  // Fiches des membres : civilités (mixité), groupes et photos (présidences).
  const ids = [...new Set([...organes.values()].flatMap((o) => [...o.membres.keys()]))];
  const fiches = await parlementairesDesElus(chambre, ids)
    .catch((): Map<string, ParlementaireOrgane> => new Map());

  const ligne = (o: OrganeEnCours, ordre: number): LigneCommission => {
    const membres = [...o.membres.values()];
    const pres = membres.find((m) => /président/i.test(m.fonction || "") && !/vice/i.test(m.fonction || ""));
    const fichePres = pres ? fiches.get(pres.elu_id) : undefined;
    const connus = membres.filter((m) => fiches.has(m.elu_id));
    const femmes = connus.filter((m) => /^mme/i.test(fiches.get(m.elu_id)!.civilite)).length;
    const groupes = new Set(connus.map((m) => fiches.get(m.elu_id)!.groupe).filter((g) => g && g !== "Aucun"));
    const ed = editorialOrgane(chambre, o.libelle);
    return {
      chambre,
      libelle: o.libelle,
      href: `/commission/${CHAMBRE_COURTE[chambre]}-${slugOrgane(o.libelle)}`,
      type: o.type,
      typeLibelle: LIBELLE_TYPE[o.type] ?? "Organe parlementaire",
      code: chambre === "europarl" ? o.code : "",
      permanent: Boolean(ed?.permanent),
      theme: ed?.theme ?? null,
      ordre,
      effectif: membres.length,
      groupes: groupes.size,
      femmes,
      hommes: connus.length - femmes,
      president: fichePres
        ? {
            nom: prenomNomUsuel(fichePres.prenom, fichePres.nom),
            groupe: fichePres.groupe || null,
            groupe_libelle: fichePres.groupe_libelle || fichePres.groupe || null,
            photo: fichePres.photo_url || null,
            slug: fichePres.slug || null,
          }
        : null,
    };
  };

  // Commissions du référentiel dans l'ordre officiel (une entrée du
  // référentiel sans composition en cours n'apparaît pas : la base ne la
  // suit pas), puis les autres organes suivis, par effectif décroissant.
  const out: LigneCommission[] = [];
  libellesCommission(chambre).forEach((libelle, i) => {
    const o = organes.get(slugOrgane(libelle));
    if (o) out.push(ligne(o, i));
  });
  [...organes.values()]
    .filter((o) => !editorialOrgane(chambre, o.libelle))
    .sort((a, b) => b.membres.size - a.membres.size || a.libelle.localeCompare(b.libelle, "fr"))
    .forEach((o, j) => out.push(ligne(o, 1000 + j)));
  return out;
}

// Toutes les commissions suivies des trois chambres, en une liste plate
// pour l'annuaire interactif.
export async function annuaireCommissions(): Promise<LigneCommission[]> {
  const parChambre = await Promise.all(CHAMBRES_ANNUAIRE.map((c) => annuaireChambre(c)));
  return parChambre.flat();
}

// Page complète de l'annuaire : données agrégées côté serveur, interface
// interactive côté client. L'onglet de chambre initial vient de la route
// (/commission, /commission/an, /senat, /pe) ; les autres filtres suivent
// l'adresse (?type=…&theme=…&q=…), partageables.
export async function PageAnnuaire({ chambre = "all" }: { chambre?: ChambreOrgane | "all" }) {
  const lignes = await annuaireCommissions().catch(() => null);
  const dateSynchro = await dateDerniereSync();
  return (
    <div className="page-annuaire-commissions">
      <AnnuaireInteractif lignes={lignes} chambreInitiale={chambre} dateSynchro={dateSynchro} />
    </div>
  );
}
