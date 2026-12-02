# Plugins Claude Code — configuration DataParl'

Décision de Théo (02/12/2026). La configuration vit dans `.claude/settings.json` : `extraKnownMarketplaces` référence les marketplaces GitHub, `enabledPlugins` active les plugins pour toute personne qui ouvre Claude Code dans ce repo. À l'ouverture, Claude Code propose l'installation ; accepter une fois, puis tout est en place.

## Équipes par usage

### Socle transverse (tout le projet)

| Plugin (plugin@marketplace) | Source | Rôle à DataParl' |
|---|---|---|
| `ponytail@ponytail` | DietrichGebert/ponytail | Code minimal : réutiliser stdlib, libs et code existant avant d'écrire du neuf. Garder validation, erreurs, sécurité, accessibilité. |
| `compound-engineering@compound-engineering-plugin` | EveryInc/compound-engineering-plugin | Boucle brainstorm, plan, build, review, capture des apprentissages (38 skills). |
| `egm@egm` | google/elephant-goldfish-model | Spec-driven : rédiger la spec, la faire relire par des revues Goldfish (sous-agents vierges d'historique) avant tout code. |
| `claude-hud@claude-hud` | jarrodwatts/claude-hud | Affichage temps réel : usage contexte, outils actifs, agents en cours, todos. Après install : `/claude-hud:setup`. |
| `memsearch@memsearch-plugins` | zilliztech/memsearch | Mémoire persistante inter-sessions, markdown d'abord, index vectoriel en cache. Nécessite un backend Milvus (local via Docker ou Zilliz Cloud) au premier lancement. |

### Workflows (marketplace claude-code-workflows, wshobson/agents)

Plugins activés : `agent-orchestration`, `full-stack-orchestration`, `tdd-workflows`, `error-debugging`, `incident-response`, `git-pr-workflows`, `comprehensive-review`, `context-management`, `data-engineering`, `seo-technical-optimization`, `accessibility-compliance`, `avoid-ai-writing` (le dernier surveille le style éditorial : il renforce notre règle anti tirets longs et anti rendu IA).

### UI

| Plugin | Source | Rôle |
|---|---|---|
| `unslop@heydamir` | heydamir/unslop | À passer sur toute interface (webapp et jobs/) avant livraison : passes ciblées typo, espacement, couleurs, layout, copy, motion pour tuer le rendu générique IA. |
| `designlang@designlang` | chaosego/design-extract | À la demande, quand Théo veut s'inspirer d'un site : extraction du design system (couleurs, typo, espacements, ombres). Vérifier droits et licence avant reproduction d'éléments distinctifs. |

### Recherche factuelle

| Plugin | Source | Rôle |
|---|---|---|
| `octo@nyldn-plugins` | nyldn/claude-octopus | Quand Théo demande de chercher un fait externe (exemple : « le nouveau taux de mixité mis en place »), faire tourner plusieurs modèles sur la question et présenter convergences et divergences avec sources. |

### Jobs (module `jobs/`)

| Plugin | Source | Rôle |
|---|---|---|
| `career-ops@career-ops` | career-ops-hq/career-ops | Veille d'offres d'emploi et matching CV pour DataParl' Jobs : benchmarker les offres similaires, scorer les offres collectées contre un profil type, préparer des analyses de marché pour le module. Le CLI autonome existe aussi : `npx @santifer/career-ops init`. |

## Commandes manuelles équivalentes (si on n'utilise pas settings.json)

Dans Claude Code :

```
/plugin marketplace add DietrichGebert/ponytail && /plugin install ponytail@ponytail
/plugin marketplace add EveryInc/compound-engineering-plugin && /plugin install compound-engineering@compound-engineering-plugin
/plugin marketplace add google/elephant-goldfish-model && /plugin install egm@egm
/plugin marketplace add jarrodwatts/claude-hud && /plugin install claude-hud@claude-hud
/plugin marketplace add zilliztech/memsearch && /plugin install memsearch@memsearch-plugins
/plugin marketplace add wshobson/agents && /plugin install agent-orchestration@claude-code-workflows
/plugin marketplace add heydamir/unslop && /plugin install unslop@heydamir
/plugin marketplace add chaosego/design-extract && /plugin install designlang@designlang
/plugin marketplace add nyldn/claude-octopus && /plugin install octo@nyldn-plugins
/plugin marketplace add career-ops-hq/career-ops && /plugin install career-ops@career-ops
```

## Maintenance et garde-fous

- **Aucun impact build** : `.claude/` et ce doc ne touchent ni `tsconfig`, ni Next, ni le déploiement (Vercel/Workers ignorent ces fichiers).
- **Vérifier les noms** avant tout ajout de plugin : le couple plugin@marketplace doit correspondre au `.claude-plugin/marketplace.json` du repo source (les noms vérifiés ci-dessus l'ont été le 02/12/2026 ; ils peuvent évoluer).
- **curation workflows** : la marketplace claude-code-workflows contient 90+ plugins ; seuls les 12 listés sont activés. Ajuster la liste dans `.claude/settings.json` selon les besoins, pas au fil des PR.
- **memsearch** : nécessite Milvus. Sans backend, le plugin reste installé mais inactif ; l'index se reconstruit à tout moment depuis les markdown (`memsearch index ./memory`).
- **Troisièmes parties** : tous ces plugins sont des marketplaces GitHub tierces. Ils s'exécutent avec les hooks Claude Code : relire les READMEs après une grosse mise à jour (auto-update désactivable via `/plugin` puis Marketplaces).
