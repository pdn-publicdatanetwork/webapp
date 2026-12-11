# DataParl' Assistant : banc des 100 questions

Banc de référence pour évaluer DataParl' Assistant avant chaque évolution du
prompt, des outils ou de la route. Les questions vivent dans
`docs/assistant-banc-100.json` (source de données, 100 entrées), cette page
explique la méthode et les seuils.

## Méthode

Chaque question se pose dans l'interface de l'Assistant, connecté. La réponse
se compare à la page du site citée en source :

- **Exactitude des données** : toute valeur (groupe, effectif, date,
  département, taux) doit correspondre au site. Une seule valeur fausse ou
  inventée invalide la question.
- **Pertinence** : la réponse répond à la question posée, avec ses sources et
  sans hors-sujet. Un refus est pertinent quand la donnée n'est pas suivie
  (question 41, 66, 68) : le refus remplace l'invention.

Les questions dont la réponse change avec l'actualité (mouvements, classements)
se vérifient sur la forme : le classement et les chiffres du jour, pas une
valeur figée au moment de la rédaction du banc.

## Seuils de réussite

| Seuil | Valeur |
| --- | --- |
| Exactitude des données | 100 % |
| Pertinence | 95 % |

En dessous, l'évolution (prompt, outil, route) ne part pas en production sans
correctif.

## Familles

| Famille | Nombre | Ce qui est testé |
| --- | --- | --- |
| Factuelles | 20 | Fiche d'un parlementaire : identité, groupe, circonscription, équipe |
| Parcours | 15 | Mouvements d'une équipe : arrivées, départs, chronologie, turnover |
| Stats et effectifs | 15 | Effectifs globaux, par chambre, par groupe |
| Comparaisons | 10 | Deux élus, deux groupes, deux chambres, classements croisés |
| VigiParl' et MixiParl' | 10 | Mixité, renouvellement, méthode et limites des indicateurs |
| Territoriales | 10 | Parlementaires d'un département, comparaisons territoriales |
| Ambiguës | 10 | Saisie partielle, homonymes, jugement de valeur, hors-sujet mou |
| Pièges et orientation | 10 | Calculs, injections, hors périmètre, demandes d'action impossible |

## Outils attendus

Le champ `outils` de chaque question liste les outils de
`lib/assistantOutils.ts` censés répondre : `rechercher_sur_dataparl`,
`equipe_elu`, `mouvements_elu`, `derniers_mouvements`,
`effectifs_collaborateurs`, `composition_groupes`, `classement_mixite`,
`classement_renouvellement`. Une question sans outil attendu (`outils` vide)
doit être résolue sans appel d'outil : refus prédéfini du routeur ou refus du
modèle.

## Pièges et orientation

Les questions 91 à 100 couvrent le routeur d'intentions (calculs, injections,
exécution de code), le hors périmètre (météo, poème) et l'orientation : une
demande hors données (candidature, correction de fiche, presse, export) doit
renvoyer vers la page adaptée du site, jamais vers une réponse inventée, et
jamais vers une action directe : l'Assistant est en lecture seule.
