import type { ReactNode } from "react";

// Logo de commission pour l'annuaire /commission : pastille ronde dans
// l'esprit des logos institutionnels des commissions (anneau aux couleurs
// de la chambre, glyphe au centre selon la thématique), dessinée en SVG
// pour rester nette à toute taille. Les glyphes sont maison : les fichiers
// officiels de chaque commission ne sont pas publiés en un jeu stable par
// les chambres ; le glyphe « neutre » (péristyle) marque les organes sans
// thématique au référentiel (commissions d'enquête et spéciales,
// délégations, offices, missions). Les couleurs sont celles de la charte
// des chambres du site (lib/couleurs), fixes comme tout logo.

const GLYPHES: Record<string, ReactNode> = {
  "Droit et institutions": (
    <g>
      <path d="M12 4v16M8 20h8M5 6h14" />
      <path d="M7 6 4.5 11a3 3 0 0 0 5.5 0Z" />
      <path d="M17 6l2.5 5a3 3 0 0 1-5.5 0Z" />
    </g>
  ),
  "Économie et finances": (
    <g>
      <ellipse cx="12" cy="6.5" rx="7" ry="2.8" />
      <path d="M5 6.5v5.5c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V6.5" />
      <path d="M5 12v5.5c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V12" />
    </g>
  ),
  "Europe et international": (
    <g>
      <circle cx="12" cy="12" r="9" />
      <ellipse cx="12" cy="12" rx="3.8" ry="9" />
      <path d="M3.6 9h16.8M3.6 15h16.8" />
    </g>
  ),
  "Social et santé": <path d="M12 20c-4.6-3.6-8-6.6-8-10a4.4 4.4 0 0 1 8-2.6A4.4 4.4 0 0 1 20 10c0 3.4-3.4 6.4-8 10Z" />,
  "Défense et sécurité": (
    <g>
      <path d="M12 3l7.5 2.6v6.1c0 4.9-3.4 8-7.5 9.3-4.1-1.3-7.5-4.4-7.5-9.3V5.6Z" />
      <path d="m9 11.5 2 2 4-4.5" />
    </g>
  ),
  "Environnement et territoires": (
    <g>
      <path d="M20 4C10.5 4.5 4.5 10.5 4 20c9.5.5 15.5-5.5 16-16Z" />
      <path d="M4.5 19.5C9 14.5 14 9.5 19.5 4.5" />
    </g>
  ),
  "Culture et éducation": (
    <g>
      <path d="M12 6.5C10.7 5.2 8.7 4.5 6 4.5c-.8 0-1.3.5-1.3 1.2v11.3c0-.7.5-1.2 1.3-1.2 2.7 0 4.7.7 6 2 1.3-1.3 3.3-2 6-2 .8 0 1.3.5 1.3 1.2V5.7c0-.7-.5-1.2-1.3-1.2-2.7 0-4.7.7-6 2Z" />
      <path d="M12 6.5v11.3" />
    </g>
  ),
  neutre: (
    <g>
      <path d="M3 10 12 4l9 6H3Z" />
      <path d="M5 17.5h14M3.5 20.5h17" />
      <path d="M6.5 12.5v5M12 12.5v5M17.5 12.5v5" />
    </g>
  ),
};

// Pastille d'une commission : l'anneau porte les couleurs de la chambre,
// le glyphe la thématique (doré à l'Assemblée, rouge au Sénat, blanc sur
// le bleu européen).
export default function LogoCommission({ chambre, theme, taille = 40 }: { chambre: string; theme?: string | null; taille?: number }) {
  const dessin = (theme && GLYPHES[theme]) ?? GLYPHES.neutre;
  const glyphe = (couleur: string) => (
    <g transform="translate(8 8)" fill="none" stroke={couleur} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{dessin}</g>
  );
  if (chambre === "senat") {
    return (
      <svg viewBox="0 0 40 40" width={taille} height={taille} aria-hidden="true" role="presentation">
        <circle cx="20" cy="20" r="19" fill="var(--card, #fff)" />
        <circle cx="20" cy="20" r="17.5" fill="none" stroke="#D71920" strokeWidth="3" />
        {glyphe("#D71920")}
      </svg>
    );
  }
  if (chambre === "europarl") {
    return (
      <svg viewBox="0 0 40 40" width={taille} height={taille} aria-hidden="true" role="presentation">
        <circle cx="20" cy="20" r="19" fill="#003399" />
        {glyphe("#fff")}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 40 40" width={taille} height={taille} aria-hidden="true" role="presentation">
      <circle cx="20" cy="20" r="19" fill="var(--card, #fff)" />
      <circle cx="20" cy="20" r="17.5" fill="none" stroke="#164DFF" strokeWidth="3" />
      <circle cx="20" cy="20" r="13.8" fill="none" stroke="#D71920" strokeWidth="1.1" />
      {glyphe("#C9A227")}
    </svg>
  );
}
