import EnteteShowcase from "./EnteteShowcase";

// En-tête www : logo, déclencheur de recherche, accès compte, bascule de
// thème et hamburger. Le menu plein écran « Hover Showcase » porte le
// catalogue Explorer / Outils et la recherche unique (voir EnteteShowcase et
// MenuShowcase). En mode maintenance, le hamburger disparaît : ses rubriques
// sont coupées ; restent logo, recherche et pied de page.
export function EnTeteSite({ maintenance = false }: { maintenance?: boolean }) {
  return <EnteteShowcase maintenance={maintenance} />;
}

export function PiedDePage({ api = false }: { api?: boolean }) {
  return (
    <footer className="site">
      <div className="wrap pied-une-ligne">
        <span className="meta">
          {api ? "© 2026 DataParl' API : DataParl' au format brut." : "© 2026 DataParl' : le Parlement, pièce par pièce."}
        </span>
        {api ? (
          <nav aria-label="Plan du site de l'API">
            <a href="/sitemap">Plan du site</a>
            <a href="https://www.dataparl.fr/informations-legales/cgu-api">Informations légales</a>
          </nav>
        ) : (
          <nav aria-label="Plan du site">
            <a href="https://status.dataparl.fr">Statut</a>
            <a href="/a-propos">À propos</a>
            <a href="/sitemap">Plan du site</a>
            <a href="/informations-legales">Informations légales</a>
          </nav>
        )}
      </div>
    </footer>
  );
}
