// Pages commission : référentiel éditorial des commissions permanentes des
// trois chambres. Les domaines de compétence ne sont pas dans la base (le
// libellé seul y figure) : ils viennent des règlements et sites officiels
// (article 36 du Règlement de l'Assemblée nationale, pages « périmètre de
// compétences » du Sénat, intitulés officiels du Parlement européen).
//
// Les clés sont les libellés exacts de la base ; la résolution se fait par
// slug (slugOrgane), indifférent aux accents et apostrophes. Sans entrée
// (commissions d'enquête, spéciales, délégations, offices, missions), la
// page reste exacte : pas de description, pas de lien institutionnel.
//
// Module pur, sans « server-only », pour être testé hors Next.

import { slugOrgane } from "./collectifs";

export type EditorialCommission = {
  // Thématique éditoriale : regroupement de l'annuaire des commissions
  // (filtre, carte, glyphe du logo). Sept familles, les mêmes partout.
  theme?: string;
  // Une ligne courte, affichée sous le titre de la fiche (en-tête compact).
  resume?: string;
  // Domaines de compétence détaillés, affichés dans la fiche et les métadonnées.
  desc: string;
  // Page officielle de la commission.
  urlOfficielle: string;
  // Commission permanente au sens du règlement de la chambre (le Sénat
  // précise que sa commission des affaires européennes ne l'est pas).
  permanent?: boolean;
  // Texte de la carte « Rôle » quand il déroge au rôle commun de la chambre.
  role?: string;
};

// Rôle commun des commissions d'une chambre (carte « Rôle de la commission »).
export const ROLE_CHAMBRE: Record<string, string> = {
  assemblee:
    "Commission permanente de l'Assemblée nationale. Elle examine en son sein les projets et propositions de loi relevant de son domaine : depuis la révision constitutionnelle de 2008, c'est le texte qu'elle adopte qui est discuté en séance publique. Elle participe aussi au contrôle de l'action du Gouvernement et à l'information des députés.",
  senat:
    "Commission permanente du Sénat. Elle examine les projets et propositions de loi relevant de son domaine, dont le texte issu de ses travaux est discuté en séance, et participe au contrôle du Gouvernement et à l'information des sénateurs. Ses réunions sont publiques et se tiennent en principe le mercredi matin.",
  europarl:
    "Commission permanente du Parlement européen. Elle prépare les rapports législatifs et les avis soumis au vote en séance plénière, tient des auditions publiques et suit, dans son domaine, l'exécution du budget de l'Union. Son bureau est élu pour deux ans et demi.",
};

// Même rôle, en une ligne : note de bas de la vue d'ensemble.
export const ROLE_COURT: Record<string, string> = {
  assemblee: "Elle examine les textes de son domaine, en amont de la séance publique, et contrôle l'action du Gouvernement.",
  senat: "Elle examine les textes de son domaine, contrôle le Gouvernement et informe les sénateurs.",
  europarl: "Elle prépare les textes soumis au vote en plénière et tient des auditions publiques.",
};

const ASSEMBLEE: Record<string, EditorialCommission> = {
  // Article 36 du Règlement : domaines de compétence, pages officielles
  // assemblee-nationale.fr/dyn/17/organes/commissions-permanentes/{page}.
  "Commission des affaires culturelles et de l'éducation": {
    theme: "Culture et éducation",
    resume: "Enseignement, recherche, jeunesse, sports, culture et communication.",
    desc: "Enseignement scolaire et supérieur, recherche, jeunesse, sports, activités artistiques et culturelles, communication, propriété intellectuelle.",
    urlOfficielle: "https://www.assemblee-nationale.fr/dyn/17/organes/commissions-permanentes/affaires-culturelles",
    permanent: true,
  },
  "Commission des affaires économiques": {
    theme: "Économie et finances",
    resume: "Agriculture, énergie, industrie, consommation, commerce, poste, tourisme et logement.",
    desc: "Agriculture et pêche, énergie et industries, recherche appliquée et innovation, consommation, commerce intérieur et extérieur, poste et communications électroniques, tourisme, urbanisme et logement.",
    urlOfficielle: "https://www.assemblee-nationale.fr/dyn/17/organes/commissions-permanentes/affaires-economiques",
    permanent: true,
  },
  "Commission des affaires sociales": {
    theme: "Social et santé",
    resume: "Emploi, santé, solidarité, famille et protection sociale.",
    desc: "Emploi et relations du travail, formation professionnelle, santé et solidarité, personnes âgées, personnes handicapées, famille, protection sociale, lois de financement de la sécurité sociale, insertion et égalité des chances.",
    urlOfficielle: "https://www.assemblee-nationale.fr/dyn/17/organes/commissions-permanentes/affaires-sociales",
    permanent: true,
  },
  "Commission du développement durable et de l'aménagement du territoire": {
    theme: "Environnement et territoires",
    resume: "Transports, équipement, environnement et aménagement du territoire.",
    desc: "Aménagement du territoire, construction, transports, équipement, infrastructures, travaux publics, environnement et chasse.",
    urlOfficielle: "https://www.assemblee-nationale.fr/dyn/17/organes/commissions-permanentes/developpement-durable",
    permanent: true,
  },
  "Commission de la défense nationale et des forces armées": {
    theme: "Défense et sécurité",
    resume: "Défense nationale, forces armées et industries de défense.",
    desc: "Organisation générale de la défense, liens entre l'armée et la Nation, coopération et assistance militaire, questions stratégiques, industries de défense, personnels civils et militaires des armées, gendarmerie, justice militaire, anciens combattants.",
    urlOfficielle: "https://www.assemblee-nationale.fr/dyn/17/organes/commissions-permanentes/defense",
    permanent: true,
  },
  "Commission des affaires étrangères": {
    theme: "Europe et international",
    resume: "Politique étrangère et européenne, coopération et francophonie.",
    desc: "Politique étrangère et européenne, traités et accords internationaux, organisations internationales, coopération et développement, francophonie, relations culturelles internationales.",
    urlOfficielle: "https://www.assemblee-nationale.fr/dyn/17/organes/commissions-permanentes/affaires-etrangeres",
    permanent: true,
  },
  "Commission des finances, de l'économie générale et du contrôle budgétaire": {
    theme: "Économie et finances",
    resume: "Budget, fiscalité, comptes publics et politique économique.",
    desc: "Finances publiques, lois de finances et de programmation des finances publiques, contrôle de l'exécution du budget, fiscalité locale, conjoncture économique, politique monétaire, banques, assurances, domaine et participations de l'État.",
    urlOfficielle: "https://www.assemblee-nationale.fr/dyn/17/organes/commissions-permanentes/finances",
    permanent: true,
  },
  "Commission des lois constitutionnelles, de la législation et de l'administration générale de la République": {
    theme: "Droit et institutions",
    resume: "Lois constitutionnelles, libertés publiques, droit et administration générale.",
    desc: "Lois constitutionnelles et organiques, Règlement, droit électoral, libertés publiques, droits fondamentaux, sécurité, droit administratif, fonction publique, organisation judiciaire, droit civil, commercial et pénal, administration générale et territoriale, collectivités territoriales.",
    urlOfficielle: "https://www.assemblee-nationale.fr/dyn/17/organes/commissions-permanentes/lois",
    permanent: true,
  },
};

const SENAT: Record<string, EditorialCommission> = {
  // Règlement du Sénat (art. 7) et pages « périmètre / champ de
  // compétences » de senat.fr/travaux-parlementaires/commissions.
  "Commission des affaires économiques": {
    theme: "Économie et finances",
    resume: "Agriculture, énergie, entreprise, logement et espace.",
    desc: "Agriculture et pêche, forêt et chasse, énergie, industrie, entreprise et innovation, consommation, commerce intérieur et extérieur, communications électroniques, poste, tourisme, logement, espace.",
    urlOfficielle: "https://www.senat.fr/travaux-parlementaires/commissions/commission-des-affaires-economiques.html",
    permanent: true,
  },
  "Commission des affaires étrangères": {
    theme: "Europe et international",
    resume: "Politique étrangère, défense, traités et coopération.",
    desc: "Politique étrangère et de défense : elle examine notamment les projets de loi de ratification des traités et accords internationaux, la coopération et les questions stratégiques.",
    urlOfficielle: "https://www.senat.fr/travaux-parlementaires/commissions/commission-des-affaires-etrangeres-de-la-defense-et-des-forces-armees.html",
    permanent: true,
  },
  "Commission des affaires sociales": {
    theme: "Social et santé",
    resume: "Travail, santé, sécurité sociale et solidarité.",
    desc: "Droit du travail et formation professionnelle, santé, politique familiale, sécurité sociale, aide et action sociales, solidarité et handicap, logement social, anciens combattants, lois de financement de la sécurité sociale.",
    urlOfficielle: "https://www.senat.fr/travaux-parlementaires/commissions/commission-des-affaires-sociales.html",
    permanent: true,
  },
  "Commission de l'aménagement du territoire et du développement durable": {
    theme: "Environnement et territoires",
    resume: "Territoires, environnement, transports et développement durable.",
    desc: "Aménagement du territoire, environnement, climat et prévention des risques, infrastructures, transports et équipement, développement des territoires.",
    urlOfficielle: "https://www.senat.fr/travaux-parlementaires/commissions/commission-de-lamenagement-du-territoire-et-du-developpement-durable.html",
    permanent: true,
  },
  "Commission de la culture": {
    theme: "Culture et éducation",
    resume: "Éducation, recherche, culture, communication et sport.",
    desc: "Éducation et enseignement supérieur, recherche, culture, communication, francophonie, sport, jeunesse et vie associative.",
    urlOfficielle: "https://www.senat.fr/travaux-parlementaires/commissions/commission-de-la-culture-de-leducation-et-de-la-communication.html",
    permanent: true,
  },
  "Commission des finances": {
    theme: "Économie et finances",
    resume: "Lois de finances, fiscalité et politique monétaire.",
    desc: "Exécution des lois de finances et des lois de programmation des finances publiques, fiscalité et finances locales, conjoncture économique et politique monétaire, banques, assurances et secteur financier. Son domaine couvre tous les départements ministériels.",
    urlOfficielle: "https://www.senat.fr/travaux-parlementaires/commissions/commission-des-finances.html",
    permanent: true,
  },
  "Commission des lois": {
    theme: "Droit et institutions",
    resume: "Droit, libertés, justice et collectivités territoriales.",
    desc: "Droit constitutionnel et électoral, libertés publiques, droit civil, pénal et administratif, organisation judiciaire, fonction publique, collectivités territoriales et outre-mer.",
    urlOfficielle: "https://www.senat.fr/travaux-parlementaires/commissions/commission-des-lois.html",
    permanent: true,
  },
  // Pas une commission permanente : elle s'ajoute aux sept, sans concurrencer
  // leur compétence sur les textes (ratifications, transpositions).
  "Commission des affaires européennes": {
    theme: "Europe et international",
    resume: "Action de la France dans l'Union européenne et subsidiarité.",
    desc: "Suivi de l'action de la France dans les institutions européennes : examen des projets d'actes de l'Union, résolutions européennes et contrôle du principe de subsidiarité. Les ratifications et transpositions restent du ressort des commissions permanentes.",
    urlOfficielle: "https://www.senat.fr/travaux-parlementaires/commissions/commission-des-affaires-europeennes.html",
    permanent: false,
    role: "Commission propre du Sénat, ajoutée aux sept commissions permanentes. Elle examine les projets d'actes de l'Union européenne soumis au Sénat, environ un millier par an, et peut prendre l'initiative d'une résolution européenne. Elle assure le lien avec le Parlement européen et les parlements nationaux.",
  },
};

const EUROPARL: Record<string, EditorialCommission> = {
  // Intitulés officiels du Parlement européen, pages
  // europarl.europa.eu/committees/fr/{sigle}/home.
  "Commission des affaires constitutionnelles": {
    theme: "Droit et institutions",
    resume: "Traités, réformes institutionnelles et droit électoral européen.",
    desc: "Traités et réformes institutionnelles, droit électoral européen, citoyenneté de l'Union.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/afco/home",
    permanent: true,
  },
  "Commission des affaires économiques et monétaires": {
    theme: "Économie et finances",
    resume: "Politique économique, monétaire et régulation financière.",
    desc: "Politique économique et monétaire, régulation financière, banques et stabilité financière.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/econ/home",
    permanent: true,
  },
  "Commission des affaires étrangères": {
    theme: "Europe et international",
    resume: "Politique étrangère, sécurité et droits de l'homme.",
    desc: "Politique étrangère et de sécurité commune, relations extérieures et droits de l'homme.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/afet/home",
    permanent: true,
  },
  "Commission des affaires juridiques": {
    theme: "Droit et institutions",
    resume: "Droit civil et commercial, société de l'information et marché intérieur.",
    desc: "Droit civil et commercial, société de l'information, droit du marché intérieur.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/juri/home",
    permanent: true,
  },
  "Commission de l'agriculture et du développement rural": {
    theme: "Culture et éducation",
    resume: "Agriculture et développement rural.",
    desc: "Agriculture et développement rural, politique agricole commune.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/agri/home",
    permanent: true,
  },
  "Commission des budgets": {
    theme: "Économie et finances",
    resume: "Budget annuel de l'Union et règles budgétaires.",
    desc: "Budget annuel de l'Union et règles budgétaires générales.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/budg/home",
    permanent: true,
  },
  "Commission du commerce international": {
    theme: "Économie et finances",
    resume: "Commerce international et accès aux marchés.",
    desc: "Commerce international, politique commerciale commune et accès aux marchés.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/inta/home",
    permanent: true,
  },
  "Commission du contrôle budgétaire": {
    theme: "Économie et finances",
    resume: "Contrôle de l'exécution du budget et lutte contre la fraude.",
    desc: "Contrôle de l'exécution du budget, lutte contre la fraude et protection des intérêts financiers de l'Union.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/cont/home",
    permanent: true,
  },
  "Commission de la culture et de l'éducation": {
    theme: "Culture et éducation",
    resume: "Culture, éducation, jeunesse, sport et médias.",
    desc: "Culture, éducation, jeunesse et sport, médias et politique audiovisuelle.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/cult/home",
    permanent: true,
  },
  "Commission du développement": {
    theme: "Europe et international",
    resume: "Développement, coopération et aide humanitaire.",
    desc: "Développement et coopération, aide humanitaire.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/deve/home",
    permanent: true,
  },
  "Commission du développement régional": {
    theme: "Environnement et territoires",
    resume: "Cohésion des territoires et fonds européens.",
    desc: "Politique régionale et de cohésion, fonds européens pour les territoires.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/regi/home",
    permanent: true,
  },
  "Commission des droits des femmes et de l'égalité des genres": {
    theme: "Droit et institutions",
    resume: "Droits des femmes et égalité des genres.",
    desc: "Droits des femmes et égalité des genres, dans l'Union et dans ses relations extérieures.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/femm/home",
    permanent: true,
  },
  "Commission des libertés civiles, de la justice et des affaires intérieures": {
    theme: "Droit et institutions",
    resume: "Justice, affaires intérieures, migration et protection des données.",
    desc: "Justice et affaires intérieures, migration, protection des données, libertés civiles.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/libe/home",
    permanent: true,
  },
  "Commission des pétitions": {
    theme: "Droit et institutions",
    resume: "Pétitions adressées au Parlement par les citoyens.",
    desc: "Pétitions adressées au Parlement européen par les citoyens.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/peti/home",
    permanent: true,
  },
  "Commission des transports et du tourisme": {
    theme: "Environnement et territoires",
    resume: "Transports, réseaux européens et tourisme.",
    desc: "Transports et tourisme, réseaux et mobilité européens.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/tran/home",
    permanent: true,
  },
  "Commission de l'emploi et des affaires sociales": {
    theme: "Social et santé",
    resume: "Emploi, dialogue social, protection sociale et formation.",
    desc: "Emploi et affaires sociales, dialogue social, protection sociale et formation professionnelle.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/empl/home",
    permanent: true,
  },
  "Commission de l'industrie, de la recherche et de l'énergie": {
    theme: "Économie et finances",
    resume: "Industrie, recherche et énergie, nucléaire civil compris.",
    desc: "Industrie, recherche et énergie, y compris le nucléaire civil (Euratom).",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/itre/home",
    permanent: true,
  },
  "Commission de la santé publique": {
    theme: "Social et santé",
    resume: "Santé publique, médicaments et systèmes de santé.",
    desc: "Santé publique, médicaments et systèmes de santé ; commission à part entière depuis janvier 2025.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/sant/home",
    permanent: true,
  },
  "Commission de la sécurité et de la défense": {
    theme: "Défense et sécurité",
    resume: "Politique de sécurité et de défense commune.",
    desc: "Politique de sécurité et de défense commune ; commission à part entière depuis janvier 2025.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/sede/home",
    permanent: true,
  },
  "Commission de l’environnement, du climat et de la sécurité alimentaire": {
    theme: "Environnement et territoires",
    resume: "Environnement, climat et sécurité alimentaire.",
    desc: "Environnement, climat, pollution de l'air et des eaux, sécurité alimentaire et santé animale et végétale.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/envi/home",
    permanent: true,
  },
  "Commission de la pêche": {
    theme: "Environnement et territoires",
    resume: "Pêche, aquaculture et politique commune de la pêche.",
    desc: "Pêche et politique commune de la pêche, aquaculture.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/pech/home",
    permanent: true,
  },
  "Commission du marché intérieur et de la protection des consommateurs": {
    theme: "Économie et finances",
    resume: "Marché intérieur et protection des consommateurs.",
    desc: "Marché intérieur, libre circulation des marchandises et services, protection des consommateurs.",
    urlOfficielle: "https://www.europarl.europa.eu/committees/fr/imco/home",
    permanent: true,
  },
};

const PAR_CHAMBRE: Record<string, Record<string, EditorialCommission>> = {
  assemblee: ASSEMBLEE,
  senat: SENAT,
  europarl: EUROPARL,
};

// Fiche éditoriale d'un organe, par chambre et libellé exact (résolution par
// slug, indifférente aux accents et apostrophes du libellé en base).
export function editorialOrgane(chambre: string, libelle: string): EditorialCommission | null {
  const table = PAR_CHAMBRE[chambre];
  if (!table) return null;
  const slug = slugOrgane(libelle);
  for (const [lib, v] of Object.entries(table)) {
    if (slugOrgane(lib) === slug) return v;
  }
  return null;
}

// Libellés des commissions du référentiel d'une chambre, dans l'ordre du
// référentiel (article 36 du Règlement à l'Assemblée nationale, ordre
// institutionnel au Sénat et au Parlement européen) : l'ordre d'affichage de
// l'annuaire /commission.
export function libellesCommission(chambre: string): string[] {
  return Object.keys(PAR_CHAMBRE[chambre] ?? {});
}

