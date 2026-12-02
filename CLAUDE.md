# CLAUDE.md — DataParl'

## Le projet en deux lignes

dataparl.fr recense les élus (Assemblée nationale, Sénat, Parlement européen) et leurs collaborateurs. Webapp Next.js à la racine, module Jobs autonome dans `jobs/` (Next + Firestore, projet Vercel séparé, Root Directory = `jobs`).

## Règles absolues

- **Anonymat de l'éditeur** : jamais de nom ni donnée personnelle de l'éditeur dans le code, les textes du site, les mails ou les commits. L'éditeur reste anonyme, toujours.
- **Style éditorial** : les tirets longs et le point médian sont interdits dans les textes du site. Utiliser des deux-points, une virgule ou une nouvelle phrase.
- **globals.css** : ne jamais modifier `app/globals.css` directement. Le CSS du module Jobs vit dans `app/(site)/jobs/_styles/jobs.css` (importé par le layout de segment).
- **Monorepo** : le `tsconfig` racine exclut `jobs`. Toute nouveauté du module Jobs reste dans `jobs/` avec ses propres dépendances.
- **JSON strict** : jamais de virgule finale dans `vercel.json` ou `wrangler.jsonc` (casse le déploiement sans toucher au code).
- **Dates Jobs** : le site affiche toujours la date de publication d'origine de l'annonce, jamais la date de collecte ni de validation.
- **E-mail de contact d'une offre** : jamais dans le DOM visible avant la vérification anti-robot.

## Plugins Claude Code (configuration dans `.claude/settings.json`)

Les plugins sont déclarés au niveau du repo : Claude Code propose leur installation à l'ouverture. Détails complets, commandes et maintenance : `docs/plugins-claude-code.md`.

### Politique d'usage (décisions de Théo)

- **Tout le projet** : `ponytail` (code minimal, réutilisation stdlib), `claude-hud` (visibilité contexte/agents/todos), `compound-engineering` (boucle brainstorm, plan, build, review, capture), `egm` (spec-driven avec revues Goldfish vierges d'historique), `memsearch` (mémoire inter-sessions), workflows `claude-code-workflows` (orchestration, TDD, debugging, incident-response, revue, SEO, accessibilité, anti-écriture IA).
- **UI (webapp et jobs/)** : passer `unslop` sur les interfaces avant livraison pour éliminer le rendu générique IA (typo, espacement, couleurs, layout, copy, motion).
- **Inspiration design** : si Théo veut s'inspirer d'un site existant, utiliser `designlang` (design-extract) pour en extraire le design system complet. Vérifier le droit et la licence avant toute reproduction d'un élément distinctif.
- **Recherche factuelle** : quand Théo demande de chercher ou vérifier un fait externe (exemple : « le nouveau taux de mixité mis en place au Parlement »), utiliser `octo` (claude-octopus) : faire chercher plusieurs modèles en parallèle, puis présenter convergences et divergences avec les sources. Ne jamais donner un seul point de vue modèle sur une question factuelle sensible.
- **Jobs** : `career-ops` pour la veille d'offres d'emploi et le matching CV dans le contexte du module `jobs/`. Voir la section Jobs de `docs/plugins-claude-code.md`.
