-- Stabilisation V5 (audit du 22/12/2026) : verrou anti-doublon du mail de
-- bienvenue, dans la base D1 dataparl-services. L'ancienne table
-- bienvenues_envoyees vivait dans le projet Supabase auth, en erreur 402
-- depuis le 11/12 : aucun mail de bienvenue n'est parti pendant 11 jours.
--
-- Application (une fois, avant le merge de la PR de stabilisation) :
--   npx wrangler d1 execute dataparl-services --remote --file scripts/bienvenues-envoyees-d1.sql

CREATE TABLE IF NOT EXISTS bienvenues_envoyees (
  email TEXT PRIMARY KEY,
  cree_le TEXT NOT NULL DEFAULT (datetime('now'))
);
