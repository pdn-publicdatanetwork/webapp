import type { Metadata } from "next";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Nettoyage des fiches collaborateurs : doublons et changements de nom",
  description:
    "Comment DataParl' détecte les doublons nés d'un changement de nom (mariage, divorce, orthographe) dans les listes officielles, vérifie les candidats et fusionne les fiches sans jamais effacer la trace de la correction.",
  alternates: { canonical: "/methode/nettoyage" },
  openGraph: {
    siteName: "DataParl'",
    title: "Nettoyage des fiches collaborateurs : DataParl'",
    description: "Doublons, changements de nom et fusions documentées, la méthode de nettoyage des fiches collaborateurs.",
    url: "https://www.dataparl.fr/methode/nettoyage",
    type: "article",
  },
};

type Chiffre = { valeur: string; libelle: string; detail: string };

// Chiffres du balayage et du chantier de fusion du 9 décembre 2026 (AN et Sénat).
const CHIFFRES: Chiffre[] = [
  { valeur: "485", libelle: "paires candidates", detail: "fiches qui se succèdent dans le temps chez un même élu en partageant un prénom ou un nom" },
  { valeur: "108", libelle: "paires quasi certaines", detail: "variante d'orthographe ou inversion du même nom, élu commun : fusionnées" },
  { valeur: "102", libelle: "personnes unifiées", detail: "les 108 paires se ramènent à 102 personnes (certaines avaient trois ou quatre fiches)" },
  { valeur: "107", libelle: "fiches absorbées", detail: "fiches dupliquées retirées, leurs parcours rattachés à la fiche conservée" },
  { valeur: "102", libelle: "précisions publiées", detail: "une carte « Précision » par fiche unifiée, avec l'ancienne orthographe et la date de bascule" },
  { valeur: "107", libelle: "redirections", detail: "les anciennes adresses renvoient durablement vers la fiche unifiée" },
];

export default function NettoyageFiches() {
  return (
    <div className="methode">
      <p className="meta"><a href="/methode">← Méthode</a></p>
      <h1>Le <span className="surligne">nettoyage</span> des fiches collaborateurs</h1>
      <p className="lead">
        Les listes officielles changent l&apos;orthographe des noms : mariage, divorce, nom d&apos;usage,
        coquille corrigée. Chaque variation peut faire naître une seconde fiche pour une même
        personne. Cette page explique comment ces doublons sont repérés, vérifiés puis fusionnés,
        et comment la correction reste toujours visible sur le site.
      </p>

      <h2 id="doublons">Pourquoi une même personne peut avoir deux fiches</h2>
      <p>
        Les publications officielles sont des photographies : chaque liste donne l&apos;orthographe du
        jour. Si un collaborateur apparaît sous un nom dans une liste, puis sous un autre nom dans
        la liste suivante, la collecte voit la fin d&apos;un poste et l&apos;embauche d&apos;un
        homonyme : deux fiches naissent, et un parcours unique est coupé en deux. Les causes
        les plus fréquentes :
      </p>
      <ul>
        <li><strong>mariage ou divorce</strong> : un nom composé est ajouté, retiré ou recomposé ;</li>
        <li><strong>nom d&apos;usage ou pseudonyme</strong> : la personne est inscrite sous un nom qui n&apos;est pas celui de son état civil ;</li>
        <li><strong>variante d&apos;orthographe</strong> : coquille de la source, accent ou trait d&apos;union déplacé, translittération.</li>
      </ul>


      <h2 id="contexte">Le contexte : les noms d&apos;usage</h2>
      <p>
        À l&apos;automne 2025, la révélation que des collaborateurs de députés exerçaient sous un
        nom d&apos;usage, distinct de leur nom d&apos;état civil, a déclenché une polémique. Fin
        février 2026, la présidence de l&apos;Assemblée nationale a fait passer en revue
        l&apos;ensemble des contrats et interdit l&apos;inscription sous pseudonyme dans les
        listes : les personnes concernées y sont ensuite apparues sous leur nom d&apos;état civil.
        Ces changements ont la même apparence qu&apos;un mariage ou qu&apos;une coquille, mais un
        sens tout autre : impossible de trancher en ne regardant que les listes. C&apos;est une des
        raisons pour lesquelles aucune fusion n&apos;est automatique au-delà de la simple
        orthographe.
      </p>

      <h2 id="detection">La détection</h2>
      <p>
        Les fiches sont comparées systématiquement : toute paire qui se succède dans le temps chez
        un même élu (ou à quelques jours d&apos;intervalle) tout en partageant un prénom ou un nom
        devient une candidate. Chaque paire reçoit alors un indice de confiance construit sur des
        signaux objectifs : élus communs, écart entre les deux périodes, cohérence des genres, forme
        du changement (inclusion d&apos;un nom dans l&apos;autre, inversion, coquille d&apos;une
        lettre). Le balayage de décembre 2026 a produit 485 paires candidates, classées de
        « quasi certaine » (108) à « très douteuse » (15) : le motif le plus fréquent est la simple
        homonymie, deux personnes distinctes recrutées par le même élu.
      </p>

      <h2 id="traitement">Le traitement, par palier</h2>
      <p>
        Seul le palier quasi certain, celui des variantes d&apos;orthographe constatées chez les
        mêmes élus, a été fusionné d&apos;office : 102 personnes unifiées le 9 décembre 2026.
        Tout le reste, notamment les changements complets de nom qui peuvent être autant un mariage
        qu&apos;un pseudonyme, attend une confirmation externe (presse, document officiel) avant
        toute fusion : 71 paires probables restent ainsi à instruire. Ce principe de précaution
        vise l&apos;exactitude : il vaut mieux deux fiches de trop qu&apos;un parcours inventé.
      </p>
      <div className="defile">
        <table className="stats">
          <thead>
            <tr><th>Chiffre</th><th>Détail</th></tr>
          </thead>
          <tbody>
            {CHIFFRES.map((c) => (
              <tr key={c.libelle}>
                <td><strong>{c.valeur}</strong> {c.libelle}</td>
                <td>{c.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 id="visible">Ce que la correction change sur le site</h2>
      <ul>
        <li>
          <strong>Une carte « Précision » apparaît sur la fiche unifiée.</strong> Elle indique
          l&apos;ancienne orthographe et le mois de bascule observé dans les listes officielles,
          sans en déduire le motif : ce que les listes montrent, et rien de plus.
        </li>
        <li>
          <strong>L&apos;ancienne adresse ne disparaît pas.</strong> Elle renvoie en permanence
          vers la fiche unifiée : un lien partagé ou indexé reste bon.
        </li>
        <li>
          <strong>Le parcours est recollé.</strong> Les périodes et mouvements des fiches
          absorbées sont rattachés à la fiche conservée : dates, élus et chambres se lisent
          désormais sur une seule trajectoire.
        </li>
        <li>
          <strong>Chaque tranchement est consigné.</strong> Les fusions et les cas laissés en
          suspens figurent dans le registre des doutes publié avec les
          <a href="https://www.data.gouv.fr/fr/organizations/dataparl/" target="_blank" rel="noopener noreferrer"> jeux de données</a>.
        </li>
      </ul>

      <h2 id="mariage">Mariage, divorce : ce que nous ne devinons pas</h2>
      <p>
        Quand la structure du nom montre l&apos;ajout ou le retrait d&apos;un élément, la fusion
        est faite sur la foi des listes officielles. Mais le motif, lui, n&apos;est jamais affirmé
        sans source : dire « mariage » ou « divorce » à la place d&apos;une personne relève de sa
        vie privée, pas d&apos;une liste administrative. La carte « Précision » se borne donc à ce
        que les listes montrent : une orthographe, une date de bascule, et rien de plus.
      </p>

      <h2 id="limites">Limites et signalement</h2>
      <p>
        Le balayage couvre l&apos;Assemblée nationale et le Sénat ; le Parlement européen, dont
        les publications sont d&apos;une autre forme, reste à couvrir. Les signaux sont forts mais
        un doublon peut subsister, et une fusion peut toujours être remise en cause : si une fiche
        vous semble fausse, <a href="/contact">écrivez-nous</a> en précisant la page et, si possible,
        la publication officielle qui contredit notre donnée.
      </p>

      <p className="meta" style={{ marginTop: 32 }}>
        Voir aussi : <a href="/methode">la méthode</a>,{" "}
        <a href="/methode/sources">la liste des sources</a>,{" "}
        <a href="/faq">les questions fréquentes</a>.
      </p>
    </div>
  );
}
