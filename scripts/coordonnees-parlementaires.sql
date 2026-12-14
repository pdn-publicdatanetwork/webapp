-- Référentiel unifié des coordonnées des parlementaires (refonte de la fiche
-- du 14/12/2026, annuaire du 11/12/2026). Remplace les tables reseaux_sociaux
-- et sites_elus de la PR #344, qui restent servies par des vues de
-- compatibilité le temps de la bascule (cf. bas de fichier).
--
-- Séparation structurelle, cœur du chantier :
-- - parlementaires_contacts : métadonnées PUBLIQUES uniquement (type,
--   plateforme, libellé, origine, source, dates, visibilité). Jamais un
--   e-mail ni un téléphone : la table est dans l'allowlist de d1Requete et
--   lisible par la fiche ;
-- - parlementaires_contacts_valeurs : valeurs protégées (e-mails), hors
--   allowlist, lue uniquement par /api/coordonnees après connexion +
--   Turnstile + quotas (lib/coordonneesProtegees.ts) ;
-- - coordonnees_consultations : journal des consultations (compte,
--   coordonnée, date) : quotas 3/minute, 10/heure, 30/jour et autorisation
--   temporaire de 5 minutes par coordonnée.
--
-- Téléphones : minimisation RGPD, les numéros ne sont PAS stockés. La réponse
-- de l'API est l'URL de la page qui publie le numéro (mode redirection).
--
-- Contenu importé (exécuté le 14/12/2026 sur D1 « dataparl-data », journalisé
-- dans publications_donnees, run « coordonnees-parlementaires-20261214 ») :
--   réseaux sociaux 2 482, sites 474, courriels 1 099 (protégés),
--   téléphones 536 + fax 1 (redirection), formulaires 105 (publics) ;
--   sources institutionnelles 3 500, collecte DataParl' 1 197 ;
--   orphelins 0, aucune valeur protégée dans la table publique.
--
-- Doctrine : valeurs confirme_officiel et confirme_croise uniquement, les
-- pistes probable / a_verifier de l'annuaire ne sont jamais publiées (le bot
-- ne tranche jamais seul).
--
-- Rejouable : npx wrangler d1 execute dataparl-data --remote --file scripts/coordonnees-parlementaires.sql

CREATE TABLE IF NOT EXISTS parlementaires_contacts (
    id TEXT NOT NULL,
    chambre TEXT NOT NULL,
    elu_id TEXT NOT NULL,
    type TEXT NOT NULL,
    plateforme TEXT,
    libelle TEXT,
    valeur_publique TEXT,
    source_type TEXT NOT NULL,
    source_nom TEXT,
    source_url TEXT,
    collecte_le TEXT,
    verifie_le TEXT,
    statut TEXT NOT NULL DEFAULT 'confirme',
    visibilite TEXT NOT NULL DEFAULT 'public',
    actif INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (id),
    CONSTRAINT pc_chambre_check CHECK (chambre IN ('assemblee', 'senat', 'europarl')),
    CONSTRAINT pc_type_check CHECK (type IN ('email', 'telephone', 'fax', 'formulaire', 'site_web', 'reseau_social')),
    CONSTRAINT pc_source_check CHECK (source_type IN ('institutionnelle', 'dataparl')),
    CONSTRAINT pc_statut_check CHECK (statut IN ('confirme', 'a_verifier', 'obsolete')),
    CONSTRAINT pc_visibilite_check CHECK (visibilite IN ('public', 'protege', 'redirection'))
);
CREATE INDEX IF NOT EXISTS pc_elu ON parlementaires_contacts (chambre, elu_id);
CREATE INDEX IF NOT EXISTS pc_type ON parlementaires_contacts (type);

CREATE TABLE IF NOT EXISTS parlementaires_contacts_valeurs (
    contact_id TEXT NOT NULL,
    valeur TEXT NOT NULL,
    PRIMARY KEY (contact_id)
);

CREATE TABLE IF NOT EXISTS coordonnees_consultations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    compte TEXT NOT NULL,
    contact_id TEXT NOT NULL,
    date TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS cc_compte_date ON coordonnees_consultations (compte, date);

-- Vues de compatibilité (temporaires) : le code de la PR #344 fusionnée lit
-- encore reseaux_sociaux / sites_elus. À supprimer avec leurs entrées dans
-- l'allowlist de d1Requete une fois cette refonte déployée.

CREATE VIEW IF NOT EXISTS reseaux_sociaux AS
SELECT id, chambre, elu_id, plateforme, '' AS identifiant, valeur_publique AS url,
       libelle AS type_compte, source_url AS source, verifie_le AS maj
FROM parlementaires_contacts WHERE type = 'reseau_social' AND actif = 1;

CREATE VIEW IF NOT EXISTS sites_elus AS
SELECT id, chambre, elu_id,
  CASE WHEN instr(substr(valeur_publique, instr(valeur_publique, '://') + 3), '/') > 0
    THEN substr(substr(valeur_publique, instr(valeur_publique, '://') + 3), 1, instr(substr(valeur_publique, instr(valeur_publique, '://') + 3), '/') - 1)
    ELSE substr(valeur_publique, instr(valeur_publique, '://') + 3) END AS domaine,
  valeur_publique AS url, libelle AS type_site, source_url AS source, verifie_le AS maj
FROM parlementaires_contacts WHERE type = 'site_web' AND actif = 1;

-- Journal de la publication :
INSERT INTO publications_donnees (run_id, perimetre, statut, controles, note) VALUES (
  'coordonnees-parlementaires-20261214', 'coordonnees-parlementaires', 'publiee',
  'referentiel unifie 4697 lignes (reseaux 2482, sites 474, courriels 1099 proteges, telephones 536 + fax 1 en redirection, formulaires 105), orphelins 0, valeurs separees 1099',
  'Refonte de la fiche parlementaire : tables reseaux_sociaux et sites_elus remplacees par parlementaires_contacts + parlementaires_contacts_valeurs + coordonnees_consultations. Annuaire du 11/12/2026, confirme_officiel et confirme_croise uniquement.'
);
