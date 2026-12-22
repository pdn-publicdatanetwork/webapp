-- Stabilisation V5 (audit du 22/12/2026) : verrou anti-doublon du mail de
-- bienvenue, dans la base D1 dataparl-services. L'ancienne table
-- bienvenues_envoyees vivait dans le projet Supabase auth, en erreur 402
-- depuis le 11/12 : aucun mail de bienvenue n'est parti pendant 11 jours.
--
-- Idempotent (CREATE IF NOT EXISTS) : réappliquer ne fait rien.
-- Application : faite le 22/12/2026 sur dataparl-services, vérifiée
-- immédiatement (table présente, 0 ligne). Rien de plus à faire avant le
-- merge de la PR de stabilisation.

CREATE TABLE IF NOT EXISTS bienvenues_envoyees (
  email TEXT PRIMARY KEY,
  cree_le TEXT NOT NULL DEFAULT (datetime('now'))
);
