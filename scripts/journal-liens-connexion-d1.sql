-- Stabilisation V5 (audit du 22/12/2026) : journal des liens de connexion
-- (demandes de lien magique, réussies ou refusées) dans la base D1
-- dataparl-services. L'ancienne table vivait dans le projet Supabase auth,
-- en erreur 402 depuis le 11/12 : le journal est resté muet 11 jours,
-- la traçabilité et l'anti-abus étaient aveugles.
--
-- Idempotent (CREATE IF NOT EXISTS) : réappliquer ne fait rien.
-- Application : faite le 22/12/2026 sur dataparl-services, vérifiée
-- immédiatement (table + index présents, 0 ligne). Rien de plus à faire
-- avant le merge de la PR de stabilisation.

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
