-- Stabilisation V5 (audit du 22/12/2026) : journal des liens de connexion
-- (demandes de lien magique, réussies ou refusées) dans la base D1
-- dataparl-services. L'ancienne table vivait dans le projet Supabase auth,
-- en erreur 402 depuis le 11/12 : le journal est resté muet 11 jours,
-- la traçabilité et l'anti-abus étaient aveugles.
--
-- Application (une fois, avant le merge de la PR de stabilisation) :
--   npx wrangler d1 execute dataparl-services --remote --file scripts/journal-liens-connexion-d1.sql

CREATE TABLE IF NOT EXISTS journal_liens_connexion (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site TEXT NOT NULL,
  email TEXT NOT NULL,
  ip TEXT,
  agent TEXT,
  hote TEXT,
  origine TEXT,
  evenement TEXT NOT NULL,
  reussi INTEGER NOT NULL,
  le TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_journal_liens_connexion_email ON journal_liens_connexion (email);
