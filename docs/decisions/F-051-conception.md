# F-051 — Conception : tests d'intégration du serveur sur un PostgreSQL réel (D-002)

Date : 2026-11-10
Spec : `specs/F-051.md`, validée par le dev. ADR : ADR-0027 (statut « proposé »).

Note écrite avant le code. Elle fixe l'approche, le découpage entre `agent-bdd`, `agent-backend`, `agent-devops` et le dev, et le texte exact de `ci.yml`. `ARCHITECTURE.md` décrit le code réel : il sera aligné après le dernier bloc, pas avant.

## Approche

Le choix du moteur se fait dans les deux fonctions par lesquelles passent déjà tous les tests qui ouvrent une base : `ouvrirBaseEmbarquee()` et `ouvrirBaseEmbarqueeMigree()` (`@notionlike/db/essai`). Mécanisme, raisons et options écartées : ADR-0027.

- Sans `TESTS_BASE`, rien ne change : PGlite (F-051-AC2, AC11).
- Avec `TESTS_BASE=postgres`, chaque ouverture crée une base `essai_<aléa>` sur le serveur de `URL_BASE_DONNEES`, lui applique au besoin les migrations par le pilote de production `ouvrirPilotePg`, et la supprime à la fermeture.

En CI, le job `controles` porte un service PostgreSQL de la même image que `infra/docker-compose.yml`. `controles.sh` joue la suite sur PGlite, puis une étape rejoue les projets Vitest `db` et `server` sur le service. Aucun check requis n'est ajouté (H2), et aucun `package.json` ni `vitest.config.*` ne change.

Version et empreinte (H3) : `postgres:18.6@sha256:74935e72241653ca55e0414067e6d8763aceb8a810eb51b452253ec3dcfc4336`, celle de `infra/docker-compose.yml`, sans montée. La veille (rafraîchissement forcé) la confirme, ou signale une nouvelle 18.x : changer d'image est une autre feature.

## Interface de la sélection (`packages/db/test/`)

```ts
// selection-de-base.ts — pur, sans import de pg ni de PGlite
export type SelectionDeBase =
  { readonly moteur: "pglite" } | { readonly moteur: "postgres"; readonly url: string };
export function lireLaSelection(env: Readonly<Record<string, string | undefined>>): SelectionDeBase;
// lève Error, message sans l'URL :
//   « TESTS_BASE vaut "<valeur>" : valeurs admises pglite (défaut) ou postgres »
//   « TESTS_BASE=postgres demande URL_BASE_DONNEES (URL postgres:// du serveur de test) »
```

- `base-embarquee.ts` lit la sélection une fois, au chargement, sur `process.env`. Les signatures publiques ne changent pas.
- `base-de-service.ts` porte l'ouverture `postgres` : création, `Pilote` de `ouvrirPilotePg`, et fermeture qui supprime la base (`DROP DATABASE … WITH (FORCE)`).
- `essai.ts` n'exporte rien de plus, sauf si un test d'`apps/server` a besoin de connaître le moteur. Dans ce cas, il exporte `lireLaSelection`, jamais l'URL.

## Découpage et ordre

Un commit par bloc. B1 d'abord : B2 et D1 en dépendent. Le bloc du dev peut entrer à tout moment avant D1 : sans B1, l'étape PostgreSQL rejoue PGlite et reste verte.

| Bloc | Qui                         | Contenu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Critères                           |
| ---- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| B1   | agent-bdd                   | `test/selection-de-base.ts`, `test/base-de-service.ts`, `test/base-embarquee.ts` (aiguillage, en-tête des deux modes). Tests : `test/selection-de-base.test.ts` (défaut, `pglite`, `postgres` avec et sans URL, valeur inconnue, URL non `postgres:` ; aucun message ne contient l'URL donnée, cas fautif en donnée) ; `test/moteur-reel.test.ts` (`describe.runIf` en mode `postgres` : schéma comparé à PGlite par `information_schema.columns` — table, colonne, `data_type`, `udt_name`, `is_nullable`, `column_default` — et `pg_indexes` — table, nom, `indexdef` —, schémas `public` et `drizzle`, AC3 ; instantané aux octets limites et de plus de 1 Mio écrit puis relu par `pg`, `Buffer.compare` nul, AC4 ; ouvertures parallèles en nombre au moins égal aux CPU, noms distincts et sans erreur, AC5). Toute la suite de `packages/db` passe dans les deux modes, contre `postgres:18.6` lancé à la main sur le poste (rien dans le dépôt) | AC2, AC3, AC4, AC5, AC7, AC11 (db) |
| B2   | agent-backend               | Toute la suite d'`apps/server` passe en mode `postgres` sans changement d'oracle. Ce qui divergerait (délais, comptes de connexions, messages du pilote) se corrige dans le test ou le code, avec le cas écrit dans la fiche. Couture d'AC10 : `apps/server/test/couture-base-d-essai.test.ts` énumère les fichiers d'`apps/server`, `packages/db` et `infra` (hors `node_modules`, `dist`) qui citent `URL_BASE_DONNEES` ou `TESTS_BASE`, ou qui transmettent `...process.env` à un processus, contre une liste attendue écrite dans le test ; un lecteur en trop la fait échouer (cas fautif en donnée : un fichier factice qui lit `process.env.TESTS_BASE`)                                                                                                                                                                                                                                                                                         | AC10, AC11 (server)                |
| 0    | dev                         | `.github/workflows/ci.yml` : service et étape, texte ci-dessous                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | AC1, AC6, AC8                      |
| D1   | agent-devops                | `infra/tests/ci-postgres.test.ts` (lecture par `yaml`, comme `tests/regles/compose.ts`) : l'image du service `base` du job `controles` est celle de `infra/docker-compose.yml` (même chaîne, empreinte comprise, AC1) ; un contrôle de santé `pg_isready -h 127.0.0.1` est déclaré (AC6) ; l'étape PostgreSQL pose `TESTS_BASE: postgres` et une `URL_BASE_DONNEES` dont le mot de passe est le `POSTGRES_PASSWORD` du service, aucune référence `secrets.` dans le job (AC8) ; cas fautifs en donnée (image d'une autre empreinte, `latest`, santé absente). `README.md`, section « Contrôles » : le mode `postgres`, et la commande locale contre la base de la pile (fichier partagé, signalé)                                                                                                                                                                                                                                                       | AC1, AC6, AC8 (forme statique)     |
| A    | agent-architecte-conception | Après D1 : `ARCHITECTURE.md` aligné (`packages/db` : tests sur deux moteurs ; « Ce que les contrôles lancent » : l'étape PostgreSQL ; « Tests d'`apps/server` »)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | —                                  |

AC9 (durée, trois exécutions) et la fermeture de D-002 (H5 : AC1 à AC6 verts sur trois exécutions) se relèvent dans `MEMORY/features/F-051.md` sur les exécutions de la PR. Seule la CI les prouve.

## Texte exact pour le dev : `.github/workflows/ci.yml`

Trois insertions : une ligne de l'en-tête, le service du job `controles` et une étape après `controles.sh`. Rien d'autre ne change. Ce diff passe `git apply --check` sur `b4a7f14` ; le fichier obtenu se lit par `yaml` et passe `prettier --check`.

````diff
diff --git a/.github/workflows/ci.yml b/.github/workflows/ci.yml
index e0f9868..3d99bba 100644
--- a/.github/workflows/ci.yml
+++ b/.github/workflows/ci.yml
@@ -6,6 +6,7 @@
 #   controles  .agents/checks/controles.sh <base> : périmètre, secrets, format et lint des fichiers modifiés,
 #              tests, ac-couverture, deps, SAST (semgrep), SCA (pnpm audit), CONTRATS (dependency-cruiser),
 #              CONTENEURS (trivy fs), sync-agents
+#              puis les tests de packages/db et d'apps/server sur un service PostgreSQL (F-051, ADR-0027)
 #   typecheck  pnpm typecheck (D-007), plus lint et formatage de tout l'arbre
 #   gates      gates-verts.sh vers main : chaque feature a ses gates verts sur son contenu actuel
 #
@@ -130,6 +131,25 @@ jobs:
     name: controles
     runs-on: ubuntu-24.04
     timeout-minutes: 45
+    # F-051 (ADR-0027) : PostgreSQL de service, même image et même empreinte qu'infra/docker-compose.yml
+    # (couture : infra/tests/ci-postgres.test.ts). Mot de passe factice, propre à la CI (F-051-AC8).
+    # Le runner attend le contrôle de santé ; un service jamais sain fait échouer le job (F-051-AC6).
+    # pg_isready -h 127.0.0.1 : le serveur temporaire de l'initialisation n'écoute que sur la socket.
+    services:
+      base:
+        image: postgres:18.6@sha256:74935e72241653ca55e0414067e6d8763aceb8a810eb51b452253ec3dcfc4336
+        env:
+          POSTGRES_USER: notionlike
+          POSTGRES_DB: notionlike
+          POSTGRES_PASSWORD: factice-ci-f051
+        ports:
+          - 5432:5432
+        options: >-
+          --health-cmd "pg_isready -h 127.0.0.1 -U notionlike -d notionlike"
+          --health-interval 2s
+          --health-timeout 3s
+          --health-retries 30
+          --health-start-period 5s
     steps:
       - name: Extraire tout l'historique
         uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
@@ -222,6 +242,15 @@ jobs:
           { echo '### controles.sh'; echo; echo '```'; grep -E '^(CONTROLE|RESULTAT)' "$RUNNER_TEMP/controles.txt"; echo '```'; } >> "$GITHUB_STEP_SUMMARY"
           exit "$code"

+      # F-051 (ADR-0027) : tests de packages/db et d'apps/server rejoués sur le service PostgreSQL ;
+      # controles.sh vient de les jouer sur PGlite, le défaut (F-051-AC2, AC11).
+      - name: Tests d'intégration sur PostgreSQL (F-051)
+        if: ${{ !cancelled() }}
+        env:
+          TESTS_BASE: postgres
+          URL_BASE_DONNEES: postgres://notionlike:factice-ci-f051@127.0.0.1:5432/notionlike
+        run: pnpm exec vitest run --project db --project server
+
   typecheck:
     name: typecheck
     runs-on: ubuntu-24.04
````

Le dev vérifie avant de commiter :

- `.agents/checks/secrets.sh` sur le fichier ne trouve rien : la valeur `factice-ci-f051` est volontairement de faible entropie ;
- la ligne d'en-tête de `ci.yml` qui décrit `controles` cite le service PostgreSQL et l'étape.

## Règles de dépendances

Aucune règle nouvelle. `serveur-tests-par-les-entrees-de-db` impose déjà que les tests d'`apps/server` n'atteignent `packages/db` que par `src/index.ts` et `test/essai.ts`. Les nouveaux fichiers de `packages/db/test/` importent `../src/acces.ts` (`ouvrirPilotePg`), `pg` et `node:crypto`, ce qu'aucune règle n'interdit aux tests du paquet. `db-liste-blanche` ne vise que `src/`.

## Points d'attention pour les producteurs

- **Mot de passe.** L'URL du service porte le mot de passe factice. Les tests sur les secrets cherchent déjà des valeurs : la sélection ne doit l'écrire ni dans un message, ni dans un nom de test, ni dans le journal.
- **Connexions.** `max_connections` vaut 100 sur l'image. Chaque ouverture crée une réserve `pg` (10 connexions au plus) et une connexion d'administration courte. Avec les fichiers en parallèle, il faut une fermeture à chaque `afterAll`, ce que font déjà les tests sous PGlite. Si la limite est atteinte, le constater dans la fiche, et réduire la réserve des seules bases d'essai, par un paramètre de `base-de-service.ts`, jamais celui de production.
- **Création parallèle.** `CREATE DATABASE` à partir de `template1` échoue si une session est connectée à `template1`. Aucune ne l'est : la connexion d'administration vise la base de l'URL (`notionlike`).
- **Délais.** Sous PostgreSQL, l'ouverture est plus rapide que sous PGlite. Les délais existants (`DELAI_D_OUVERTURE_D_UNE_BASE_MS`) restent inchangés.
- **`it.runIf` et `ac-couverture.sh`.** Les noms des tests de `moteur-reel.test.ts` citent leurs critères. En mode PGlite, ces tests sont ignorés, pas réussis. Seule l'étape PostgreSQL de la CI les prouve, et la fiche le dit.
- **Essai local.** Les producteurs lancent `postgres:18.6@sha256:74935e72…` dans un conteneur jetable (`docker run --rm -d -p 127.0.0.1:55433:5432 …`). Ni le volume ni le projet de la pile de travail ne sont touchés, et rien de cet essai n'entre dans le dépôt.

## À confirmer par la veille (rafraîchissement forcé)

- `postgres:18.6` : empreinte toujours servie, CVE ouvertes.
- GitHub Actions : services avec image épinglée par empreinte, `options` de santé, et échec du job quand le service n'est jamais sain. Constater le texte de l'erreur.
- Vitest 5.0.3 : `--project` répété sur la configuration racine.

## Ce que seule la CI prouve

- AC1, AC6 et AC8 à l'exécution.
- AC3, AC4 et AC5 sur le vrai moteur.
- AC9 : la durée ajoutée.

Sans trois exécutions vertes relevées dans la fiche, ces critères restent `UNVERIFIED` et D-002 reste ouverte (H5).
