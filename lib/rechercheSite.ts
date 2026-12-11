import "server-only";
import { suggererGroupes } from "./familles";
import { CHAMBRE, prenomNom } from "./format";
import { pagesPour } from "./pagesSite";
import { rechercheGlobale } from "./referentiel";
import { circonscriptionsActives, departementsExistants, partisAvecComptes, type EluCollectif } from "./collectifsData";
import { CODES_DEPARTEMENTS } from "./departementsCodes";
import { hrefDepartement, hrefGroupe, hrefParti } from "./collectifs";
import { cheminLogoDepartement, cheminLogoGroupe, cheminLogoParti } from "./media";
import { libelleParti } from "./partisNoms";
import { slugDepartement } from "./senatorialesClassement";

// Recherche unifiée : élus, collaborateurs, groupes, partis, départements,
// chambres et pages. Insensible aux accents (clés normalisées côté base et
// ici). Les résultats portent leur catégorie dans « groupe » ; le menu plein
// écran (MenuShowcase) les regroupe, masque les catégories vides et suit
// l'ordre de la réponse (le moteur met les correspondances exactes en tête).
export type Resultat = { valeur: string; libelle: string; detail?: string; href: string; groupe: string; chambre?: string; libelleGroupe?: string; logo?: string };

const TEXTE = /^[\p{L}\p{N} .'’-]{2,60}$/u;
const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Chambres parlementaires : destinations canoniques du site (/an, /senat, /pe).
const CHAMBRES_SITE = [
  { libelle: "Assemblée nationale", href: "/an", mots: "assemblee nationale an deputes" },
  { libelle: "Sénat", href: "/senat", mots: "senat senateurs" },
  { libelle: "Parlement européen", href: "/pe", mots: "parlement europeen pe eurodeputes europarl" },
];

export async function rechercherSite(q: string, limite = 8): Promise<Resultat[]> {
  q = q.trim();
  if (!TEXTE.test(q)) return [];
  const mots = norm(q).split(" ").filter(Boolean);
  const prefixe = (cible: string) => {
    const jetons = norm(cible).split(" ").filter(Boolean);
    return mots.length > 0 && mots.every((m) => jetons.some((t) => t.startsWith(m)));
  };
  let { elus, collabs } = await rechercheGlobale(q).catch(() => ({ elus: [], collabs: [] }));
  // Tolérance aux fautes de frappe : si personne ne ressort, une seconde
  // passe retire la dernière lettre des mots longs (« braun pivt » ->
  // « braun piv »). Jamais sur les codes numériques : ils restent stricts.
  if (elus.length === 0 && collabs.length === 0) {
    const passe = mots.map((x) => (x.length >= 4 && !/^\d+$/.test(x) ? x.slice(0, -1) : x));
    if (passe.join(" ") !== mots.join(" ")) {
      ({ elus, collabs } = await rechercheGlobale(passe.join(" ")).catch(() => ({ elus: [], collabs: [] })));
    }
  }
  // Seuls les groupes officiels d’une chambre ont une fiche et un logo ;
  // les familles transversales (ECO, NI et apparentés) relèvent de la
  // catégorie partis, elles ne sont pas des groupes parlementaires.
  const groupes = suggererGroupes(q, 3).filter((g) => g.chambre && g.valeur.length > 0).map((g) => {
    // Un groupe de chambre a sa fiche (/groupe/an-rn/) et son logo ; une
    // famille politique reste sur la page mouvements.
    const fiche = g.chambre ? hrefGroupe(g.chambre, g.valeur) : null;
    return {
      valeur: g.valeur, libelle: g.libelle, detail: g.detail,
      href: fiche ?? "/mouvements/parlement?groupe=" + encodeURIComponent(g.valeur),
      logo: g.chambre ? cheminLogoGroupe(g.chambre, g.valeur) : null,
    };
  });
  const pages = pagesPour(q, 3);
  const partisData = (await partisAvecComptes().catch(() => []))
    .filter((p) => prefixe(libelleParti(p.sigle)) || prefixe(p.sigle))
    .sort((a, b) => b.total - a.total)
    .slice(0, 3);
  let departements = (await departementsExistants().catch(() => []))
    .filter(prefixe)
    .slice(0, 3)
    .map((nom) => ({ nom, href: hrefDepartement(nom, slugDepartement) ?? "" }))
    .filter((d) => d.href);
  // Recherche par code départemental (« 78 » -> Yvelines) : correspondance
  // exacte sur la table officielle des codes, jamais d’approximation sur
  // un nombre ; le nom doit exister dans les fiches pour être proposé.
  const cle = mots.length === 1 && /^\d{1,3}[ab]?$/.test(mots[0])
    ? (/^2[ab]$/.test(mots[0]) ? "2" + mots[0][1].toUpperCase() : mots[0])
    : undefined;
  const nomCode = cle ? CODES_DEPARTEMENTS[cle] : undefined;
  const sansArticle = (s: string) => slugDepartement(s).replace(/^(la|le|les|l)-/, "");
  let parCode: string | undefined;
  if (nomCode) {
    const sansArt = sansArticle(nomCode);
    if (!departements.some((d) => sansArticle(d.nom) === sansArt)) {
      parCode = (await departementsExistants().catch(() => [] as string[])).find((nom) => sansArticle(nom) === sansArt);
    }
  }
  if (parCode) {
    const hrefCode = hrefDepartement(parCode, slugDepartement) ?? "";
    if (hrefCode) departements = [{ nom: parCode, href: hrefCode }, ...departements];
  }
  // Circonscriptions législatives (« Gironde 2e », « Paris 5 ») : le numéro
  // doit figurer dans la requête, sinon la recherche d’un département
  // resterait noyée sous ses circonscriptions. Chaque circonscription
  // renvoie vers la fiche du député en exercice.
  const circonscriptions: Resultat[] = mots.some((m) => /^\d/.test(m))
    ? (await circonscriptionsActives().catch(() => [] as EluCollectif[]))
      .filter((f) => prefixe(f.circonscription))
      .slice(0, 3)
      .map((f) => ({
        valeur: "circo:" + f.slug, libelle: f.circonscription,
        detail: "Député : " + prenomNom(f.prenom, f.nom),
        groupe: "Circonscriptions", href: "/parlementaires/" + encodeURIComponent(f.slug),
        chambre: f.chambre,
      }))
    : [];

  const chambres = CHAMBRES_SITE.filter((c) => prefixe(c.libelle + " " + c.mots)).slice(0, 3);
  // Code COG d'un département par son nom (slug normalisé) : sert à joindre
  // le contour SVG du logo territorial.
  const codeDepuisNom = (nom: string) => Object.entries(CODES_DEPARTEMENTS)
    .find(([, n]) => slugDepartement(n) === slugDepartement(nom))?.[0];

  const blocs: Resultat[][] = [
    elus.map((e) => ({
      valeur: "elu:" + e.slug, libelle: prenomNom(e.prenom, e.nom), groupe: "Élus",
      detail: [e.groupe, CHAMBRE[e.chambre], e.actif ? "" : "ancien mandat"].filter(Boolean).join(", "),
      href: "/parlementaires/" + encodeURIComponent(e.slug),
      chambre: e.chambre, libelleGroupe: e.groupe,
    })),
    collabs.map((c) => ({
      valeur: "collab:" + c.slug, libelle: prenomNom(c.prenom, c.nom), groupe: "Collaborateurs",
      detail: [c.genre === "F" ? "Collaboratrice" : "Collaborateur", c.chambres.split(" ").map((x) => CHAMBRE[x]).join(", "), c.actif ? "en poste" : "jusqu'en " + c.derniere_date.slice(0, 4)].filter(Boolean).join(", "),
      href: "/collab/" + encodeURIComponent(c.slug),
    })),
    groupes.map((g) => ({ valeur: "groupe:" + g.valeur, libelle: g.libelle, detail: g.detail, groupe: "Groupes politiques", href: g.href, logo: g.logo ?? undefined })),
    departements.map((d) => { const code = codeDepuisNom(d.nom); return { valeur: "departement:" + d.href, libelle: d.nom, detail: "Département", groupe: "Départements", href: d.href, logo: code ? cheminLogoDepartement(code) ?? undefined : undefined }; }),
    circonscriptions,
    partisData.map((p) => ({ valeur: "parti:" + p.sigle, libelle: libelleParti(p.sigle), detail: p.total + " élus", groupe: "Partis politiques", href: hrefParti(p.sigle) ?? "/parti", logo: cheminLogoParti(p.sigle) ?? undefined })),
    chambres.map((c) => ({ valeur: "chambre:" + c.href, libelle: c.libelle, detail: "Chambre parlementaire", groupe: "Chambres", href: c.href })),
    pages.map((p) => ({ valeur: "page:" + p.href, libelle: p.libelle, detail: p.detail, href: p.href, groupe: "Pages" })),
  ];
  // Un groupe, un parti, une chambre ou une page en correspondance exacte passe devant
  // (« eco », « EPR », « assemblée », « vigiparl »).
  const n = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const nq = n(q);
  const fort = [false, false,
    groupes.some((g) => n(g.valeur) === nq),
    false,
    false,
    partisData.some((p) => n(p.sigle) === nq),
    chambres.some((c) => n(c.libelle) === nq),
    pages.some((p) => n(p.libelle).startsWith(nq) && nq.length >= 4)];
  const ordre = blocs.map((_, i) => i).sort((a, b) => Number(fort[b]) - Number(fort[a]));
  blocs.splice(0, blocs.length, ...ordre.map((i) => blocs[i]));
  // Répartit la limite : une place à tour de rôle à chaque type qui a des résultats.
  const pris = blocs.map(() => 0);
  let reste = limite;
  while (reste > 0 && blocs.some((b, i) => pris[i] < b.length)) {
    for (let i = 0; i < blocs.length && reste > 0; i++) if (pris[i] < blocs[i].length) { pris[i]++; reste--; }
  }
  return blocs.flatMap((b, i) => b.slice(0, pris[i]));
}
