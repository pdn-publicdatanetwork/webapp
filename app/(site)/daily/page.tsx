import type { Metadata } from "next";
import "./daily.css";
import OutilsCalendrier from "./OutilsCalendrier";
import ReseauxSociaux from "@/app/_components/ReseauxSociaux";
import { dateTitre, derniersJours, joursPublies, type Jour } from "@/lib/daily";

export const metadata: Metadata = {
  title: "Les mouvements du jour au Parlement",
  description: "Qui arrive, qui part, qui change d'équipe au Parlement aujourd'hui : les mouvements du jour, à l'Assemblée nationale, au Sénat et au Parlement européen.",
  alternates: { canonical: "/daily" },
};

type Props = { searchParams: Promise<{ mois?: string }> };
const MOIS = /^(\d{4})-(\d{2})$/;
const JOURS_SEMAINE = ["L", "M", "M", "J", "V", "S", "D"];
const PREMIER_MOIS = "2015-01";
// Chambres du détail d'une édition : libellé complet et teinte du compteur
// (bleu Assemblée nationale, rouge Sénat, neutre Parlement européen).
const CHAMBRES_EDITION: { cle: string; libelle: string; classe: string }[] = [
  { cle: "assemblee", libelle: "Assemblée nationale", classe: "an" },
  { cle: "senat", libelle: "Sénat", classe: "senat" },
  { cle: "europarl", libelle: "Parlement européen", classe: "europarl" },
];

function moisPrecedents(fin: string, n: number): string[] {
  const [a, m] = fin.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(a, m - 1 - i, 1));
    return d.toISOString().slice(0, 7);
  });
}

// Une édition dans la liste : numéro du jour, mois abrégé, jour de la semaine,
// nombre total de mouvements et détail par chambre (seulement les chambres
// qui ont publié, aucun compteur nul inventé).
function Edition({ j, vedette }: { j: Jour; vedette?: boolean }) {
  const t = new Date(j.date + "T12:00:00Z");
  const jourMois = j.date.slice(8);
  const mois = t.toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" });
  const jourSemaine = t.toLocaleDateString("fr-FR", { weekday: "long", timeZone: "UTC" });
  const chambres = CHAMBRES_EDITION.filter((c) => j.parChambre[c.cle] && j.parChambre[c.cle].n > 0);
  return (
    <a
      className={"daily-item" + (vedette ? " daily-item-vedette" : "")}
      href={"/daily/" + j.date}
      aria-label={"Édition du " + dateTitre(j.date) + " : " + j.n + (j.n > 1 ? " mouvements" : " mouvement")}
    >
      <span className="daily-date" aria-hidden="true">
        <span className="daily-jour">{jourMois}</span>
        <span className="daily-mois">{mois}</span>
      </span>
      <span className="daily-info">
        <strong>{jourSemaine}</strong>
        <span className="daily-compte">{j.n} mouvement{j.n > 1 ? "s" : ""}</span>
        <span className="daily-chambres">
          {chambres.map((c) => (
            <span key={c.cle} className={"daily-chambre " + c.classe}>
              {c.libelle} <b>{j.parChambre[c.cle].n}</b>
            </span>
          ))}
        </span>
      </span>
    </a>
  );
}

// Un mois du calendrier (recette du 12/12/2026) : trois états (édition
// publiée surlignée, date sans édition neutre, date future atténuée) et
// nombre de mouvements au survol d'une édition.
function Mois({ mois, jours, aujourdhui }: { mois: string; jours: Map<string, Jour>; aujourdhui: string }) {
  const [a, m] = mois.split("-").map(Number);
  const premier = new Date(Date.UTC(a, m - 1, 1));
  const nb = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const decal = (premier.getUTCDay() + 6) % 7;
  const cases: (number | null)[] = [...Array(decal).fill(null), ...Array.from({ length: nb }, (_, i) => i + 1)];
  return (
    <div className="daily-mois">
      <h3>{premier.toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" })}</h3>
      <div className="daily-jours">
        {JOURS_SEMAINE.map((j, i) => (
          <span key={"sem" + i} className="daily-jour-semaine" aria-hidden="true">{j}</span>
        ))}
        {cases.map((j, k) => {
          if (j === null) return <span key={"vide" + k} />;
          const d = mois + "-" + String(j).padStart(2, "0");
          const jour = jours.get(d);
          if (!jour) return <span key={d} className={"daily-jour" + (d > aujourdhui ? " avenir" : "")}>{j}</span>;
          const detail = CHAMBRES_EDITION
            .filter((c) => jour.parChambre[c.cle] && jour.parChambre[c.cle].n > 0)
            .map((c) => c.libelle + " : " + jour.parChambre[c.cle].n)
            .join(", ");
          return (
            <a
              key={d}
              className="daily-jour publie"
              href={"/daily/" + d}
              title={detail || jour.n + (jour.n > 1 ? " mouvements" : " mouvement")}
              aria-label={"Édition du " + dateTitre(d) + " : " + jour.n + (jour.n > 1 ? " mouvements" : " mouvement")}
            >
              {j}
            </a>
          );
        })}
      </div>
    </div>
  );
}

export default async function DailyIndex({ searchParams }: Props) {
  const { mois: demande } = await searchParams;
  let recents: Jour[] = [];
  let indisponible = false;
  try { recents = await derniersJours(7); } catch { indisponible = true; }
  const courant = new Date().toISOString().slice(0, 7);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const reference = demande && MOIS.test(demande) && demande >= PREMIER_MOIS && demande <= courant
    ? demande
    : (recents[0]?.date ?? courant).slice(0, 7);
  const affiches = moisPrecedents(reference, 3); // du plus récent au plus ancien
  const debut = affiches[2] + "-01";
  const [ra, rm] = reference.split("-").map(Number);
  const fin = new Date(Date.UTC(ra, rm, 0)).toISOString().slice(0, 10);
  const jours = new Map((await joursPublies(debut, fin).catch(() => [] as Jour[])).map((j) => [j.date, j]));

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Accueil", item: "https://www.dataparl.fr/" },
            { "@type": "ListItem", position: 2, name: "Les mouvements du jour", item: "https://www.dataparl.fr/daily" },
          ],
        }).replace(/</g, "\\u003c") }}
      />
      <h1>Les mouvements <span className="surligne">jour par jour</span></h1>
      <p className="lead">
        Chaque jour où les listes officielles changent, une page : qui arrive, qui part, qui change d&apos;équipe, à
        l&apos;Assemblée nationale, au Sénat et au Parlement européen.
      </p>
      {indisponible && <p className="erreur">Les données sont momentanément indisponibles.</p>}

      <section aria-labelledby="daily-editions-titre">
        <h2 id="daily-editions-titre">Les 7 derniers jours publiés</h2>
        <div className="daily-grille">
          {recents.map((j, i) => <Edition key={j.date} j={j} vedette={i === 0} />)}
        </div>
      </section>

      <section className="daily-section" aria-labelledby="daily-calendrier-titre">
        <h2 id="daily-calendrier-titre">Calendrier</h2>
        <p className="meta">Sélectionnez une date surlignée pour consulter les mouvements publiés ce jour-là.</p>
        <OutilsCalendrier reference={reference} courant={courant} premier={PREMIER_MOIS} />
        <div className="daily-calendrier">
          {[...affiches].reverse().map((m) => <Mois key={m} mois={m} jours={jours} aujourdhui={aujourdhui} />)}
        </div>
        <div className="daily-legende">
          <span className="daily-echantillon" aria-hidden="true"></span>
          <span className="petit">Édition disponible</span>
        </div>
      </section>

      <section className="daily-abonnement" aria-labelledby="daily-abonnement-titre">
        <div>
          <h2 id="daily-abonnement-titre">Recevoir le Daily et le Weekly</h2>
          <p>Recevez les mouvements qui vous intéressent, chaque jour ou chaque semaine.</p>
        </div>
        <a className="daily-cta" href="/alertes">Configurer mes alertes <span aria-hidden="true">→</span></a>
      </section>

      <section className="daily-reseaux" aria-labelledby="daily-reseaux-titre">
        <h2 id="daily-reseaux-titre">Lire le Daily sur les réseaux sociaux</h2>
        <ReseauxSociaux />
      </section>
    </>
  );
}
