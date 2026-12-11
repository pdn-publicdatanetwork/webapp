"use client";

import { useEffect, useState } from "react";
import EnteteShowcase from "./EnteteShowcase";
import "./pied.css";

// En-tête www : logo, déclencheur de recherche, accès compte, bascule de
// thème et hamburger. Le menu plein écran « Hover Showcase » porte le
// catalogue Explorer / Outils et la recherche unique (voir EnteteShowcase et
// MenuShowcase). En mode maintenance, le hamburger disparaît : ses rubriques
// sont coupées ; restent logo, recherche et pied de page.
export function EnTeteSite({ maintenance = false }: { maintenance?: boolean }) {
  return <EnteteShowcase maintenance={maintenance} />;
}

// Mémoire du pied replié : même principe que la bascule de thème
// (localStorage). Sans choix mémorisé : déplié au-dessus du seuil mobile,
// plié en dessous (860 px, la largeur de la colonne .wrap).
const CLE_PIED = "pied-ouvert";
const SEUIL_MOBILE = 860;

// Pied de page repliable (suite de la maquette dataparl-nouveau-footer.html) :
// la marque et la tagline servent de poignée (details/summary natif : clavier
// et lecteurs d'écran), le dépliage révèle les colonnes Explorer / Outils /
// Informations. © 2026, Statut des services et Informations légales restent
// visibles même plié. La variante « api » garde le pied une ligne du domaine
// API. Le HTML serveur est rendu plié (pas d'écart d'hydratation), le choix
// s'applique après montage.
export function PiedDePage({ api = false }: { api?: boolean }) {
  const [ouvert, setOuvert] = useState(false);

  useEffect(() => {
    let memo: string | null = null;
    try {
      memo = localStorage.getItem(CLE_PIED);
    } catch {
      memo = null;
    }
    setOuvert(memo !== null ? memo === "1" : window.innerWidth >= SEUIL_MOBILE);
  }, []);

  const basculer = () => {
    const o = !ouvert;
    setOuvert(o);
    try {
      localStorage.setItem(CLE_PIED, o ? "1" : "0");
    } catch {
      /* stockage indisponible : le pied suit simplement la session */
    }
  };

  if (api) {
    return (
      <footer className="site">
        <div className="wrap pied-une-ligne">
          <span className="meta">
            © 2026 DataParl&apos; API : DataParl&apos; au format brut.
          </span>
          <nav aria-label="Plan du site de l'API">
            <a href="/sitemap">Plan du site</a>
            <a href="https://www.dataparl.fr/informations-legales/cgu-api">Informations légales</a>
          </nav>
        </div>
      </footer>
    );
  }
  return (
    <footer className="pied-nouveau">
      <div className="pied-inner">
        <details className="pied-detail" open={ouvert}>
          <summary
            className="pied-tete"
            onClick={(e) => {
              e.preventDefault();
              basculer();
            }}
          >
            <div>
              <a className="pied-marque" href="/" aria-label="DataParl&apos;, accueil">Data<span>Parl&apos;</span></a>
              <p className="pied-tagline">Le Parlement, pièce par pièce.</p>
            </div>
            <svg className="pied-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <nav aria-label="Navigation de pied de page" className="pied-colonnes">
            <section>
              <h2>Explorer</h2>
              <ul>
                <li><a href="/mouvements">Mouvements</a></li>
                <li><a href="/collab">Collaborateurs</a></li>
                <li><a href="/parlementaires">Parlementaires</a></li>
                <li><a href="/parti">Partis</a></li>
                <li><a href="/gouv">Gouvernement</a></li>
              </ul>
            </section>
            <section>
              <h2>Outils</h2>
              <ul>
                <li><a href="/vigiparl">VigiParl&apos;</a></li>
                <li><a href="/mixiparl">MixiParl&apos;</a></li>
                <li><a href="/daily">DataParl&apos; Daily</a></li>
                <li><a href="https://jobs.dataparl.fr/">DataParl&apos; Jobs</a></li>
                <li><a href="https://my.dataparl.fr/">Mon compte</a></li>
              </ul>
            </section>
            <section>
              <h2>Informations</h2>
              <ul>
                <li><a href="/a-propos">À propos</a></li>
                <li><a href="/contact">Contact</a></li>
                <li><a href="/presse">Espace presse</a></li>
                <li><a href="/informations-legales">Informations légales</a></li>
                <li><a href="/sitemap">Plan du site</a></li>
              </ul>
            </section>
          </nav>
        </details>
        <div className="pied-bas">
          <span>© 2026 DataParl&apos;</span>
          <span className="pied-bas-liens">
            <a href="https://status.dataparl.fr/">Statut des services</a>
            {!ouvert && <a href="/informations-legales">Informations légales</a>}
          </span>
        </div>
      </div>
    </footer>
  );
}
