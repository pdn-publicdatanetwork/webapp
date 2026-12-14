-- Tables des coordonnées publiques confirmées : comptes réseaux sociaux,
-- sites internet et permanences des parlementaires (annuaire du 11/12/2026).
--
-- Import exécuté le 14/12/2026 sur la base D1 « dataparl-data » (liaison
-- DATAPARL_DATA), journalisé dans publications_donnees sous le run
-- « annuaire-20261211 » (périmètre « annuaire-coordonnees ») :
--   reseaux_sociaux : 2 482 lignes, 758 parlementaires (AN 1 424, Sénat 805, PE 253) ;
--   sites_elus      : 474 lignes, 431 parlementaires (dont fiches de groupe, non affichées) ;
--   permanences     : 1 541 lignes (table existante, vide jusqu'ici).
--
-- Doctrine : seules les valeurs confirme_officiel et confirme_croise de
-- l'annuaire sont importées ; les pistes probable / a_verifier ne sont
-- jamais publiées (le bot ne tranche jamais seul). Les identifiants sont
-- déterministes (annuaire:chambre:elu_id:sequence pour les permanences,
-- empreinte pour les comptes) : rejouer les INSERT est idempotent.
--
-- Schéma rejouable : npx wrangler d1 execute dataparl-data --remote --file scripts/annuaire-coordonnees.sql

CREATE TABLE IF NOT EXISTS reseaux_sociaux (
    id TEXT NOT NULL,
    chambre TEXT NOT NULL,
    elu_id TEXT NOT NULL,
    plateforme TEXT NOT NULL,
    identifiant TEXT DEFAULT '' NOT NULL,
    url TEXT NOT NULL,
    type_compte TEXT DEFAULT '' NOT NULL,
    source TEXT DEFAULT '' NOT NULL,
    maj TEXT DEFAULT '' NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT reseaux_sociaux_chambre_check CHECK (chambre IN ('assemblee', 'senat', 'europarl'))
);

CREATE INDEX IF NOT EXISTS reseaux_sociaux_elu ON reseaux_sociaux (chambre, elu_id);

CREATE TABLE IF NOT EXISTS sites_elus (
    id TEXT NOT NULL,
    chambre TEXT NOT NULL,
    elu_id TEXT NOT NULL,
    domaine TEXT DEFAULT '' NOT NULL,
    url TEXT NOT NULL,
    type_site TEXT DEFAULT '' NOT NULL,
    source TEXT DEFAULT '' NOT NULL,
    maj TEXT DEFAULT '' NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT sites_elus_chambre_check CHECK (chambre IN ('assemblee', 'senat', 'europarl'))
);

CREATE INDEX IF NOT EXISTS sites_elus_elu ON sites_elus (chambre, elu_id);

-- Journal de la publication (table du chantier migration D1) :
INSERT INTO publications_donnees (run_id, perimetre, statut, controles, note) VALUES (
  'annuaire-20261211', 'annuaire-coordonnees', 'publiee',
  'reseaux 2482 lignes (758 elus), sites 474, permanences 1541, exclues 3, orphelins 0',
  'Annuaire des parlementaires du 11/12/2026, valeurs confirme_officiel et confirme_croise uniquement. Pistes probable/a_verifier non importees.'
);
