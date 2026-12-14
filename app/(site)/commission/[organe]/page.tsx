import type { Metadata } from "next";
import { notFound } from "next/navigation";
import BadgeSource from "@/app/_components/BadgeSource";
import OngletsFiche, { type Onglet } from "@/app/_components/OngletsFiche";
import MembresCommission, { type MembreCommission } from "@/app/_components/MembresCommission";
import Photo from "@/app/_components/Photo";
import Partage from "@/app/_components/Partage";
import { CHAMBRE_LONG } from "@/app/_components/ListeElus";
import { couleurParti } from "@/lib/couleurs";
import { decomposerSlugOrgane } from "@/lib/collectifs";
import { editorialOrgane, ROLE_CHAMBRE, type EditorialCommission } from "@/lib/commissions";
import {
  LIBELLE_TYPE, organeDepuisSlug, parlementairesDesElus, rangFonction, estBureau,
  vaguesComposition, legislatureEnCours, type ParlementaireOrgane,
} from "@/lib/organesData";
import { moisAnnee } from "@/lib/periodes";
import { prenomNomUsuel, dateLongue } from "@/lib/format";
import "./commission.css";

// Fiche d'un organe parlementaire (commission permanente, commission
// d'enquête ou spéciale, délégation, office, mission), liée depuis les
// fiches des parlementaires. Adresse :
// /commission/{chambre}-{slug du libellé}, ex. /commission/an-commission-des-affaires-etrangeres.
// Le préfixe de chambre désambiguïse un même nom d'organe présent dans
// plusieurs chambres. La composition vient des affectations institutionnelles
// synchronisées chaque nuit ; le domaine de compétence et le lien officiel,
// quand ils sont connus, viennent du référentiel éditorial (lib/commissions).
// Sitemap des commissions : hors périmètre.

export const revalidate = 86400;
type Props = {
  params: Promise<{ organe: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = (await params).organe;
  const d = decomposerSlugOrgane(slug);
  if (!d) return {};
  const o = await organeDepuisSlug(d.chambre, d.slugLibelle).catch(() => null);
  if (!o) return {};
  const ed = editorialOrgane(o.chambre, o.libelle);
  return {
    title: `${o.libelle} : ${CHAMBRE_LONG[o.chambre]}`,
    description: ed?.desc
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
    .filter((x): x is { a: (typeof o.composition)[number]; f: ParlementaireOrgane } => Boolean(x.f))
    .map(({ a, f }) => {
      const rang = rangFonction(a.fonction);
      return {
        prenom: f.prenom, nom: f.nom, slug: f.slug,
        groupe: f.groupe, groupe_libelle: f.groupe_libelle || f.groupe,
        civilite: f.civilite, fonction: a.fonction || "Membre",
        debut: a.debut,
        territoire: f.departement || f.circonscription || "",
        photo_url: f.photo_url, rang, bureau: estBureau(a.fonction),
      };
    })
    .sort((a, b) => a.rang - b.rang || a.nom.localeCompare(b.nom, "fr") || a.prenom.localeCompare(b.prenom, "fr"));
  const manquants = Math.max(0, o.composition.length - membres.length);

  // Répartition par groupe (sigles non vides), mélanges et bureau.
  const groupes = new Map<string, { libelle: string; n: number }>();
  for (const m of membres) {
    if (!m.groupe || m.groupe === "Aucun") continue;
    const v = groupes.get(m.groupe) ?? { libelle: m.groupe_libelle || m.groupe, n: 0 };
    v.n += 1;
    groupes.set(m.groupe, v);
  }
  const listeGroupes = [...groupes.entries()].map(([sigle, v]) => ({ sigle, ...v }))
    .sort((a, b) => b.n - a.n || a.sigle.localeCompare(b.sigle, "fr"));
  const bureau = membres.filter((m) => m.bureau);
  const presidente = membres.find((m) => m.rang === 0) ?? null;
  const compteurFonctions = (predicate: (f: string) => boolean) => membres.filter((m) => predicate(m.fonction)).length;
  const femmes = (liste: MembreCommission[]) => liste.filter((m) => /^mme/i.test(m.civilite)).length;

  const vagues = vaguesComposition(o.affectations);
  const leg = libelleLegislature(chambre, await legislatureEnCours(chambre).catch(() => ""));
  const ed: EditorialCommission | null = editorialOrgane(chambre, o.libelle);
  const dateRef = new Date().toISOString().slice(0, 10);
  const compositionQuand = o.clos ? `au dernier état connu (${moisAnnee(o.finMax)})` : `au ${dateLongue(dateRef)}`;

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
      { "@type": "ListItem", position: 1, name: "Parlementaires", item: "https://www.dataparl.fr/parlementaires" },
      { "@type": "ListItem", position: 2, name: o.libelle },
    ],
  };

  const nom = (m: MembreCommission) => prenomNomUsuel(m.prenom, m.nom);
  const hrefFiche = (m: MembreCommission) => `/parlementaires/${encodeURIComponent(m.slug)}`;

  const mixite = (liste: MembreCommission[]) => {
    const f = femmes(liste), h = liste.length - f;
    const pct = (n: number) => (liste.length ? Math.round((n / liste.length) * 100) : 0);
    return { f, h, pf: pct(f), ph: pct(h) };
  };
  const membresMixite = mixite(membres);
  const bureauMixite = mixite(bureau);

  const sousTexteBureau = (() => {
    if (!bureau.length) return "Aucune fonction qualifiée";
    const noms: [number, string][] = [
      [compteurFonctions((f) => /président/i.test(f) && !/vice/i.test(f)), "présidence"],
      [compteurFonctions((f) => /vice[- ]?président/i.test(f)), "vice-présidences"],
      [compteurFonctions((f) => /secrétaire/i.test(f)), "secrétariats"],
    ];
    const parts = noms.filter(([n]) => n > 0).map(([n, l]) => `${n} ${l}`);
    return parts.length ? parts.join(", ") : "Fonctions du bureau";
  })();

  const onglets: Onglet[] = [
    { id: "vue", libelle: "Vue d'ensemble" },
    { id: "membres", libelle: <>Membres <span className="compteur-onglet">({membres.length})</span></> },
    { id: "historique", libelle: "Historique" },
    { id: "collaborateurs", libelle: "Collaborateurs" },
    { id: "travaux", libelle: "Travaux" },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(filAriane).replace(/</g, "\\u003c") }} />
      <p className="meta" style={{ marginTop: 0 }}>
        <a href="/parlementaires">← Tous les parlementaires</a>
      </p>

      <header className="hero-commission">
        <div className="hero-commission-principal">
          <p className="meta eyebrow-commission">
            <span>{CHAMBRE_LONG[chambre]}</span>
            <span className="tag-organe">
              {ed?.permanent ? "Commission permanente" : LIBELLE_TYPE[o.type] ?? "Organe parlementaire"}
            </span>
            {leg && <span>{leg}</span>}
          </p>
          <h1>{o.libelle}</h1>
          {ed?.desc && <p className="desc-commission">{ed.desc}</p>}
          <div className="actions-commission">
            <a className="btn" href="/alertes">Configurer une alerte</a>
            <Partage url={canonique} texte={`${titre}, sur DataParl'`} titre={titre} compact />
            {ed?.urlOfficielle && (
              <a className="lien-officiel" href={ed.urlOfficielle} target="_blank" rel="noopener noreferrer">
                Voir la commission sur le site de {CHAMBRE_LONG[chambre] === "Assemblée nationale" ? "l'Assemblée nationale" : CHAMBRE_LONG[chambre]} ↗
              </a>
            )}
          </div>
          <p className="meta stamp-commission">
            Composition {compositionQuand} · Source : {CHAMBRE_LONG[chambre]}{" "}
            <BadgeSource origine="institutionnelle" />
          </p>
        </div>
        {presidente && (
          <aside className="carte-president" aria-label="Présidence de la commission">
            <p className="meta" style={{ margin: 0 }}>Présidence de la commission</p>
            <div className="personne-president">
              <Photo chambre={chambre} slug={presidente.slug} src={presidente.photo_url} nom={nom(presidente)} taille={64} />
              <div>
                <p style={{ margin: 0, fontWeight: 700 }}><a href={hrefFiche(presidente)}>{nom(presidente)}</a></p>
                <p className="meta" style={{ margin: 0 }}>
                  {presidente.groupe && presidente.groupe !== "Aucun" ? `${presidente.groupe}` : ""}
                  {presidente.territoire ? `${presidente.groupe && presidente.groupe !== "Aucun" ? " · " : ""}${presidente.territoire}` : ""}
                </p>
              </div>
            </div>
          </aside>
        )}
      </header>

      <OngletsFiche onglets={onglets} panneaux={{
        vue: (
          <>
            <div className="chiffres">
              <div>
                <strong>{membres.length}</strong>
                <span>Membres recensés</span>
                <span className="definition">Composition officielle</span>
              </div>
              <div>
                <strong>{listeGroupes.filter((g) => !/^(ni|non.?inscrit)/i.test(g.sigle)).length}</strong>
                <span>Groupes représentés</span>
                <span className="definition">Hors non-inscrits</span>
              </div>
              <div>
                <strong>{bureau.length}</strong>
                <span>Membres du bureau</span>
                <span className="definition">{sousTexteBureau}</span>
              </div>
              <div>
                <strong>{membresMixite.pf} %</strong>
                <span>Femmes</span>
                <span className="definition">Part des membres</span>
              </div>
            </div>

            <div className="grille-vue-commission">
              <div className="bloc-commission">
                <h2>Composition politique</h2>
                <p className="meta">Répartition des membres par groupe parlementaire</p>
                {listeGroupes.length ? (
                  <>
                    <div className="barstack" aria-hidden="true">
                      {listeGroupes.map((g) => (
                        <span key={g.sigle} style={{ width: `${(g.n / membres.length) * 100}%`, background: couleurParti(g.sigle) }} />
                      ))}
                    </div>
                    <div className="lignes-groupes">
                      {listeGroupes.map((g) => (
                        <a key={g.sigle} className="ligne-groupe" href={`?groupe=${encodeURIComponent(g.sigle)}#membres`}
                          title={g.libelle} style={{ ["--c" as string]: couleurParti(g.sigle) }}>
                          <strong><i className="point" aria-hidden="true" />{g.sigle}</strong>
                          <span className="jauge" aria-hidden="true"><i style={{ width: `${(g.n / listeGroupes[0].n) * 100}%` }} /></span>
                          <span className="num">{g.n}</span>
                          <span className="num meta">{Math.round((g.n / membres.length) * 100)} %</span>
                        </a>
                      ))}
                    </div>
                    <p className="meta">Sélectionnez un groupe pour consulter ses membres.</p>
                  </>
                ) : <p className="meta">Aucun groupe parlementaire rattaché aux membres recensés.</p>}
              </div>

              <div>
                <div className="bloc-commission">
                  <h2>Mixité</h2>
                  <p className="meta">Répartition femmes et hommes parmi les membres</p>
                  {membres.length ? (
                    <>
                      <div className="barre-mixite" role="img" aria-label={`${membresMixite.f} femmes et ${membresMixite.h} hommes`}>
                        <span style={{ width: `${membresMixite.pf}%` }} />
                        <span style={{ width: `${membresMixite.ph}%` }} />
                      </div>
                      <div className="legende-mixite">
                        <div><strong>{membresMixite.f} <span className="meta">({membresMixite.pf} %)</span></strong>Femmes</div>
                        <div><strong>{membresMixite.h} <span className="meta">({membresMixite.ph} %)</span></strong>Hommes</div>
                      </div>
                      {bureau.length > 0 && (
                        <>
                          <h3>Au sein du bureau</h3>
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
                    </>
                  ) : <p className="meta">Aucun membre recensé pour cet organe.</p>}
                </div>

                {ed && (
                  <div className="bloc-commission bloc-commission-suivant">
                    <h2>Rôle de la commission</h2>
                    <p className="meta">{ed.role ?? ROLE_CHAMBRE[chambre]}</p>
                    <p className="meta">
                      <a href={ed.urlOfficielle} target="_blank" rel="noopener noreferrer">
                        En savoir plus sur le site de {CHAMBRE_LONG[chambre] === "Assemblée nationale" ? "l'Assemblée nationale" : CHAMBRE_LONG[chambre]} ↗
                      </a>
                    </p>
                  </div>
                )}
              </div>
            </div>

            {bureau.length > 0 && (
              <div className="bloc-commission">
                <div className="entete-bureau">
                  <div>
                    <h2>Le bureau</h2>
                    <p className="meta" style={{ margin: 0 }}>Présidence, vice-présidences et secrétaires</p>
                  </div>
                  <a className="btn secondaire" href="?fonction=bureau#membres">Voir les membres du bureau</a>
                </div>
                <div className="grille-bureau">
                  {bureau.map((m) => (
                    <div className="case-bureau" key={m.slug}>
                      <p className="meta role-bureau">{m.fonction}</p>
                      <div className="personne-bureau">
                        <Photo chambre={chambre} slug={m.slug} src={m.photo_url} nom={nom(m)} taille={48} />
                        <div>
                          <p style={{ margin: 0, fontWeight: 700 }}><a href={hrefFiche(m)}>{nom(m)}</a></p>
                          <p className="meta" style={{ margin: 0 }}>
                            {m.groupe && m.groupe !== "Aucun" ? m.groupe : ""}
                            {m.territoire ? `${m.groupe && m.groupe !== "Aucun" ? " · " : ""}${m.territoire}` : ""}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ),
        membres: (
          <MembresCommission
            membres={membres} chambre={chambre} libelleTerritoire={libelleTerritoire}
            sousTitre={compositionQuand} dateRef={dateRef}
            slugPage={slug} manquants={manquants}
            groupeInitial={un(spe.groupe)} fonctionInitial={un(spe.fonction)}
          />
        ),
        historique: (
          <div className="bloc-commission">
            <h2>Historique de la commission</h2>
            <p className="meta">Repères vérifiés et consultation des compositions à différentes dates.</p>
            <div className="timeline-commission">
              {!o.clos && (
                <div className="evenement-commission">
                  <time className="meta" dateTime={dateRef}>{dateLongue(dateRef)}</time>
                  <strong>Composition de référence</strong>
                  <p className="meta">Photographie des membres présentée dans cette fiche.</p>
                </div>
              )}
              {vagues.map((v) => (
                <div className="evenement-commission" key={v.date}>
                  <time className="meta" dateTime={v.date}>{dateLongue(v.date)}</time>
                  <strong>(Re)composition de l&apos;organe</strong>
                  <p className="meta">
                    {v.n} membres désignés ou renouvelés à cette date.
                    {chambre === "assemblee" && v.code && (
                      <>{" "}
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
              Les dates individuelles d&apos;entrée et de sortie, telles qu&apos;elles sont publiées par la chambre,
              ne sont pas toutes consolidées dans DataParl&apos;. Aucun mouvement n&apos;est déduit d&apos;une seule photographie.
            </div>
          </div>
        ),
        collaborateurs: (
          <div className="bloc-commission">
            <h2>Les équipes des membres</h2>
            <p className="meta">Collaborateurs parlementaires des parlementaires siégeant dans cette commission, à distinguer du personnel administratif de la commission.</p>
            <div className="notice-commission">
              Les données relatives aux équipes devront être alimentées par DataParl&apos;. Aucun effectif n&apos;est estimé pour l&apos;instant.
            </div>
            <div className="linklist-commission">
              <a href="/collab">Explorer les collaborateurs parlementaires <span aria-hidden="true">↗</span></a>
              <a href="/alertes">Configurer des alertes <span aria-hidden="true">↗</span></a>
            </div>
          </div>
        ),
        travaux: (
          <div className="bloc-commission">
            <h2>Travaux parlementaires</h2>
            <p className="meta">Retrouvez les travaux de la commission auprès de leur source institutionnelle.</p>
            {ed?.urlOfficielle ? (
              <div className="linklist-commission">
                <a href={ed.urlOfficielle} target="_blank" rel="noopener noreferrer">
                  Actualités, réunions et travaux de la commission <span aria-hidden="true">↗</span>
                </a>
                {chambre === "assemblee" && (
                  <a href={`${ed.urlOfficielle}/composition`} target="_blank" rel="noopener noreferrer">
                    Composition officielle <span aria-hidden="true">↗</span>
                  </a>
                )}
              </div>
            ) : (
              <p className="meta">Aucune page institutionnelle connue pour cet organe.</p>
            )}
            <p className="meta">L&apos;intégration des rapports, auditions et comptes rendus dans DataParl&apos; reste à connecter aux données officielles.</p>
          </div>
        ),
      }} />
    </>
  );
}
