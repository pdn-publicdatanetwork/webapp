import EnteteShowcase from "./EnteteShowcase";

// En-tête www : logo, déclencheur de recherche, accès compte, bascule de
// thème et hamburger. Le menu plein écran « Hover Showcase » porte le
// catalogue Explorer / Outils et la recherche unique (voir EnteteShowcase et
// MenuShowcase). En mode maintenance, le hamburger disparaît : ses rubriques
// sont coupées ; restent logo, recherche et pied de page.
export function EnTeteSite({ maintenance = false }: { maintenance?: boolean }) {
  return <EnteteShowcase maintenance={maintenance} />;
}

import "./pied.css";

// Nouveau pied de page (maquette dataparl-nouveau-footer.html) : marque
// et tagline, colonnes Explorer, Outils et Informations, ligne basse avec
// le statut des services. Les liens pointent les routes réelles du site
// (celles de la maquette sont raccordées ici). La variante « api » garde
// le pied une ligne du domaine API.
export function PiedDePage({ api = false }: { api?: boolean }) {
  if (api) {
    return (
      <footer className="site">
        <div className="wrap pied-une-ligne">
          <span className="meta">
            © 2026 DataParl&apos; API : DataParl&apos; au format brut.
          </span>
          <nav aria-label="Plan du site de l’API">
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
        <div className="pied-tete">
          <div>
            <a className="pied-marque" href="/" aria-label="DataParl&apos;, accueil">Data<span>Parl&apos;</span></a>
            <p className="pied-tagline">Le Parlement, pièce par pièce.</p>
          </div>
        </div>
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
        <div className="pied-bas">
          <span>© 2026 DataParl&apos;</span>
          <a href="https://status.dataparl.fr/">Statut des services</a>
        </div>
      </div>
    </footer>
  );
}
