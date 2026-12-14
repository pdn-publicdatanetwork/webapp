import type { Metadata } from "next";
import { notFound } from "next/navigation";
import BadgeSource from "@/app/_components/BadgeSource";
import { CHAMBRE_LONG } from "@/app/_components/ListeElus";
import { decomposerSlugOrgane, sansGroupe } from "@/lib/collectifs";
import {
  LIBELLE_TYPE, organeDepuisSlug, parlementairesDesElus, rangFonction,
  type ParlementaireOrgane,
} from "@/lib/organesData";
import { moisAnnee } from "@/lib/periodes";
import { prenomNomUsuel } from "@/lib/format";
import "./commission.css";

// Fiche d'un organe parlementaire (commission, délégation, mission, office),
// liée depuis les fiches des parlementaires (v4). Adresse :
// /commission/{chambre}-{slug du libellé}, ex. /commission/an-commission-des-affaires-etrangeres.
// Le préfixe de chambre désambiguïse un même nom d'organe présent dans
// plusieurs chambres. La composition vient des affectations institutionnelles
// synchronisées chaque nuit ; sitemap des commissions : hors périmètre v4.

export const revalidate = 86400;
type Props = { params: Promise<{ organe: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = (await params).organe;
  const d = decomposerSlugOrgane(slug);
  if (!d) return {};
  const o = await organeDepuisSlug(d.chambre, d.slugLibelle).catch(() => null);
  if (!o) return {};
  return {
    title: `${o.libelle} : ${CHAMBRE_LONG[o.chambre]}`,
    description: `Composition de ${o.libelle} à ${CHAMBRE_LONG[o.chambre]} : les parlementaires membres, leurs fonctions au sein de l'organe et leurs fiches.`,
    alternates: { canonical: `/commission/${slug}` },
  };
}

export default async function PageCommission({ params }: Props) {
  const slug = (await params).organe;
  const d = decomposerSlugOrgane(slug);
  if (!d) notFound();
  const o = await organeDepuisSlug(d.chambre, d.slugLibelle).catch(() => null);
  if (!o) notFound();

  // Fiches des membres (les anciens élus d'un organe clos gardent leur
  // fiche, inactive) : sans fiche, pas de lien, la ligne n'est pas affichée.
  const fiches = await parlementairesDesElus(o.chambre, o.composition.map((a) => a.elu_id))
    .catch((): Map<string, ParlementaireOrgane> => new Map());
  const membres = o.composition
    .map((a) => ({ a, f: fiches.get(a.elu_id) }))
    .filter((x): x is { a: (typeof o.composition)[number]; f: ParlementaireOrgane } => Boolean(x.f))
    .map(({ a, f }) => ({
      prenom: f.prenom, nom: f.nom, slug: f.slug, groupe: f.groupe,
      fonction: a.fonction || "Membre", debut: a.debut,
    }))
    .sort((a, b) =>
      rangFonction(a.fonction) - rangFonction(b.fonction)
      || a.nom.localeCompare(b.nom, "fr") || a.prenom.localeCompare(b.prenom, "fr"));

  const titre = `${o.libelle} : ${CHAMBRE_LONG[o.chambre]}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: titre,
    numberOfItems: membres.length,
  };
  const filAriane = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Parlementaires", item: "https://www.dataparl.fr/parlementaires" },
      { "@type": "ListItem", position: 2, name: o.libelle },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(filAriane).replace(/</g, "\\u003c") }} />
      <p className="meta" style={{ marginTop: 0 }}>
        <a href="/parlementaires">← Tous les parlementaires</a>
      </p>
      <h1>{o.libelle}</h1>
      <p className="lead">
        Les {membres.length} membre{membres.length > 1 ? "s" : ""} de {o.libelle} à {CHAMBRE_LONG[o.chambre]},
        avec leurs fonctions au sein de l&apos;organe et leurs fiches parlementaires.
      </p>
      <p className="meta">
        <BadgeSource origine="institutionnelle" />{" "}
        {CHAMBRE_LONG[o.chambre]}, {LIBELLE_TYPE[o.type] ?? "Organe parlementaire"}, composition{" "}
        {o.clos ? `au dernier état connu (${moisAnnee(o.finMax)})` : "en cours"}.
      </p>
      <h2>{o.clos ? `Composition au ${moisAnnee(o.finMax)}` : "Composition en cours"}</h2>
      {membres.length === 0 ? (
        <p className="meta">Aucun membre recensé pour cet organe.</p>
      ) : (
        <table className="stats stats-zebres">
          <thead><tr><th>Membre</th><th>Groupe</th><th>Fonction</th></tr></thead>
          <tbody>
            {membres.map((m) => (
              <tr key={m.slug}>
                <td><a href={`/parlementaires/${encodeURIComponent(m.slug)}`}>{prenomNomUsuel(m.prenom, m.nom)}</a></td>
                <td>{sansGroupe(m.groupe) ? "" : m.groupe}</td>
                <td>
                  {m.fonction}
                  {m.debut && <span className="meta">, depuis {moisAnnee(m.debut)}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
