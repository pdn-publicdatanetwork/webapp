import type { Metadata } from "next";
import { notFound } from "next/navigation";
import OngletsFiche, { type Onglet } from "@/app/_components/OngletsFiche";
import MembresCommission, { type MembreCommission } from "@/app/_components/MembresCommission";
import CompositionPolitique, { type GroupePolitique } from "@/app/_components/CompositionPolitique";
import PartageMenu from "@/app/_components/PartageMenu";
import ListeMouvements from "@/app/_components/ListeMouvements";
import Photo from "@/app/_components/Photo";
import { CHAMBRE_LONG } from "@/app/_components/ListeElus";
import { couleurParti } from "@/lib/couleurs";
import { decomposerSlugOrgane } from "@/lib/collectifs";
import { editorialOrgane, ROLE_COURT, type EditorialCommission } from "@/lib/commissions";
import {
  LIBELLE_TYPE, organeDepuisSlug, parlementairesDesElus, rangFonction, estBureau,
  vaguesComposition, legislatureEnCours, dateDerniereSync,
  type ParlementaireOrgane, type AffectationOrgane,
} from "@/lib/organesData";
import { moisAnnee } from "@/lib/periodes";
import { prenomNomUsuel, dateLongue } from "@/lib/format";
import { dataQuery, retraits, COLONNES_PUBLIQUES, type Mouvement } from "@/lib/data";
import { anonymiserLignes } from "@/lib/publicationCollab";
import { paramExclusionMvts } from "@/lib/exclusions";
import { tauxMixite } from "@/lib/mixite";
import "./commission.css";

// Fiche d'un organe parlementaire (commission permanente, commission
// d'enquête ou spéciale, délégation, office, mission), liée depuis les
// fiches des parlementaires. Adresse :
// /commission/{chambre}-{slug du libellé}, ex. /commission/an-commission-des-affaires-etrangeres.
// Le préfixe de chambre désambiguïse un même nom d'organe présent dans
// plusieurs chambres. La composition vient des affectations institutionnelles
// synchronisées chaque nuit ; le résumé, les domaines de compétence et le lien
// officiel, quand ils sont connus, viennent du référentiel éditorial
// (lib/commissions). Quatre onglets : Vue d'ensemble, Membres, Historique,
// Collaborateurs. Sitemap des commissions : hors périmètre.

export const revalidate = 86400;
type Props = {
  params: Promise<{ organe: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Logo de la chambre dans l'en-tête : les commissions n'ont pas de logo
// propre en base, l'identité visuelle vient de la chambre (SVG de public/logos).
const LOGO_CHAMBRE: Record<string, string> = {
  assemblee: "/logos/assemblee-nationale.svg",
  senat: "/logos/senat.svg",
  europarl: "/logos/parlement-europeen.svg",
};

// « XVIIe législature » à l'Assemblée nationale, « 10e législature » au
// Parlement européen ; le Sénat ne numérote pas ses mandats.
function libelleLegislature(chambre: string, leg: string): string {
  const n = Number(leg);
  if (!Number.isInteger(n) || n < 1 || n > 39) return "";
  if (chambre === "assemblee") {
    const romains: [number, string][] = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
    let v = n, r = "";
    for (const [x, s] of romains) while (v >= x) { r += s; v -= x; }
    return `${r}e législature`;
  }
  return `${n}e législature`;
}

// Effectifs des équipes des membres (collaborateurs en poste), par lots
// d'identifiants : la table de statistiques tient une ligne par élu.
type StatsEquipe = {
  chambre: string; elu_id: string; elu_nom: string; elu_groupe: string;
  effectif: number; femmes: number; hommes: number; indetermines: number;
  arrivees_12m: number; departs_12m: number;
};

async function statsEquipes(chambre: string, eluIds: string[]): Promise<Map<string, StatsEquipe>> {
  const uniques = [...new Set(eluIds.filter(Boolean))];
  const out = new Map<string, StatsEquipe>();
  for (let i = 0; i < uniques.length; i += 80) {
    const lot = uniques.slice(i, i + 80);
    const { rows } = await dataQuery<StatsEquipe>("stats_turnover_elus",
      new URLSearchParams({
        select: "chambre,elu_id,elu_nom,elu_groupe,effectif,femmes,hommes,indetermines,arrivees_12m,departs_12m",
        chambre: `eq.${chambre}`,
        elu_id: `in.(${lot.join(",")})`,
      }), 3600).catch(() => ({ rows: [] as StatsEquipe[] }));
    for (const r of rows) out.set(r.elu_id, r);
  }
  return out;
}

// Derniers mouvements au sein des équipes des membres (suivi quotidien),
// par lots : les identifiants liés restent sous la limite D1 (90 paramètres).
async function mouvementsEquipes(chambre: string, eluIds: string[], limite = 10): Promise<Mouvement[]> {
  const uniques = [...new Set(eluIds.filter(Boolean))];
  const collectes: Mouvement[][] = [];
  for (let i = 0; i < uniques.length; i += 36) {
    const lot = uniques.slice(i, i + 36);
    const p = new URLSearchParams({
      select: COLONNES_PUBLIQUES,
      chambre: `eq.${chambre}`,
      or: `(elu_id.in.(${lot.join(",")}),elu_origine_id.in.(${lot.join(",")}))`,
      source: "eq.live",
      order: "date_event.desc,id.asc",
      limit: "50",
      "not.or": paramExclusionMvts(),
    });
    const { rows } = await dataQuery<Mouvement>("mouvements", p, 3600).catch(() => ({ rows: [] as Mouvement[] }));
    collectes.push(rows);
  }
  const rows = collectes.flat().sort((a, b) => b.date_event.localeCompare(a.date_event) || b.id.localeCompare(a.id)).slice(0, limite);
  return anonymiserLignes(rows, await retraits().catch(() => new Map()));
}

// Indice de mixité signé, méthode MixiParl' : 100 % à la parité, signe
// négatif pour une majorité masculine, positif pour une majorité féminine.
function indiceMixite(f: number, h: number): string | null {
  const n = f + h;
  if (!n) return null;
  const v = (200 * Math.min(f, h)) / n;
  const s = f === h ? "" : f > h ? "+" : "−";
  return `${s}${v.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
}

// « Gironde (4e circonscription) » → « Gironde · 4e ».
function circonscriptionCourte(c: string): string {
  return (c || "").replace(/\s*\((\d+(?:er|e|re)?)\s*circonscription\)/i, (_t, n: string) => ` · ${n}`);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = (await params).organe;
  const d = decomposerSlugOrgane(slug);
  if (!d) return {};
  const o = await organeDepuisSlug(d.chambre, d.slugLibelle).catch(() => null);
  if (!o) return {};
  const ed = editorialOrgane(o.chambre, o.libelle);
  return {
    title: `${o.libelle} : ${CHAMBRE_LONG[o.chambre]}`,
    description: ed?.resume
      ? `${ed.resume} Composition de ${o.libelle} à ${CHAMBRE_LONG[o.chambre]} : les parlementaires membres, leurs fonctions et leurs fiches.`
      : ed?.desc
        ? `${ed.desc} Composition de ${o.libelle} à ${CHAMBRE_LONG[o.chambre]} : les parlementaires membres, leurs fonctions et leurs fiches.`
        : `Composition de ${o.libelle} à ${CHAMBRE_LONG[o.chambre]} : les parlementaires membres, leurs fonctions au sein de l'organe et leurs fiches.`,
    alternates: { canonical: `/commission/${slug}` },
  };
}

export default async function PageCommission({ params, searchParams }: Props) {
  const slug = (await params).organe;
  const d = decomposerSlugOrgane(slug);
  if (!d) notFound();
  const o = await organeDepuisSlug(d.chambre, d.slugLibelle).catch(() => null);
  if (!o) notFound();
  const chambre = o.chambre;
  const spe = await searchParams;
  const un = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

  // Fiches des membres (les anciens élus d'un organe clos gardent leur
  // fiche, inactive) : sans fiche, pas de lien, la ligne n'est pas affichée.
  const fiches = await parlementairesDesElus(chambre, o.composition.map((a) => a.elu_id))
    .catch((): Map<string, ParlementaireOrgane> => new Map());

  const libelleTerritoire = chambre === "assemblee" ? "Circonscription" : chambre === "senat" ? "Département" : "";
  const membres: MembreCommission[] = o.composition
    .map((a) => ({ a, f: fiches.get(a.elu_id) }))
    .filter((x): x is { a: AffectationOrgane; f: ParlementaireOrgane } => Boolean(x.f))
    .map(({ a, f }) => {
      const rang = rangFonction(a.fonction);
      return {
        prenom: f.prenom, nom: f.nom, slug: f.slug,
        groupe: f.groupe, groupe_libelle: f.groupe_libelle || f.groupe,
        civilite: f.civilite, fonction: a.fonction || "Membre",
        debut: a.debut,
        territoire: f.departement || f.circonscription || "",
        territoireNum: chambre === "assemblee" && f.circonscription
          ? circonscriptionCourte(f.circonscription)
          : (f.departement || f.circonscription || ""),
        photo_url: f.photo_url, rang, bureau: estBureau(a.fonction),
      };
    })
    .sort((a, b) => a.rang - b.rang || a.nom.localeCompare(b.nom, "fr") || a.prenom.localeCompare(b.prenom, "fr"));
  const manquants = Math.max(0, o.composition.length - membres.length);

  // Répartition par groupe (sigles non vides), mixité et bureau.
  const groupes = new Map<string, { libelle: string; n: number }>();
  for (const m of membres) {
    if (!m.groupe || m.groupe === "Aucun") continue;
    const v = groupes.get(m.groupe) ?? { libelle: m.groupe_libelle || m.groupe, n: 0 };
    v.n += 1;
    groupes.set(m.groupe, v);
  }
  const listeGroupes = [...groupes.entries()].map(([sigle, v]) => ({ sigle, ...v }))
    .sort((a, b) => b.n - a.n || a.sigle.localeCompare(b.sigle, "fr"));
  const groupesAffiches: GroupePolitique[] = listeGroupes.map((g) => ({
    sigle: g.sigle, libelle: g.libelle, n: g.n, couleur: couleurParti(g.sigle),
  }));
  const bureau = membres.filter((m) => m.bureau);
  const femmes = (liste: MembreCommission[]) => liste.filter((m) => /^mme/i.test(m.civilite)).length;
  const mixite = (liste: MembreCommission[]) => {
    const f = femmes(liste), h = liste.length - f;
    const pct = (n: number) => (liste.length ? Math.round((n / liste.length) * 100) : 0);
    return { f, h, pf: pct(f), ph: pct(h) };
  };
  const membresMixite = mixite(membres);
  const bureauMixite = mixite(bureau);
  const indiceMembres = indiceMixite(membresMixite.f, membresMixite.h);
  const indiceBureau = indiceMixite(bureauMixite.f, bureauMixite.h);
  // Taux de mixité (méthode du site, 1 − |2 × part de femmes − 1|) : 100 %
  // à la parité, 0 % pour un groupe d'un seul genre.
  const tauxCommission = membresMixite.f + membresMixite.h
    ? Math.round((tauxMixite({ femmes: membresMixite.f, hommes: membresMixite.h }) ?? 0) * 100)
    : null;

  // Bureau par fonction : présidence, vice-présidences, secrétariat, autres
  // fonctions nommées le cas échéant.
  const estPresidence = (f: string) => /président/i.test(f || "") && !/vice/i.test(f || "");
  const estVice = (f: string) => /vice[- ]?président/i.test(f || "");
  const estSecretaire = (f: string) => /secrétaire/i.test(f || "");
  const presidence = bureau.filter((m) => estPresidence(m.fonction));
  const vices = bureau.filter((m) => estVice(m.fonction));
  const secretariat = bureau.filter((m) => estSecretaire(m.fonction));
  const autresFonctions = bureau.filter((m) => !estPresidence(m.fonction) && !estVice(m.fonction) && !estSecretaire(m.fonction));

  const vagues = vaguesComposition(o.affectations);
  const leg = libelleLegislature(chambre, await legislatureEnCours(chambre).catch(() => ""));
  const ed: EditorialCommission | null = editorialOrgane(chambre, o.libelle);

  // La composition est datée par la dernière synchronisation des données,
  // pas par l'heure du rendu : une page servie depuis le cache reste honnête
  // sur l'âge de sa photographie.
  const dateJour = new Date().toISOString().slice(0, 10);
  const dateComposition = (await dateDerniereSync().catch(() => "")) || dateJour;
  const compositionQuand = o.clos ? `au dernier état connu (${moisAnnee(o.finMax)})` : `au ${dateLongue(dateComposition)}`;

  const titre = `${o.libelle} : ${CHAMBRE_LONG[chambre]}`;
  const canonique = `https://www.dataparl.fr/commission/${slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: titre,
    numberOfItem: membres.length,
  };
  const filAriane = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Commissions", item: "https://www.dataparl.fr/commission" },
      { "@type": "ListItem", position: 2, name: o.libelle },
    ],
  };

  const nom = (m: MembreCommission) => prenomNomUsuel(m.prenom, m.nom);
  const hrefFiche = (m: MembreCommission) => `/parlementaires/${encodeURIComponent(m.slug)}`;

  // Onglet Collaborateurs : effectifs et mouvements des équipes des élus
  // membres de la commission (la recherche nominative reste dans l'annuaire
  // /collab). Le personnel administratif propre à la commission n'est pas
  // suivi ici.
  const membreParSlug = new Map(membres.map((m) => [m.slug, m]));
  const eluIdsMembres = o.composition.filter((a) => fiches.has(a.elu_id)).map((a) => a.elu_id);
  const statsMap = await statsEquipes(chambre, eluIdsMembres).catch(() => new Map<string, StatsEquipe>());
  const lignesEquipes = [...statsMap.values()]
    .map((s) => {
      const f = fiches.get(s.elu_id);
      const m = f ? membreParSlug.get(f.slug) : undefined;
      return m ? { m, s } : null;
    })
    .filter((x): x is { m: MembreCommission; s: StatsEquipe } => Boolean(x))
    .sort((a, b) => b.s.effectif - a.s.effectif || a.m.nom.localeCompare(b.m.nom, "fr"));
  const totalCollabs = lignesEquipes.reduce((n, e) => n + e.s.effectif, 0);
  const femmesCollabs = lignesEquipes.reduce((n, e) => n + e.s.femmes, 0);
  const hommesCollabs = lignesEquipes.reduce((n, e) => n + e.s.hommes, 0);
  const indiceCollabs = femmesCollabs + hommesCollabs ? indiceMixite(femmesCollabs, hommesCollabs) : null;
  const mouvements = eluIdsMembres.length
    ? await mouvementsEquipes(chambre, eluIdsMembres, 10).catch(() => [] as Mouvement[])
    : [] as Mouvement[];

  const onglets: Onglet[] = [
    { id: "vue", libelle: "Vue d'ensemble" },
    { id: "membres", libelle: <>Membres <span className="compteur-onglet">({membres.length})</span></> },
    { id: "historique", libelle: "Historique" },
    { id: "collaborateurs", libelle: "Collaborateurs" },
  ];

  const chipGroupe = (m: MembreCommission) => {
    if (!m.groupe || m.groupe === "Aucun") return null;
    return (
      <a className="badge badge-groupe" href={`?groupe=${encodeURIComponent(m.groupe)}#membres`}
        style={{ ["--c" as string]: couleurParti(m.groupe) }} title={m.groupe_libelle}>
        <span className="point" />{m.groupe}
      </a>
    );
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(filAriane).replace(/</g, "\\u003c") }} />

      <div className="page-commission">
        <header className="hero-commission">
          <div className="entete-hero-commission">
            {LOGO_CHAMBRE[chambre] && (
              <img className="logo-commission" src={LOGO_CHAMBRE[chambre]} alt="" width="46" height="46" aria-hidden="true" />
            )}
            <div>
              <p className="meta eyebrow-commission">
                <span className="chambre-eyebrow">{CHAMBRE_LONG[chambre]}</span>
                {leg && <><span className="separateur-eyebrow" aria-hidden="true" />{leg}</>}
                <><span className="separateur-eyebrow" aria-hidden="true" />
                  {ed?.permanent ? "Commission permanente" : LIBELLE_TYPE[o.type] ?? "Organe parlementaire"}</>
              </p>
              <h1>{o.libelle}</h1>
              {ed?.resume && <p className="desc-commission">{ed.resume}</p>}
            </div>
          </div>
          <div className="actions-commission">
            <a className="btn btn-jaune" href="/alertes">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 8a6 6 0 0 0-12 0c0 8-3 8-3 10h18c0-2-3-2-3-10" />
                <path d="m10 20a2 2 0 0 0 4 0" />
              </svg>
              Suivre la commission
            </a>
            <a className="btn secondaire" href="/commission">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
              Toutes les commissions
            </a>
            <PartageMenu url={canonique} texte={`${titre}, sur DataParl'`} titre={titre} />
          </div>
          <p className="pied-hero-commission">
            {ed?.urlOfficielle && (
              <a className="lien-officiel" href={ed.urlOfficielle} target="_blank" rel="noopener noreferrer">
                Voir la commission sur le site de {CHAMBRE_LONG[chambre] === "Assemblée nationale" ? "l'Assemblée nationale" : CHAMBRE_LONG[chambre]} ↗
              </a>
            )}
            <span className="meta">Composition {compositionQuand}</span>
          </p>
        </header>

        <OngletsFiche onglets={onglets} panneaux={{
          vue: (
            <>
              <div className="chiffres-commission">
                <div className="indicateur-commission">
                  <span className="libelle-indicateur">Membres</span>
                  <strong>{membres.length}</strong>
                  <span className="definition">Composition recensée</span>
                </div>
                <div className="indicateur-commission">
                  <span className="libelle-indicateur">Groupes représentés</span>
                  <strong>{listeGroupes.filter((g) => !/^(ni|non.?inscrit)/i.test(g.sigle)).length}</strong>
                  <span className="definition">Hors non-inscrits</span>
                </div>
                <div className="indicateur-commission">
                  <span className="libelle-indicateur">Membres du bureau</span>
                  <strong>{bureau.length}</strong>
                  <span className="definition">{presidence.length} présidence, {vices.length} vice-présidences, {secretariat.length} secrétariats</span>
                </div>
                <div className="indicateur-commission">
                  <span className="libelle-indicateur">Mixité</span>
                  <strong>{tauxCommission !== null ? `${tauxCommission} %` : "–"}</strong>
                  <span className="definition">{membresMixite.f} femmes, {membresMixite.h} hommes</span>
                </div>
              </div>

              <div className="grille-vue-commission">
                <div className="bloc-commission">
                  <h2>Composition politique</h2>
                  <p className="meta">Répartition des membres par groupe parlementaire</p>
                  {groupesAffiches.length ? (
                    <CompositionPolitique groupes={groupesAffiches} total={membres.length} chambre={chambre} prefixeLien={`/commission/${slug}`} />
                  ) : <p className="meta">Aucun groupe parlementaire rattaché aux membres recensés.</p>}
                </div>

                <div className="bloc-commission bloc-mixi">
                  <div className="entete-mixi">
                    <h2 className="mix-marque">Mixi<span className="surligne-mixi">Parl'</span></h2>
                    <p className="meta">Mixité de la commission · Indice signé</p>
                  </div>
                  {membres.length ? (
                    <>
                      <div className="mix-principal">
                        <div className="stat-mixi">
                          <strong>{membresMixite.f}</strong>
                          <span>Femmes</span>
                          <span className="meta">{membresMixite.pf} %</span>
                        </div>
                        <div className="anneau-mixi">
                          <svg viewBox="0 0 130 130" role="img" aria-label={`Indice de mixité : ${indiceMembres ?? "non calculable"}`}>
                            <circle cx="65" cy="65" r="51" fill="none" strokeWidth="12" className="anneau-fond" />
                            <circle cx="65" cy="65" r="51" fill="none" strokeWidth="12" className="anneau-femmes"
                              strokeDasharray={`${2 * Math.PI * 51 * (membresMixite.pf / 100)} ${2 * Math.PI * 51}`}
                              transform="rotate(-90 65 65)" />
                            <text x="65" y="63" textAnchor="middle" className="anneau-score">{indiceMembres ?? "–"}</text>
                            <text x="65" y="80" textAnchor="middle" className="anneau-libelle">Indice de mixité</text>
                          </svg>
                        </div>
                        <div className="stat-mixi stat-droite">
                          <strong>{membresMixite.h}</strong>
                          <span>Hommes</span>
                          <span className="meta">{membresMixite.ph} %</span>
                        </div>
                      </div>
                      {bureau.length > 0 && (
                        <>
                          <div className="ligne-mixi" />
                          <div className="entete-mixi-bureau">
                            <h3>Mixité du bureau</h3>
                            <strong>{indiceBureau ?? "–"}</strong>
                          </div>
                          <div className="barre-mixite" role="img" aria-label={`${bureauMixite.f} femmes et ${bureauMixite.h} hommes au bureau`}>
                            <span style={{ width: `${bureauMixite.pf}%` }} />
                            <span style={{ width: `${bureauMixite.ph}%` }} />
                          </div>
                          <div className="legende-mixite">
                            <div><strong>{bureauMixite.f} <span className="meta">({bureauMixite.pf} %)</span></strong>Femmes</div>
                            <div><strong>{bureauMixite.h} <span className="meta">({bureauMixite.ph} %)</span></strong>Hommes</div>
                          </div>
                        </>
                      )}
                      <p className="meta note-mixi">
                        100 % = parité. Un indice négatif indique une majorité masculine, un indice positif une majorité féminine.
                      </p>
                      <p className="meta"><a href="/mixiparl">Comparer la mixité des commissions</a></p>
                    </>
                  ) : <p className="meta">Aucun membre recensé pour cet organe.</p>}
                </div>
              </div>

              {bureau.length > 0 && (
                <div className="bloc-commission">
                  <div className="entete-bureau">
                    <h2>Le bureau de la commission</h2>
                    <p className="meta" style={{ margin: 0 }}>
                      {bureau.length} membres · {presidence.length} présidence, {vices.length} vice-présidences, {secretariat.length} secrétariats
                    </p>
                  </div>
                  <div className="bureau-fonctions">
                    {presidence.length > 0 && (
                      <div className="section-bureau">
                        <p className="role-bureau-libelle">Présidence</p>
                        {presidence.map((m) => (
                          <div className="carte-presidence" key={m.slug}>
                            <a href={hrefFiche(m)} className="lien-portrait">
                              <Photo chambre={chambre} slug={m.slug} src={m.photo_url} nom={nom(m)} taille={76} />
                            </a>
                            <p className="nom-bureau"><a href={hrefFiche(m)}>{nom(m)}</a></p>
                            {chipGroupe(m)}
                            {m.territoire && <p className="meta">{m.territoire}</p>}
                          </div>
                        ))}
                      </div>
                    )}
                    {vices.length > 0 && (
                      <div className="section-bureau">
                        <p className="role-bureau-libelle">Vice-présidences</p>
                        <div className="personnes-bureau">
                          {vices.map((m) => (
                            <div className="personne-bureau" key={m.slug}>
                              <a href={hrefFiche(m)} className="lien-portrait">
                                <Photo chambre={chambre} slug={m.slug} src={m.photo_url} nom={nom(m)} taille={44} />
                              </a>
                              <div>
                                <p className="nom-bureau"><a href={hrefFiche(m)}>{nom(m)}</a></p>
                                {chipGroupe(m)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {secretariat.length > 0 && (
                      <div className="section-bureau">
                        <p className="role-bureau-libelle">Secrétariat</p>
                        <div className="personnes-bureau">
                          {secretariat.map((m) => (
                            <div className="personne-bureau" key={m.slug}>
                              <a href={hrefFiche(m)} className="lien-portrait">
                                <Photo chambre={chambre} slug={m.slug} src={m.photo_url} nom={nom(m)} taille={44} />
                              </a>
                              <div>
                                <p className="nom-bureau"><a href={hrefFiche(m)}>{nom(m)}</a></p>
                                {chipGroupe(m)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {autresFonctions.length > 0 && (
                      <div className="section-bureau">
                        <p className="role-bureau-libelle">Autres fonctions</p>
                        <div className="personnes-bureau">
                          {autresFonctions.map((m) => (
                            <div className="personne-bureau" key={m.slug}>
                              <a href={hrefFiche(m)} className="lien-portrait">
                                <Photo chambre={chambre} slug={m.slug} src={m.photo_url} nom={nom(m)} taille={44} />
                              </a>
                              <div>
                                <p className="nom-bureau"><a href={hrefFiche(m)}>{nom(m)}</a></p>
                                <p className="meta">{m.fonction}</p>
                                {chipGroupe(m)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="note-scope">
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" />
                </svg>
                <p className="meta" style={{ margin: 0 }}>
                  {ed?.role ?? ROLE_COURT[chambre]}
                  {ed?.desc && <> Domaines : {ed.desc}</>}
                  {ed?.urlOfficielle && (
                    <> <a href={ed.urlOfficielle} target="_blank" rel="noopener noreferrer">Source : {CHAMBRE_LONG[chambre]} ↗</a></>
                  )}
                </p>
              </div>
            </>
          ),
          membres: (
            <MembresCommission
              membres={membres} chambre={chambre} libelleTerritoire={libelleTerritoire}
              sousTitre={compositionQuand} dateRef={o.clos ? (o.finMax || dateComposition) : dateComposition}
              slugPage={slug} manquants={manquants}
              groupeInitial={un(spe.groupe)} fonctionInitial={un(spe.fonction)}
            />
          ),
          historique: (
            <div className="bloc-commission">
              <h2>Compositions dans le temps</h2>
              <p className="meta">Repères vérifiés et consultation des compositions à différentes dates.</p>
              <div className="timeline-commission">
                {!o.clos && (
                  <div className="evenement-commission">
                    <time className="meta" dateTime={dateComposition}>{dateLongue(dateComposition)}</time>
                    <strong>Composition présentée sur cette fiche</strong>
                    <p className="meta">
                      Dernière synchronisation des données institutionnelles.{" "}
                      <a href="#membres">Voir les membres</a>
                    </p>
                  </div>
                )}
                {vagues.map((v) => (
                  <div className="evenement-commission" key={v.date}>
                    <time className="meta" dateTime={v.date}>{dateLongue(v.date)}</time>
                    <strong>Recomposition de la commission</strong>
                    <p className="meta">
                      {v.n} membres désignés ou renouvelés à cette date.
                      {chambre === "assemblee" && v.code && (
                        <>
                          {" "}
                          <a href={`https://www2.assemblee-nationale.fr/instances/fiche/OMC_${v.code}/${v.date}`}
                            target="_blank" rel="noopener noreferrer">
                            Consulter la composition du {dateLongue(v.date)} ↗
                          </a>
                        </>
                      )}
                    </p>
                  </div>
                ))}
              </div>
              <div className="notice-commission">
                Les dates individuelles d&apos;entrée et de sortie sont en cours de consolidation dans DataParl&apos;.
                Chaque photographie reste consultable auprès de la source officielle.
              </div>
            </div>
          ),
          collaborateurs: (
            <div className="grille-collab-commission">
              <div className="bloc-commission">
                <h2>Les équipes parlementaires</h2>
                <p className="meta">Collaborateurs en poste des parlementaires membres de la commission.</p>
                {lignesEquipes.length ? (
                  <>
                    <div className="entete-collab">
                      <p className="meta" style={{ margin: 0 }}>
                        <strong>{totalCollabs}</strong> collaborateur{totalCollabs > 1 ? "s" : ""} ·{" "}
                        <strong>{lignesEquipes.length}</strong> équipe{lignesEquipes.length > 1 ? "s" : ""}
                        {indiceCollabs && <> · Mixité : <strong>{indiceCollabs}</strong></>}
                      </p>
                    </div>
                    <div className="table-defilante">
                      <table className="stats stats-zebres">
                        <thead>
                          <tr><th>Parlementaire</th><th>Groupe</th><th className="num">Effectif</th><th>Mixité</th><th className="num">Mouvements 12 mois</th></tr>
                        </thead>
                        <tbody>
                          {lignesEquipes.map(({ m, s }) => (
                            <tr key={m.slug}>
                              <td><a href={hrefFiche(m)}>{nom(m)}</a></td>
                              <td>{m.groupe ? <BadgeGroupe sigle={m.groupe} libelle={m.groupe_libelle} /> : ""}</td>
                              <td className="num">{s.effectif}</td>
                              <td
                                className="meta"
                                title={`${s.femmes} femmes, ${s.hommes} hommes${s.indetermines ? `, ${s.indetermines} genre indéterminé` : ""}`}
                              >
                                {s.femmes + s.hommes ? indiceMixite(s.femmes, s.hommes) : "–"}
                              </td>
                              <td className="num">+{s.arrivees_12m} · −{s.departs_12m}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="meta">Chaque équipe nominative est publiée sur la fiche du parlementaire. Le personnel administratif propre à la commission n&apos;est pas suivi ici.</p>
                  </>
                ) : (
                  <p className="meta">Aucune équipe recensée pour les parlementaires membres de cette commission.</p>
                )}
              </div>
              <div className="bloc-commission">
                <h2>Collaborateurs des élus</h2>
                <p className="meta">Derniers mouvements au sein des équipes des membres de la commission.</p>
                {mouvements.length ? (
                  <ListeMouvements mouvements={mouvements} />
                ) : (
                  <p className="meta">Aucun mouvement récent au sein des équipes suivies.</p>
                )}
                <div className="linklist-commission">
                  <a href="/collab">Explorer l&apos;annuaire des collaborateurs <span aria-hidden="true">↗</span></a>
                  <a href="/mouvements">Tous les mouvements <span aria-hidden="true">↗</span></a>
                  <a href="/alertes">Configurer des alertes <span aria-hidden="true">↗</span></a>
                </div>
                {!statsMap.size && <p className="meta">Les effectifs d&apos;équipe ne sont pas disponibles pour cette chambre.</p>}
              </div>
            </div>
          ),
        }} />
      </div>
    </>
  );
}

// Pastille de groupe dans la table des équipes : filtre l'onglet Membres
// sur ce groupe (?groupe=SIGLE#membres), mêmes couleurs que le reste du site.
function BadgeGroupe({ sigle, libelle }: { sigle: string; libelle: string }) {
  return (
    <a className="badge badge-groupe" href={`?groupe=${encodeURIComponent(sigle)}#membres`}
      style={{ ["--c" as string]: couleurParti(sigle) }} title={libelle}>
      <span className="point" />{sigle}
    </a>
  );
}
