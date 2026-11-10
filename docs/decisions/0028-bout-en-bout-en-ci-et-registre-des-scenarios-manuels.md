# ADR-0028 — Bout en bout en CI : job `e2e` non requis, bilan du rapport et registre des scénarios manuels

Statut : proposé
Date : 2026-11-10

## Contexte et problème

Les scénarios Playwright d'`apps/web/e2e/` (69 tests listés le 2026-11-10 par `pnpm --filter @notionlike/web test:e2e --list`), les captures de référence (F-004-AC51) et `preuve:construction` (F-004-AC50) ne tournent que sur le poste, à la main (D-003).

Cinq scénarios demandent la pile Docker. Ils s'ignorent eux-mêmes par `test.skip(!(await serveurPresent(…)))`. Un sixième, `compte.spec.ts`, s'ignore à l'inverse quand un serveur répond. Ces scénarios ignorés ne laissent aucune trace : rien ne dit quel critère ils devaient prouver, ni quand le dev les a joués pour la dernière fois.

F-052 demande trois choses :

- rejouer en CI les scénarios sans pile et la preuve de construction ;
- conserver les traces d'un échec ;
- refuser un lancement qui ne prouve rien (zéro test), un `test.skip` non déclaré ou une capture manquante.

Deux contraintes pèsent sur la solution :

- `demonstration.spec.ts` est rouge sur `main` (D-038, F-053) ;
- `playwright.config.ts`, `vitest.config.*` et les `package.json` sont protégés. Une solution qui n'y touche pas est commitée sans le dev, sauf `ci.yml`.

## Options étudiées

1. **Job `e2e` séparé, non requis.** Il installe Chromium, joue `preuve:construction` puis `test:e2e` avec le rapporteur JSON. Ensuite, un script de bilan d'`apps/web` lit ce rapport et le registre. Il devient requis plus tard (F-052-AC8).
2. **Étapes dans le job `controles`.** Pas de check en plus, mais un scénario instable bloquerait toute PR dès le premier jour, et `demonstration.spec.ts` est rouge. Écartée (H2).
3. **Contrôles dans `playwright.config.ts`** (`globalTeardown`, rapporteur maison) au lieu d'un script de bilan. Le fichier est protégé, et le contrôle s'exécuterait aussi à chaque lancement local, captures partielles comprises. Écartée.
4. **Registre en Markdown** (`docs/`), lu par `ac-couverture.sh`. Il faudrait modifier un script protégé et analyser du texte libre. Un fichier de données TypeScript dans `e2e/` est typé, importable par les tests, et déjà dans `TESTS_GLOB` (`**/e2e/**`) : `ac-couverture.sh` le lit sans changement. Écartée.

## Décision

Option 1.

- **Registre** : `apps/web/e2e/scenarios-manuels.ts`. C'est une donnée pure, qui n'importe rien, comme `captures-attendues.ts`. Chaque entrée porte :
  - `fichier` (nom du `*.spec.ts`) ;
  - `scenario` (début exact du titre du test) ;
  - `raison` (« demande la pile Docker » ou « vise l'absence du serveur ») ;
  - `criteres` (identifiants `F-xxx-ACn`) ;
  - `dernierPassageParLeDev` (`AAAA-MM-JJ` ou `null`).

  Seul le dev écrit une date, par un commit `Agent: dev`. Un agent ne la fabrique jamais : `null` veut dire « pas encore joué depuis l'entrée au registre ». Playwright ne lit pas ce fichier : il ne correspond pas à `*.spec.ts`.

- **Couture du registre** : un test Vitest d'`apps/web/test/`, sans navigateur. Il échoue dans quatre cas :
  - un appel `test.skip(` ou `test.fixme(` d'un `*.spec.ts` n'a pas d'entrée au registre (même fichier, titre du test englobant qui commence par `scenario`) ;
  - une entrée ne désigne aucun scénario existant ;
  - les `criteres` d'une entrée ne sont pas tous cités par le titre de son scénario ;
  - le chemin du registre ne correspond plus à un motif de `TESTS_GLOB` (`.agents/outils.env`).

  Les cas fautifs sont donnés comme données (F-052-AC4, AC5, AC10).

- **Bilan** : `apps/web/test/bilan-bout-en-bout.ts`, lancé par `node` comme `construction-sans-demonstration.ts`. Il prend le chemin du rapport JSON. Sa logique est une fonction pure, testée par Vitest sur des rapports donnés. Il échoue (code 1) dans cinq cas :
  - le rapport est absent ou illisible ;
  - aucun scénario n'est passé (`stats.expected` nul, F-052-AC4) ;
  - un scénario a échoué ;
  - un scénario ignoré est absent du registre (F-052-AC5) ;
  - les fichiers de `test-results/captures/` diffèrent de `CAPTURES_ATTENDUES`, par `nomDeCapture`, par manque ou par excès (F-052-AC6).

  Il écrit sur la sortie d'erreur les comptes, chacun à part : passés, ignorés au registre, échoués. Un ignoré n'est jamais compté comme passé. Il n'importe ni Playwright ni Vitest : il ne lit que le JSON.

- **Job `e2e` de `ci.yml`**, commité par le dev :
  - actions épinglées par empreinte, comme les autres jobs ; `actions/upload-artifact` v7.0.2 en plus (F-052-AC9) ;
  - `playwright install --with-deps chromium` lancé par la version du verrou : la révision de Chromium suit `@playwright/test` 1.63.0 (F-052-AC1) ;
  - `preuve:construction`, `test:e2e --reporter=list,json` avec `PLAYWRIGHT_JSON_OUTPUT_FILE` (nom relevé dans le code de `playwright@1.63.0`), puis le bilan ;
  - sur échec, `apps/web/test-results/` (traces `retain-on-failure` et captures) en artefact pendant 7 jours (F-052-AC3) ;
  - aucun secret (F-052-AC9).
- **Statut du job** : non requis. Le dev l'ajoute aux checks requis du ruleset après la fusion de F-053 et dix exécutions vertes consécutives (F-052-AC8).
- **Scénarios avec pile en CI** : non (H1). Une feature suivante pourra réutiliser le service PostgreSQL d'ADR-0027.

## Conséquences

- Chaque PR rejoue les scénarios sans pile, la preuve de construction et la liste des captures. Un `test.skip` ajouté sans entrée au registre est refusé dès `pnpm test`, avant même la CI.
- Le registre devient l'unique liste des scénarios que seul le dev prouve. La fermeture de D-003 (H4) demande qu'il soit à jour, dates du dev comprises.
- Un critère qui n'a qu'un scénario avec pile reste cité par le titre de ce scénario et par le registre : `ac-couverture.sh` le voit. Le registre ne peut pas citer un critère sans scénario réel (couture).
- `pnpm test` reste sans navigateur. Une couture vérifie deux points (F-052-AC11) :
  - les projets de `apps/web/vitest.config.ts` n'incluent pas `e2e/` ;
  - aucun fichier de `src/` ni de `test/` n'importe `@playwright/test` ou `playwright`.
- Coût : un job de plus, environ 10 minutes au plus (F-052-AC7, à mesurer), sans cache des navigateurs. Un cache pourra venir plus tard s'il le faut.
- Tant que `demonstration.spec.ts` est rouge, le job est rouge. Ce n'est pas bloquant, puisqu'il n'est pas requis. Ce premier échec prouve au passage la conservation de l'artefact (F-052-AC3).
- Retour arrière : retirer le job de `ci.yml`. Le registre et le bilan restent des fichiers inertes, et la couture reste utile en local.
