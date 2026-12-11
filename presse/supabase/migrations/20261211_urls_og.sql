-- 2026-12-11 : URLs référencables de l'espace presse et métadonnées Open Graph
-- des liens tracés. Appliqué sur les projets Supabase (colonnes `liens` : projet
-- auth ; colonnes `presse_communiques` : projet data) puis versionné ici.

-- Projet auth, table public.liens : aperçu social des liens tracés
-- (www.dataparl.fr/l/<code>) servi aux crawlers. Colonnes vides = comportement
-- inchangé (302 + log de clic) pour les liens sans image OG.
alter table public.liens
  add column if not exists og_titre text,
  add column if not exists og_description text,
  add column if not exists og_image text,
  add column if not exists og_image_alt text,
  add column if not exists og_largeur int,
  add column if not exists og_hauteur int;

-- Projet data, table public.presse_communiques : image Open Graph propre à
-- chaque communiqué (page /communique/<slug>). Colonnes vides = aucune balise
-- image dans les métadonnées, aucune image codée en dur côté worker.
alter table public.presse_communiques
  add column if not exists visuel_og_url text,
  add column if not exists visuel_og_alt text,
  add column if not exists visuel_og_largeur int,
  add column if not exists visuel_og_hauteur int;

-- Données de la campagne de lancement de DataParl' Assistant (visuel officiel
-- 1200 x 630, à déposer dans public/media/visuels/ du dépôt).
insert into public.liens (code, destination, titre, actif, og_titre, og_description, og_image, og_image_alt, og_largeur, og_hauteur)
values ('dataparl-assistant', 'https://www.dataparl.fr/', 'Lancement DataParl’ Assistant', true,
  'Une nouvelle façon d’explorer le Parlement.',
  'Le moteur de recherche de DataParl’ évolue et lance DataParl’ Assistant : posez vos questions sur les données parlementaires en langage naturel.',
  'https://www.dataparl.fr/media/visuels/lancement-assistant-1200x630.png',
  'Visuel officiel de lancement de DataParl’ Assistant', 1200, 630)
on conflict (code) do update set
  destination = excluded.destination,
  actif = true,
  og_titre = excluded.og_titre,
  og_description = excluded.og_description,
  og_image = excluded.og_image,
  og_image_alt = excluded.og_image_alt,
  og_largeur = excluded.og_largeur,
  og_hauteur = excluded.og_hauteur;
