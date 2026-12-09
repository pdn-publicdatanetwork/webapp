// Précisions éditoriales affichées sur les fiches collaborateurs et dans les
// équipes des élus : alias, renommage par la source. Clé : collab_cle.
// Chaque entrée correspond soit à un tranchement documenté dans le pipeline
// (data/doutes.csv du dépôt collaborateurs), soit à une précision éditoriale
// sourcée (alias, nom d'usage) ; le rendre ici seulement avec ses sources.
export type NoteCollab = { texte: string; sources: { nom: string; url: string }[] };

export const NOTES_COLLAB: Record<string, NoteCollab> = {
  "chalendard robin": {
    texte:
      "Deux fiches distinctes existaient : la même personne est inscrite sous le nom « Robin Michel » dans les listes officielles de l'Assemblée nationale jusqu'en février 2026, puis sous le nom de « Robin Chalendard »",
    sources: [
      {
        nom: "Europe 1",
        url: "https://www.europe1.fr/police-justice/mort-de-quentin-un-deuxieme-assistant-parlementaire-de-raphael-arnault-fait-partie-des-personnes-interpellees-899113",
      },
      {
        nom: "TF1 Info",
        url: "https://www.tf1info.fr/politique/verif-l-assistant-parlementaire-de-raphael-arnault-a-t-il-ete-embauche-sous-pseudo-a-l-assemblee-nationale-2425716.html",
      },
    ],
  },
  "galvan adrian": {
    texte:
      "Inscrit sous le nom d'usage « Adrian Galvan » dans les listes officielles de l'Assemblée nationale : il s'agit d'Adrian Besseyre, qui n'a pas changé de nom à l'état civil",
    sources: [
      {
        nom: "Wikipédia",
        url: "https://fr.wikipedia.org/wiki/Mort_de_Quentin_Deranque",
      },
      {
        nom: "Zoomdici",
        url: "https://www.zoomdici.fr/actualite/affaire-quentin-deranque-un-suspect-de-haute-loire-libere-lautre-poursuivi",
      },
      {
        nom: "Observatoire des violences",
        url: "https://www.observatoire-violences.fr/articles/lyon-quentin-militant-nationaliste-de-23-ans-assassine-par-des-antifas-de-la-jeune-garde",
      },
    ],
  },
};

// Rendu partagé des sources d'une précision (liens externes), utilisé sur la
// fiche collaborateur et dans le tableau d'équipe de la page élu.
export function SourcesNoteCollab({ cle }: { cle: string }) {
  const note = NOTES_COLLAB[cle];
  if (!note || note.sources.length === 0) return null;
  return (
    <>
      {" "}Sources :{" "}
      {note.sources.map((s, i) => (
        <span key={s.url}>
          {i ? ", " : ""}
          <a href={s.url} target="_blank" rel="noopener noreferrer">{s.nom}</a>
        </span>
      ))}
    </>
  );
}
