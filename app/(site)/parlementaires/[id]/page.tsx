import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import ListeMouvements from "@/app/_components/ListeMouvements";
import Partage from "@/app/_components/Partage";
import Photo from "@/app/_components/Photo";
import PubGoogle from "@/app/_components/PubGoogle";
import { eluDepuisFiche, eluDepuisId, equipe, lienOfficiel, mouvementsElu, statsElu } from "@/lib/elus";
import { contactsElu, permanencesElu } from "@/lib/coordonnees";
import OngletsFiche from "@/app/_components/OngletsFiche";
import BarreLateraleFiche from "@/app/_components/BarreLateraleFiche";
import CoordonneeProtegee from "@/app/_components/CoordonneeProtegee";
import BadgeSource from "@/app/_components/BadgeSource";
import { NOTES_COLLAB, SourcesNoteCollab } from "@/lib/notesCollab";
import { FONCTIONS_SOCIETES } from "@/lib/exclusions";
import { CODE_CHAMBRE, CREDIT, photoAbsolue, urlLicence } from "@/lib/media";
import { CHAMBRE_LONG, prenomNomUsuel, nomUsuel } from "@/lib/format";
import { chevauche, fusionner, groupesDuMandat, libellePeriode, moisAnnee, siglesSuccessifs } from "@/lib/periodes";
import { collaborateurDeLaPersonne, fonctionsGouvernement, parlementaireDepuisId, periodesElu, personne, type Appartenance, type Mandat, type Ministre, type Parlementaire } from "@/lib/referentiel";
import { partFemmes, pct, tauxTurnover } from "@/lib/stats";
import { hrefCommission, hrefGroupe, hrefDepartement, hrefParti, sansGroupe } from "@/lib/collectifs";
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
const P_LANDMARK = "M3 21h18M5 18h14M7 18v-6M12 18v-6M17 18v-6M3 9l9-6 9 6H3Z";
const Svg = ({ d }: { d: string }) => (
  <svg className="icone-coord" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
);

// Logos de marques des réseaux sociaux (v3) : tracés monochromes officiels
// (X, Bluesky et Telegram repris de ReseauxSociaux.tsx), colorés par
// currentColor, encre de la charte au repos, bleu interactif au survol. Les
// noms des plateformes restent dans le HTML (span sr-only) pour les lecteurs
// d'écran et le référencement ; pas d'approximation typographique.
const LOGO_RESEAU: Record<string, string> = {
  Facebook: '<path d="M24 12.1C24 5.4 18.6 0 12 0S0 5.4 0 12.1C0 18.2 4.4 23.2 10.1 24v-8.4h-3v-3.5h3V9.5c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9v2.2h3.3l-.5 3.5h-2.8V24C19.6 23.2 24 18.2 24 12.1z"/>',
  X: '<path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.4l-5-7.5L5.2 22H2l8.2-9.4L.8 2h6.6l4.6 6.9L18.9 2Zm-1.1 18h1.7L6.5 4H4.7z"/>',
  Instagram: '<rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.6" cy="6.5" r="1.2"/>',
  LinkedIn: '<path fill-rule="evenodd" d="M3 2h18a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Zm3 7v9h3V9H6Zm1.5-4A1.7 1.7 0 1 0 7.5 8a1.7 1.7 0 0 0 0-3Zm3.5 4v9h3v-4.9c0-2.4 3-2.6 3 0V18h3v-5.5c0-4-4.2-4.8-6-2.6V9Z"/>',
  YouTube: '<path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8ZM9.6 15.6V8.4L15.8 12z"/>',
  Bluesky: '<path d="M12 10.8C10.9 8.6 7.9 4.5 5.1 2.5 2.4.6 1.4 1 1 1.3.5 1.6.4 2.5.4 3c0 .6.3 5.5.5 6.2.7 2.6 3.2 3.5 5.6 3.2-3.5.5-6.6 1.8-2.5 6.4 4.5 4.7 6.2-1 8-4.4 1.8 3.4 3.5 9.1 8 4.4 4.1-4.6 1-5.9-2.5-6.4 2.4.3 4.9-.6 5.6-3.2.2-.7.5-5.6.5-6.2 0-.5-.1-1.4-.6-1.7-.4-.3-1.4-.7-4.1 1.2-2.8 2-5.8 6.1-6.9 8.3Z"/>',
  TikTok: '<path d="M14 2h3c.4 3 2 4.8 5 5v3a9 9 0 0 1-5-1.8V16a6.5 6.5 0 1 1-6.5-6.5h1v3.2a3.3 3.3 0 1 0 2.5 3.2z"/>',
  Threads: '<path d="M17.9 7.7c-.8-3.2-2.9-5-6.1-5C6.5 2.7 3.5 6.3 3.5 12s3.2 9.3 8.4 9.3c4.5 0 7.8-2.4 7.8-6 0-3.4-3-5.3-6.8-5.3-3.1 0-5.3 1.5-5.3 3.7 0 2.1 1.7 3.3 3.7 3.3 3.2 0 4.9-2.6 4.9-6.4 0-3.2-1.4-4.7-4.1-4.7-1.8 0-3 .8-3.7 1.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  Telegram: '<path d="M21.8 3.2 2.4 10.7c-1.3.5-1.3 1.2-.2 1.5l5 1.6 11.6-7.3c.5-.3 1-.1.6.2l-9.4 8.5-.4 5c.6 0 .8-.3 1.1-.6l2.4-2.3 5 3.7c.9.5 1.5.2 1.7-.9l3.3-15.5c.3-1.3-.5-1.8-1.3-1.4Z"/>',
  Mastodon: '<path d="M480,173.59c0-104.13-68.26-134.65-68.26-134.65C377.3,23.15,318.2,16.5,256.8,16h-1.51c-61.4.5-120.46,7.15-154.88,22.94,0,0-68.27,30.52-68.27,134.65,0,23.85-.46,52.35.29,82.59C34.91,358,51.11,458.37,145.32,483.29c43.43,11.49,80.73,13.89,110.76,12.24,54.47-3,85-19.42,85-19.42l-1.79-39.5s-38.93,12.27-82.64,10.77c-43.31-1.48-89-4.67-96-57.81a108.44,108.44,0,0,1-1-14.9,558.91,558.91,0,0,0,96.39,12.85c32.95,1.51,63.84-1.93,95.22-5.67,60.18-7.18,112.58-44.24,119.16-78.09C480.84,250.42,480,173.59,480,173.59ZM399.46,307.75h-50V185.38c0-25.8-10.86-38.89-32.58-38.89-24,0-36.06,15.53-36.06,46.24v67H231.16v-67c0-30.71-12-46.24-36.06-46.24-21.72,0-32.58,13.09-32.58,38.89V307.75h-50V181.67q0-38.65,19.75-61.39c13.6-15.15,31.4-22.92,53.51-22.92,25.58,0,44.95,9.82,57.75,29.48L256,147.69l12.45-20.85c12.81-19.66,32.17-29.48,57.75-29.48,22.11,0,39.91,7.77,53.51,22.92Q399.5,143,399.46,181.67Z"/>',
};
const VIEWBOX_RESEAU: Record<string, string> = { Mastodon: "0 0 512 512" };
const LogoOuNom = ({ plateforme }: { plateforme: string }) =>
  LOGO_RESEAU[plateforme] ? (
    <svg viewBox={VIEWBOX_RESEAU[plateforme] ?? "0 0 24 24"} aria-hidden="true" dangerouslySetInnerHTML={{ __html: LOGO_RESEAU[plateforme] }} />
  ) : (
    <span className="nom-reseau" aria-hidden="true">{plateforme}</span>
  );

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = decodeURIComponent((await params).id);
  const f = await parlementaireDepuisId(id).catch(() => null);
  if (f) {
    const nom = prenomNomUsuel(f.prenom, f.nom);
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
  return e ? { title: `${nomUsuel(e.nom)} : son équipe` } : { title: "Parlementaire" };
}

// Intitulé du lien vers la fiche officielle, adapté à la chambre (v4 : la
// chambre n'est plus devinée par l'utilisateur, elle est dite).
const LIBELLE_LIEN_OFFICIEL: Record<string, string> = {
  assemblee: "Voir la fiche sur le site de l'Assemblée nationale",
  senat: "Voir la fiche sur le site du Sénat",
  europarl: "Voir la fiche sur le site du Parlement européen",
};

const TITRE: Record<string, [string, string]> = {
  assemblee: ["Député", "Députée"], senat: ["Sénateur", "Sénatrice"], europarl: ["Député européen", "Députée européenne"],
};
const titre = (f: Pick<Parlementaire, "chambre" | "civilite">) => TITRE[f.chambre][f.civilite === "Mme" ? 1 : 0];
const ancien = (f: Pick<Parlementaire, "civilite">) => (f.civilite === "Mme" ? "Ancienne" : "Ancien");

// Commissions et délégations : libellé cliquable vers la fiche de l'organe
// (v4, maillage interne), en texte si l'adresse n'est pas résolue.
function ListeOrganes({ items }: { items: Appartenance[] }) {
  if (!items.length) return null;
  return (
    <ul className="organes">
      {items.map((a, i) => {
        const href = hrefCommission(a.chambre, a.libelle);
        return (
          <li key={`${a.code}-${a.debut}-${i}`}>
            {href ? <a href={href}>{a.libelle}</a> : a.libelle}
            {a.fonction && a.fonction.toLowerCase() !== "membre" && <span className="puce">{a.fonction}</span>}
            <span className="meta">, {a.fin ? `${moisAnnee(a.debut)} à ${moisAnnee(a.fin)}` : `depuis ${moisAnnee(a.debut)}`}</span>
          </li>
        );
      })}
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
  // Charte v4 : les noms de famille s'affichent en casse usuelle (« Mathilde
  // Panot »), plus de majuscules forcées, sur toute la fiche.
  const nom = prenomNomUsuel(f.prenom, f.nom);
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
  const nomSuppleant = f.suppleant || (ficheSuppleant ? prenomNomUsuel(ficheSuppleant.prenom, ficheSuppleant.nom) : "");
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

  // Onglet Contacts (v3) : coordonnées classées par provenance, comme dans la
  // carte latérale, plutôt que par type : « Coordonnées institutionnelles »,
  // « Recensé par DataParl' », puis permanences. La légende des sources et le
  // signalement vivent dans la colonne latérale de cet onglet
  // (BarreLateraleFiche), sans être répétés ici.
  // Coordonnées hors réseaux sociaux, par provenance : la section ne s'affiche
  // que si elle a des coordonnées à montrer (les réseaux vivent dans leur
  // propre rubrique, référentiel unique).
  const coordonneesInstitution = contacts.filter((c) => c.source_type === "institutionnelle" && c.type !== "reseau_social");
  const coordonneesCollectees = contacts.filter((c) => c.source_type !== "institutionnelle" && c.type !== "reseau_social");
  // Référentiel unique des réseaux sociaux (v4) : un compte n'apparaît qu'une
  // fois (clé : URL publique), quelle que soit sa provenance ; la source
  // institutionnelle prime, l'ordre est alphabétique par plateforme puis URL.
  // Le même composant sert la carte latérale et l'onglet Contacts.
  const reseauxUniques = (() => {
    const parUrl = new Map<string, (typeof reseaux)[number]>();
    for (const r of [...reseaux].sort((a, b) =>
      (a.source_type === "institutionnelle" ? 0 : 1) - (b.source_type === "institutionnelle" ? 0 : 1))) {
      const cle = r.valeur_publique || r.id;
      if (!parUrl.has(cle)) parUrl.set(cle, r);
    }
    return [...parUrl.values()].sort((a, b) =>
      (a.plateforme ?? "").localeCompare(b.plateforme ?? "", "fr") ||
      (a.valeur_publique ?? "").localeCompare(b.valeur_publique ?? "", "fr"));
  })();
  const libelleType = (c: (typeof contacts)[number]) =>
    c.type === "email" ? "Adresse e-mail" : c.type === "fax" ? "Fax" : c.type === "telephone" ? "Téléphone"
      : c.type === "formulaire" ? "Formulaire de contact" : c.type === "site_web" ? "Site internet" : c.plateforme || "Réseau social";
  const ligneContact = (c: (typeof contacts)[number]) =>
    c.type === "email" || c.type === "telephone" || c.type === "fax" ? (
      <CoordonneeProtegee
        key={c.id}
        contact={{ id: c.id, type: c.type, libelle: c.libelle || libelleType(c), sourceNom: c.source_nom, sourceUrl: c.source_url }}
      />
    ) : c.type === "reseau_social" ? null : (
      <p className="ligne-contact-libre" key={c.id}>
        <strong>{libelleType(c)}</strong>{" "}
        <a href={c.valeur_publique ?? "#"} target="_blank" rel="noopener noreferrer">{domaineDe(c.valeur_publique)}</a>
      </p>
    );
  // Logos de marques du référentiel unique : la provenance de chaque compte
  // reste individuelle, dans les attributs accessibles (le logo 36 px ne peut
  // pas porter de badge visuel lisible).
  const logosReseaux = (liste: typeof reseaux) => (
    <ul className="logo-reseaux">
      {liste.map((c, i) => {
        // Plateforme normative d'affichage : la colonne est normalement
        // renseignée pour un réseau social, le repli évite un « null » dans
        // les attributs accessibles (title, aria-label) si elle ne l'est pas.
        const nomPlateforme = c.plateforme ?? "Réseau social";
        const provenance = c.source_type === "institutionnelle" ? "source institutionnelle" : "recensé par DataParl'";
        const suffixe = liste.findIndex((x) => x.plateforme === c.plateforme) < i
          ? ` (${typeCompteCourt(c.libelle ?? "") || nomPlateforme})`
          : "";
        return (
          <li key={c.id}>
            <a className="logo-reseau" href={c.valeur_publique ?? "#"} target="_blank" rel="noopener noreferrer"
              title={`${nomPlateforme}${suffixe} (${provenance})`} aria-label={`${nomPlateforme}${suffixe} de ${nom} (${provenance})`}>
              <LogoOuNom plateforme={nomPlateforme} />
              <span className="sr-only">{nomPlateforme}{suffixe}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );

  const panneauContacts = contacts.length === 0 && permanences.length === 0 ? (
    <>
      <h2>Contacter {leLa}</h2>
      <p className="meta">Aucune coordonnée publique confirmée n'est recensée pour ce mandat.</p>
    </>
  ) : (
    <>
      <h2>Contacter {leLa}</h2>

      {coordonneesInstitution.length > 0 && (
        <section aria-labelledby="titre-coordonnees-institution">
          <h3 id="titre-coordonnees-institution">Coordonnées institutionnelles <BadgeSource origine="institutionnelle" compact /></h3>
          <p className="meta">Informations directement publiées par la chambre parlementaire.</p>
          {coordonneesInstitution.map(ligneContact)}
        </section>
      )}

      {coordonneesCollectees.length > 0 && (
        <section aria-labelledby="titre-coordonnees-collectees">
          <h3 id="titre-coordonnees-collectees">Recensé par DataParl&apos; <BadgeSource origine="dataparl" compact /></h3>
          <p className="meta">Collecte complémentaire à partir de sources publiques, vérifiée avant publication.</p>
          {coordonneesCollectees.map(ligneContact)}
        </section>
      )}

      {reseauxUniques.length > 0 && (
        <section aria-labelledby="titre-reseaux-sociaux">
          <h3 id="titre-reseaux-sociaux">Réseaux sociaux</h3>
          {logosReseaux(reseauxUniques)}
        </section>
      )}

      {permanences.length > 0 && (
        <section aria-labelledby="titre-permanences-fiche">
          <h3 id="titre-permanences-fiche">Permanences parlementaires</h3>
          <p className="meta">Adresses professionnelles ouvertes au public.</p>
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
  const sitesWebInstitution = sitesWeb.filter((c) => c.source_type === "institutionnelle");
  const sitesWebCollectes = sitesWeb.filter((c) => c.source_type !== "institutionnelle");
  const formulairesInstitution = formulaires.filter((c) => c.source_type === "institutionnelle");
  const formulairesCollectes = formulaires.filter((c) => c.source_type !== "institutionnelle");
  const libelleTelephone = (telephonePrincipal?.libelle ?? "").startsWith("Permanence") ? "Téléphone de permanence" : "Téléphone";
  const aContacter = !!(courrielPrincipal || telephonePrincipal || sitesWeb.length > 0 || reseauxUniques.length > 0 || permanences.length > 0 || formulaires.length > 0);
  // La carte ne montre que quelques coordonnés par méthode (l'onglet Contacts
  // liste tout) : chaque groupe n'apparaît que s'il a quelque chose à montrer.
  const aInstitution = !!(courrielInstitution || telephoneInstitution || sitesWebInstitution.length > 0 || formulairesInstitution.length > 0);
  const aCollecte = !!(courrielCollecte || telephoneCollecte || sitesWebCollectes.length > 0 || formulairesCollectes.length > 0 || permanences.length > 0);
  const carteContacter = aContacter ? (
    <section className="carte-contacter" aria-labelledby="titre-contacter">
      <h2 id="titre-contacter">Contacter {leLa}</h2>
      {aInstitution && (
        <div className="groupe-source">
          <p className="etiquette-source">Source institutionnelle</p>
          {courrielInstitution && (
            <CoordonneeProtegee
              compact
              contact={{ id: courrielInstitution.id, type: courrielInstitution.type, libelle: "Adresse e-mail", sourceNom: courrielInstitution.source_nom, sourceUrl: courrielInstitution.source_url }}
            />
          )}
          {telephoneInstitution && (
            <CoordonneeProtegee
              compact
              contact={{ id: telephoneInstitution.id, type: telephoneInstitution.type, libelle: libelleTelephone, sourceNom: telephoneInstitution.source_nom, sourceUrl: telephoneInstitution.source_url }}
            />
          )}
          {sitesWebInstitution.length > 0 && (
            <div className="methode-contact">
              <p className="ligne-methode">
                <span className="icone-coord-frame" aria-hidden="true"><Svg d={P_GLOBE} /></span>
                <span className="texte-coordonnee"><strong>Site internet</strong></span>
              </p>
              <ul className="domaines-site">
                {sitesWebInstitution.slice(0, 2).map((c) => (
                  <li key={c.id}>
                    <a href={c.valeur_publique ?? "#"} target="_blank" rel="noopener noreferrer">{domaineDe(c.valeur_publique)}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {formulairesInstitution.length > 0 && (
            <div className="methode-contact">
              <p className="ligne-methode">
                <span className="icone-coord-frame" aria-hidden="true"><Svg d={P_MAIL} /></span>
                <span className="texte-coordonnee"><strong>Formulaire de contact</strong></span>
              </p>
              <ul className="domaines-site">
                {formulairesInstitution.slice(0, 2).map((c) => (
                  <li key={c.id}>
                    <a href={c.valeur_publique ?? "#"} target="_blank" rel="noopener noreferrer">{domaineDe(c.valeur_publique)}</a>
                  </li>
                ))}
              </ul>
            </div>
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
            />
          )}
          {telephoneCollecte && (
            <CoordonneeProtegee
              compact
              contact={{ id: telephoneCollecte.id, type: telephoneCollecte.type, libelle: libelleTelephone, sourceNom: telephoneCollecte.source_nom, sourceUrl: telephoneCollecte.source_url }}
            />
          )}
          {sitesWebCollectes.length > 0 && (
            <div className="methode-contact">
              <p className="ligne-methode">
                <span className="icone-coord-frame" aria-hidden="true"><Svg d={P_GLOBE} /></span>
                <span className="texte-coordonnee"><strong>Site internet</strong></span>
              </p>
              <ul className="domaines-site">
                {sitesWebCollectes.slice(0, 2).map((c) => (
                  <li key={c.id}>
                    <a href={c.valeur_publique ?? "#"} target="_blank" rel="noopener noreferrer">{domaineDe(c.valeur_publique)}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {formulairesCollectes.length > 0 && (
            <div className="methode-contact">
              <p className="ligne-methode">
                <span className="icone-coord-frame" aria-hidden="true"><Svg d={P_MAIL} /></span>
                <span className="texte-coordonnee"><strong>Formulaire de contact</strong></span>
              </p>
              <ul className="domaines-site">
                {formulairesCollectes.slice(0, 2).map((c) => (
                  <li key={c.id}>
                    <a href={c.valeur_publique ?? "#"} target="_blank" rel="noopener noreferrer">{domaineDe(c.valeur_publique)}</a>
                  </li>
                ))}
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
      {reseauxUniques.length > 0 && (
        <div className="methode-contact">
          <p className="ligne-methode">
            <span className="icone-coord-frame" aria-hidden="true"><Svg d={P_GLOBE} /></span>
            <span className="texte-coordonnee"><strong>Réseaux sociaux</strong></span>
          </p>
          {logosReseaux(reseauxUniques)}
        </div>
      )}
    </section>
  ) : null;

  // Colonne latérale (v4) : la carte « Contacter » s'affiche partout sauf sur
  // l'onglet Contacts, qui liste déjà toutes les coordonnées dans la colonne
  // principale : cet onglet montre la légende des sources et le signalement
  // à la place (BarreLateraleFiche suit l'onglet actif, sans doublon). Les
  // repères ont fusionné avec les informations institutionnelles de la vue
  // d'ensemble (v4).
  const lateraleContacts = (
    <>
      <section className="carte-laterale comprendre-sources" aria-labelledby="titre-comprendre-sources">
        <h2 id="titre-comprendre-sources">Comprendre les sources</h2>
        <div className="legende-source">
          <span className="icone-coord-frame" aria-hidden="true"><Svg d={P_LANDMARK} /></span>
          <div>
            <h3>Source institutionnelle</h3>
            <p>Informations directement publiées par une chambre parlementaire.</p>
          </div>
        </div>
        <div className="legende-source">
          <span className="sigma-legende" aria-hidden="true">Σ</span>
          <div>
            <h3>Recensé par DataParl&apos;</h3>
            <p>Informations complémentaires retrouvées dans des sources publiques et vérifiées avant publication.</p>
          </div>
        </div>
      </section>
      <section className="carte-laterale" aria-labelledby="titre-signaler">
        <h2 id="titre-signaler">Une information incorrecte ?</h2>
        <p className="meta">Aidez-nous à tenir les coordonnées de {leLa} à jour.</p>
        <a className="bouton-coordonnee" href="/contact">Signaler une erreur</a>
      </section>
    </>
  );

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
              <a className="kpi vigi" href="/vigiparl">
                <span>VigiParl&apos;</span>
                <strong>–</strong>
                <small>renouvellement : suivi repris le 8 octobre 2026, taux disponible avec 12 mois de recul</small>
              </a>
            ) : (
              <a className="kpi vigi" href="/vigiparl">
                <span>VigiParl&apos;</span>
                <strong>{pct(tauxTurnover(stats))}</strong>
                <small>renouvellement sur 12 mois{stats.departs_12m > 0 ? `, ${stats.departs_12m} départ${stats.departs_12m > 1 ? "s" : ""}` : ""}</small>
              </a>
            )}
            <a className="kpi mixi" href="/mixiparl">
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
                    <p className="meta" style={{ marginTop: 0 }}>Données publiées par la chambre parlementaire.</p>
                    <dl>
                      <div className="ligne-repere"><dt>Chambre</dt><dd>{CHAMBRE_LONG[f.chambre]}</dd></div>
                      {periodeAffichee && <div className="ligne-repere"><dt>Mandat</dt><dd>{periodeAffichee}</dd></div>}
                      {f.chambre === "assemblee" && f.circonscription && (
                        <div className="ligne-repere"><dt>Circonscription</dt><dd>{ordinaux(f.circonscription)}</dd></div>
                      )}
                      {f.chambre === "senat" && (f.departement || f.circonscription) && (
                        <div className="ligne-repere"><dt>Département</dt><dd>{f.departement || f.circonscription}</dd></div>
                      )}
                      {dernierGroupe && (
                        <div className="ligne-repere">
                          <dt>{f.actif ? "Groupe parlementaire" : "Dernier groupe"}</dt>
                          <dd>{dernierGroupe.sigle || dernierGroupe.libelle}</dd>
                        </div>
                      )}
                      {organesEnCours.length > 0 && (
                        <div className="ligne-repere ligne-organes">
                          <dt>Commission{organesEnCours.length > 1 ? "s" : ""} en cours</dt>
                          <dd><ListeOrganes items={organesEnCours} /></dd>
                        </div>
                      )}
                      {f.date_naissance && <div className="ligne-repere"><dt>Date de naissance</dt><dd>{jourMoisAnnee(f.date_naissance)}</dd></div>}
                      {f.date_deces && <div className="ligne-repere"><dt>Décès</dt><dd>{jourMoisAnnee(f.date_deces)}</dd></div>}
                      {f.elu_id && <div className="ligne-repere"><dt>Identifiant</dt><dd>{f.elu_id}</dd></div>}
                    </dl>
                    {f.url_officielle && (
                      <p className="meta">
                        <a href={f.url_officielle} target="_blank" rel="noopener noreferrer">{LIBELLE_LIEN_OFFICIEL[f.chambre]} ↗</a>
                      </p>
                    )}
                  </section>

                  <PubGoogle />
                </>
              ),
              parcours: (
                <>
                  <h2>Parcours parlementaire et gouvernemental</h2>
                  {resumeFiche && <p className="lead">{resumeFiche}.</p>}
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
                      ? <a href={`/parlementaires/${encodeURIComponent(remplace.slug)}`}>{prenomNomUsuel(remplace.prenom, remplace.nom)}</a>
                      : prenomNomUsuel(remplace.prenom, remplace.nom)}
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
        {f.url_officielle && (
          <p className="meta">
            <a href={f.url_officielle} target="_blank" rel="noopener noreferrer">{LIBELLE_LIEN_OFFICIEL[f.chambre]} ↗</a>
          </p>
        )}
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
                          <a href={`/collab/k/${encodeURIComponent(c.collab_cle)}`}>{prenomNomUsuel(c.collab_prenom, c.collab_nom)}</a>
                        ) : (
                          <>{prenomNomUsuel(c.collab_prenom, c.collab_nom)} <span className="meta">({MENTION_ANONYMISE})</span></>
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

        <BarreLateraleFiche defaut={carteContacter} contacts={lateraleContacts} />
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
      <h1>{nomUsuel(e.nom)}</h1>
      <p className="lead">{e.groupe ? `Groupe ${e.groupe}. ` : ""}{officiel && <a href={officiel}>Fiche officielle</a>}</p>
      <h2>Collaborateurs</h2>
      <table className="stats stats-zebres">
        <thead><tr><th>Collaborateur</th><th>Fonction</th></tr></thead>
        <tbody>
          {collabs.map((c, i) => (
            <tr key={i}>
              <td>
                {c.collab_cle ? (
                  <a href={`/collab/k/${encodeURIComponent(c.collab_cle)}`}>{prenomNomUsuel(c.collab_prenom, c.collab_nom)}</a>
                ) : (
                  <>{prenomNomUsuel(c.collab_prenom, c.collab_nom)} <span className="meta">({MENTION_ANONYMISE})</span></>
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
