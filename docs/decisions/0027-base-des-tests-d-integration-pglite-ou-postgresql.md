# ADR-0027 — Base des tests d'intégration : PGlite par défaut, PostgreSQL de service en CI

Statut : proposé
Date : 2026-11-10

## Contexte et problème

ADR-0005 a mis les tests de `packages/db` et d'`apps/server` sur PGlite : une instance en mémoire par appel de `ouvrirBaseEmbarquee()`, sans Docker ni port. Le pilote `pg` et PostgreSQL 18.6 ne sont éprouvés que par la fumée, lancée à la main (D-002). Aucun test ne prouve que les migrations donnent le même schéma sur le vrai moteur, ni qu'un instantané Yjs fait l'aller-retour par `pg` (`MEMORY/features/F-012.md`). F-051 demande cette preuve à chaque PR, sans que `pnpm test` exige Docker sur le poste.

Tous les tests qui ouvrent une base passent par deux fonctions de l'entrée `@notionlike/db/essai` : `ouvrirBaseEmbarquee()` et `ouvrirBaseEmbarqueeMigree()`. Seuls deux tests ouvrent PGlite eux-mêmes : `documents.test.ts` (verrou et transaction) et `espaces.test.ts` (verrous). Ils lisent les requêtes émises par Drizzle, et ne jugent pas le moteur. La couture `Pilote` (ADR-0005) a déjà ses deux implantations : `ouvrirPilotePg(url)` dans `src/acces.ts` et l'implantation PGlite de `test/base-embarquee.ts`.

## Options étudiées

1. **Sélecteur dans les deux fonctions d'ouverture.** La variable `TESTS_BASE` vaut `pglite` (défaut) ou `postgres`. En mode `postgres`, chaque ouverture crée une base neuve sur le serveur que désigne `URL_BASE_DONNEES`, puis la supprime à la fermeture. Aucun appelant ne change.
2. **Un second jeu de tests, propre à PostgreSQL.** Des fichiers à part, avec leurs propres aides. Les tests existants restent sur PGlite. C'est moins de risque de régression, mais les oracles sont en double, et la couverture du vrai moteur se limite à ce qu'on aura recopié.
3. **PostgreSQL partout, PGlite retiré.** Hors périmètre de la spec : le poste devrait avoir Docker pour `pnpm test`.
4. **Un schéma par fichier au lieu d'une base par ouverture.** Les migrations de Drizzle écrivent dans le schéma `drizzle` et les tables dans `public`. Les isoler par schéma demanderait de réécrire les chemins de recherche et le dossier de suivi. Une base par ouverture garde l'isolement actuel (une instance neuve par appel) sans toucher au SQL.

## Décision

Option 1, avec une base par ouverture.

- **Lecture de la sélection.** Une fonction pure, dans un nouveau fichier `packages/db/test/selection-de-base.ts`, lit l'environnement qu'on lui passe et rend `{ moteur: "pglite" }` ou `{ moteur: "postgres", url }`.
  - `TESTS_BASE` absente ou vide : `pglite`.
  - `pglite` ou `postgres` : ce moteur.
  - Toute autre valeur : erreur qui cite la variable et les deux valeurs admises, sans retomber sur PGlite.
  - `postgres` sans `URL_BASE_DONNEES`, ou avec une URL qui n'est pas `postgres:`/`postgresql:` : erreur qui nomme `URL_BASE_DONNEES` (F-051-AC7).
  - Aucun message ne reprend l'URL : elle porte le mot de passe.
- **Moment de l'échec.** `base-embarquee.ts` évalue la sélection sur `process.env` au chargement du module. Une sélection fautive fait donc échouer chaque fichier de test qui importe `@notionlike/db/essai`, avant le premier test (« au démarrage des tests »).
- **Ouverture en mode `postgres`** (fichier `packages/db/test/base-de-service.ts`) :
  1. Une connexion d'administration courte, sur l'URL donnée, exécute `CREATE DATABASE "essai_<32 hex de randomUUID>"`. Le nom est unique par appel, entre fichiers comme entre processus (F-051-AC5).
  2. La fonction rend le `Pilote` de `ouvrirPilotePg(url de cette base)`, le pilote de production, sans copie.
  3. `fermer()` ferme la réserve, puis exécute `DROP DATABASE … WITH (FORCE)` sur la connexion d'administration.

  `ouvrirBaseEmbarqueeMigree()` applique ensuite `DOSSIER_MIGRATIONS` comme aujourd'hui. Un échec de connexion fait échouer le test : jamais de repli sur PGlite, jamais de test ignoré (F-051-AC6).

- **Mode `pglite`.** Inchangé, gabarit en mémoire compris (ADR-0005, F-035).
- **Noms gardés.** `ouvrirBaseEmbarquee()` et `ouvrirBaseEmbarqueeMigree()` restent les deux fonctions publiques de `@notionlike/db/essai`, même si en mode `postgres` la base n'est plus « embarquée ». Les renommer toucherait chaque appelant sans rien prouver de plus (F-051-AC11). L'en-tête du fichier dit les deux modes.
- **Preuves propres au vrai moteur.** Elles vivent dans `packages/db/test/moteur-reel.test.ts`, joué seulement en mode `postgres` (`describe.runIf`) :
  - le schéma migré sur le service est identique à celui de PGlite, comparé par `information_schema.columns` et `pg_indexes` (F-051-AC3) ;
  - un instantané fait l'aller-retour octet pour octet par `pg` (F-051-AC4) ;
  - deux ouvertures simultanées donnent deux bases distinctes (F-051-AC5).
- **Les deux tests de verrous** (`documents.test.ts`, `espaces.test.ts`) gardent PGlite dans les deux modes : ils lisent le journal des requêtes, pas le moteur.
- **Le service de la CI.**
  - Il tourne dans le job `controles`, pour ne pas ajouter de check requis (H2).
  - Il prend l'image de `infra/docker-compose.yml`, même étiquette et même empreinte (F-051-AC1), avec un mot de passe factice déclaré dans `ci.yml` (F-051-AC8).
  - Le contrôle de santé est `pg_isready -h 127.0.0.1` : le serveur temporaire de l'initialisation n'écoute que sur la socket, et ne répond donc pas.
  - Une étape après `controles.sh` relance les projets Vitest `db` et `server` avec `TESTS_BASE=postgres`. `controles.sh` a déjà joué toute la suite sur PGlite : la CI juge les deux moteurs.
  - Une couture de `infra/tests/` lit `ci.yml` et `infra/docker-compose.yml`, et refuse tout écart d'image.

## Conséquences

- La CI prouve le vrai moteur à chaque PR. Le poste du dev n'a besoin de rien de plus. Il peut rejouer le mode `postgres` contre la base de sa pile (commande dans le `README.md`).
- La dépendance d'exécution `pg` de `packages/db` sert désormais aussi dans les tests. Aucune dépendance n'est ajoutée, et aucune règle de dépendances ne change : `serveur-tests-par-les-entrees-de-db` laisse toujours les tests d'`apps/server` passer par `@notionlike/db/essai`.
- `URL_BASE_DONNEES` a un nouveau lecteur, hors du serveur : la sélection des tests. Une couture énumère ses lecteurs et ceux de `TESTS_BASE` (F-051-AC10).
  - Dans la CI, la variable n'est posée que sur l'étape PostgreSQL.
  - Un test qui transmet `process.env` à un processus enfant (`apps/server/test/dependances-better-auth.test.ts`) la transmet aussi. La couture le liste.
- Un écart de comportement entre PGlite et PostgreSQL, s'il existe, apparaît comme un test rouge dans la seule étape PostgreSQL. On corrige le code ou le test, jamais l'oracle (F-051-AC11).
- Les volets « en même temps » de F-011 et F-012 restent constatés sur le journal des requêtes. Les jouer sur le vrai moteur est désormais possible, mais n'entre pas dans cette feature.
- Retour arrière : retirer l'étape et le service de `ci.yml`. Sans `TESTS_BASE`, le code des tests se comporte comme avant.
