# ADR-0026 — Table lue tenue sur une suite ordonnée persistante

Statut : proposé
Date : 2026-11-02

## Contexte et problème

F-034 (D-041) rend la création de lignes linéaire avec abonnés. La conception (`docs/decisions/F-034-conception.md`, approche A) tient la table lue à jour par les seules lignes que chaque transaction touche (`transaction.changed`, figé par `packages/document/test/contrat-yjs-changements.test.ts`). Le bloc 1 a déclenché la condition d'arrêt H8 de la spec : rapport 10 000 / 5 000 de 3,0 à 3,5 en temps CPU, quand Yjs seul est à 2,0 à 2,1 (`MEMORY/features/F-034.md`, section « Bloc 1 de la reprise du 2026-11-02 »).

La cause est mesurée. La table tenue garde l'ordre en trois tableaux et recopie `lues` à chaque changement, parce qu'une table lue déjà rendue doit rester immuable (`useSyncExternalStore`, H7). Cette copie est en O(n) par création, ≈ 0,5 de rapport, avec ou sans abonné. En tête et au milieu, le `memmove` des `splice` s'y ajoute.

Les abonnés réels ne lisent pas `lignes` à la notification. `refusDeLaFacade` ignore la valeur (`apps/web/src/table/session-table.ts:81`) et `getSnapshot` rend la référence seule (`apps/web/src/vues-de-table/EcranDeTable.tsx:39`, `:47`). Matérialiser `lignes` à l'accès suffirait donc, à une condition : une table lue remplacée sans avoir été lue doit pouvoir rendre plus tard sa propre séquence. Il faut pour cela une séquence **persistante**. Le dev a décidé le 2026-11-02 : structure persistante, écrite à la main, sans dépendance, aucune dette, tier structurel accepté.

## Options étudiées

- **O1. Liste à fragments persistante.** Un index de fragments de 64 lignes au plus ; une écriture recopie l'index et un fragment. Création en O(n/64 + 64) : ≈ 220 copies à 10 000 lignes, ≈ 1 600 à 100 000. Quadratique en théorie (n²/64) : la dette n'est que repoussée. Écartée.
- **O2. Arbre B+ persistant à tailles.** Feuilles et nœuds de 32 éléments au plus, copie du chemin. Création, retrait et accès par indice en O(log n), soit au plus h tableaux de 32 recopiés. La hauteur h vaut 3 à 10 000 lignes en remplissage courant, et au plus 1 + ⌈log₈ n⌉ dans le pire cas. Construction ascendante en O(n) depuis une suite triée ; matérialisation en O(n) par concaténation des feuilles. Environ 180 lignes, sans dépendance. **Retenue.**
- O2 bis. Arbre binaire persistant (treap, AVL) : O(log₂ n) nœuds alloués par écriture, soit ≈ 14 à 10 000 lignes. Les parcours suivent des pointeurs, et la matérialisation est plus lente que la concaténation de feuilles. Écartée au profit d'O2.
- O3. Changer le type public : `TableLue.lignes` deviendrait une suite non tableau. Il faudrait migrer chaque lecteur d'`apps/web` (`lignes-affichees.ts:22`, `:24`, `:73`, `:87`, `actions.ts:161`, `kanban/deplacement.ts:115`, et les tests). Le contrat public changerait sans gain, puisque O2 le garde. Écartée.
- O4. `Proxy` qui fait passer l'arbre pour un tableau. Chaque accès indexé passe par un piège, ce qui ralentit les rendus de 10 à 50 fois. Les égalités profondes et les clonages deviennent fragiles. Écartée.
- O5. Tableau mutable partagé entre versions. Une lecture déjà rendue changerait sous le consommateur (React, H7). Écartée.

## Décision

O2, plus une matérialisation de `lignes` au premier accès.

- `packages/document/src/suite-ordonnee.ts` (nouveau, pur, n'importe rien) : arbre B+ persistant générique à comparateur.
  - Opérations : suite vide, construction depuis une suite triée, insertion, retrait, élément à un indice, indice d'une clé, taille, passage en tableau.
  - Un nœud n'est jamais modifié après sa construction.
  - Capacité de 32 ; un nœud tombé sous 8 est fusionné avec un voisin.
- `packages/document/src/table-tenue.ts` (nouveau, pur, importe `table.ts` et `suite-ordonnee.ts`) : la table tenue de la note, posée sur la suite au lieu des trois tableaux. Elle construit la table lue :
  - `lignes` est une propriété propre et énumérable à accesseur ;
  - l'accesseur construit le vrai tableau au premier accès, puis rend toujours le même.

  Ce fichier est séparé de `table.ts` parce que `packages/document/test/table-contrat.test.ts:226` et `:270` (F-017-AC24) figent que `table.ts` n'importe que `rang|arbre|table|erreurs`.

- `rang.ts` reçoit `insertionDansSuite` : l'insertion lit les rangs par indice, et `insertionParmi` lui délègue sans changer de signature.
- La règle `document-coeur-pur` de `.dependency-cruiser.cjs` s'étend aux deux nouveaux fichiers. Le dev la commite (texte exact dans la note de conception, section du 2026-11-02 « suite ordonnée persistante »).
- Le contrat public est gardé :
  - `lire(): TableLue` ;
  - `lignes` reste un `readonly LigneLue[]`, vrai tableau ;
  - même référence de table tant qu'elle ne change pas.

## Conséquences

- La création, le retrait, le déplacement et l'écriture d'une cellule coûtent O(log n) dans la table tenue. Aucun terme en O(n) ne reste, sauf deux cas déjà en O(n) par leurs écritures ou leur relecture : la réattribution élargie (F-029-AC7) et un changement de colonnes (O(n·c), comme avant).
- `lire()` est en O(1). Le premier accès à `lignes` d'une table lue coûte O(n), une fois par table rendue et non par notification. Un abonné qui lirait `lignes` dans chaque rappel paierait O(n) par notification : c'est inhérent à toute lecture complète, et aucun abonné d'`apps/web` ne le fait.
- `lignes` devient une propriété à accesseur. `toEqual`, la décomposition, `JSON.stringify` et `structuredClone` la lisent comme une donnée. Les tests existants passent sans modification (AC1), dont `table-contrat.test.ts:299`.
- Mémoire : n éléments, plus environ n/16 nœuds. Une version retenue par un consommateur partage tout avec la suivante, sauf son chemin.
- Deux fichiers purs de plus dans le cœur. Le passage à un autre ordre interne reste local à `packages/document` : ni format, ni type racine, ni règle d'ADR-0016, ni dépendance ne changent.
- La décision se défait en revenant aux tableaux copiés : la note de conception, approche A, telle que mesurée au bloc 1.
- Preuves exigées : un test pur et sans horloge du partage des nœuds entre versions (F-034-AC14). Un test de la forme de la table lue et de l'immuabilité des lectures déjà rendues (F-034-AC15). Une condition d'arrêt en temps CPU avant le branchement dans la façade (H8).
