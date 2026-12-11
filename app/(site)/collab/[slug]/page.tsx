import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { CHAMBRE_LONG, prenomNom } from "@/lib/format";
import { libellePeriode, moisAnnee } from "@/lib/periodes";
import { collaborateurDepuisSlug, parlementaireDepuisId, parlementairesParElu, personne, periodesCollab, suppleanceDuCollab, type Collaborateur } from "@/lib/referentiel";
import { nomAffiche } from "@/lib/format";
import { slugCollectif } from "@/lib/collectifs";
import { groupesDuCollab } from "@/lib/equipesGroupesData";
import { NOTES_COLLAB, SourcesNoteCollab } from "@/lib/notesCollab";
import { cabinetsDeCollab, ministresParIds } from "@/lib/gouvernement";
import { finEffective, periode } from "@/lib/gouvernementTypes";
import ParcoursCollab from "./ParcoursCollab";
import GrapheReseau, { type NoeudReseau } from "@/app/_components/GrapheReseau";
import ProfilCV from "./ProfilCV";
import Partager from "./Partager";
import styles from "./fiche.module.css";
import PubGoogle from "@/app/_components/PubGoogle";
import BlocRetenir from "@/app/_components/BlocRetenir";
import { MENTION_ANONYMISE, MENTION_RETRAIT, NOM_ANONYMISE } from "@/lib/publicationCollab";

// Fraîcheur horaire : le balayage JORF du matin (cron ~07:10 UTC) apparaît
// sur le site dans la journée (avant : 24 h).
export const revalidate = 3600;
type Props = { params: Promise<{ slug: string }> };

// Fiches collaborateurs indexables : listes officielles publiques (AN, Senat).
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await collaborateurDepuisSlug((await params).slug).catch(() => null);
  if (!c) return { title: "Collaborateur" };
  // Fiche anonymisée (retrait de publication) : aucune métadonnée nominative,
  // aucune indexation, aucun partage.
  if (c.anonyme) {
    return {
      title: NOM_ANONYMISE,
      description: MENTION_ANONYMISE + ".",
      alternates: { canonical: "/collab/" + c.slug },
      robots: { index: false, follow: false, nosnippet: true },
    };
  }
  const nom = prenomNom(c.prenom, c.nom);
  // Claims Google (brief) : title « Nom | DataParl' » (template du layout racine),
  // description « Parcours de Nom sur DataParl' : élus, mouvements et historique
  // depuis 2015. », og:title « Nom sur DataParl' » (og:site_name vient du layout).
  const claim = "Parcours de " + nom + " sur DataParl’ : élus, mouvements et historique depuis 2015.";
  return {
    title: nom,
    description: claim,
    alternates: { canonical: "/collab/" + c.slug },
    openGraph: { siteName: "DataParl'", title: nom + " sur DataParl’", description: claim },
  };
}

export default async function FicheCollab({ params }: Props) {
  const { slug } = await params;
  const c = await collaborateurDepuisSlug(slug).catch(() => null);
  if (!c) notFound();
  // Retrait de publication : l'ancienne URL nominative redirige en permanence
  // vers la fiche anonymisée, jamais l'inverse.
  if (c.anonyme && slug !== c.slug) permanentRedirect("/collab/" + c.slug);
  if (c.anonyme) return <FicheAnonymisee c={c} />;
  const periodes = await periodesCollab(c.collab_id);
  const actuelles = periodes.filter((p) => p.en_cours);
  // Déduplication : une ligne par poste en cours (chambre, employeur,
  // fonction) ; les périodes peuvent exister en plusieurs exemplaires
  // (imports successifs, affectations « (groupement) » du PE).
  const vus = new Set<string>();
  const actuellesVues = actuelles.filter((p) => {
    const cle = [p.chambre, p.elu_id, p.elu_nom, p.fonction].join("|");
    if (vus.has(cle)) return false;
    vus.add(cle);
    return true;
  });
  const [fiches, commeElu] = await Promise.all([
    parlementairesParElu(actuelles).catch(() => []),
    c.parlementaire_slug ? parlementaireDepuisId(c.parlementaire_slug).catch(() => null) : Promise.resolve(null),
  ]);
  const nom = prenomNom(c.prenom, c.nom);
  // Membres de cabinets ministériels rattachés à cette personne (rapprochement
  // par collab_id) : la même fiche réunit les deux parcours.
  const cabinets = c.collab_id ? await cabinetsDeCollab([c.collab_id]).catch(() => []) : [];
  // Groupes politiques auxquels cette personne est rattachée en tant
  // qu'assistant de groupement (Parlement européen) : pour nommer et lier
  // l'employeur collectif sur les périodes sans élu individuel.
  // Rapprochement par la clé de nom (affectations n'a pas de collab_id).
  const groupesGroupement = await groupesDuCollab(c.collab_cle).catch(() => []);
  const ministresGouv = new Map((await ministresParIds([...new Set(cabinets.map((p) => p.ministre_id))]).catch(() => [])).map((x) => [x.id, x]));
  // Suppléance parlementaire (table suppleances : saisie rédaction puis
  // réconciliation quotidienne du JORF, cf. collaborateurs #4 et #8) : la
  // personne est le suppléant d'un député. Tant que la suppléance n'a pas de
  // date de début, le remplacement n'a pas pris effet (ex. suspendu par un
  // recours devant le Conseil constitutionnel, art. LO137 du code électoral).
  const suppleance = await suppleanceDuCollab(c.prenom, c.nom).catch(() => null);
  const depute = suppleance ? await parlementaireDepuisId(suppleance.elu_id).catch(() => null) : null;
  const fichesDepute = depute ? await personne(depute.personne_id).catch(() => null) : null;
  const anDepute = fichesDepute ? fichesDepute.fiches.find((x) => x.chambre === "assemblee") ?? null : null;
  const nomDepute = depute ? prenomNom(depute.prenom, depute.nom) : "un député";
  const artDepute = /^[AEIOUYÉÈÊÀÎÔÛ]/i.test(nomDepute) || /^un /.test(nomDepute) ? "d'" : "de ";
  const role = c.genre === "F" ? "Collaboratrice parlementaire" : c.genre === "H" ? "Collaborateur parlementaire" : "Collaborateur(rice) parlementaire";

  return (
    <>
      <p className="meta" style={{ marginBottom: 0 }}>{role}, {c.chambres.split(" ").map((x) => CHAMBRE_LONG[x]).join(", ")}</p>
      {/* Photo de profil déclarée par l'intéressé (Ma fiche) : visible à côté
          du nom ; rien n'est affiché si la personne n'en a pas publiée. */}
      <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        {c.photo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={c.photo_url}
            alt={"Photo de " + nom}
            style={{ width: 72, height: 72, borderRadius: "50%", objectFit: "cover", border: "1px solid var(--line)", flex: "none", background: "var(--bg)" }}
          />
        ) : null}
        <h1 style={{ margin: 0 }}>{nom}</h1>
      </div>
      <p className="lead">
        {c.actif ? "En poste aujourd'hui." : `Dernière présence connue : ${moisAnnee(c.derniere_date)}.`}{" "}
        {c.n_elus > 1 ? `A travaillé pour ${c.n_elus} élus` : "A travaillé pour 1 élu"}
        {c.premiere_date ? ` depuis ${c.premiere_date.slice(0, 4)}` : ""}.
      </p>

      <Partager slug={c.slug} nom={nom} />

      {/* Précision éditoriale (alias, renommage par la source), cf.
          lib/notesCollab.tsx : visible sans compte, comme le reste de l'entête. */}
      {NOTES_COLLAB[c.collab_cle] && (
        <p className="card" style={{ maxWidth: "none" }}>
          <strong>Précision : </strong>{NOTES_COLLAB[c.collab_cle].texte}.
          <SourcesNoteCollab cle={c.collab_cle} />
        </p>
      )}

      {commeElu && (
        <p className="card" style={{ maxWidth: "none" }}>
          {nom} a aussi été {commeElu.actif ? "élu(e)" : "parlementaire"} :{" "}
          <a href={`/parlementaires/${encodeURIComponent(commeElu.slug)}`}>
            {commeElu.chambre === "senat" ? (commeElu.civilite === "Mme" ? "sénatrice" : "sénateur") : commeElu.chambre === "europarl" ? (commeElu.civilite === "Mme" ? "députée européenne" : "député européen") : (commeElu.civilite === "Mme" ? "députée" : "député")}
            {commeElu.circonscription && commeElu.chambre !== "europarl" ? ` (${commeElu.circonscription})` : ""}
          </a>
          {commeElu.actif ? ", en fonction" : commeElu.fin_mandat ? `, jusqu'en ${commeElu.fin_mandat.slice(0, 4)}` : ""}.
          <span className="meta"> Rapprochement par le nom, sans chevauchement entre ses mandats et ses postes de collaborateur.</span>
        </p>
      )}

      {/* Suppléance parlementaire : la personne est le suppléant d'un député
          (table suppleances). Tant que la suppléance n'a pas de date de
          début, le remplacement n'a pas pris effet, par exemple suspendu par
          un recours devant le Conseil constitutionnel : la fiche le dit
          explicitement plutôt que de laisser croire à un siège acquis. */}
      {suppleance && (
        <p className="card" style={{ maxWidth: "none" }}>
          <strong>Suppléance parlementaire : </strong>
          {nom} est {c.genre === "H" ? "le suppléant" : "la suppléante"} {artDepute}
          {depute
            ? <a href={`/parlementaires/${encodeURIComponent(depute.slug)}`}>{nomDepute}</a>
            : nomDepute}
          {anDepute && anDepute.circonscription
            ? `, ancien${anDepute.civilite === "Mme" ? "ne" : ""} député${anDepute.civilite === "Mme" ? "e" : ""} pour ${anDepute.circonscription}`
            : ""}
          {suppleance.debut ? `, remplacement depuis ${moisAnnee(suppleance.debut)}` : ""}.
          {" "}{suppleance.cause_debut}.
          {!suppleance.debut && (
            <> {c.genre === "F" ? "Elle" : "Il"} n{"'"}a donc pas encore pris ses fonctions de député{c.genre === "F" ? "e" : ""}.</>
          )}
          {suppleance.source && (
            <span className="meta"> (source : {suppleance.source})</span>
          )}
        </p>
      )}

      {/* Parcours certifié : sources officielles AN/Sénat, vérifié par
          DataParl'. Visuellement distinct du profil CV déclaré. */}
      <section className={styles.bloc}>
        <div className={styles.enteteBloc}>
          <h2>Parcours</h2>
          <span className={`${styles.badge} ${styles.badgeOfficiel}`}>✓ Certifié DataParl&apos;, listes officielles</span>
        </div>
        <p className="meta" style={{ margin: "2px 0 14px" }}>
          Chaque poste provient des listes officielles de l&apos;Assemblée nationale et du Sénat, vérifiées par DataParl&apos;.
        </p>

        {actuelles.length > 0 && (
          <>
            <h3>Aujourd&apos;hui</h3>
            <ul className="organes">
              {actuellesVues.map((p, i) => {
                const f = fiches.find((x) => x.chambre === p.chambre && x.elu_id === p.elu_id);
                // Assistant rattaché au groupement (Parlement européen) : pas
                // d'élu employeur individuel, le groupe politique est
                // l'employeur collectif.
                if (!f && !p.elu_nom && /groupement/i.test(p.fonction ?? "")) {
                  const sigle = p.chambre === "europarl" ? groupesGroupement[0] : "";
                  const fonction = (p.fonction || "").replace(/\s*\(groupement\)\s*/i, " ").trim();
                  return (
                    <li key={i}>
                      {(fonction || (c.genre === "F" ? "Collaboratrice" : "Collaborateur")) + " rattaché" + (c.genre === "F" ? "e" : "") + " au "}
                      {sigle
                        ? <a href={`/groupe/pe-${slugCollectif(sigle)}/`}>{`groupe politique ${sigle} (groupement)`}</a>
                        : "groupe politique (groupement)"}
                      <span className="meta">, {CHAMBRE_LONG[p.chambre]}, {libellePeriode(p)}</span>
                    </li>
                  );
                }
                const eluNom = f ? prenomNom(f.prenom, f.nom) : nomAffiche(p.elu_nom);
                return (
                  <li key={i}>
                    {p.fonction || (c.genre === "F" ? "Collaboratrice" : "Collaborateur")} de{" "}
                    {f ? <a href={`/parlementaires/${encodeURIComponent(f.slug)}`}>{eluNom}</a> : eluNom}
                    <span className="meta">, {CHAMBRE_LONG[p.chambre]}{f?.groupe ? `, ${f.groupe}` : ""}, {libellePeriode(p)}</span>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        <ParcoursCollab id={c.collab_id} suite={`/collab/${c.slug}`} />
      </section>

      {/* Réseau des employeurs partagés : quand la personne travaille pour
          plusieurs eurodéputés (assistant de groupement en particulier), le
          graphe montre d'un coup d'œil tous les élus reliés, comme le réseau
          des tiers payants et prestataires. */}
      {(() => {
        const employeursPe = actuellesVues
          .filter((p) => p.chambre === "europarl" && p.elu_id)
          .map((p) => ({ p, f: fiches.find((x) => x.chambre === p.chambre && x.elu_id === p.elu_id) }))
          .filter(({ p, f }) => f || p.elu_nom);
        const uniques = [...new Map(employeursPe.map(({ p, f }) => [p.elu_id, { p, f }])).values()];
        if (uniques.length < 3) return null;
        const noeuds: NoeudReseau[] = [
          { id: "collab", label: c.nom, type: "structure", poids: uniques.length },
          ...uniques.map(({ p, f }) => ({
            id: p.elu_id,
            label: f ? prenomNom(f.prenom, f.nom) : nomAffiche(p.elu_nom),
            type: "elu" as const,
            groupe: f?.groupe || undefined,
            href: f ? `/parlementaires/${encodeURIComponent(f.slug)}` : undefined,
          })),
        ];
        const aretes = uniques.map(({ p }) => ({ source: "collab", target: p.elu_id }));
        return (
          <section>
            <h2>Le réseau des employeurs partagés</h2>
            <p className="meta" style={{ marginTop: 0 }}>
              {nom} travaille pour {uniques.length} eurodéputés à la fois (assistant de groupement) : le nœud
              central, c'est {nom} ; chaque nœud est un élu employeur, coloré selon son groupe politique.
            </p>
            <GrapheReseau noeuds={noeuds} aretes={aretes} nomsElus libelleStructures="Collaborateur" />
          </section>
        );
      })()}

      {/* Annonce display AdSense : entre le parcours certifié et le profil
          CV déclaré, seul emplacement publicitaire de la fiche. Aucun espace
          réservé tant que NEXT_PUBLIC_ADSENSE_SLOT n'est pas défini. */}
      <PubGoogle />

      {/* Profil CV déclaré par l'intéressé : rubrique séparée, réservée aux
          comptes, jamais mélangée aux parcours sourcés AN/Sénat. */}
      <ProfilCV slug={c.slug} />

      {cabinets.length > 0 && (
        <>
          <h2>Cabinet ministériel</h2>
          <ul className="gouvernement">
            {cabinets.map((p) => {
              const mi = ministresGouv.get(p.ministre_id);
              return (
                <li key={p.id}>
                  {p.fonction || "Membre de cabinet"} au cabinet de{" "}
                  {mi ? <a href={"/gouv/m/" + encodeURIComponent(mi.id)}>{prenomNom(mi.prenom, mi.nom)}</a> : "ministre inconnu"}
                  <span className="meta">
                    {" (" + (mi ? (mi.portefeuille || mi.fonction) + ", " + mi.gouvernement + ", " : "") + periode(p.debut, finEffective(p.fin, mi?.fin ?? null)) + ")"}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {/* Rétention : après une lecture de fiche, proposer les alertes email
          (l'inscription aux alertes inclut la newsletter). */}
      <BlocRetenir />

      <p className="meta" style={{ marginTop: 32 }}>
        Fiche établie d&apos;après les listes officielles de collaborateurs publiées par l&apos;Assemblée nationale et le Sénat.
        Deux personnes homonymes peuvent être confondues. Pour faire rectifier ou masquer une information :{" "}
        <a href="/contact?sujet=rgpd">formulaire de contact</a>.
      </p>
    </>
  );
}

// Fiche d'un collaborateur dont l'identité est retirée de la publication
// (RGPD, art. 17) : le parcours certifié reste, l'identité ne quitte jamais le
// serveur (lib/publicationCollab.ts). Gabarit : maquette v2.
function FicheAnonymisee({ c }: { c: Collaborateur }) {
  return (
    <>
      <p className="meta" style={{ marginBottom: 0 }}>Collaborateur parlementaire</p>
      <h1>{NOM_ANONYMISE}</h1>
      <p className="lead">{MENTION_ANONYMISE}.</p>
      <p className="card" style={{ maxWidth: "none" }}>
        <strong>Retrait à la demande du collaborateur : </strong>{MENTION_RETRAIT}
      </p>
      <section className={styles.bloc}>
        <div className={styles.enteteBloc}>
          <h2>Parcours</h2>
          <span className={`${styles.badge} ${styles.badgeOfficiel}`}>✓ Certifié DataParl&apos;, listes officielles</span>
        </div>
        <p className="meta" style={{ margin: "2px 0 14px" }}>
          Chaque poste provient des listes officielles de l&apos;Assemblée nationale et du Sénat, vérifiées par DataParl&apos;.
        </p>
        <ParcoursCollab id={c.collab_id} suite={`/collab/${c.slug}`} />
      </section>
      <BlocRetenir />
      <p className="meta" style={{ marginTop: 32 }}>
        Pour exercer vos droits sur les données publiées (accès, rectification, effacement) :{" "}
        <a href="/contact?sujet=rgpd">formulaire de contact</a>.
      </p>
    </>
  );
}
