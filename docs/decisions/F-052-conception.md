# F-052 — Conception : bout en bout Playwright, captures et `preuve:construction` en CI (D-003)

Date : 2026-11-10
Spec : `specs/F-052.md`, validée par le dev. ADR : ADR-0028 (statut « proposé »).

Note écrite avant le code. Elle fixe l'approche, le découpage entre `agent-frontend` et le dev, et le texte exact du job `e2e`. `ARCHITECTURE.md` décrit le code réel : il sera aligné après le dernier bloc, pas avant.

## Essais exécutés

Worktree `notionLike-F-052` à `b4a7f14`, Node 26.13.0, `@playwright/test` 1.63.0. Aucun navigateur n'a été lancé.

| Essai | Question                                                        | Commande ou lecture                                                                                  | Résultat                                                                                                                                                                          |
| ----- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1    | pnpm transmet-il les options au script `test:e2e` ?             | `pnpm --filter @notionlike/web test:e2e --list --reporter=json`                                      | rapport JSON, clés `config`, `suites`, `errors`, `stats` ; `stats` = `{"expected":0,"skipped":69,"unexpected":0,"flaky":0}` (`--list` ne lance rien) : l'option passe sans `--`   |
| E2    | Nom de la variable du chemin du rapport JSON                    | lecture de `playwright@1.63.0/lib` : `PLAYWRIGHT_${name}_OUTPUT_FILE`, `_OUTPUT_DIR`, `_OUTPUT_NAME` | `PLAYWRIGHT_JSON_OUTPUT_FILE` est lue                                                                                                                                             |
| E3    | Zéro test trouvé                                                | lecture de `playwright@1.63.0/lib/runner/index.js` et `program.js`                                   | `No tests found` lève une erreur, code non nul, sauf `--pass-with-no-tests` (non utilisé). Le bilan exige en plus au moins un scénario passé : tous ignorés, c'est aussi un échec |
| E4    | Empreinte d'`actions/upload-artifact`                           | `gh api repos/actions/upload-artifact/releases` et `…/commits/v7.0.2`                                | v7.0.2, publiée le 2026-10-07 (plus de 7 jours), commit `cf430e030ddbb5b0abf93d22962f4752f3646cd9`                                                                                |
| E5    | Le job `e2e` et l'étape PostgreSQL de F-051 se fusionnent-ils ? | `git merge-file` des deux `ci.yml` proposés sur la base `b4a7f14`                                    | aucun conflit (en-tête : deux insertions séparées par deux lignes inchangées)                                                                                                     |

## Approche

Mécanisme, raisons et options écartées : ADR-0028.

1. Le registre `apps/web/e2e/scenarios-manuels.ts` liste chaque scénario qui contient un `test.skip(` ou un `test.fixme(`. Six aujourd'hui :
   - `compte.spec.ts`, deux scénarios : l'un vise l'absence du serveur, l'autre demande la pile ;
   - `espaces.spec.ts` ;
   - `espaces-de-l-appareil.spec.ts` ;
   - `synchronisation.spec.ts`, deux scénarios.

   Le producteur relève les titres exacts dans le code.

2. Une couture Vitest garde le registre fidèle aux `*.spec.ts`.
3. Le script de bilan juge le rapport JSON et les captures après le lancement en CI.
4. Le job `e2e` enchaîne installation, `preuve:construction`, scénarios, bilan, et l'artefact sur échec.

Rien ne change dans `playwright.config.ts`, `vitest.config.*` ni les `package.json`.

## Interfaces

```ts
// apps/web/e2e/scenarios-manuels.ts — donnée pure, n'importe rien
export type RaisonDIgnorer = "demande la pile Docker" | "vise l'absence du serveur";
export interface ScenarioManuel {
  readonly fichier: string; // « espaces.spec.ts », relatif à e2e/
  readonly scenario: string; // début exact du titre du test
  readonly raison: RaisonDIgnorer;
  readonly criteres: readonly string[]; // « F-014-AC40 », tous cités par le titre
  readonly dernierPassageParLeDev: string | null; // AAAA-MM-JJ, écrit par le dev seul
}
export const SCENARIOS_MANUELS: readonly ScenarioManuel[];

// apps/web/test/bilan-bout-en-bout.ts — n'importe ni Playwright ni Vitest
export interface Bilan {
  readonly passes: number;
  readonly ignores: number;
  readonly echoues: number;
  readonly fautes: readonly string[];
}
export function bilanDe(
  rapport: unknown,
  captures: readonly string[],
  registre: readonly ScenarioManuel[],
): Bilan;
// exécuté par node : lit le rapport (argument 1) et le dossier DOSSIER_DES_CAPTURES ; code 1 si fautes non vide
```

`bilanDe` parcourt `suites`, `specs` et `tests` du rapport. Il ne fait pas confiance à la forme reçue : une forme inattendue est une faute, jamais un succès. Un test au statut `skipped` est rapproché d'une entrée du registre par le fichier et le début du titre. Les noms de captures attendus viennent de `nomDeCapture(CAPTURES_ATTENDUES[i])` (`e2e/captures-attendues.ts`).

## Découpage et ordre

Un commit par bloc. Le bloc du dev vient après F2 : avant, l'étape du bilan n'a pas de script.

| Bloc | Qui                         | Contenu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Critères                    |
| ---- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| F1   | agent-frontend              | `e2e/scenarios-manuels.ts` (six entrées, `dernierPassageParLeDev: null`). `test/registre-des-scenarios-manuels.test.ts` : chaque `test.skip(`/`test.fixme(` a son entrée, chaque entrée a son scénario, `criteres` ⊆ identifiants du titre, `raison` admise, date au format `AAAA-MM-JJ` ou `null`, chemin du registre couvert par un motif de `TESTS_GLOB` de `.agents/outils.env` (lecture seule) ; cas fautifs en donnée (skip sans entrée, entrée orpheline, critère absent du titre). `test/sans-navigateur.test.ts` : les `include` des projets de `vitest.config.ts` ne couvrent pas `e2e/`, et aucun fichier de `src/` ni de `test/` n'importe `@playwright/test` ou `playwright` (cas fautif en donnée) | AC4 (skip), AC5, AC10, AC11 |
| F2   | agent-frontend              | `test/bilan-bout-en-bout.ts` et `test/bilan-bout-en-bout.test.ts`, sur des rapports donnés : zéro passé, tous ignorés, un échec, un ignoré hors registre, capture manquante, capture en trop, forme inattendue (chacun en faute), puis un rapport sain (aucune faute ; ignorés comptés à part). Relevé dans la fiche : `pnpm --filter @notionlike/web test:e2e --reporter=list,json` avec `PLAYWRIGHT_JSON_OUTPUT_FILE`, puis le bilan, sur le poste, en Chromium (`demonstration.spec.ts` rouge attendu tant que F-053 n'est pas fusionnée)                                                                                                                                                                     | AC4 (zéro), AC5, AC6        |
| 0    | dev                         | `.github/workflows/ci.yml` : job `e2e`, texte ci-dessous                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | AC1, AC2, AC3, AC9          |
| A    | agent-architecte-conception | Après le bloc du dev : `ARCHITECTURE.md` aligné (« Bout en bout d'`apps/web` » : registre et bilan ; « Ce que les contrôles lancent » : le job `e2e`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | —                           |

Après la livraison, le dev :

- écrit les dates de `dernierPassageParLeDev` quand il joue les scénarios avec pile, par un commit `Agent: dev`, `Feature: F-052` ;
- ajoute `e2e` aux checks requis après F-053 et dix exécutions vertes consécutives (AC8).

AC7 (durée, trois exécutions) se relève dans `MEMORY/features/F-052.md`.

## Texte exact pour le dev : `.github/workflows/ci.yml`

Deux insertions : deux lignes de l'en-tête et le job `e2e` à la fin du fichier. Rien d'autre ne change. Ce diff passe `git apply --check` sur `b4a7f14`. Le fichier obtenu se lit par `yaml`, passe `prettier --check`, et se fusionne sans conflit avec le diff de F-051 (E5).

```diff
diff --git a/.github/workflows/ci.yml b/.github/workflows/ci.yml
index e0f9868..6cf78cd 100644
--- a/.github/workflows/ci.yml
+++ b/.github/workflows/ci.yml
@@ -8,6 +8,8 @@
 #              CONTENEURS (trivy fs), sync-agents
 #   typecheck  pnpm typecheck (D-007), plus lint et formatage de tout l'arbre
 #   gates      gates-verts.sh vers main : chaque feature a ses gates verts sur son contenu actuel
+#   e2e        bout en bout sans pile (Chromium) et preuve:construction (F-052, ADR-0028) ; PAS un check requis
+#              tant que le dev ne l'a pas ajouté au ruleset (F-052-AC8)
 #
 # Plage jugée :
 #   pull_request : HEAD est la fusion de test calculée par GitHub (refs/pull/N/merge, commit github.sha) ;
@@ -300,3 +302,63 @@ jobs:
           BASE: ${{ steps.plage.outputs.base }}
           CIBLE: ${{ steps.plage.outputs.cible }}
         run: .agents/checks/gates-verts.sh --si-principale "$CIBLE" --rev HEAD "$BASE..HEAD"
+
+  # F-052 (ADR-0028) : scénarios de bout en bout sans pile, contre l'application servie par Vite seule, et preuve
+  # de construction. Chromium est la révision qu'attend @playwright/test (verrou du dépôt, F-052-AC1). Aucun
+  # secret (F-052-AC9). Les scénarios avec pile s'ignorent sans serveur ; le bilan exige qu'ils soient au
+  # registre (apps/web/e2e/scenarios-manuels.ts) et ne les compte pas comme passés (F-052-AC4, AC5).
+  e2e:
+    name: e2e
+    runs-on: ubuntu-24.04
+    timeout-minutes: 15
+    steps:
+      - name: Extraire le commit
+        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
+        with:
+          fetch-depth: 1
+          persist-credentials: false
+
+      - name: Installer Node
+        uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0
+        with:
+          node-version: ${{ env.NODE_VERSION }}
+          package-manager-cache: false
+
+      - name: Installer pnpm (version du champ packageManager, cache du store)
+        uses: pnpm/action-setup@ea17c68df8912ef543352723c149a84f56e3d413 # v6.1.0
+        with:
+          cache: true
+
+      - name: Installer les dépendances
+        run: pnpm install --frozen-lockfile
+
+      - name: Installer Chromium (révision attendue par @playwright/test)
+        run: |
+          pnpm --filter @notionlike/web exec playwright --version
+          pnpm --filter @notionlike/web exec playwright install --with-deps chromium
+
+      - name: preuve:construction (F-004-AC50, F-052-AC2)
+        run: pnpm --filter @notionlike/web preuve:construction
+
+      - name: Scénarios sans pile
+        if: ${{ !cancelled() }}
+        env:
+          PLAYWRIGHT_JSON_OUTPUT_FILE: ${{ runner.temp }}/e2e.json
+        run: pnpm --filter @notionlike/web test:e2e --reporter=list,json
+
+      # Échoue sur : rapport absent, zéro scénario passé, scénario ignoré absent du registre, capture manquante
+      # ou en trop par rapport à captures-attendues.ts (F-052-AC4 à AC6).
+      - name: Bilan des scénarios et des captures
+        if: ${{ !cancelled() }}
+        env:
+          RAPPORT_E2E: ${{ runner.temp }}/e2e.json
+        run: pnpm --filter @notionlike/web exec node test/bilan-bout-en-bout.ts "$RAPPORT_E2E"
+
+      - name: Conserver traces et captures (7 jours, F-052-AC3)
+        if: ${{ failure() }}
+        uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
+        with:
+          name: e2e-${{ github.run_id }}-${{ github.run_attempt }}
+          path: apps/web/test-results/
+          retention-days: 7
+          if-no-files-found: ignore
```

Le dev vérifie avant de commiter que `.agents/checks/secrets.sh` ne trouve rien. Le job ne porte aucune valeur secrète, même factice.

## Règles de dépendances

Aucune règle nouvelle. La séparation entre unitaires et Playwright (AC11) est tenue par la couture de F1. Une règle `dependency-cruiser` « `apps/web/(src|test)` n'importe pas `@playwright/` » serait un doublon. Le dev peut l'ajouter s'il la préfère au test : elle passe sur le code actuel, puisque seuls les fichiers d'`e2e/` importent Playwright.

## Points d'attention pour les producteurs

- **Titres.** Le registre rapproche par le début du titre, qui commence par les identifiants de critères. Renommer un scénario du registre oblige à mettre à jour son entrée, et la couture le rappelle.
- **Rapport JSON.** Les champs à lire sont `suites[].specs[].tests[].results[].status`, ainsi que `file` et `title` d'un `spec`, avec des suites imbriquées. Le format est relevé sur un vrai rapport produit en F2, pas sur la documentation seule. Le rapport d'une exécution relevée sert de donnée au test sain, après avoir retiré ce qui dépend du poste.
- **Captures.** `test-results/` est vidé par Playwright au début de chaque lancement. Le bilan liste `DOSSIER_DES_CAPTURES` relatif à `apps/web`, puisque `pnpm --filter … exec` s'y place.
- **Sorties.** Comme dans `construction-sans-demonstration.ts`, seule `console.warn` ou `console.error` est permise par le lint.

## À confirmer par la veille (rafraîchissement forcé)

- Playwright 1.63.0 : `install --with-deps chromium` sur `ubuntu-24.04` (paquets système, durée), et canal headless par défaut (Chromium ou `chromium-headless-shell`) ; `--only-shell` est une optimisation possible, pas une décision ici.
- `actions/upload-artifact` v7.0.2 : empreinte E4, entrées `retention-days` et `if-no-files-found`.

## Ce que seule la CI prouve

- AC1, AC2, AC3 et AC9 à l'exécution. AC3 sera constaté au premier échec, probablement `demonstration.spec.ts` avant la fusion de F-053.
- AC7 : la durée.
- AC8 : le passage en check requis, décidé par le dev.

Sans relevé dans la fiche, ces critères restent `UNVERIFIED`. D-003 reste ouverte tant que AC1 à AC6 ne sont pas verts et que le registre n'est pas à jour (H4).
