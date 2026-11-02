# F-034 — Conception : table lue tenue à jour à chaque transaction (création linéaire avec abonné)

Date : 2026-11-02
Base : branche `F-034` à `6fbdd07`, `main` à `322fe0d`, yjs 13.6.33. Lu : `specs/F-034.md` (validée, amendement AC11), `MEMORY/features/F-034.md` (H1, AC7, AC8, H5), ADR-0016, `packages/document/src/document-table.ts` sur la tête et sur `a64bf5f`, `format-table.ts`, `table.ts`, `rang.ts`, les appelants (`apps/web/src/table/session-table.ts`, `apps/web/src/vues-de-table/EcranDeTable.tsx`, `actions.ts`, `kanban/actions-de-carte.ts`), les rapports `.agents/review/F-034/*.md` (données).

Demande : extension du périmètre décidée par le dev le 2026-11-02. La création de lignes, et une rafale de créations en tête, au milieu ou en fin, doit être linéaire **avec abonné**, c'est-à-dire dans l'application réelle. La session et l'écran sont toujours abonnés.

Note écrite avant le code. `ARCHITECTURE.md` n'est pas touché ici : il sera aligné sur le diff livré (bloc 6). La spec n'est pas modifiée : les retouches à reporter sont plus bas, agent-planif les écrit et le dev les valide.

**Tier : reste `standard`. Aucune ADR.** Raisons plus bas (« Tier et ADR »).

> **Amendé le 2026-11-02, après l'arrêt du bloc 1 (H8)** : tier `structurel`, ADR-0020 (proposée), suite ordonnée persistante au lieu des trois tableaux copiés. Voir la dernière section, « Amendement du 2026-11-02 : suite ordonnée persistante ». Elle remplace ici « Table tenue » (état et coût), « Coût attendu », « Tier et ADR » et « Plan par blocs ». Le reste de la note tient.

## Constat

- Sur `a64bf5f`, `apresTransaction` relit toute la table à chaque fin de transaction (`lectureDe`). C'est `lireEntrees` qui convertit chaque ligne Yjs, soit 42,6 ms à 4 000 lignes (H1). La façade compare ensuite (`memeTable`, en O(n·c)) et notifie. `creerLigne` relit elle aussi toute la table. Résultat : n créations coûtent n relectures complètes, deux par création.
- La branche a retiré la relecture de `creerLigne` (cache d'ordre) et rendu paresseuse la relecture **sans abonné**. Or l'application a toujours au moins un abonné (`session-table.ts:201`, `EcranDeTable.tsx`, `useSyncExternalStore`). Sur ce chemin, la relecture complète à chaque transaction reste : 5 000 créations avec abonné prennent 48 s (H5).
- La lecture paresseuse a fait diverger `lire()` et `abonner()` en transaction de leur sémantique d'avant. Pour la tenir, il a fallu `enCours`, une base par abonné, deux règles de `lire()` en transaction et la lecture du champ interne `doc._transaction`. Les relecteurs ont rejeté sept tours sur ce point.

## Approche retenue : table lue tenue à jour par les changements de la transaction

Principe : la façade garde, entre deux transactions, une **table tenue**. C'est l'image exacte de ce qu'une relecture complète rendrait. À chaque fin de transaction, elle la met à jour à partir des seules lignes que la transaction a touchées, puis compare et notifie **exactement comme avant la feature**. Elle le fait avec ou sans abonné. La lecture paresseuse disparaît, avec tous ses cas limites en transaction. Le cache d'ordre de `creerLigne` disparaît aussi : `creerLigne` lit la table tenue.

### Ce que Yjs fournit (contrat à figer par un test, bloc 1)

- `transaction.changed`, de type `Map<AbstractType, Set<string | null>>`, est public et typé dans `yjs/dist/src/utils/Transaction.d.ts` 13.6.33. Sa documentation dit : « All types that were directly modified (property added or child inserted/deleted). New types are not included in this Set. »
  - Il est rempli par `addChangedTypeToTransaction` (`src/utils/Transaction.js:159`), à chaque insertion ou suppression d'un élément (`Item.js:524`, `:625`), qu'elle soit locale ou reçue (`Y.applyUpdate`).
  - Il est complet quand `afterTransaction` est émis (`cleanupTransactions`, `:315`).
  - C'est la même source que les événements `observe` et `observeDeep`. Toute modification visible y figure, sinon les observateurs de Yjs seraient faux.
- `AbstractType.parent`, un getter public et typé (`AbstractType.d.ts:55`), permet de remonter d'un type modifié jusqu'à la racine.
- Un type créé dans la transaction n'y figure pas. En revanche, la clé de son parent (déjà existant) y figure. Exemple : une ligne créée apparaît comme la clé `id` de la racine `lignes`. Une cellule écrite apparaît comme une clé de la carte `cellules`. Un rang réattribué apparaît comme la clé `rang` de la carte de la ligne.

### Lignes touchées (`format-table.ts`, seul fichier qui connaît les noms)

Une fonction nouvelle, `changementsDeLaTable(doc, transaction, reperes)`, rend `{ colonnes: boolean; lignes: ReadonlySet<IdLigne> }` ou `"inconnu"`. Elle parcourt `transaction.changed` :

- Les racines s'obtiennent par `doc.share.get(...)`, sans les créer : un document vierge ou refusé ne reçoit toujours rien (ADR-0016).
- Si le type est la racine `lignes`, chaque clé non nulle de l'ensemble est une ligne touchée.
- Sinon, on remonte par `parent` :
  - jusqu'à l'ancêtre A dont le parent est la racine `lignes` : la ligne touchée est `reperes.get(A)`. `reperes` est une `WeakMap<carte de ligne, IdLigne>`, renseignée à chaque lecture d'une ligne. Si A est inconnu, la fonction rend `"inconnu"`.
  - jusqu'à la racine `colonnes` : `colonnes = true`.
  - jusqu'à une autre racine (`versions`, type étranger) : rien à faire ici, le contrôle de refus s'en charge.
- Pour relire une ligne, `relireLigne(doc, id, reperes)` réutilise `lireLigne` telle quelle. La lecture tolérante de F-017-AC20 et AC21 est donc la même, par construction. La fonction renseigne aussi le repère.
- `lireColonnes` (déjà sur la branche) sert à relire les colonnes.

### Table tenue (`table.ts`, fichier pur, contrat `document-coeur-pur`)

État :

- les entrées par identifiant (`EntreeLigne` brute, telle que `lireLigne` la rend) ;
- l'ordre des lignes retenues, en tableaux parallèles `ids`, `rangs` et `lues` (`LigneLue`), triés par rang puis identifiant ;
- les colonnes lues, `rangsDesColonnes` et `rangsDesOptions`.

Mise à jour par lot de lignes relues :

- Pour chaque ligne touchée, l'ancienne place est retrouvée par recherche dichotomique sur (rang, id), puis retirée par `splice`. La nouvelle entrée est insérée à sa place dichotomique si elle est retenue (non supprimée, bien formée).
- La `LigneLue` est recalculée avec `valeurConforme` sur les colonnes courantes. L'objet précédent est **réutilisé** s'il est égal (`memeLigne`).
- Si le nombre de lignes touchées dépasse un seuil (à fixer par la mesure, de l'ordre de n/4 : chargement d'un instantané, réattribution élargie F-029-AC7), l'ordre est reconstruit par un tri des entrées en cache, sans relire Yjs.
- Colonnes changées : les colonnes sont relues (`lireColonnes`, peu nombreuses), puis toutes les `LigneLue` sont recalculées depuis les entrées en cache, sans conversion Yjs. C'est la partie `lireEtatTable` (1,3 ms à 4 000 lignes), pas `lireEntrees`.

Détection du changement, sans `memeTable` complet :

- La table lue est inchangée si et seulement si :
  - les colonnes lues sont égales ;
  - le nombre de lignes est le même ;
  - chaque ligne touchée, retenue avant comme après, garde le même indice et une `LigneLue` égale.
- Preuve : les lignes non touchées gardent leurs clés de tri et leurs cellules. Elles occupent donc les mêmes indices restants, dans le même ordre.
- Coût : O(k log n) pour k lignes touchées, plus la copie de `lues` (O(n), une copie mémoire) quand la table change. Seul un changement de colonnes coûte O(n·c).

Partage structurel :

- La table lue garde la même référence tant qu'elle ne change pas. C'est déjà le cas sur `a64bf5f`, et `useSyncExternalStore` l'exige.
- À chaque changement, l'objet `TableLue` et ses deux tableaux sont neufs. Les objets `LigneLue` et `ColonneLue` inchangés gardent leur référence (H7). Une mémorisation sur la table ou ses tableaux se comporte donc comme avant. Une mémorisation sur un objet de ligne ne voit que des objets immuables, de contenu égal.

### Façade (`document-table.ts`) : sémantique exacte de `a64bf5f`

- `lire()` rend `lecture`, c'est-à-dire la table lue (ou le refus) à la dernière fin de transaction traitée par la façade. Cela vaut en transaction (lecture d'avant la transaction, comme avant) et après `fermer()` (la dernière lecture).
- `abonner()` est un `Set` sans base par abonné : comme sur `a64bf5f`.
- `fermer()` est celui de `a64bf5f`, plus le retrait de l'écouteur `beforeTransaction`.
- `apresTransaction(t)` :
  1. Si la façade est fermée, rien.
  2. `refusDuDocument(doc)`, à chaque transaction comme avant. Le coût est constant : clés de `doc.share` et `versions`, vide en version 1.
  3. Si le document est refusé, `lecture` devient le refus et la table tenue est marquée à reconstruire.
  4. Sinon, la table tenue est mise à jour par les lignes touchées. Elle est relue en entier (`lireEntrees`, comme avant la feature) dans les **cas de repli** : sortie d'un refus, `"inconnu"`, transaction non attendue (ci-dessous), ou tenue jamais confirmée.
  5. Si la table lue a changé, `lecture` est remplacée et les abonnés sont notifiés : une notification par transaction qui change la table lue ou le refus, aucune sinon (F-017-AC9).
- **Transactions attendues.** Une file `attendues` reçoit chaque transaction à `beforeTransaction`. À `afterTransaction(t)` :
  - si `t` est en tête de file, elle est retirée et la mise à jour est incrémentale ;
  - sinon, il y a eu une émission manquée : un écouteur `afterTransaction` antérieur à la façade a levé, et lib0 interrompt alors l'émission. Il se peut aussi que la façade ait été ouverte en cours de transaction. Dans les deux cas, la file est vidée jusqu'à `t` et la table est relue en entier.
  - La file est bornée (par exemple 64). Au-delà, elle est vidée et la tenue est marquée non confirmée.
  - Avant la feature, une émission manquée laissait `lecture` périmée jusqu'à la transaction suivante, qui relisait tout. Le comportement observable est donc le même.
- **État courant des opérations.** `etatCourant()` rend la table tenue si elle est **à jour** : confirmée (au moins un `afterTransaction` traité depuis l'ouverture), file `attendues` vide, document non refusé. Sinon, il relit en entier par `lireEtat(doc)`, comme avant la feature.
  - Cas visés par la relecture : en transaction englobante, dans un écouteur qui passe avant la façade, dans un rappel d'abonné pendant une transaction enchaînée, à la première opération d'une façade neuve.
  - `creerLigne` lit `etatCourant()`. Toutes les opérations le lisent aussi, selon H6 (recommandé).
  - Le résultat de chaque opération est donc celui d'une relecture complète, par construction. On n'a plus besoin de `doc._transaction`, d'`enCours`, de `propre` ni d'`inscrireCreation`. La création tient la table tenue à jour par son propre `afterTransaction`, émis avant que `transact` ne rende la main.

### Correction : ce qui est vérifié, et comment

| Cas                                                                               | Pourquoi c'est juste                                                                                                                                             | Preuve                                                                                        |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Lecture tolérante (ligne mal formée, champ manquant, constat 5)                   | La ligne touchée est relue par la même `lireLigne`. Une ligne qui perd son `rang` sort de l'ordre, et y revient quand le champ arrive.                           | Test différentiel, avec des écritures directes dans le `Y.Doc`                                |
| Version non prise en charge, type racine étranger                                 | `refusDuDocument` est appelé à chaque transaction comme avant. En refus, rien n'est tenu. En sortie de refus, relecture complète.                                | AC6, différentiel (`versions` poussé, racine étrangère)                                       |
| Colonnes changées (type, options retirées, colonne supprimée)                     | Tout changement sous `colonnes` relit les colonnes et recalcule la conformité de toutes les lignes depuis le cache.                                              | Différentiel                                                                                  |
| Rangs réattribués, réattribution élargie                                          | Chaque ligne réattribuée est touchée (clé `rang` de sa carte). Au-delà du seuil, l'ordre est reconstruit par tri.                                                | AC2 (contenu figé), différentiel                                                              |
| Pairs distants, mises à jour dans le désordre                                     | `Y.applyUpdate` remplit `transaction.changed` comme une écriture locale ; une mise à jour en attente est intégrée plus tard, par une transaction qui la signale. | AC3, différentiel avec deux `Y.Doc`                                                           |
| Carte de ligne remplacée, `cellules` remplacée, ligne remise à `supprimee: false` | Clé de la racine, ou clé de la carte de ligne : la ligne est touchée et relue.                                                                                   | Différentiel                                                                                  |
| Transaction sans changement visible (constat 4)                                   | Lignes touchées relues égales : même `lecture`, aucune notification.                                                                                             | AC4                                                                                           |
| Émission manquée, façade ouverte en transaction                                   | File `attendues` : relecture complète.                                                                                                                           | Scénario `ecouteurAnterieur` (déjà figé sur `a64bf5f`), test « ouverte dans une transaction » |
| Convergence                                                                       | La table tenue est une fonction de l'état du document (invariant ci-dessous). Deux répliques au même état ont donc la même table lue.                            | AC3                                                                                           |

Invariant, vérifié après chaque transaction par le test différentiel : pour chaque clé X de `lignes`, l'entrée en cache vaut `lireLigne(X)` ; l'ordre est celui des entrées retenues triées ; `lecture` est profondément égale à `lectureDe(doc)`.

Le test différentiel (bloc 3) suit une suite à graine fixée d'au moins 2 000 pas. Les pas mélangent :

- les opérations de la façade : créations aux trois positions, déplacements, suppressions, cellules (`null` compris), colonnes et options ;
- des écritures Yjs directes : `rang` retiré, `supprimee` remis à faux, `cellules` remplacée, valeur non conforme, ligne remplacée par un scalaire, `versions` poussé, racine étrangère ;
- des mises à jour d'un pair, entières ou découpées puis appliquées dans le désordre ;
- des transactions groupées et des transactions sans effet.

Après chaque pas, le test vérifie deux choses :

- la table : `lire()` de la façade suivie est égale à `lire()` d'une façade neuve sur le même document (relecture complète), refus compris ;
- les notifications : leur nombre égale celui d'un écouteur de référence. Cet écouteur `afterTransaction`, inscrit après la façade, relit tout et compare comme `a64bf5f`.

### Coût attendu, et ce qu'il faut mesurer

Par création, en fin de table :

- écriture Yjs (environ 17 µs sur la branche, 88 ms pour 5 000) ;
- tri des changements (quelques entrées) ;
- relecture d'une ligne ;
- `splice` en fin ;
- copie de `lues`, n/2 en moyenne (quelques µs à 10 000 lignes).

Au milieu ou en tête, s'ajoute un `memmove` des trois tableaux : déjà mesuré sur la branche, 20 000 en tête en 762 ms contre 431 ms en fin. Estimation, à confirmer au bloc 1 : 5 000 créations avec abonné en 0,2 à 0,4 s, 10 000 en 0,5 à 1 s, rapport 2,2 à 2,7.

La part O(n) (copie, `memmove`) rend le rapport théorique supérieur à 2. Elle doit rester petite devant l'écriture Yjs jusqu'à 10 000 lignes. Si la mesure du bloc 1 donne un rapport ≥ 2,8, ou 5 000 créations au-delà de 2 s, **arrêt et escalade** avant le bloc 3. Repli possible, sans changer la sémantique : matérialiser `lues` à la demande.

À mesurer et consigner dans le rapport, médiane de 3, horloge monotone, avant (`a64bf5f`) et après :

1. Créations en fin, avec un abonné puis avec deux. Chaque abonné appelle `lire()` dans son rappel, comme la session (`refusDeLaFacade`) et l'écran (`getSnapshot`). Séries de 5 000 et 10 000 : rapport < 3 (asserté), cible 5 000 < 2 s (relevé). Avant : 2 000 en 6,5 s, 5 000 en 48 s.
2. Rafales de 5 000 créations avec abonné, en tête, au milieu (position n/2) et à positions variées : chacune sous 20 s (asserté). 10 000 et 20 000 aux trois positions : relevés.
3. Décomposition d'une série de 10 000 en fin : écriture Yjs, tri des changements, relecture des lignes, `splice` et copie. Elle dit si la part O(n) compte.
4. Un changement de colonne (renommer, retirer une option) sur 10 000 lignes ; l'ouverture d'une façade sur 10 000 lignes (relecture complète unique) ; une réattribution élargie (k = n). Relevés.
5. Application (AC13) : 5 000 puis 10 000 créations par la façade que rend une session de table démarrée sur une persistance de test (`demarrerSessionTable`), avec un abonné qui lit comme l'écran. Seule la boucle synchrone est mesurée.
6. Sans abonné : relevé seul. Le chemin est désormais le même, la mesure ne sert qu'à le montrer.

## Alternatives comparées

| Option                                                                                  | Correction et sémantique                                                                                                                                                                                                                           | Coût avec abonné                                                                    | Complexité                                                                                             | Verdict                                                |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| **A. Table tenue par `transaction.changed`**                                            | Sémantique exacte de `a64bf5f` (relecture et comparaison à chaque fin de transaction). Correction appuyée sur le contrat des observateurs Yjs, avec repli complet dans le doute.                                                                   | O(k log n) + copie O(n) par transaction                                             | Un état tenu, une file de transactions ; retrait de toute la machinerie paresseuse et du cache d'ordre | **Retenue**                                            |
| B. Notifications regroupées, relecture différée (microtâche, fin de rafale)             | Casse la notification synchrone par transaction (F-017-AC9, AC4). Réintroduit une `lecture` périmée entre la transaction et la relecture, donc les cas limites de `lire()` qu'on veut retirer.                                                     | Linéaire seulement pour une rafale synchrone ; une création par tâche reste en O(n) | Faible en code, forte en sémantique                                                                    | Écartée                                                |
| C. Index des lignes sans suivi des changements (conversion mise en cache par carte Yjs) | Juste, mais il faut revisiter chaque carte pour savoir si elle a changé : Yjs n'a pas de compteur de version par type.                                                                                                                             | Toujours O(n) par transaction : seule la constante de `lireEntrees` baisse          | Moyenne                                                                                                | Écartée ; c'est un composant de A (le cache d'entrées) |
| D. `observeDeep` sur `colonnes` et `lignes`                                             | Même information que `transaction.changed`, mais exige `doc.getMap`, donc de créer les racines sur un document vierge ou refusé (contraire à ADR-0016). Il faudrait aussi s'y attacher tard, et `afterTransaction` reste nécessaire pour comparer. | Comme A                                                                             | Plus forte que A                                                                                       | Écartée                                                |
| E. Branche actuelle (lecture paresseuse sans abonné)                                    | Écarts en transaction (sept tours de rejet).                                                                                                                                                                                                       | 48 s pour 5 000 avec abonné                                                         | Forte                                                                                                  | Écartée par le dev                                     |

A est la seule option qui rend la création linéaire sur le chemin réel **et** qui revient à la sémantique exacte d'avant. Elle supprime au passage plus de mécanique qu'elle n'en ajoute : la lecture gardée, la base par abonné, `enCours`, `transactionOuverte`, `OrdreDesLignes`, `inscrireCreation` et `ecrireEtSuivre`.

## Tier et ADR

**Reste `standard`.**

- Pas de nouveau paquet ni de nouveau fichier source : le code va dans `table.ts` (pur), `format-table.ts` et `document-table.ts`, qui existent. Aucun contrat de `.dependency-cruiser.cjs` ne change.
- Pas de dépendance nouvelle : yjs était déjà là, et `transaction.changed` comme `AbstractType.parent` sont des membres publics et typés de 13.6.33.
- Pas de format changé : ni type racine, ni champ, ni rang écrit, ni version (AC2 inchangé).
- Pas de migration.
- Pas de nouveau flux au sens d'`ARCHITECTURE.md` : le chemin reste « transaction → `afterTransaction` → lecture → comparaison → notification » (« Mise à jour reçue par `packages/document` »). Seule la façon de lire change, et la relecture complète demeure comme repli.

Le tier monterait à `structurel` dans quatre cas :

- l'implémentation exige un nouveau fichier pur, à inscrire dans `document-coeur-pur` (fichier protégé) ;
- elle exige de créer des types racine (option D) ;
- elle exige de changer une règle de lecture d'ADR-0016 ;
- elle exige une dépendance, par exemple un arbre trié.

Dans chacun de ces cas, le producteur s'arrête et escalade.

**Aucune ADR.** La décision se défait facilement : retirer la mise à jour incrémentale revient au repli complet, qui reste dans le code, sans toucher au format ni aux documents stockés. Le seul pari, la complétude de `transaction.changed`, est figé par un test de contrat (bloc 1). Je recommande en plus une entrée de veille (agent-veille), « yjs 13.6.33, `transaction.changed` et `parent` », pour qu'une montée de yjs le revérifie. `ARCHITECTURE.md` décrira la table tenue et son repli après le code.

## Plan par blocs (un commit par bloc, chacun testable)

1. **Contrat Yjs et mesure de faisabilité.** Test `packages/document/test/contrat-yjs-changements.test.ts`. Il fige ce que `transaction.changed` contient :
   - création d'une ligne : la clé de la racine `lignes`, sans la carte neuve ;
   - rang réattribué : la clé `rang` de la carte de ligne ;
   - cellule écrite ou vidée : la clé de colonne de `cellules` ;
   - mise à jour d'un pair appliquée par `Y.applyUpdate` : les mêmes entrées ;
   - mise à jour en attente puis intégrée : les entrées arrivent avec la transaction qui l'intègre ;
   - remontée par `parent` jusqu'à la racine.

   Le rapport porte la mesure 1 sur un prototype hors dépôt. Go/no-go selon le seuil ci-dessus.

2. **Table tenue, partie pure** (`table.ts`). Fonctions de construction depuis les entrées, d'application d'un lot de lignes relues (retrait, insertion dichotomique, reconstruction au-delà du seuil), de recalcul sur colonnes changées, et de détection du changement avec partage des objets inchangés. Tests unitaires, sans Yjs : ordre égal à `lireEtatTable` sur des lots aléatoires, partage des références, changement détecté si et seulement si `memeTable` est faux.
3. **Branchement dans la façade** (`format-table.ts`, `document-table.ts`). `changementsDeLaTable`, `relireLigne` et ses repères, la file `attendues`, `etatCourant()`, les replis. Retour à `lire()`, `abonner()` et `fermer()` de `a64bf5f`. Retrait de la machinerie paresseuse et du cache d'ordre. **Même commit**, sinon la suite est rouge : retrait des tests qui figent la lecture paresseuse (liste plus bas), puis ajout du test différentiel (`table-tenue-differentielle.test.ts`). Tous les tests de `main` passent sans modification (AC1).
4. **Sémantique en transaction, rejouée sur `a64bf5f`** (AC12). Scénarios dont les résultats sont relevés sur `a64bf5f` et écrits en dur, comme `aides-creation-lineaire.ts` :
   - `lire()` dans une transaction qui écrit ;
   - `abonner()` puis `lire()` dans une transaction après une écriture, avec la notification à la fin (le cas du relecteur au tour 7) ;
   - deuxième abonné inscrit en transaction ;
   - `lire()` et `abonner()` après `fermer()` ;
   - façade ouverte dans une transaction.

   `table-lecture-apres-fermeture.test.ts` est gardé, sans le compteur `vi.mock`, et réétiqueté AC12.

5. **Mesures** (AC7, AC8, AC13). Réécriture du `describe("F-034 coût linéaire")` de `table-creation-lineaire.test.ts`, avec un et deux abonnés lecteurs, en fin, en tête et au milieu. Test d'intégration `apps/web/test/table-creation-session.test.ts` (AC13). Rapport des mesures 1 à 6 dans `MEMORY/features/F-034.md`.
6. **Alignement** d'`ARCHITECTURE.md` sur le diff livré (agent-architecte-conception), puis dossier et gates.

## Ce qui sort de la branche actuelle

- `packages/document/src/document-table.ts` :
  - `OrdreDesLignes`, `lectureGardee` et son type `LectureGardee`, `lectureHorsTransaction`, `lectureEnTransaction`, `baseDInscription` ;
  - la `Map` des abonnés avec leurs bases, qui redevient un `Set`, et `diffuser`, qui redevient `diffuser(abonnes)` ;
  - `enCours` et son écouteur `beforeTransaction` (remplacés par la file `attendues`), `enTransaction` ;
  - `transactionOuverte`, exportée, avec la lecture de `doc._transaction` ;
  - `relireOrdre`, `inscrireCreation`, `ecrireEtSuivre`, `ordreFiable` ;
  - dans `fermer()`, `rafraichir()` et `enCours = 0`.

  `lireColonnes` (`format-table.ts`) reste : la table tenue s'en sert.

- Tests retirés en entier :
  - `packages/document/test/table-creation-lecture-paresseuse.test.ts` ;
  - `apps/web/test/table-session-hors-transaction.test.ts` ;
  - `apps/web/test/coutures-table.test.ts`. Ses deux `describe` sont des coutures de F-034-AC11 sur les appels en transaction : listes fermées de `lire`, `abonner` et `fermer`, « aucun fichier n'ouvre de transaction ». Elles n'ont plus d'objet quand la sémantique est celle d'avant.
- Dans `table-creation-lineaire.test.ts` :
  - retiré : le `describe` « lecture paresseuse : abonnés inscrits après des créations » ;
  - remplacé par le différentiel : « la lecture reste à jour sans abonné, après des écritures d'un pair » ;
  - renommés de « cache » en « table tenue », résultats inchangés : « transaction externe… » et « une écriture qui lève… ».
- Gardés tels quels, résultats figés sur `a64bf5f` : AC2 (contenus de référence), AC3, AC5 (`table-creation-refus-rang.test.ts`), AC6, les cas de perturbation et `ecouteurAnterieur`, la grande suite de 3 000 créations par empreinte. Ils prouvent que la table tenue rend ce que rendait la relecture complète.

## Coutures (appelants de la façade, relevés à `6fbdd07`)

La signature et les effets visibles ne changent pas : branche « SINON » d'AC9. `pnpm typecheck` et les tests d'`apps/web` passent sans toucher un appelant. Pour mémoire, et pour la spec :

- `creerLigne` est appelée à deux endroits : `apps/web/src/vues-de-table/actions.ts:131` et `apps/web/src/vues-de-table/kanban/actions-de-carte.ts:130` (`creerLigne(valeurs)`). Le second n'est pas cité par AC9 et doit l'être.
- Les autres écritures (concernées si H6 est retenue) :
  - `actions.ts:66`, `:99`, `:114`, `:166`, `:185` ;
  - `kanban/actions-de-carte.ts:174` ;
  - `kanban/deplacement.ts:144`, `:149` ;
  - `valider.ts:62`, `:93` ;
  - `PanneauDesOptions.tsx:68`, `:72`, `:122`, `:171`.
- `lire`, `abonner`, `fermer`, `ouvrirDocumentTable` :
  - `apps/web/src/table/session-table.ts:71` (façade temporaire de `refusDeLaTable`), `:81`, `:194`, `:201`, ainsi que les trois `fermer()` de la classe ;
  - `apps/web/src/vues-de-table/EcranDeTable.tsx:39` et `useSyncExternalStore(table.abonner, …)`.
- Partage structurel (H7) : aucun consommateur d'`apps/web/src` ne mémorise sur un objet de ligne ou de colonne. Les dépendances de `useMemo` dans `use-affichage.ts` portent sur la table entière, relevé du 2026-11-02. Comme la table et ses tableaux sont neufs à chaque changement, aucune couture n'est nécessaire. Un test du bloc 2 fige le partage.
- Aucun appelant dans `apps/server/src`.

## Retouches de spec à proposer au dev (spec non modifiée ici)

À écrire par agent-planif (amendement n° 2 du 2026-11-02), puis à faire valider par le dev.

- **Historique** : extension au chemin avec abonné. La relecture paresseuse et ses tests sortent. La relecture redevient faite à chaque transaction, mais incrémentale.
- **F-034-AC4 (réécrit)** : QUAND des abonnés sont inscrits et qu'une transaction du document de table se termine (écriture locale, mise à jour d'un pair, mise à jour livrée dans le désordre, transaction groupée ou sans effet visible), LE SYSTÈME DOIT notifier chaque abonné une fois si et seulement si la table lue ou le refus diffère de celui de la fin de transaction précédente, comme avant la feature (F-017-AC9). `lire()` DOIT rendre la même référence tant que la table lue ne change pas. Un test DOIT comparer, transaction par transaction, les notifications à celles d'une relecture complète.
- **F-034-AC11 (réécrit, « table tenue »)** : QUAND une transaction du document de table se termine, LE SYSTÈME DOIT mettre la table lue à jour sans relire les lignes que la transaction n'a pas touchées, et la table obtenue DOIT égaler celle d'une relecture complète : même ordre, mêmes cellules conformes, même lecture tolérante, même refus. Cela DOIT tenir après toute suite d'écritures locales, d'écritures d'un pair, d'écritures forgées hors du module, de changements de colonnes ou d'options, et de réattributions de rangs. SI la façade ne peut pas établir les lignes touchées (transaction dont elle n'a pas vu le début, émission manquée, type modifié inconnu, sortie d'un refus), ALORS LE SYSTÈME DOIT relire toute la table, comme avant la feature. Un test différentiel à graine fixée DOIT le vérifier après chaque pas.
- **F-034-AC12 (nouveau, sémantique en transaction)** : QUAND `lire()` ou `abonner()` est appelée dans une transaction, ou `lire()` et `abonner()` après `fermer()`, LE SYSTÈME DOIT se comporter comme sur `a64bf5f` :
  - `lire()` rend la table lue à la dernière fin de transaction traitée par la façade ;
  - un abonné inscrit dans une transaction est notifié à sa fin si la table lue a changé depuis la fin de transaction précédente ;
  - après `fermer()`, `lire()` rend la dernière table lue et `abonner()` rend un désabonnement inerte.

  Les résultats DOIVENT être relevés sur `a64bf5f` et écrits en dur dans le test. QUAND une opération est appelée alors que la table tenue n'est pas à jour (transaction englobante, écouteur antérieur, façade neuve), LE SYSTÈME DOIT produire le même résultat qu'une relecture complète.

- **F-034-AC7 (réécrit)** : la mesure porte sur 5 000 puis 10 000 créations en fin **avec un abonné, puis avec deux abonnés**, chacun appelant `lire()` dans son rappel. Le rapport doit rester < 3, sur des médianes de 3 en alternance avec horloge monotone. Plafonds de 20 s pour 5 000 créations en tête, au milieu (position n/2) et à positions variées, avec abonné. Le délai explicite du test reste à déclarer, sans toucher à `vitest.config.*`.
- **F-034-AC8 (réécrit)** : 5 000 créations en fin, **avec abonné**, en moins de 2 s sur une machine au repos. Cible relevée, non assertée. 10 000 relevées.
- **F-034-AC13 (nouveau, application)** : QUAND 5 000 puis 10 000 lignes sont créées par la façade que rend une session de table prête (`demarrerSessionTable`, persistance de test, abonnement de la session), avec un abonné qui lit la table comme l'écran, LE SYSTÈME DOIT garder le temps de la boucle de création des 10 000 sous trois fois celui des 5 000, et sous 20 s. Mesures relevées dans le rapport.
- **F-034-AC9** : citer aussi `apps/web/src/vues-de-table/kanban/actions-de-carte.ts:130`.
- **F-034-AC10** : les mesures avant et après sont celles d'AC7 avec abonné.
- **Hors périmètre** :
  - retirer la phrase sur la relecture paresseuse ;
  - la relecture à chaque transaction devient dans le périmètre ;
  - restent hors périmètre : rendu React, filtres et tris, et les opérations autres que `creerLigne` si H6 est refusée.
- **H5 (remplacée)** : le chemin avec abonnés est dans le périmètre.
- **H6 (nouvelle)** : toutes les opérations de la façade lisent `etatCourant()`, et pas seulement `creerLigne`. Cela concerne `deplacerLigne`, `supprimerLigne`, `ecrireCellule` et les opérations de colonnes et d'options. **Recommandé : oui.** Une seule règle au lieu d'un cas particulier, une ligne par opération, et le même test différentiel couvre tout. Sans elle, une rafale de 5 000 écritures de cellule sur 5 000 lignes reste quadratique, par la relecture propre à chaque opération. Si H6 est retenue, ajouter à AC7 un relevé, non asserté : 5 000 écritures de cellule avec abonné.
- **H7 (nouvelle)** : partage structurel.
  - Les objets de ligne et de colonne inchangés gardent leur référence d'une table lue à la suivante.
  - La table et ses tableaux sont neufs à chaque changement, et inchangés (même référence) sinon.
  - Recommandé : oui, puisqu'aucun consommateur ne mémorise sur ces objets.
- **H8 (nouvelle)** : le seuil de reconstruction par tri (lignes touchées au-delà d'environ n/4) est fixé par la mesure du bloc 1 et consigné dans le rapport.
- **Pourquoi ce tier** : ajouter « relecture incrémentale interne à `packages/document`, sans fichier nouveau, sans dépendance, sans format ». Le tier monte à `structurel` dans les cas listés plus haut (« Tier et ADR »).

## Menaces propres à F-034

- **Mise à jour forgée ou géante.**
  - Une mise à jour qui touche des milliers de lignes dépasse le seuil : l'ordre est reconstruit par tri, pour un coût comparable à la relecture d'avant.
  - Une imbrication forgée profonde sous une cellule allonge la remontée par `parent`, mais en proportion des éléments que la mise à jour a dû créer : le coût reste linéaire en sa taille.
  - Un type modifié inconnu entraîne une relecture complète, jamais une table fausse.
- **Contenu piégé** (valeurs non conformes, champs manquants) : la lecture tolérante est la même fonction qu'avant (`lireLigne`, `valeurConforme`).
- **Mémoire** : les repères sont une `WeakMap` et ne retiennent aucune carte Yjs. La file `attendues` est bornée.
- Les autres menaces du produit (accès à un document d'un autre espace, membre retiré, invitation rejouée) ne sont pas touchées : rien ne change hors de `packages/document`.

## Amendement du 2026-11-02 : suite ordonnée persistante

Base : `b759321`. Lu : `MEMORY/features/F-034.md` (section « Bloc 1 de la reprise du 2026-11-02 »), le prototype hors dépôt (`proto.ts`, `bench2.ts`), `rang.ts`, `table.ts`, `packages/document/test/table-contrat.test.ts`, `.dependency-cruiser.cjs`, les lecteurs de `TableLue.lignes` dans `apps/web/src`.

Décision du dev, le 2026-11-02 :

- une structure persistante, écrite à la main, sans dépendance ;
- aucune dette, et une création vraiment linéaire ;
- le passage en tier structurel est accepté.

Ce qui suit remplace :

- dans « Table tenue », l'état en trois tableaux et la copie de `lues` ;
- « Coût attendu » ;
- « Tier et ADR » ;
- « Plan par blocs ».

Le reste tient : contrat Yjs, lignes touchées, façade, file `attendues`, `etatCourant()`, correction, alternatives A à E, coutures et menaces.

### Mesure relancée, et ce qu'elle dit

Le hook de périmètre refuse à agent-architecte-conception toute écriture dans le scratchpad. Je n'ai donc pas pu prototyper la structure retenue, et je ne l'ai pas contourné. J'ai relancé `bench2.ts` tel quel, avec ses variantes déjà prévues, sans rien écrire :

- `CPU=1 REP=8`, temps CPU du processus ;
- minimum de 8 paires de séries alternées ;
- création en fin, charge de 8 à 11.

| Variante                                                      | 5 000 (ms CPU) | 10 000 (ms CPU) | Rapport min |
| ------------------------------------------------------------- | -------------- | --------------- | ----------- |
| Yjs seul (deux relevés)                                       | 96 / 100       | 206 / 204       | 2,14 / 2,04 |
| Table tenue, copie de `lues`, 1 abonné                        | 150            | 455             | 3,05        |
| Même chose, sans abonné                                       | 151            | 460             | 3,05        |
| Sans copie de `lues`, 1 abonné                                | 130            | 328             | 2,53        |
| Sans copie, sans abonné                                       | 126            | 326             | 2,59        |
| Sans copie, repères par champ interne au lieu d'une `WeakMap` | 122            | 312             | 2,55        |

Ce que ces relevés montrent :

- La copie de `lues` coûte environ 0,5 de rapport, avec ou sans abonné. Elle a lieu à chaque changement, parce qu'une table lue déjà rendue doit rester immuable, et pas parce qu'un abonné lit.
- Le constat du bloc 1 (« les abonnés lisent `lire()` à chaque notification ») ne suffit pas à écarter la matérialisation à l'accès : aucun abonné réel ne lit `lignes`.
  - `refusDeLaFacade` ignore la valeur (`apps/web/src/table/session-table.ts:81`).
  - `getSnapshot` rend la référence seule (`EcranDeTable.tsx:39`, `:47`).
  - Le banc du bloc 1 lisait `lignes.length` dans le rappel, ce que l'application ne fait pas.
- Ce qui empêche la matérialisation à l'accès, c'est l'immuabilité. Une table lue remplacée sans avoir été lue doit rendre plus tard sa propre séquence. Il faut donc que la séquence soit **persistante**.
- La `WeakMap` des repères ne coûte rien de mesurable.
- Sans copie, il reste environ 0,45 de rapport au-dessus de Yjs seul en fin de table. Cet écart n'est expliqué ni par la copie, ni par l'abonné, ni par les repères. La décomposition est imposée au bloc 4, plus bas.
- En tête et au milieu, le `memmove` des trois tableaux s'y ajoute. Bloc 1 : 3,45 et 3,52.

### Structure retenue : arbre B+ persistant à tailles (ADR-0020)

| Option                                                                              | Création, retrait, déplacement                                                                                       | `lire()` | 1er accès à `lignes`         | Accès par indice ou identifiant      | Verdict                                                     |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------- | ---------------------------- | ------------------------------------ | ----------------------------------------------------------- |
| O1. Liste à fragments persistante (index et fragments de 64 lignes au plus)         | O(n/64 + 64) : ≈ 220 copies à 10 000 lignes, ≈ 1 600 à 100 000 ; n²/64 au total                                      | O(1)     | O(n)                         | O(1) par index, à recopier : O(n/64) | Écartée : pas linéaire, dette repoussée                     |
| **O2. Arbre B+ persistant à tailles** (capacité 32, fusion sous 8, copie du chemin) | O(log n) : au plus h tableaux de 32 recopiés, h = 3 à 10 000 lignes en remplissage courant, h ≤ 1 + ⌈log₈ n⌉ au pire | O(1)     | O(n), une fois par table lue | O(log n)                             | **Retenue**                                                 |
| O2 bis. Arbre binaire persistant (treap, AVL)                                       | O(log₂ n) nœuds alloués, ≈ 14 à 10 000 lignes                                                                        | O(1)     | O(n), plus lent (pointeurs)  | O(log n)                             | Écartée au profit d'O2                                      |
| O3. `lignes` devient une suite non tableau                                          | comme O2                                                                                                             | O(1)     | aucun                        | O(log n)                             | Écartée : migration sans gain                               |
| O4. `Proxy` qui fait passer l'arbre pour un tableau                                 | comme O2                                                                                                             | O(1)     | aucun                        | piège à chaque accès                 | Écartée : rendus 10 à 50 fois plus lents, égalités fragiles |
| O5. Tableau mutable partagé entre versions                                          | O(1) en fin                                                                                                          | O(1)     | aucun                        | O(1)                                 | Écartée : casse l'immuabilité (H7, React)                   |

Complexités avec O2 :

| Opération                                                               | Coût                                                                                           |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Création (fin, tête, milieu), retrait, déplacement, écriture de cellule | O(log n) dans la suite, plus O(k log n) pour comparer les k lignes touchées                    |
| `lire()`                                                                | O(1)                                                                                           |
| Premier accès à `lignes` d'une table lue                                | O(n), par concaténation des feuilles, puis O(1) : même tableau à chaque accès                  |
| Parcours                                                                | O(n), sur le tableau matérialisé                                                               |
| Accès interne par indice                                                | O(log n), par descente sur les tailles                                                         |
| Accès interne par identifiant                                           | O(log n) : entrée en cache, puis clé (rang, id), puis descente                                 |
| Ouverture, sortie de refus, repli                                       | O(n log n) pour le tri, puis O(n) pour la construction ascendante (comme la relecture d'avant) |
| Changement de colonnes                                                  | O(n·c), recalcul puis construction ascendante (comme avant)                                    |
| Réattribution élargie (F-029-AC7)                                       | O(n), déjà en O(n) par ses écritures                                                           |

Rien d'autre n'est en O(n) par opération.

**Forme rendue aux appelants : le contrat public est gardé.**

- `lire(): TableLue` ne change pas.
- `TableLue.lignes` reste un `readonly LigneLue[]`, vrai tableau (`Array.isArray`).
  - C'est une propriété propre et énumérable à accesseur, écrite en littéral (`get lignes()`).
  - L'accesseur construit le tableau au premier accès, puis rend toujours le même.
- `colonnes` reste une donnée.
- La table garde la même référence tant qu'elle ne change pas (H7).

Aucun appelant n'est donc à migrer. Lecteurs de `lignes` relevés sur `b759321`, pour la couture (AC15) :

- `apps/web/src/vues-de-table/lignes-affichees.ts:22`, `:24`, `:73`, `:87` : au rendu, par `useAffichage` ;
- `apps/web/src/vues-de-table/actions.ts:161` (`moyens.lue.lignes`) et `kanban/deplacement.ts:115` (`lue.lignes.map`) : à un geste ;
- `EcranDeTable.tsx:47` et `session-table.ts:81` : la référence seule.

Les autres `.lignes` d'`apps/web/src` portent sur les lignes affichées, pas sur `TableLue`. Ce que cela implique :

- Une notification ne matérialise rien. Un rendu matérialise une fois par table lue rendue. Une rafale synchrone de 10 000 créations ne produit qu'un rendu, `useSyncExternalStore` regroupant les mises à jour de même voie.
- Côté tests :
  - `toEqual`, la décomposition, `JSON.stringify` et `structuredClone` lisent l'accesseur comme une donnée ;
  - `table-contrat.test.ts:299` (`toEqual({ colonnes: [], lignes: [] })`) passe tel quel.

### Fichiers (tous dans `packages/document/src`)

- **`suite-ordonnee.ts`** : nouveau fichier, pur, qui n'importe rien.
  - `SuiteOrdonnee<T>` générique, par comparateur.
  - Opérations : suite vide, construction ascendante depuis une suite triée (O(n)), insertion, retrait, élément à un indice, indice d'une clé, taille, passage en tableau.
  - Nœuds `readonly`, jamais modifiés après construction. Capacité de 32 ; un nœud tombé sous 8 est fusionné avec un voisin, puis recoupé s'il dépasse 32.
- **`table-tenue.ts`** : nouveau fichier, pur, qui importe `table.ts` et `suite-ordonnee.ts`.
  - Ce que « Table tenue » décrivait, posé sur la suite : application d'un lot de lignes relues (retrait, puis insertion par clé (rang, id)), recalcul sur colonnes changées, reconstruction au-delà du seuil, détection du changement avec partage des objets inchangés (H7).
  - `tableLueDe(colonnes, suite)` construit la table lue, avec `lignes` matérialisé à l'accès.
  - Le cache mutable des entrées par identifiant reste à la façade. Seule la suite (ordre et `LigneLue`) est persistante, puisque c'est elle que retiennent les tables lues déjà rendues.
  - Pourquoi un fichier séparé : `table-contrat.test.ts:226` et `:270` (F-017-AC24) figent que `table.ts` n'importe que `rang|arbre|table|erreurs`. Ce test ne se modifie pas (AC1, règle 4).
- **`table.ts`** : `memeLigne` et `memeColonne` sont exportés, pour `table-tenue.ts`, sans import nouveau. `lireEtatTable` et `EtatTable` restent ; la relecture complète et les opérations sur les colonnes s'en servent.
- **`rang.ts`** : `insertionDansSuite(suite, position, longueurMax)`, avec `SuiteDeRangs { readonly taille: number; rangA(indice): Rang | undefined; tous(): readonly Rang[] }`.
  - Elle reprend le chemin local d'`insertionParmi` en lisant les rangs par indice. Elle lit au plus 2 rangs, plus la série des rangs égaux au précédent.
  - Elle n'appelle `tous()` que pour la réattribution élargie.
  - `insertionParmi(rangs, …)` lui délègue par un adaptateur de tableau : signature inchangée pour `document-espace.ts:375` et `document-table.ts:435`.
- **`format-table.ts`, `document-table.ts`** : comme décrit plus haut. `etatCourant()` rend la table tenue, y compris dans le cas de repli, où elle est construite depuis une relecture complète. Toutes les opérations la lisent (H6, retenue) :
  - `creerLigne` : `insertionDansSuite` sur la suite ;
  - `supprimerLigne` (`:366`, `findIndex`) : indice de la clé ;
  - `deplacerLigne` (`:709`) : retrait persistant de la ligne, puis `insertionDansSuite` sur cette version ;
  - `ecrireCellule` (`:730`) : élément par identifiant ;
  - les opérations de colonnes et d'options gardent leurs tableaux, qui sont petits.

### Tier : `structurel` (cas 1 de la spec), ADR-0020 en « proposé »

- Cas 1 : deux nouveaux fichiers purs, à inscrire dans `document-coeur-pur`.
- Cas 2 à 4 non concernés :
  - aucun type racine créé ;
  - aucune règle de lecture d'ADR-0016 changée ;
  - aucune dépendance, la structure étant écrite à la main ;
  - ni format, ni rang écrit, ni migration ne changent.

À commiter par le dev dans `.dependency-cruiser.cjs`, en remplacement de la règle actuelle. C'est le seul fichier protégé touché ; `vitest.config.*` et `package.json` ne bougent pas :

```js
    {
      name: "document-coeur-pur",
      severity: "error",
      comment:
        "ADR-0003, ADR-0016, ADR-0020 : rang, arbre, table, table tenue, suite ordonnée et erreurs sont purs ; ils n'importent qu'eux-mêmes (ni yjs, ni format, ni format-table, ni façade).",
      from: { path: "^packages/document/src/(rang|arbre|table|table-tenue|suite-ordonnee|erreurs)\\.ts$" },
      to: { pathNot: "^packages/document/src/(rang|arbre|table|table-tenue|suite-ordonnee|erreurs)\\.ts$" },
    },
```

`table-contrat.test.ts` reste tel quel : son motif `COEUR_PUR` ne contrôle que les imports de `table.ts`, qui n'en gagne aucun.

### Plan par blocs mis à jour (un commit par bloc ; le bloc 1 est fait : `4beba0a`, `b759321`)

0. **Dev** : la règle `document-coeur-pur` ci-dessus, avant le bloc 2.
1. Fait : contrat Yjs, puis arrêt H8.
2. **`suite-ordonnee.ts`**, avec ses tests purs (AC14) :
   - séquences égales à un tableau trié de référence, sur des suites à graine fixée (fast-check est déjà en devDependency) ;
   - insertions en tête, au milieu et en fin, retraits, fusions ;
   - version précédente intacte ;
   - nœuds neufs bornés par la hauteur ;
   - hauteur bornée ;
   - construction ascendante égale aux insertions successives.
3. **`rang.ts`, `insertionDansSuite`.** Test par accès comptés : sur 100 000 rangs sans série égale, au plus 2 lectures et aucun appel à `tous()`. Résultat égal à `insertionParmi` sur des tableaux à graine fixée, séries de rangs égaux et réattribution élargie comprises. Les tests existants de `rang` passent sans modification.
4. **`table-tenue.ts`**, avec ses tests purs :
   - lots aléatoires comparés à `lireEtatTable` ;
   - partage des `LigneLue` (H7) ;
   - changement détecté si et seulement si `memeTable` est faux ;
   - forme et immuabilité des tables lues (AC15).

   Puis **go/no-go H8** sur un prototype hors dépôt, comme au bloc 1 : la façade du prototype branchée sur les `suite-ordonnee.ts` et `table-tenue.ts` du dépôt. Le seuil de reconstruction par tri est fixé ici.

5. **Branchement dans la façade** : l'ancien bloc 3, avec ses retraits de code et de tests, et le test différentiel (AC11), plus les opérations par la suite (H6).
6. **Sémantique en transaction** (AC12) : l'ancien bloc 4.
7. **Mesures** AC7, AC8 et AC13, en temps CPU (protocole ci-dessous). Rapport dans `MEMORY/features/F-034.md`.
8. **Alignement** d'`ARCHITECTURE.md` sur le diff livré (agent-architecte-conception), puis dossier, gate de conception et gates de revue.

**Condition d'arrêt du bloc 4 (H8), en temps CPU.** L'horloge murale est inexploitable sous charge (bloc 1).

Protocole :

- `process.threadCpuUsage()`, le temps CPU du fil qui exécute la boucle (Node ≥ 26, `engines` de `package.json`). Il est indépendant des autres fils et processus.
- Chauffe de 2 000 créations, puis au moins 8 paires de séries alternées de 5 000 et 10 000 créations ; on garde le minimum par taille.
- Référence « Yjs seul » : les mêmes écritures sans façade, mesurées dans le même processus juste avant.
- Abonnés comme les réels : `lire()`, référence seule. Un seul accès à `lignes` en fin de série, qui figure un rendu.
- Charge relevée (`os.loadavg()`).

Arrêt et escalade au dev si l'un de ces cas se produit, en fin (1 et 2 abonnés), en tête ou au milieu (1 abonné) :

- (a) rapport min 10 000 / 5 000 ≥ 2,8 ;
- (b) rapport min − rapport min de Yjs seul ≥ 0,7 ;
- (c) 5 000 créations en fin avec abonné au-delà de 400 ms CPU.

Calibrage, sur les relevés ci-dessus :

- la copie actuelle donne 3,05, soit + 0,9 à + 1,0 sur Yjs : elle arrête ;
- la variante sans copie donne 2,53 à 2,59, soit + 0,4 à + 0,55 : elle passe.

Relevé obligatoire, même sans arrêt : la décomposition de l'écart à Yjs seul, en quatre paliers. Elle doit expliquer le résidu d'environ 0,45 mesuré sans copie :

- écouteur `afterTransaction` vide ;
- plus le calcul des lignes touchées et la relecture de la ligne ;
- plus la suite ;
- plus la détection.

### Estimations (non mesurées : la structure n'a pas pu être prototypée ici)

- Surcoût de la suite par création : une descente de 3 niveaux et au plus 3 tableaux de 32 recopiés. C'est environ 1 µs, contre environ 20 µs pour l'écriture Yjs.
- Le rapport attendu est donc celui de la variante sans copie : 2,5 à 2,6 en CPU (minimum), en fin, en tête et au milieu, puisque le `memmove` disparaît.
- 5 000 créations avec abonné : 130 à 150 ms CPU.
- Déchets par création : environ 1 Ko (le chemin recopié), contre environ 20 Ko en moyenne pour la copie de `lues` à 10 000 lignes.

### Retouches de spec (textes complets, pour agent-planif ; le dev valide)

- **En-tête** : `Tier : structurel`. `Revue : reviewer-frontend` ne change pas.
- **Historique (ajout)** : troisième amendement du 2026-11-02, après l'arrêt H8 du bloc 1 : rapport 10 000 / 5 000 de 3,0 à 3,5 en temps CPU, contre 2,0 à 2,1 pour Yjs seul. La cause mesurée est la copie de la séquence des lignes à chaque changement. Décision du dev : une structure persistante écrite à la main, sans dépendance ; la feature passe `structurel` (ADR-0020, section « Amendement du 2026-11-02 » de la note de conception). AC7, AC8, AC9 et H8 sont réécrits, AC14 et AC15 sont nouveaux, « Hors périmètre » et « Pourquoi ce tier » sont mis à jour. La spec repasse en brouillon : le dev la revalide.
- **F-034-AC7 (réécrit)** : QUAND 5 000 puis 10 000 lignes sont créées de suite sur un document vierge (une colonne de texte), en fin de table avec un abonné puis avec deux, puis en tête et au milieu (position n/2) avec un abonné, chaque abonné appelant `lire()` dans son rappel, LE SYSTÈME DOIT garder dans chacun de ces cas le temps CPU des 10 000 créations sous trois fois celui des 5 000 (rapport linéaire : 2, quadratique : 4 ou plus).
  - Mesure : temps CPU du fil (`process.threadCpuUsage()`), chauffe de 2 000 créations, au moins cinq paires de séries alternées, comparaison des minimums.
  - Plafonds : 5 000 créations à positions variées, avec abonné, sous 20 secondes d'horloge (H4).
  - Relevé non asserté : 5 000 écritures de cellule avec abonné (H6).
  - Le test déclare lui-même un délai explicite assez large pour ses séries et ses plafonds (le défaut de Vitest est de 5 secondes), et ne touche pas à `vitest.config.*`.
- **F-034-AC8 (réécrit)** : QUAND la suite de contrôles passe, LE SYSTÈME DOIT créer 5 000 lignes de suite en fin de table, avec un abonné, en moins de 0,5 seconde de temps CPU du fil, et en moins de 2 secondes d'horloge sur une machine au repos. Cible relevée dans le rapport de la feature, avec la charge (`os.loadavg()`), et non assertée par un test à seuil serré (H4). Les 10 000 créations sont relevées.
- **F-034-AC9 (complété)** : SI la signature de `creerLigne` de la façade, `(valeurs?, position?) => IdLigne`, ou un effet visible de la création (ordre, réattribution de rangs, notification), ou la forme de `TableLue` (`lignes` tableau, AC15) change, ALORS un test de couture DOIT énumérer les appelants de la façade et échouer tant que l'un d'eux n'est pas adapté :
  - `apps/web/src/vues-de-table/actions.ts`, lignes 131 et 161 ;
  - `apps/web/src/vues-de-table/kanban/actions-de-carte.ts`, ligne 130 ;
  - `apps/web/src/vues-de-table/kanban/deplacement.ts`, ligne 115 ;
  - `apps/web/src/vues-de-table/lignes-affichees.ts`, lignes 22, 24, 73 et 87 ;
  - les tests d'`apps/web/test/` qui créent des lignes.

  Ces lignes sont relevées au 2026-11-02 sur `b759321`. SINON, la feature DOIT l'établir en laissant `pnpm typecheck` et les tests d'`apps/web` passer sans modification d'un seul appelant.

- **F-034-AC14 (nouveau, suite ordonnée persistante)** : QUAND un élément est inséré dans une suite ordonnée de n éléments (n jusqu'à 100 000), ou en est retiré, en tête, au milieu ou en fin, LE SYSTÈME DOIT produire une nouvelle version :
  - où au plus 2h + 1 nœuds ne sont pas partagés par référence avec la version précédente (h : hauteur de la suite, au plus 1 + ⌈log₈ n⌉) ;
  - où la version précédente garde exactement sa séquence ;
  - où la séquence de la nouvelle version égale celle d'un tableau trié de référence soumis aux mêmes opérations ;
  - où la construction ascendante depuis une suite triée donne la même séquence que les insertions successives.

  Un test pur, sans horloge, à graine fixée, DOIT le vérifier après chaque opération.

- **F-034-AC15 (nouveau, forme de la table lue)** : QUAND `lire()` rend une table lue, `lignes` DOIT être un vrai tableau (`Array.isArray`), le même à chaque accès pour une même table lue, et égal à celui d'une relecture complète. QUAND une table lue rendue n'a pas encore été lue, puis que d'autres transactions changent la table, l'accès à son `lignes` DOIT rendre la séquence de sa propre fin de transaction, jamais une séquence postérieure. Ni la notification ni `lire()` ne DOIVENT construire le tableau des lignes. Un test DOIT couvrir :
  - une table lue gardée sans accès pendant 100 créations, suppressions et écritures de cellule ;
  - puis l'accès à son `lignes`, comparé à la séquence relevée par une façade neuve au même moment.
- **F-034-AC11** : inchangé.
- **F-034-AC13** : inchangé, sauf que les mesures sont en temps CPU du fil, comme AC7.
- **H8 (réécrite)** : le seuil de reconstruction de l'ordre par tri (lignes touchées au-delà d'environ n/4) est fixé par la mesure du bloc 4 et consigné dans le rapport.
  - Condition d'arrêt du bloc 4, avant le branchement dans la façade : en temps CPU du fil (`process.threadCpuUsage()`), chauffe de 2 000 créations, au moins 8 paires de séries alternées de 5 000 et 10 000, minimum par taille, référence « Yjs seul » mesurée dans le même processus, abonnés qui ne lisent que la référence et un accès à `lignes` en fin de série.
  - Le producteur s'arrête et escalade si, en fin (1 et 2 abonnés), en tête ou au milieu (1 abonné), le rapport minimal 10 000 / 5 000 atteint 2,8, ou dépasse de 0,7 ou plus celui de Yjs seul, ou si 5 000 créations en fin avec abonné dépassent 400 ms CPU.
  - Le rapport décompose l'écart à Yjs seul : écouteur vide ; lignes touchées et relecture ; suite ; détection.
- **Hors périmètre (phrase réécrite)** : « tout changement du format du document de table ou de la stratégie de rangs écrits, et toute dépendance nouvelle (la suite ordonnée est écrite à la main, ADR-0020) ». Le reste ne change pas.
- **Pourquoi ce tier (réécrit)** : `structurel`. Deux fichiers purs nouveaux dans `packages/document/src`, `suite-ordonnee.ts` et `table-tenue.ts`, sont inscrits dans le contrat `document-coeur-pur` (`.dependency-cruiser.cjs`, commité par le dev) ; ADR-0020. Comportement, format, rangs écrits et signature publique sont inchangés : `TableLue.lignes` reste un tableau. Ni dépendance (`transaction.changed` et `AbstractType.parent` sont publics dans yjs 13.6.33), ni migration, ni type racine créé, ni règle d'ADR-0016 changée. Le producteur s'arrête et escalade au dev :
  - si l'implémentation exige un autre fichier nouveau, la création de types racine, un changement de règle d'ADR-0016 ou une dépendance ;
  - ou sur la condition d'arrêt de H8.
- **H6, H7** : inchangées. H6 est retenue, H7 aussi ; avec la suite, les objets `LigneLue` inchangés gardent leur référence.

### Menaces (complément)

- **Mise à jour géante.** Au-delà du seuil, la suite est reconstruite par tri, puis par construction ascendante : le coût reste en O(n log n), comme la relecture d'avant.
- **Mémoire.** Les versions anciennes ne sont retenues que par les consommateurs qui gardent une table lue. Chacune ne possède en propre que son chemin et, une fois lue, son tableau matérialisé.
- **Hauteur.** La fusion sous 8 borne la hauteur. Une suite forgée ne peut pas la faire croître au-delà de 1 + ⌈log₈ n⌉, vérifié par AC14.
