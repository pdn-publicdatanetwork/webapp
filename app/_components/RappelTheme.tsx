"use client";
import { useEffect, useLayoutEffect } from "react";

// Rappel du thème après l'hydratation. Le script inline de app/layout.tsx
// pose .dark ou .light sur <html> avant la première peinture, mais cet
// attribut class porte aussi les variables de polices (next/font) et il
// est géré par React : à l'hydratation, React peut le réécrire avec sa
// valeur attendue, sans la classe posée par le script. Le choix mémorisé
// semblait alors perdu à chaque changement d'onglet ou de page. Ce composant
// repose la classe juste après l'hydratation, avant la première peinture,
// avec la même règle que le script inline et la bascule BasculeTheme :
// choix mémorisé, sinon réglage système. Aucun rendu, rien de visible.

const effetAvantPeinture = typeof window === "undefined" ? useEffect : useLayoutEffect;

export default function RappelTheme() {
  effetAvantPeinture(() => {
    const doc = document.documentElement;
    let sombre: boolean;
    try {
      const t = localStorage.getItem("theme");
      sombre = t === "dark" || t === "light" ? t === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    } catch {
      return; // stockage indisponible : on ne touche à rien
    }
    doc.classList.toggle("dark", sombre);
    doc.classList.toggle("light", !sombre);
  }, []);
  return null;
}
