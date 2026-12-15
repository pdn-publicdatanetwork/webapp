import Link from "next/link";
import { CHAMBRE_LONG } from "@/app/_components/ListeElus";
import { CHAMBRE_COURTE, slugOrgane } from "@/lib/collectifs";
import { editorialOrgane, libellesCommission } from "@/lib/commissions";
import { prenomNomUsuel } from "@/lib/format";
import { tauxMixite } from "@/lib/mixite";
import {
  affectationsOrganes, parlementairesDesElus, rangFonction,
  type AffectationOrgane, type ChambreOrgane, type ParlementaireOrgane,
} from "@/lib/organesData";

// Annuaire des commissions (/commission, /commission/an, /senat, /pe) :
// données partagées et rendu des sections. Chaque ligne résume une fiche :
// effectif de la composition en cours, présidence, taux de mixité. Les
// commissions permanentes viennent dans l'ordre du référentiel éditorial
// (lib/commissions), les autres organes suivis (commissions d'enquête,
// spéciales, délégations, offices, missions) en second, par effectif.
// Les organes clos (plus aucune affectation en cours) ne sont pas listés :
// leurs fiches restent accessibles par lien direct.

export type LigneCommission = {
  libelle: string;
  href: string;
  effectif: number;
  president: string | null;
  mixite: string | null;
};

export type AnnuaireChambre = { permanentes: LigneCommission[]; autres: LigneCommission[] };

type OrganeEnCours = { libelle: string; type: string; membres: Map<string, AffectationOrgane> };

export async function annuaireChambre(chambre: string): Promise<AnnuaireChambre> {
  // Pas de repli silencieux : si les affectations ne se chargent pas, on
  // laisse l'erreur remonter et la page affiche « indisponible » (un tableau
  // vide ressemblerait à « aucune commission suivie », faux).
  const affectations = await affectationsOrganes(chambre);
  // Composition en cours uniquement : une ligne par membre, la fonction la
  // plus qualifiée l'emporte (même règle que la fiche d'un organe).
  const organes = new Map<string, OrganeEnCours>();
  for (const a of affectations) {
    if (a.fin) continue;
    const cle = slugOrgane(a.libelle);
    let o = organes.get(cle);
    if (!o) { o = { libelle: a.libelle, type: a.type, membres: new Map() }; organes.set(cle, o); }
    const k = a.elu_id || a.personne_id;
    const v = o.membres.get(k);
    if (!v
      || rangFonction(a.fonction) < rangFonction(v.fonction)
      || (rangFonction(a.fonction) === rangFonction(v.fonction) && (a.debut || "") > (v.debut || ""))) {
      o.membres.set(k, a);
    }
  }
  if (!organes.size) return { permanentes: [], autres: [] };

  // Fiches des membres (civilités pour la mixité, identités des présidences).
  const ids = [...new Set([...organes.values()].flatMap((o) => [...o.membres.keys()]))];
  const fiches = await parlementairesDesElus(chambre, ids)
    .catch((): Map<string, ParlementaireOrgane> => new Map());

  const ligne = (o: OrganeEnCours): LigneCommission => {
    const membres = [...o.membres.values()];
    const pres = membres.find((m) => /président/i.test(m.fonction || "") && !/vice/i.test(m.fonction || ""));
    const fichePres = pres ? fiches.get(pres.elu_id) : undefined;
    const connus = membres.filter((m) => fiches.has(m.elu_id));
    const femmes = connus.filter((m) => /^mme/i.test(fiches.get(m.elu_id)!.civilite)).length;
    const t = connus.length ? tauxMixite({ femmes, hommes: connus.length - femmes }) : null;
    return {
      libelle: o.libelle,
      href: `/commission/${CHAMBRE_COURTE[chambre]}-${slugOrgane(o.libelle)}`,
      effectif: membres.length,
      president: fichePres ? prenomNomUsuel(fichePres.prenom, fichePres.nom) : null,
      mixite: t !== null ? `${Math.round(t * 100)} %` : null,
    };
  };

  // Commissions du référentiel dans l'ordre officiel (une entrée du référentiel
  // sans composition en cours n'apparaît pas : la base ne la suit pas).
  const permanentes: LigneCommission[] = [];
  for (const libelle of libellesCommission(chambre)) {
    const o = organes.get(slugOrgane(libelle));
    if (o && editorialOrgane(chambre, libelle)) permanentes.push(ligne(o));
  }
  // Autres organes suivis, hors référentiel, par effectif décroissant.
  const autres = [...organes.values()]
    .filter((o) => !editorialOrgane(chambre, o.libelle))
    .map(ligne)
    .sort((a, b) => b.effectif - a.effectif || a.libelle.localeCompare(b.libelle, "fr"));
  return { permanentes, autres };
}

// Une section de l'annuaire : tableau des commissions permanentes puis, le cas
// échéant, liste compacte des autres organes suivis.
export function SectionAnnuaire({
  chambre, data, avecTitre = true, autres = false,
}: { chambre: string; data: AnnuaireChambre | null; avecTitre?: boolean; autres?: boolean }) {
  const n = data?.permanentes.length ?? 0;
  return (
    <section className="section-annuaire">
      {avecTitre && (
        <h2>
          {CHAMBRE_LONG[chambre]}
          {n > 0 && <span className="meta compteur-section"> {n} commission{n > 1 ? "s" : ""}</span>}
        </h2>
      )}
      {!data ? (
        <p className="erreur">Les compositions sont momentanément indisponibles. Réessaie dans quelques minutes.</p>
      ) : n ? (
        <div className="table-defilante">
          <table className="stats stats-zebres">
            <thead>
              <tr><th>Commission</th><th>Présidence</th><th className="num">Membres</th><th className="num">Mixité</th></tr>
            </thead>
            <tbody>
              {data.permanentes.map((l) => (
                <tr key={l.href}>
                  <td><Link href={l.href}>{l.libelle}</Link></td>
                  <td>{l.president ?? <span className="meta">–</span>}</td>
                  <td className="num">{l.effectif}</td>
                  <td className="num">{l.mixite ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="meta">Aucune composition de commission suivie pour cette chambre.</p>
      )}
      {autres && data && data.autres.length > 0 && (
        <>
          <h3>Autres organes suivis</h3>
          <p className="meta">
            Commissions d&apos;enquête et spéciales, délégations, offices et missions avec une composition en cours.
          </p>
          <ul className="annuaire-autres">
            {data.autres.map((l) => (
              <li key={l.href}>
                <Link href={l.href}>{l.libelle}</Link>
                <span className="meta"> {l.effectif} membre{l.effectif > 1 ? "s" : ""}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

// Page d'une chambre (/commission/an, /senat, /pe) : titre propre, section
// complète avec les autres organes, liens de navigation.
export async function PageAnnuaireChambre({ chambre }: { chambre: ChambreOrgane }) {
  const data = await annuaireChambre(chambre).catch(() => null);
  const aLa = chambre === "assemblee" ? "de l'Assemblée nationale" : chambre === "senat" ? "du Sénat" : "du Parlement européen";
  return (
    <div className="page-annuaire-commissions">
      <h1>Commissions {aLa}</h1>
      <p className="lead">
        Les commissions {aLa} : leur composition en cours, leur présidence et leur mixité.
        Chaque fiche détaille les membres, le bureau, l&apos;historique et les collaborateurs.
      </p>
      <p className="meta">
        <Link href="/commission">Toutes les commissions</Link>, toutes chambres confondues.
      </p>
      <SectionAnnuaire chambre={chambre} data={data} avecTitre={false} autres />
      <p className="meta">Composition en cours à la dernière synchronisation des données. Les organes clos ne sont pas listés : leurs fiches restent accessibles par lien direct.</p>
    </div>
  );
}
