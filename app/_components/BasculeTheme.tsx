"use client";

import { useEffect, useState } from "react";

// Bascule clair / sombre. Sans choix explicite, le réglage système
// (prefers-color-scheme) s'applique via les variables CSS et le script
// inline de app/layout.tsx, qui pose .dark avant la première peinture quand
// le système est sombre : aucun flash de mauvais thème au chargement. Un clic
// pose un choix explicite mémorisé dans localStorage (« dark » ou « light »),
// traduit par les classes .dark / .light sur <html>, qui priment sur le
// réglage système (globals.css : blocs html.dark et :root:not(.light)).
export default function BasculeTheme({ variante }: { variante?: "entete" }) {
  const [sombre, setSombre] = useState<boolean | null>(null);

  useEffect(() => {
    const doc = document.documentElement;
    // Sans choix explicite, suivre le système en direct.
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    // État effectif au chargement : le choix mémorisé, sinon le réglage
    // système. Même règle que le script inline et RappelTheme, plus fiable
    // que lire la classe, que l'hydratation peut réécrire.
    const calcule = () => {
      let explicite: string | null = null;
      try { explicite = localStorage.getItem("theme"); } catch {}
      return explicite === "dark" || explicite === "light" ? explicite === "dark" : mq.matches;
    };
    setSombre(calcule());
    const suivre = (e: MediaQueryListEvent) => {
      let explicite: string | null = null;
      try { explicite = localStorage.getItem("theme"); } catch {}
      if (explicite) return;
      doc.classList.toggle("dark", e.matches);
      doc.classList.toggle("light", !e.matches);
      setSombre(e.matches);
    };
    mq.addEventListener("change", suivre);
    return () => mq.removeEventListener("change", suivre);
  }, []);

  function basculer() {
    const doc = document.documentElement;
    const apres = !doc.classList.contains("dark");
    doc.classList.toggle("dark", apres);
    doc.classList.toggle("light", !apres);
    try { localStorage.setItem("theme", apres ? "dark" : "light"); } catch {}
    setSombre(apres);
  }

  if (variante === "entete") {
    return (
      <button type="button" className="icone-entete" onClick={basculer}
        aria-label={sombre ? "Passer en thème clair" : "Passer en thème sombre"}
        title={sombre ? "Thème clair" : "Thème sombre"}>
        {sombre ? (
          <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></svg>
        ) : (
          <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" viewBox="0 0 24 24"><path d="M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z" /></svg>
        )}
      </button>
    );
  }
  return (
    <button
      type="button"
      className="bascule-theme"
      onClick={basculer}
      aria-label={sombre ? "Passer en thème clair" : "Passer en thème sombre"}
      title={sombre ? "Thème clair" : "Thème sombre"}
    >
      {sombre ? "☀" : "☾"}
    </button>
  );
}
