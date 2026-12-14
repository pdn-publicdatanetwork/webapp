import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import ListeMouvements from "@/app/_components/ListeMouvements";
import Partage from "@/app/_components/Partage";
import Photo from "@/app/_components/Photo";
import PubGoogle from "@/app/_components/PubGoogle";
import CrayonEdition from "@/app/_components/CrayonEdition";
import { eluDepuisFiche, eluDepuisId, equipe, lienOfficiel, mouvementsElu, statsElu } from "@/lib/elus";
import { contactsElu, permanencesElu } from "@/lib/coordonnees";
import OngletsFiche from "@/app/_components/OngletsFiche";
import CoordonneeProtegee from "@/app/_components/CoordonneeProtegee";
import BadgeSource from "@/app/_components/BadgeSource";
import { NOTES_COLLAB, SourcesNoteCollab } from "@/lib/notesCollab";
import { FONCTIONS_SOCIETES } from "@/lib/exclusions";
import { CODE_CHAMBRE, CREDIT, photoAbsolue, urlLicence } from "@/lib/media";
import { CHAMBRE_LONG, nomAffiche, prenomNom } from "@/lib/format";
import { chevauche, fusionner, groupesDuMandat, libellePeriode, moisAnnee, siglesSuccessifs } from "@/lib/periodes";
import { collaborateurDeLaPersonne, fonctionsGouvernement, parlementaireDepuisId, periodesElu, personne, type Appartenance, type Mandat, type Ministre, type Parlementaire } from "@/lib/referentiel";
import { partFemmes, pct, tauxTurnover } from "@/lib/stats";
import { hrefGroupe, hrefDepartement, hrefParti, sansGroupe } from "@/lib/collectifs";
import { slugDepartement } from "@/lib/senatoriales";
import { editionsManuelles } from "@/lib/editionsManuelles";
import { MENTION_ANONYMISE } from "@/lib/publicationCollab";

import "./fiche-elu.css";

export const revalidate = 86400;

type Props = { params: Promise<{ id: string }> };

// Ordinaux typographiques : « 1re », « 3e » -> « 1ʳᵉ », « 3ᵉ » (charte éditoriale,
// exposant unicode plutôt que <sup> : le texte reste copiable et sélectionnable).
const ordinaux = (s: string) => s.replace(/\b1re\b/g, "1ʳᵉ").replace(/(\d+)e\b/g, "$1ᵉ");

// Dates complètes du référentiel en toutes lettres (1961-03-16 -> « 16 mars
// 1961 ») : état civil et jour exact de fin de mandat (gabarit « notice »).
const dateLongue = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const jourMoisAnnee = (iso: string) => (iso ? (iso.length === 4 ? moisAnnee(iso) : dateLongue.format(new Date(iso))) : "");

// Motif de fin de mandat en mention courte pour la ligne de période (champ
// motif_fin_mandat : causeFin de l'Assemblée, « Motif fin de mandat » du Sénat).
// Libellés sources testés dans cet ordre, du plus précis au plus général.
const MOTIF_COURT: [RegExp, string][] = [
  [/législature/i, "fin de législature"],
  [/décès|décédé/i, "décès"],
  [/annulation de l['’]élection/i, "invalidation de l'élection par le Conseil constitutionnel"],
  [/démission d['’]office/i, "démission d'office"],
  [/déchéance/i, "déchéance"],
  [/démission avant entrée/i, "démission avant entrée en fonction"],
  [/incompatibilité/i, "démission pour incompatibilité"],
  [/reprise de l['’]exercice/i, "reprise du mandat après le Gouvernement"],
  [/démission/i, "démission"],
  [/président de la république/i, "élection à la présidence de la République"],
  [/gouvernement/i, "nomination au Gouvernement"],
  [/prolongation/i, "prolongation d'une mission temporaire"],
  [/sénat/i, "élection au Sénat"],
  [/élu député|élection à l['’]assemblée/i, "élection à l'Assemblée nationale"],
  [/européen/i, "élection au Parlement européen"],
  [/ne se représent/i, "non-candidature à sa succession"],
  [/non réélu/i, "non réélection"],
  [/cessation/i, "cessation de mandat"],
  [/membre du conseil constitutionnel/i, "nomination au Conseil constitutionnel"],
];
const motifCourt = (m: string | null): string => {
  const s = (m ?? "").trim();
  if (!s) return "";
  for (const [motif, court] of MOTIF_COURT) if (motif.test(s)) return court;
  return s.charAt(0).toLowerCase() + s.slice(1);
};

// Icônes homogènes (trait fin, currentColor) des lignes de la carte
// « Contacter » : site et réseaux, courriel et formulaire, adresse.
const P_GLOBE = "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c2.5 2.6 4 5.6 4 9s-1.5 6.4-4 9c-2.5-2.6-4-5.6-4-9s1.5-6.4 4-9Z";
const P_MAIL = "M3 5h18v14H3Zm0 2 9 6 9-6";
const P_PIN = "M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z";
const Svg = ({ d }: { d: string }) => (
  <svg className="icone-coord" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = decodeURIComponent((await params).id);
  const f = await parlementaireDepuisId(id).catch(() => null);
  if (f) {
    const nom = prenomNom(f.prenom, f.nom);
    const role = `${f.actif ? titre(f) : `${ancien(f)} ${titre(f).toLowerCase()}`}${f.circonscription && f.chambre !== "europarl" ? ` (${f.circonscription})` : ""}`;
    const url = `https://www.dataparl.fr/parlementaires/${encodeURIComponent(f.slug)}`;
    const photo = f.photo_url ? photoAbsolue(f.chambre, f.slug, 400) : null;
    const descriptionHistorique = `${nom}, ${role.charAt(0).toLowerCase()}${role.slice(1)}${f.groupe ? `, groupe ${f.groupe}` : ""} : collaborateurs parlementaires, mouvements de l'équipe, mandats et commissions.`;
    // SEO P0 : titre et description dynamiques. Le titre n'annonce que des
    // coordonnées réellement présentes dans la base (l'existence d'un e-mail
    // ou d'un téléphone est publique ; leur valeur n'est jamais servie ici,
    // cf. parlementaires_contacts_valeurs hors couche de lecture publique).
    // Le gabarit du layout ajoute « | DataParl' » : pas de suffixe ici.
    if (!f.actif) {
      return {
        title: `${nom} : parcours parlementaire et historique`,
        description: descriptionHistorique,
        alternates: { canonical: url },
        openGraph: { siteName: "DataParl'", title: `${nom}, DataParl'`, description: descriptionHistorique, url, type: "profile" },
        twitter: { card: "summary_large_image", title: `${nom}, DataParl'`, description: descriptionHistorique },
      };
    }
    const [contactsMeta, permanencesMeta] = await Promise.all([
      contactsElu(f.chambre, f.elu_id).catch(() => []),
      permanencesElu(f.chambre, f.elu_id).catch(() => []),
    ]);
    const aEmail = contactsMeta.some((c) => c.type === "email");
    const aTel = contactsMeta.some((c) => c.type === "telephone" || c.type === "fax");
    const aPermanence = permanencesMeta.length > 0;
    const morceaux = [
      aEmail ? "adresse e-mail" : null,
      aTel ? "téléphone" : null,
      aPermanence ? "permanence parlementaire" : null,
      contactsMeta.some((c) => c.type === "site_web") ? "site web" : null,
      contactsMeta.some((c) => c.type === "reseau_social") ? "réseaux sociaux" : null,
    ].filter((m): m is string => m !== null);
    let titreSeo: string;
    if (aEmail && aTel && aPermanence) titreSeo = `${nom} : contact, permanence et mandat`;
    else if (aEmail && aTel) titreSeo = `${nom} : e-mail, téléphone et mandat`;
    else if (aEmail && aPermanence) titreSeo = `${nom} : e-mail, permanence et mandat`;
    else if (aTel && aPermanence) titreSeo = `${nom} : téléphone, permanence et mandat`;
    else if (aEmail) titreSeo = `${nom} : e-mail et mandat`;
    else if (aTel) titreSeo = `${nom} : téléphone et mandat`;
    else if (aPermanence) titreSeo = `${nom} : permanence parlementaire et mandat`;
    else titreSeo = `${nom} : ${titre(f).toLowerCase()}, mandat et collaborateurs`;
    const description = morceaux.length > 0
      ? `Retrouvez les coordonnées professionnelles de ${nom}, ${role.charAt(0).toLowerCase()}${role.slice(1)}${f.groupe ? `, groupe ${f.groupe}` : ""} : ${morceaux.join(", ")} et collaborateurs.`
      : descriptionHistorique;
    return {
      title: titreSeo, description,
      alternates: { canonical: url },
      // og:image : la carte de partage 1200×630 générée par opengraph-image.tsx
      // (charte du site, nom de l'élu) prend le dessus sur une photo 400×400.
      openGraph: { siteName: "DataParl'", title: `${nom}, DataParl'`, description, url, type: "profile" },
      twitter: { card: "summary_large_image", title: `${nom}, DataParl'`, description },
    };
  }
  const e = await eluDepuisId(id).catch(() => null);
  return e ? { title: `${nomAffiche(e.nom)} : son équipe` } : { title: "Parlementaire" };
}

const TITRE: Record<string, [string, string]> = {
  assemblee: ["Député", "Députée"], senat: ["Sénateur", "Sénatrice"], europarl: ["Député européen", "Députée européenne"],
};
const titre = (f: Pick<Parlementaire, "chambre" | "civilite">) => TITRE[f.chambre][f.civilite === "Mme" ? 1 : 0];
const ancien = (f: Pick<Parlementaire, "civilite">) => (f.civilite === "Mme" ? "Ancienne" : "Ancien");

function ListeOrganes({ items }: { items: Appartenance[] }) {
  if (!items.length) return null;
  return (
    <ul className="organes">
      {items.map((a, i) => (
        <li key={`${a.code}-${a.debut}-${i}`}>
          {a.libelle}
          {a.fonction && a.fonction.toLowerCase() !== "membre" && <span className="puce">{a.fonction}</span>}
          <span className="meta">, {a.fin ? `${moisAnnee(a.debut)} à ${moisAnnee(a.fin)}` : `depuis ${moisAnnee(a.debut)}`}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function Parlementaire({ params }: { params: Promise<{ id: string }> }) {
  const id = decodeURIComponent((await params).id);
  const f = await parlementaireDepuisId(id).catch(() => null);
  if (!f) return <FicheSimple id={id} />;

  const { fiches, mandats, appartenances } = await personne(f.personne_id);
  // Fonctions manuelles actives (bureau : présidente de l'Assemblée,
  // vice-présidents, questeurs...) : créées dans l'espace d'administration,
  // elles complètent les appartenances synchronisées sans les écraser.
  const editions = await editionsManuelles(f.personne_id).catch(() => null);
  const fonctionsBureau = (editions?.fonctions ?? [])
    .filter((x) => x.actif && x.type === "fonction" && !x.fin)
    .map((x) => ({ id: x.id, libelle: x.fonction }));
  const e = eluDepuisFiche(f);
  const [collabs, mouvements, stats, periodes, commeCollab, gouvernement] = await Promise.all([
    f.actif ? equipe(e) : Promise.resolve([]),
    mouvementsElu(e, 5).catch(() => []),
    f.actif ? statsElu(e).catch(() => null) : Promise.resolve(null),
    periodesElu(fiches).catch(() => []),
    collaborateurDeLaPersonne(f.personne_id).catch(() => null),
    // Table ministres absente ou vide tant que la migration n'est pas passée : fiche intacte.
    fonctionsGouvernement(f.personne_id).catch(() => []),
  ]);
  // Coordonnées publiques confirmées (référentiel unifié du 14/12/2026,
  // annuaire du 11/12/2026) : courriels, téléphones, formulaires, sites,
  // réseaux sociaux et permanences. Tables absentes ou vides : mêmes
  // garde-fous que fonctionsGouvernement, la fiche reste intacte. Les
  // valeurs protégées (e-mails, téléphones) ne transitent jamais par ici :
  // elles vivent dans parlementaires_contacts_valeurs, hors de la couche de
  // lecture publique, et ne sont servies que par /api/coordonnees.
  const [contacts, permanences] = await Promise.all([
    contactsElu(f.chambre, f.elu_id).catch(() => []),
    permanencesElu(f.chambre, f.elu_id).catch(() => []),
  ]);

  // Groupes de coordonnées pour la fiche. Les courriels institutionnels
  // (publiés par la chambre) priment dans la carte de contact ; à défaut,
  // le premier courriel recensé. Même logique pour le téléphone de permanence.
  const courriels = contacts.filter((c) => c.type === "email");
  const telephones = contacts.filter((c) => c.type === "telephone" || c.type === "fax");
  const formulaires = contacts.filter((c) => c.type === "formulaire");
  const sitesWeb = contacts.filter((c) => c.type === "site_web");
  const reseaux = contacts.filter((c) => c.type === "reseau_social");
  const courrielPrincipal = courriels.find((c) => c.source_type === "institutionnelle") ?? courriels[0] ?? null;
  const telephonePrincipal = telephones.find((c) => (c.libelle ?? "").startsWith("Permanence")) ?? telephones[0] ?? null;
  // Domaine affiché d'une URL (https://www.mathildepanot.fr -> mathildepanot.fr).
  const domaineDe = (u: string | null): string => {
    try {
      return new URL(u ?? "").hostname.replace(/^www\./, "");
    } catch {
      return u ?? "";
    }
  };
  // Commissions et délégations en cours : informations institutionnelles.
  const organesEnCours = f.actif
    ? fusionner(appartenances.filter((a) => a.chambre === f.chambre && a.type !== "groupe" && !a.fin))
    : [];
  // Plusieurs comptes sur une même plateforme (mandat, campagne) : la
  // plateforme suffit pour le premier, les suivants portent le type de
  // compte en précision pour rester distinguables.
  const typeCompteCourt = (t: string) => (t === "Mandat" ? "mandat" : t === "Campagne" ? "campagne" : "");
  const nom = prenomNom(f.prenom, f.nom);
  // La vue de stats compte aussi les sociétés (tiers payants, prestataires PE)
  // parmi les « indéterminés » : on les retire du décompte affiché : ce ne
  // sont pas des personnes.
  const societes = f.chambre === "europarl" ? collabs.filter((c) => FONCTIONS_SOCIETES.includes(c.fonction)).length : 0;
  const indetermines = stats ? Math.max(0, stats.indetermines - societes) : 0;
  const nbCollabs = new Set(periodes.map((p) => p.collab_id)).size;
  const depuis = periodes.map((p) => p.debut).filter(Boolean).sort()[0];
  // Les autres fiches actives de la même personne (une fiche ancienne et inactive
  // (ex. député devenu sénateur) est déjà résumée par ses mandats ci-dessous,
  // et son URL renvoie vers la fiche active).
  const autres = fiches.filter((x) => x.chambre !== f.chambre && x.actif);
  // Motif de fin de mandat en mention courte (causeFin de l'Assemblée,
  // « Motif fin de mandat » du Sénat) : il alimente la ligne de précision de
  // l'en-tête et la mention de remplacement du parcours, jamais la période.
  // Fiche du suppléant : lien depuis le parcours (art. LO176 du Code électoral).
  const motif = !f.actif ? motifCourt(f.motif_fin_mandat) : "";
  const ficheSuppleant = f.suppleant_id ? await parlementaireDepuisId(f.suppleant_id).catch(() => null) : null;
  const nomSuppleant = f.suppleant || (ficheSuppleant ? prenomNom(ficheSuppleant.prenom, ficheSuppleant.nom) : "");
  // Fiches des députés remplacés (art. LO176 du Code électoral) : chaque
  // mandat de remplacement porte l'identifiant du remplacé (remplace_id),
  // alimenté par le pipeline à partir de l'open data de l'Assemblée.
  const remplacesIds = [...new Set(mandats.filter((m) => m.chambre === "assemblee" && m.remplace_id).map((m) => m.remplace_id!))];
  const fichesRemplaces = await Promise.all(remplacesIds.map((r) => parlementaireDepuisId(r).catch(() => null)));
  const remplaces = new Map(remplacesIds.map((id, i) => [id, fichesRemplaces[i]] as const));
  // Période affichée dans l'en-tête : en exercice, ou mandat complet avec la
  // date exacte de fin (gabarit : « De juin 2002 au 19 novembre 2026 »).
  const periodeAffichee = f.actif
    ? `En fonction depuis ${moisAnnee(dernierDebut(mandats, f))}`
    : f.fin_mandat
      ? (f.premier_mandat ? `De ${moisAnnee(f.premier_mandat)} au ${jourMoisAnnee(f.fin_mandat)}` : `Mandat terminé le ${jourMoisAnnee(f.fin_mandat)}`)
      : "";
  // Précisions sous la période, en couleur d'encre, séparées par des puces
  // fines (gabarit) : décès en toutes lettres, invalidation en alerte, autre
  // motif de fin sauf les fins ordinaires déjà lisibles dans la période.
  const FIN_ORDINAIRE = new Set(["fin de législature", "non-réélection", "non-candidature à sa succession", "cessation de mandat"]);
  const precision: ReactNode[] = [];
  if (!f.actif) {
    if (motif === "décès" || f.date_deces) {
      precision.push(`${f.civilite === "Mme" ? "Décédée" : "Décédé"} le ${jourMoisAnnee(f.date_deces || f.fin_mandat)}`);
    } else if (motif === "invalidation de l'élection par le Conseil constitutionnel") {
      precision.push(<span className="alerte-texte">Élection invalidée</span>);
      precision.push(<>décision du <a href="https://www.conseil-constitutionnel.fr" target="_blank" rel="noopener noreferrer">Conseil constitutionnel</a></>);
    } else if (motif && !FIN_ORDINAIRE.has(motif)) {
      precision.push(motif.charAt(0).toUpperCase() + motif.slice(1));
    }
  }
  // Encadré « Repères » (gabarit notice) : état civil, dernier groupe connu de
  // la chambre et identifiant public, sur des lignes dt/dd zébrées.
  const groupesChambre = appartenances
    .filter((a) => a.chambre === f.chambre && a.type === "groupe" && (a.sigle || a.libelle))
    .sort((a, b) => (a.debut || "").localeCompare(b.debut || ""));
  // Repères : dernier groupe connu de la chambre. Pour un élu en fonction, le
  // groupe officiel de la fiche (parlementaires.groupe, synchronisé chaque
  // nuit) prime : un renommage laisse parfois le sigle historique ouvert
  // (UMP pour le groupe LR du Sénat), qui contredirait l'en-tête.
  const groupeUtile = f.actif && f.groupe ? groupesChambre.find((a) => (a.sigle || a.libelle) === f.groupe) : undefined;
  const dernierGroupe = f.actif && f.groupe
    ? groupeUtile ?? { chambre: f.chambre, elu_id: f.elu_id, personne_id: f.personne_id, type: "groupe", code: "", libelle: f.groupe_libelle || f.groupe, sigle: f.groupe, fonction: "", debut: "", fin: "" }
    : groupesChambre[groupesChambre.length - 1];
  const premierMandatAffiche = f.premier_mandat || mandats.map((m) => m.debut).filter(Boolean).sort()[0] || "";
  const derFin = f.fin_mandat || [...mandats].sort((a, b) => (b.fin || b.debut).localeCompare(a.fin || a.debut))[0]?.fin || "";
  const lignesReperes: [string, ReactNode][] = [];
  if (f.date_naissance) lignesReperes.push([f.civilite === "Mme" ? "Née le" : "Né le", jourMoisAnnee(f.date_naissance)]);
  if (f.date_deces) lignesReperes.push([f.civilite === "Mme" ? "Décédée le" : "Décédé le", jourMoisAnnee(f.date_deces)]);
  if (dernierGroupe) {
    lignesReperes.push([f.actif ? "Groupe" : "Dernier groupe", <>
      {dernierGroupe.sigle || dernierGroupe.libelle}{dernierGroupe.debut ? `, depuis ${dernierGroupe.debut.slice(0, 4)}` : ""}
    </>]);
  }
  lignesReperes.push(["Identifiant", f.elu_id]);
  const resumeFiche = mandats.length > 0
    ? `${mandats.length} mandat${mandats.length > 1 ? "s" : ""} parlementaire${mandats.length > 1 ? "s" : ""}`
      + (premierMandatAffiche ? (f.actif ? `, depuis ${moisAnnee(premierMandatAffiche)}` : derFin ? `, de ${moisAnnee(premierMandatAffiche)} à ${jourMoisAnnee(derFin)}` : "") : "")
    : "";
  // Parcours chronologique unique : mandats parlementaires et fonctions
  // gouvernementales, du plus récent au plus ancien.
  type Etape = { mandat: Mandat | null; gouvern: Ministre | null };
  const chrono: Etape[] = [
    ...mandats.map((m) => ({ mandat: m, gouvern: null })),
    ...gouvernement.map((g) => ({ mandat: null, gouvern: g })),
  ].sort((a, b) => (b.mandat?.debut ?? b.gouvern!.debut ?? "").localeCompare(a.mandat?.debut ?? a.gouvern?.debut ?? ""));

  // sameAs enrichi (SEO) : fiche officielle, sites et réseaux sociaux confirmés.
  const liensSameAs = [
    f.url_officielle,
    ...sitesWeb.map((s) => s.valeur_publique),
    ...reseaux.map((r) => r.valeur_publique),
  ].filter((x): x is string => typeof x === "string" && x.length > 0).slice(0, 10);

  const jsonLd = {
    "@context": "https://schema.org", "@type": "Person", name: nom, givenName: f.prenom, familyName: f.nom,
    image: (f.photo_url && photoAbsolue(f.chambre, f.slug, 400)) || undefined, url: `https://www.dataparl.fr/parlementaires/${f.slug}`,
    jobTitle: f.actif ? titre(f) : undefined, sameAs: liensSameAs.length > 0 ? liensSameAs : undefined,
    memberOf: f.actif ? { "@type": "GovernmentOrganization", name: CHAMBRE_LONG[f.chambre] } : undefined,
  };
  const filAriane = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Parlementaires", item: "https://www.dataparl.fr/parlementaires" },
      { "@type": "ListItem", position: 2, name: nom, item: `https://www.dataparl.fr/parlementaires/${f.slug}` },
    ],
  };
  // Métadonnées de licence de la photo officielle (Google Images : crédit du
  // détenteur, badge « Licensable »). La page de crédit de la photo
  // (www.dataparl.fr/photo-credit?img=…) détaille source, licence et usage.
  const photoPourLicence = (f.photo_url && photoAbsolue(f.chambre, f.slug, 400)) || null;
  const codePhoto = CODE_CHAMBRE[f.chambre];
  const jsonLdPhoto = photoPourLicence ? {
    "@context": "https://schema.org", "@type": "ImageObject",
    contentUrl: photoPourLicence,
    name: `Photo officielle de ${nom}`,
    creditText: CREDIT[codePhoto],
    copyrightNotice: `© ${CREDIT[codePhoto]}`,
    license: urlLicence(codePhoto) ?? undefined,
  } : null;
  // Lien vers la page de crédit de la photo affichée sur la fiche (200 px),
  // affiché sous la photo plutôt qu'en pleine zone de texte.
  const imgCredit = `${codePhoto}/${f.slug}_${codePhoto}_200.png`;


  // ── Panneaux de la fiche (onglets, refonte du 14/12/2026) ────────────────
  // Les données publiques restent rendues par le serveur pour les quatre
  // onglets ; sans JavaScript tout reste visible. Les valeurs protégées ne
  // passent jamais ici : CoordonneeProtegee va les chercher via l'API.

  const leLa = f.civilite === "Mme" ? "l'élue" : "l'élu";

  const panneauContacts = contacts.length === 0 && permanences.length === 0 ? (
    <>
      <h2>Contacter {leLa}</h2>
      <p className="meta">Aucune coordonnée publique confirmée n'est recensée pour ce mandat.</p>
    </>
  ) : (
    <>
      <h2>Contacter {leLa}</h2>
      <p className="lead">
        Coordonnées professionnelles publiques associées au mandat de {nom}. Seules les coordonnées
        confirmées (institutionnelles ou sources concordantes) sont affichées ; les e-mails et les
        téléphones sont protégés par un compte gratuit et une vérification anti-robot.
      </p>

      {courriels.length > 0 && (
        <section aria-labelledby="titre-courriels">
          <h3 id="titre-courriels">Adresse{courriels.length > 1 ? "s" : ""} e-mail</h3>
          {courriels.map((c) => (
            <CoordonneeProtegee
              key={c.id}
              contact={{ id: c.id, type: c.type, libelle: c.libelle || "Adresse e-mail", sourceNom: c.source_nom, sourceUrl: c.source_url }}
              origine={c.source_type}
            />
          ))}
        </section>
      )}

      {telephones.length > 0 && (
        <section aria-labelledby="titre-telephones">
          <h3 id="titre-telephones">Téléphone{telephones.length > 1 ? "s" : ""}</h3>
          <p className="meta">
            Les numéros ne sont jamais affichés sur DataParl&apos; : la vérification ouvre la page
            qui publie la coordonnée.
          </p>
          {telephones.map((c) => (
            <CoordonneeProtegee
              key={c.id}
              contact={{ id: c.id, type: c.type, libelle: c.libelle || "Téléphone", sourceNom: c.source_nom, sourceUrl: c.source_url }}
              origine={c.source_type}
            />
          ))}
        </section>
      )}

      {formulaires.length > 0 && (
        <section>
          <h3>Formulaires de contact</h3>
          <ul className="liens-coordonnees">
            {formulaires.map((c) => (
              <li key={c.id}>
                <a href={c.valeur_publique ?? "#"} target="_blank" rel="noopener noreferrer">{domaineDe(c.valeur_publique)}</a>
                <BadgeSource origine={c.source_type} compact />
              </li>
            ))}
          </ul>
        </section>
      )}

      {sitesWeb.length > 0 && (
        <section>
          <h3>Sites internet</h3>
          <ul className="liens-coordonnees">
            {sitesWeb.map((c) => (
              <li key={c.id}>
                <a href={c.valeur_publique ?? "#"} target="_blank" rel="noopener noreferrer">{domaineDe(c.valeur_publique)}</a>
                {c.libelle && <span className="meta">, {c.libelle.toLowerCase()}</span>}
                <BadgeSource origine={c.source_type} compact />
              </li>
            ))}
          </ul>
        </section>
      )}

      {reseaux.length > 0 && (
        <section>
          <h3>Réseaux sociaux</h3>
          <ul className="puces-reseaux">
            {reseaux.map((c, i) => {
              const suffixe = reseaux.findIndex((x) => x.plateforme === c.plateforme) < i
                ? ` (${typeCompteCourt(c.libelle ?? "") || c.plateforme})`
                : "";
              return (
                <li key={c.id}>
                  <a href={c.valeur_publique ?? "#"} target="_blank" rel="noopener noreferrer">{c.plateforme}{suffixe}</a>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {permanences.length > 0 && (
        <section>
          <h3>Permanences parlementaires</h3>
          <ul className="adresses-permanences">
            {permanences.map((m, i) => (
              <li key={i}>
                {m.adresse}{m.code_postal || m.ville ? `, ${m.code_postal ?? ""} ${m.ville ?? ""}`.replace("  ", " ").trimEnd() : ""}
                {m.intitule === "Adresse postale" && <span className="meta">, adresse postale</span>}
              </li>
            ))}
          </ul>
          <p className="meta"><a href="/parlementaires/map">Carte des permanences parlementaires</a></p>
        </section>
      )}

      <details className="a-propos-sources">
        <summary>À propos de ces informations</summary>
        <p className="meta">
          Les informations institutionnelles (mandats, commissions, groupes, coordonnées officielles)
          sont publiées par l&apos;Assemblée nationale, le Sénat ou le Parlement européen. Celles
          marquées Σ sont recensées par DataParl&apos; dans des sources publiques distinctes, avec
          leur origine indiquée sur chaque ligne. Les analyses VigiParl&apos;, MixiParl&apos; et les
          mouvements de collaborateurs sont calculées par DataParl&apos;.
        </p>
      </details>
      <p className="meta"><a href="/contact">Signaler une information incorrecte ou obsolète</a></p>
    </>
  );

  // Carte latérale « Contacter » (v2) : informations regroupées par
  // provenance (source institutionnelle, puis collecte DataParl') plutôt que
  // répétées ligne à ligne ; boutons pleine largeur uniformes ; adresses
  // postales sur deux lignes. Les explications de protection vivent dans le
  // parcours de déverrouillage (CoordonneeProtegee), pas dans la carte.
  const courrielInstitution = courrielPrincipal && courrielPrincipal.source_type === "institutionnelle" ? courrielPrincipal : null;
  const telephoneInstitution = telephonePrincipal && telephonePrincipal.source_type === "institutionnelle" ? telephonePrincipal : null;
  const courrielCollecte = courrielPrincipal && !courrielInstitution ? courrielPrincipal : null;
  const telephoneCollecte = telephonePrincipal && !telephoneInstitution ? telephonePrincipal : null;
  const libelleTelephone = (telephonePrincipal?.libelle ?? "").startsWith("Permanence") ? "Téléphone de permanence" : "Téléphone";
  const aContacter = !!(courrielPrincipal || telephonePrincipal || sitesWeb.length > 0 || reseaux.length > 0 || permanences.length > 0 || formulaires.length > 0);
  const aCollecte = !!(courrielCollecte || telephoneCollecte || sitesWeb.length > 0 || reseaux.length > 0 || permanences.length > 0 || formulaires.length > 0);
  const carteContacter = aContacter ? (
    <section className="carte-contacter" aria-labelledby="titre-contacter">
      <h2 id="titre-contacter">Contacter {leLa}</h2>
      {(courrielInstitution || telephoneInstitution) && (
        <div className="groupe-source">
          <p className="etiquette-source">Source institutionnelle</p>
          {courrielInstitution && (
            <CoordonneeProtegee
              compact
              contact={{ id: courrielInstitution.id, type: courrielInstitution.type, libelle: "Adresse e-mail", sourceNom: courrielInstitution.source_nom, sourceUrl: courrielInstitution.source_url }}
              origine={courrielInstitution.source_type}
            />
          )}
          {telephoneInstitution && (
            <CoordonneeProtegee
              compact
              contact={{ id: telephoneInstitution.id, type: telephoneInstitution.type, libelle: libelleTelephone, sourceNom: telephoneInstitution.source_nom, sourceUrl: telephoneInstitution.source_url }}
              origine={telephoneInstitution.source_type}
            />
          )}
        </div>
      )}
      {aCollecte && (
        <div className="groupe-source">
          <p className="etiquette-source dp">Recensé par DataParl&apos;</p>
          {courrielCollecte && (
            <CoordonneeProtegee
              compact
              contact={{ id: courrielCollecte.id, type: courrielCollecte.type, libelle: "Adresse e-mail", sourceNom: courrielCollecte.source_nom, sourceUrl: courrielCollecte.source_url }}
              origine={courrielCollecte.source_type}
            />
          )}
          {telephoneCollecte && (
            <CoordonneeProtegee
              compact
              contact={{ id: telephoneCollecte.id, type: telephoneCollecte.type, libelle: libelleTelephone, sourceNom: telephoneCollecte.source_nom, sourceUrl: telephoneCollecte.source_url }}
              origine={telephoneCollecte.source_type}
            />
          )}
          {sitesWeb.length > 0 && (
            <div className="methode-contact">
              <p className="ligne-methode">
                <span className="icone-coord-frame" aria-hidden="true"><Svg d={P_GLOBE} /></span>
                <span className="texte-coordonnee"><strong>Site internet</strong></span>
              </p>
              <ul className="domaines-site">
                {sitesWeb.slice(0, 2).map((c) => (
                  <li key={c.id}>
                    <a href={c.valeur_publique ?? "#"} target="_blank" rel="noopener noreferrer">{domaineDe(c.valeur_publique)}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {formulaires.length > 0 && (
            <div className="methode-contact">
              <p className="ligne-methode">
                <span className="icone-coord-frame" aria-hidden="true"><Svg d={P_MAIL} /></span>
                <span className="texte-coordonnee"><strong>Formulaire de contact</strong></span>
              </p>
              <ul className="domaines-site">
                {formulaires.slice(0, 2).map((c) => (
                  <li key={c.id}>
                    <a href={c.valeur_publique ?? "#"} target="_blank" rel="noopener noreferrer">{domaineDe(c.valeur_publique)}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {reseaux.length > 0 && (
            <div className="methode-contact">
              <p className="ligne-methode">
                <span className="icone-coord-frame" aria-hidden="true"><Svg d={P_GLOBE} /></span>
                <span className="texte-coordonnee"><strong>Réseaux sociaux</strong></span>
              </p>
              <ul className="puces-reseaux">
                {reseaux.slice(0, 6).map((c, i) => {
                  const suffixe = reseaux.findIndex((x) => x.plateforme === c.plateforme) < i
                    ? ` (${typeCompteCourt(c.libelle ?? "") || c.plateforme})`
                    : "";
                  return (
                    <li key={c.id}>
                      <a href={c.valeur_publique ?? "#"} target="_blank" rel="noopener noreferrer">{c.plateforme}{suffixe}</a>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {permanences.length > 0 && (
            <div className="methode-contact">
              <p className="ligne-methode">
                <span className="icone-coord-frame" aria-hidden="true"><Svg d={P_PIN} /></span>
                <span className="texte-coordonnee">
                  <strong>Permanence parlementaire</strong>
                  <small>
                    {permanences[0].adresse}
                    <br />
                    {[permanences[0].code_postal, permanences[0].ville].filter(Boolean).join(" ")}
                  </small>
                  {permanences.length > 1 && (
                    <small>+ {permanences.length - 1} autre{permanences.length > 2 ? "s" : ""} adresse{permanences.length > 2 ? "s" : ""} dans l&apos;onglet Contacts</small>
                  )}
                </span>
              </p>
              <a className="lien-carte" href="/parlementaires/map">Carte des permanences parlementaires</a>
            </div>
          )}
        </div>
      )}
    </section>
  ) : null;

  return (
    <>
<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(filAriane).replace(/</g, "\\u003c") }} />
      {jsonLdPhoto && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdPhoto).replace(/</g, "\\u003c") }} />}
            <div className="entete-elu">
<figure className="photo-col">
          <Photo chambre={f.chambre} slug={f.slug} src={f.photo_url} nom={nom} />
          {photoPourLicence && (
            <figcaption>
              <a href={`/photo-credit?img=${encodeURIComponent(imgCredit)}`}>© {CREDIT[codePhoto]}</a>
            </figcaption>
          )}
        </figure>
        <div>
          <h1 style={{ margin: "0 0 10px" }}>{nom}</h1>
          <ul className="statut-puces">
            <li>{f.actif ? titre(f) : `${ancien(f)} ${titre(f).toLowerCase()}`}</li>
            {fonctionsBureau.map((x) => <li key={x.id}>{x.libelle}</li>)}
            {f.circonscription && f.chambre !== "europarl" && <li>{ordinaux(f.circonscription)}</li>}
            {f.actif && f.groupe && <li>Groupe {f.groupe}</li>}
          </ul>
          {periodeAffichee && <p className="meta" style={{ margin: "0 0 12px" }}>{periodeAffichee}</p>}
          {precision.length > 0 && (
            <ul className="ligne-motif-fin">
              {precision.map((p, i) => <li key={i}>{p}</li>)}
            </ul>
          )}
          <ul className="liens-secondaires">
            {f.url_officielle && <li><a href={f.url_officielle}>Fiche officielle</a></li>}
            {hrefDepartement(f.departement || f.circonscription, slugDepartement) && (
              <li><a href={hrefDepartement(f.departement || f.circonscription, slugDepartement)!}>Élus de {f.departement || f.circonscription}</a></li>
            )}
            {!sansGroupe(f.groupe) && hrefGroupe(f.chambre, f.groupe) && <li><a href={hrefGroupe(f.chambre, f.groupe)!}>Groupe {f.groupe}</a></li>}
            {!sansGroupe(f.groupe) && hrefParti(f.groupe) && <li><a href={hrefParti(f.groupe)!}>Parti {f.groupe}</a></li>}
            {autres.map((x) => <li key={x.chambre}><a href={`/parlementaires/${encodeURIComponent(x.slug)}`}>{CHAMBRE_LONG[x.chambre]}</a></li>)}
            <li><a href={`/parlementaires/${encodeURIComponent(f.slug)}/bio`}>Biographie</a></li>
            {(contacts.length > 0 || permanences.length > 0) && <li><a href="#contacts">Contacter {leLa}</a></li>}
          </ul>
          <Partage compact url={`https://www.dataparl.fr/parlementaires/${encodeURIComponent(f.slug)}`} titre={nom}
            texte={`${nom} : son équipe de collaborateurs, ses arrivées et ses départs, sur DataParl'`} />
        </div>
      </div>
      <CrayonEdition personneId={f.personne_id} nom={nom} />

      <div className="grille-fiche">
        <div className="col-principale">
          <OngletsFiche
            panneaux={{
              vue: (
                <>
                  <p className="lead" style={{ marginBottom: 0 }}>
          {nom}, {f.actif ? titre(f).toLowerCase() : `${ancien(f).toLowerCase()} ${titre(f).toLowerCase()}`}
          {f.circonscription && f.chambre !== "europarl" ? ` pour ${ordinaux(f.circonscription)}` : ""}
          {f.actif && f.groupe ? ` (groupe ${f.groupe})` : ""} : ici se trouvent son équipe de collaborateurs
          parlementaires, ses mandats et commissions et les mouvements de son cabinet.
        </p>
                  <div className="chiffres fiche">
          {stats && <>
            {f.chambre === "europarl" && !stats.premier_depart ? (
              <a className="kpi" href="/vigiparl">
                <span>VigiParl&apos;</span>
                <strong>–</strong>
                <small>renouvellement : suivi repris le 8 octobre 2026, taux disponible avec 12 mois de recul</small>
              </a>
            ) : (
              <a className="kpi" href="/vigiparl">
                <span>VigiParl&apos;</span>
                <strong>{pct(tauxTurnover(stats))}</strong>
                <small>renouvellement sur 12 mois{stats.departs_12m > 0 ? `, ${stats.departs_12m} départ${stats.departs_12m > 1 ? "s" : ""}` : ""}</small>
              </a>
            )}
            <a className="kpi" href="/mixiparl">
              <span>MixiParl&apos;</span>
              <strong>{pct(partFemmes(stats))}</strong>
              <small>de femmes ({stats.femmes} F, {stats.hommes} H{indetermines > 0 ? `, ${indetermines} ind.` : ""})</small>
            </a>
          </>}
          {nbCollabs > 0 && (
            <a className="kpi" href={`/parlementaires/${encodeURIComponent(f.slug)}/historique`}>
              <span>Collaborateurs</span>
              <strong>{nbCollabs}</strong>
              <small>toutes chambres{depuis ? `, depuis ${depuis.slice(0, 4)}` : ""}</small>
            </a>
          )}
        </div>

                  <section className="info-institutionnelles" aria-labelledby="titre-informations">
                    <h2 id="titre-informations">Informations institutionnelles <BadgeSource origine="institutionnelle" /></h2>
                    <dl>
                      <div className="ligne-repere"><dt>Chambre</dt><dd>{CHAMBRE_LONG[f.chambre]}</dd></div>
                      {periodeAffichee && <div className="ligne-repere"><dt>Mandat</dt><dd>{periodeAffichee}</dd></div>}
                      {dernierGroupe && (
                        <div className="ligne-repere">
                          <dt>{f.actif ? "Groupe" : "Dernier groupe"}</dt>
                          <dd>{dernierGroupe.sigle || dernierGroupe.libelle}</dd>
                        </div>
                      )}
                      {organesEnCours.length > 0 && (
                        <div className="ligne-repere ligne-organes">
                          <dt>Commission{organesEnCours.length > 1 ? "s" : ""} en cours</dt>
                          <dd><ListeOrganes items={organesEnCours} /></dd>
                        </div>
                      )}
                    </dl>
                    {f.url_officielle && (
                      <p className="meta">
                        <a href={f.url_officielle} target="_blank" rel="noopener noreferrer">Consulter la source officielle ↗</a>
                      </p>
                    )}
                  </section>

                  <h2>Parcours</h2>
                  {resumeFiche && <p>{resumeFiche}.</p>}
                  <p className="meta"><a href="#parcours">Tout le parcours parlementaire et gouvernemental</a></p>

                  <h2>Collaborateurs</h2>
                  <p>
                    {f.actif && collabs.length > 0
                      ? `${collabs.length} collaborateur${collabs.length > 1 ? "s" : ""} dans l'équipe actuelle, ${nbCollabs} recensé${nbCollabs > 1 ? "s" : ""}${depuis ? ` depuis ${depuis.slice(0, 4)}` : ""}.`
                      : nbCollabs > 0
                        ? `Mandat terminé : ${nbCollabs} collaborateur${nbCollabs > 1 ? "s" : ""} recensé${nbCollabs > 1 ? "s" : ""} sur l'ensemble du mandat.`
                        : "Aucun collaborateur recensé pour ce parlementaire."}{" "}
                    <a href="#collaborateurs">Voir l&apos;équipe et les mouvements</a>
                  </p>

                  <PubGoogle />
                </>
              ),
              parcours: (
                <>
                  <h2>Parcours parlementaire et gouvernemental</h2>
        <ol className="parcours parcours-notice">
          {chrono.map(({ mandat: m, gouvern: g }, i) => {
            if (g) {
              return (
                <li key={`gouv-${g.debut}-${i}`}>
                  <p className="parcours-titre">
                    <span>
                      <strong>{g.fonction}</strong>
                      {g.portefeuille ? `, ${g.portefeuille}` : ""}
                    </span>
                    <span className="meta">gouvernement {g.gouvernement}, {libellePeriode({ debut: g.debut, debut_connu: true, fin: g.fin, fin_connue: !!g.fin, en_cours: !g.fin })}</span>
                  </p>
                  <p className="meta" style={{ margin: "4px 0" }}><a href={"/gouv/m/" + encodeURIComponent(g.id)}>Voir la fiche gouvernement et le cabinet</a></p>
                </li>
              );
            }
            if (!m) return null;
            const pendant = appartenances.filter((a) => a.chambre === m.chambre && chevauche(a, m, 7) && (!m.elu_id || a.elu_id === m.elu_id));
            // Mandat de remplacement (art. LO176 : suppléant d'un député décédé,
            // démissionnaire...) : cause_debut officielle de l'Assemblée et fiche
            // du remplacé pour la mention « Remplace … ».
            const causeDebut = (m.cause_debut || "").toLowerCase();
            const remplace = causeDebut.startsWith("remplacement") && m.remplace_id ? remplaces.get(m.remplace_id) ?? null : null;
                        // Groupes successifs du mandat, chronologiques, sans artefacts ; pour le
            // mandat en cours dans la chambre active, le groupe officiel de la fiche
            // prime sur les sigles jamais refermés (UMP pour le groupe LR du Sénat,
            // par exemple).
            const gBruts = siglesSuccessifs(groupesDuMandat(appartenances, m));
            const groupes = f.actif && !m.fin && m.chambre === f.chambre && f.groupe && !gBruts.includes(f.groupe)
              ? [f.groupe]
              : gBruts;
            // Hors mandat en cours, on écarte les passages de moins de 15 jours (suppléances).
            const organes = fusionner(pendant.filter((a) => a.type !== "groupe")).filter((a) => !m.fin || !a.fin || chevauche(a, a, 15));
            const fiche = fiches.find((x) => x.chambre === m.chambre);
            // Mandat clos à l'Assemblée hors fin de législature : remplacement
            // par le suppléant (art. LO176 du Code électoral), mots du gabarit.
            const remplacement = m.chambre === "assemblee" && f.chambre === "assemblee" && !f.actif
              && !!m.fin && m.fin === f.fin_mandat && !!motif && motif !== "fin de législature";
            return (
              <li key={`${m.chambre}-${m.debut}-${i}`}>
                <p className="parcours-titre">
                  <span>
                    <strong>{ordinaux(m.libelle)}</strong>
                    {m.circonscription && m.chambre !== "europarl" ? `, ${ordinaux(m.circonscription)}` : ""}
                    {fiche && fiche.slug !== f.slug && <>, <a href={`/parlementaires/${encodeURIComponent(fiche.slug)}`}>voir la fiche</a></>}
                  </span>
                  <span className="meta">{periodeMandat(m)}</span>
                </p>
                {remplace && (
                  <p className="notice-suite">
                    Remplace{" "}
                    {remplace.slug !== f.slug
                      ? <a href={`/parlementaires/${encodeURIComponent(remplace.slug)}`}>{prenomNom(remplace.prenom, remplace.nom)}</a>
                      : prenomNom(remplace.prenom, remplace.nom)}
                    {remplace.date_deces && causeDebut.includes("décédé")
                      ? `, ${remplace.civilite === "Mme" ? "décédée" : "décédé"} le ${jourMoisAnnee(remplace.date_deces)}`
                      : ""}
                  </p>
                )}
                {groupes.length > 0 && (
                  <p className="meta" style={{ margin: "2px 0" }}>
                    {groupes.map((g, j) => <span key={j}>{j ? " puis " : "Groupe "}{g}</span>)}
                  </p>
                )}
                {remplacement && (
                  <p className="notice-suite">
                    Élection suivie du remplacement par le suppléant{nomSuppleant ? <>
                      {", "}
                      {ficheSuppleant && ficheSuppleant.slug !== f.slug
                        ? <a href={`/parlementaires/${encodeURIComponent(ficheSuppleant.slug)}`}>{nomSuppleant}</a>
                        : nomSuppleant}
                    </> : ""} (art. LO176 du Code électoral)
                  </p>
                )}
                {organes.length > 0 && (
                  <details open={!m.fin}>
                    <summary>{organes.length} commission{organes.length > 1 ? "s" : ""} et délégation{organes.length > 1 ? "s" : ""}</summary>
                    <ListeOrganes items={organes} />
                  </details>
                )}
              </li>
            );
          })}
        </ol>
        {chrono.length === 0 && <p className="meta">Mandats non disponibles.</p>}
                </>
              ),
              collaborateurs: (
                <>
                  {commeCollab && (
          <p className="card" style={{ maxWidth: "none" }}>
            Avant ou après ses mandats, {nom} figure aussi sur les listes de collaborateurs parlementaires
            ({commeCollab.chambres.split(" ").map((c) => CHAMBRE_LONG[c]).join(", ")}, {commeCollab.premiere_date.slice(0, 4)}
            {commeCollab.derniere_date.slice(0, 4) !== commeCollab.premiere_date.slice(0, 4) ? `-${commeCollab.derniere_date.slice(0, 4)}` : ""}).{" "}
            <a href={`/collab/${commeCollab.slug}`}>Voir son parcours de {f.civilite === "Mme" ? "collaboratrice" : "collaborateur"}</a>
            <span className="meta">, rapprochement par le nom, sans chevauchement avec ses mandats</span>
          </p>
        )}

                  <h2 id="collaborateurs">Collaborateurs</h2>
        {f.actif ? (
          <>
            <h3>Équipe parlementaire actuelle</h3>
            {collabs.length === 0 ? (
              <p className="meta">Aucun collaborateur recensé sur la période en cours.</p>
            ) : (
              <table className="stats stats-zebres">
                <thead><tr><th>Collaborateur</th><th>Fonction</th></tr></thead>
                <tbody>
                  {collabs.map((c, i) => (
                    <tr key={i}>
                      <td>
                        {c.collab_cle ? (
                          <a href={`/collab/k/${encodeURIComponent(c.collab_cle)}`}>{prenomNom(c.collab_prenom, c.collab_nom)}</a>
                        ) : (
                          <>{prenomNom(c.collab_prenom, c.collab_nom)} <span className="meta">({MENTION_ANONYMISE})</span></>
                        )}
                        {c.statut === "conge_sans_solde" && <span className="meta"> (congé)</span>}
                        {NOTES_COLLAB[c.collab_cle] && (
                          <span className="meta">
                            {" "}({NOTES_COLLAB[c.collab_cle].texte}.<SourcesNoteCollab cle={c.collab_cle} />)
                          </span>
                        )}
                      </td>
                      <td>{c.fonction || "Collaborateur"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        ) : (
          <p className="meta">
            {nbCollabs > 0
              ? "Mandat terminé : aucune équipe en exercice. Les collaborateurs ayant travaillé sous ce mandat figurent dans les mouvements ci-dessous et dans l'historique complet."
              : "Aucun collaborateur recensé pour ce parlementaire."}
          </p>
        )}
        <h3>{f.actif ? "Derniers mouvements" : "Historique des mouvements"}</h3>
        {mouvements.length === 0 ? <p className="meta">Aucun mouvement enregistré.</p> : <ListeMouvements mouvements={mouvements} />}
        <p>
          {f.actif && <a className="btn secondaire" href={`/collab?elu=${encodeURIComponent(f.slug)}`}>Contacts et export de l&apos;équipe</a>}
          {(f.actif || nbCollabs > 0) && (
            <>
              {f.actif && " "}
              <a className="btn secondaire" href={`/parlementaires/${encodeURIComponent(f.slug)}/historique`}>Consulter l&apos;historique complet des collaborateurs</a>
            </>
          )}
        </p>
                </>
              ),
              contacts: panneauContacts,
            }}
          />
        </div>

        <aside className="col-laterale">
          {carteContacter}
          <section className="fiche-repere" aria-labelledby="titre-repere">
          <h2 id="titre-repere">Repères</h2>
          {resumeFiche && <p className="lead resume-repere">{resumeFiche}</p>}
          <dl>
            {lignesReperes.map(([label, valeur], i) => (
              <div className="ligne-repere" key={i}>
                <dt>{label}</dt>
                <dd>{valeur}</dd>
              </div>
            ))}
          </dl>
          </section>
        </aside>
      </div>
    </>
  );
}

function dernierDebut(mandats: Mandat[], f: Parlementaire): string {
  const m = mandats.filter((x) => x.chambre === f.chambre && !x.fin).sort((a, b) => a.debut.localeCompare(b.debut));
  // Mandats successifs sans interruption (renouvellements) : on remonte au premier.
  const tous = mandats.filter((x) => x.chambre === f.chambre).sort((a, b) => b.debut.localeCompare(a.debut));
  let debut = m[0]?.debut ?? f.premier_mandat;
  for (const x of tous) if (x.fin && debut && Math.abs(new Date(debut).getTime() - new Date(x.fin).getTime()) < 5 * 86400_000) debut = x.debut;
  return debut;
}

function periodeMandat(m: Mandat): string {
  return libellePeriode({ debut: m.debut, debut_connu: true, fin: m.fin, fin_connue: !!m.fin, en_cours: !m.fin });
}

// Élu absent du référentiel (cas rare) : fiche réduite d'après les données de collaborateurs.
async function FicheSimple({ id }: { id: string }) {
  const e = await eluDepuisId(id).catch(() => null);
  if (!e) notFound();
  const [collabs, mouvements] = await Promise.all([equipe(e), mouvementsElu(e, 5)]);
  const officiel = lienOfficiel(e);
  return (
    <>
      <p className="meta">{CHAMBRE_LONG[e.chambre]}</p>
      <h1>{nomAffiche(e.nom)}</h1>
      <p className="lead">{e.groupe ? `Groupe ${e.groupe}. ` : ""}{officiel && <a href={officiel}>Fiche officielle</a>}</p>
      <h2>Collaborateurs</h2>
      <table className="stats stats-zebres">
        <thead><tr><th>Collaborateur</th><th>Fonction</th></tr></thead>
        <tbody>
          {collabs.map((c, i) => (
            <tr key={i}>
              <td>
                {c.collab_cle ? (
                  <a href={`/collab/k/${encodeURIComponent(c.collab_cle)}`}>{prenomNom(c.collab_prenom, c.collab_nom)}</a>
                ) : (
                  <>{prenomNom(c.collab_prenom, c.collab_nom)} <span className="meta">({MENTION_ANONYMISE})</span></>
                )}
              </td>
              <td>{c.fonction || "Collaborateur"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Derniers mouvements</h3>
      <ListeMouvements mouvements={mouvements} />
    </>
  );
}
