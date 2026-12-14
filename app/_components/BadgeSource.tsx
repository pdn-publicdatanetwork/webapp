import type { ReactNode } from "react";

// Signature visuelle de l'origine d'une information (refonte de la fiche du
// 14/12/2026). L'origine ne dépend pas de la nature de la donnée mais de qui
// l'a publiée : un site web publié par le Sénat est institutionnel, un
// réseau social retrouvé par DataParl' est une collecte.
//
// Quatre signatures, sans nouvelle couleur : jaune de la charte pour la
// collecte DataParl' (marque Σ), encre et filets pour le reste.

export type Origine = "institutionnelle" | "dataparl" | "analyse" | "protege";

const LIBELLES: Record<Origine, string> = {
  institutionnelle: "Source institutionnelle",
  dataparl: "Recensé par DataParl'",
  analyse: "Analyse DataParl'",
  protege: "Accès protégé",
};

const TITRES: Record<Origine, string> = {
  institutionnelle:
    "Information publiée par l'Assemblée nationale, le Sénat ou le Parlement européen.",
  dataparl:
    "Information retrouvée et vérifiée par DataParl' dans une source publique distincte des données institutionnelles.",
  analyse: "Indicateur ou donnée calculé par DataParl' (VigiParl', MixiParl', mouvements).",
  protege:
    "Coordonnée protégée : compte gratuit et vérification anti-robot requis, quotas appliqués.",
};

export default function BadgeSource({ origine, texte, compact = false }: {
  origine: Origine;
  texte?: ReactNode;
  compact?: boolean;
}) {
  if (compact) {
    // Mode compact : la marque seule (Σ pour une collecte DataParl', sinon
    // le libellé court), la légende complète reste dans l'attribut title.
    return (
      <span className={"badge-source badge-" + origine + " compact"} title={TITRES[origine]}>
        {origine === "dataparl" ? (
          <span className="sigma-dataparl" aria-hidden>Σ</span>
        ) : (
          <span className="libelle-badge">{LIBELLES[origine]}</span>
        )}
      </span>
    );
  }
  return (
    <span className={"badge-source badge-" + origine} title={TITRES[origine]}>
      {origine === "dataparl" && <span className="sigma-dataparl" aria-hidden>Σ</span>}
      <span className="libelle-badge">{texte ?? LIBELLES[origine]}</span>
    </span>
  );
}
