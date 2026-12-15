"use client";
// Partage regroupé : un seul bouton, un menu (copie du lien et réseaux),
// plutôt qu'une rangée d'icônes permanentes. Refermé par un clic extérieur
// ou la touche Échap. Titre passé au partage natif le cas échéant.
import { useEffect, useRef, useState } from "react";
import { liensPartage } from "./Partage";

type Props = { url: string; texte: string; titre?: string };

const RESEAUX: { cle: keyof ReturnType<typeof liensPartage>; libelle: string }[] = [
  { cle: "x", libelle: "Partager sur X" },
  { cle: "linkedin", libelle: "Partager sur LinkedIn" },
  { cle: "bluesky", libelle: "Partager sur Bluesky" },
  { cle: "facebook", libelle: "Partager sur Facebook" },
];

export default function PartageMenu({ url, texte }: Props) {
  const [ouvert, setOuvert] = useState(false);
  const [copie, setCopie] = useState(false);
  const racine = useRef<HTMLDivElement>(null);
  const liens = liensPartage(url, texte);

  useEffect(() => {
    if (!ouvert) return;
    const dehors = (e: MouseEvent) => { if (racine.current && !racine.current.contains(e.target as Node)) setOuvert(false); };
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("click", dehors);
    document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("click", dehors); document.removeEventListener("keydown", echap); };
  }, [ouvert]);

  const copier = async () => {
    try { await navigator.clipboard.writeText(url); setCopie(true); setTimeout(() => setCopie(false), 2000); } catch { /* presse-papiers refusé */ }
    setOuvert(false);
  };

  return (
    <div className="partage-menu" ref={racine}>
      <button type="button" className="btn secondaire bouton-partage" aria-haspopup="menu" aria-expanded={ouvert}
        onClick={() => setOuvert(!ouvert)}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" />
          <path d="m9 10 6-4m-6 8 6 4" />
        </svg>
        Partager
      </button>
      {ouvert && (
        <ul className="menu-partage" role="menu">
          <li role="none"><button type="button" role="menuitem" onClick={copier}>{copie ? "Lien copié" : "Copier le lien"}</button></li>
          {RESEAUX.map((r) => (
            <li key={r.cle} role="none">
              <a role="menuitem" href={liens[r.cle]} target="_blank" rel="noopener noreferrer"
                onClick={() => setOuvert(false)}>{r.libelle}</a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
