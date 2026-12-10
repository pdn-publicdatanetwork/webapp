"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import LogoSite from "./LogoSite";
import BasculeTheme from "./BasculeTheme";
import MenuShowcase from "./MenuShowcase";

// En-tête www : logo, déclencheur de recherche, accès compte, bascule de thème
// et hamburger. La recherche vit dans le menu plein écran (Hover Showcase) :
// le déclencheur et la touche « / » l'ouvrent, le champ de l'en-tête
// disparaît pendant l'ouverture, Échap referme et rend le focus.
// Sur les pages VigiParl' et MixiParl', les élus trouvés ouvrent leur page
// d'indicateurs (outil transmis au menu).

const SANS_BARRE = ["/sitemap", "/mon-compte", "/informations-legales"];

export default function EnteteShowcase({ maintenance = false }: { maintenance?: boolean }) {
  const chemin = usePathname() ?? "";
  const [ouvert, setOuvert] = useState(false);
  const [versRecherche, setVersRecherche] = useState(false);
  const precedemment = useRef<HTMLElement | null>(null);
  const entete = useRef<HTMLElement>(null);

  const outil = chemin.startsWith("/vigiparl") ? "vigiparl" : chemin.startsWith("/mixiparl") ? "mixiparl" : undefined;
  const sansBarre = SANS_BARRE.some((p) => chemin === p || chemin.startsWith(p + "/"));

  // Hauteur de l'en-tête mesurée en direct : le menu s'ouvre exactement
  // dessous, y compris quand le champ passe sur une seconde ligne en mobile.
  useEffect(() => {
    const el = entete.current;
    if (!el) return;
    const mesurer = () => document.documentElement.style.setProperty("--h-entete", Math.round(el.getBoundingClientRect().height) + "px");
    const observer = new ResizeObserver(mesurer);
    observer.observe(el);
    mesurer();
    return () => observer.disconnect();
  }, []);

  // « / » : ouvrir le menu, curseur dans la recherche.
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const cible = e.target as HTMLElement | null;
      if (cible && (cible.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(cible.tagName))) return;
      e.preventDefault();
      precedemment.current = document.activeElement as HTMLElement | null;
      setVersRecherche(true);
      setOuvert(true);
    };
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, []);

  function ouvrir(recherche: boolean) {
    precedemment.current = document.activeElement as HTMLElement | null;
    setVersRecherche(recherche);
    setOuvert(true);
  }

  function fermer() {
    setOuvert(false);
    precedemment.current?.focus?.();
  }

  return (
    <header ref={entete} className={"site entete-principale" + (ouvert ? " entete-ouvert" : "")}>
      <div className="wrap">
        <LogoSite />
        {!sansBarre && (
          <div className="barre-header">
            <button type="button" className="declencheur-recherche" onClick={() => ouvrir(true)} aria-haspopup="dialog" aria-label="Rechercher sur DataParl'">
              <svg aria-hidden="true" fill="none" height="19" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24" width="19"><circle cx="10" cy="10" r="6" /><path d="m15 15 6 6" /></svg>
              <span className="texte-declencheur">Rechercher un élu, un collaborateur…</span>
              <span className="raccourci-declencheur" aria-hidden="true">/</span>
            </button>
          </div>
        )}
        <div className="actions-entete">
          <a className="icone-entete" href="https://my.dataparl.fr/" aria-label="Mon compte" title="Mon compte">
            <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /><circle cx="12" cy="9" r="3" /><path d="M5.5 19c.6-6.2 12.4-6.2 13 0" /></svg>
          </a>
          <BasculeTheme variante="entete" />
          {!maintenance && (
            <button type="button" className="icone-entete" aria-expanded={ouvert} aria-controls="menu-showcase" aria-label={ouvert ? "Fermer le menu" : "Ouvrir le menu"} title="Menu" onClick={() => (ouvert ? fermer() : ouvrir(false))}>
              {ouvert ? (
                <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" viewBox="0 0 24 24"><path d="m5 5 14 14M19 5 5 19" /></svg>
              ) : (
                <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
              )}
            </button>
          )}
        </div>
      </div>
      {!maintenance && <MenuShowcase ouvert={ouvert} versRecherche={versRecherche} onFermer={fermer} outil={outil} />}
    </header>
  );
}
