// Précisions éditoriales affichées sur les fiches collaborateurs et dans les
// équipes des élus : alias, renommage par la source. Clé : collab_cle.
// Chaque entrée correspond à un tranchement documenté dans le pipeline
// (data/doutes.csv du dépôt collaborateurs) ; ajouter ou retirer une entrée
// ici seulement après y avoir consigné le tranchement.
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
