# F-055 — Conception : `PGPASSWORD` hors de l'environnement du client `docker` (D-031) et plancher de Compose (D-030)

Date : 2026-11-10
Spec : `specs/F-055.md`, validée par le dev. ADR : ADR-0029 (statut « proposé »).

Note écrite avant le code. Elle fixe l'approche, le découpage du travail d'`agent-devops` et ce qui revient au dev. `ARCHITECTURE.md` décrit le code réel : il sera aligné après le dernier bloc, pas avant.

## Essais exécutés

Poste du dev, sans démon Docker (`docker info` : socket absente) et Compose 5.7.0 installé. Aucun conteneur n'a été lancé.

| Essai | Question                                                                                                            | Commande                                                                                                                                                                                                          | Résultat                                                                                                                                                                                                     |
| ----- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| E1    | `sh -c 'PGPASSWORD="$(cat)" exec …'` remet-il la valeur entière au processus lancé, sans la poser chez l'appelant ? | `printf '%s\n' 'sec ret$x' \| sh -c 'PGPASSWORD=$(cat) exec env' \| grep '^PGPASSWORD='`, puis `env \| grep -c PGPASSWORD` dans l'appelant                                                                        | `PGPASSWORD=sec ret$x` (espace et `$` gardés, sans expansion) ; l'appelant : `0`                                                                                                                             |
| E2    | Le texte visé, sous le bash 3.2 de macOS (`/bin/bash`), avec `set -euo pipefail`                                    | le pipeline de « Approche », `compose` remplacé par une fonction qui écrit ses arguments et compte `PGPASSWORD` dans son environnement, puis lance `sh -c '…' epreuve notionlike` avec `env` à la place de `psql` | arguments : `sh -c PGPASSWORD="$(cat)" exec env epreuve notionlike` (sans la valeur) ; `PGPASSWORD` dans l'environnement du « client » : 0 ; dans celui du processus lancé : `PGPASSWORD=sec ret$x` ; code 0 |

Seule la fumée, lancée par le dev sur une pile réelle, prouve l'épreuve à travers `docker compose exec -T` et la règle `scram-sha-256` (AC7). Que `exec -T` transmette l'entrée standard est déjà prouvé par `accorder` (`\password`, F-031).

## Approche

**D-031 (AC1 à AC7).** Une seule fonction change, `eprouver_le_mot_de_passe` (`infra/pile.sh:532-544`), appelée par `demarrer` et deux fois par `accorder`. Le mot de passe passe par l'entrée standard de `compose exec -T base sh -c '…'`. Mécanisme, options écartées et règle des secrets réécrite : ADR-0029.

Le texte visé pour l'épreuve :

```bash
printf '%s\n' "$MOT_DE_PASSE" |
  compose exec -T base sh -c 'PGPASSWORD="$(cat)" exec psql -h base -U "$1" -d notionlike -w -At -c "select 1"' \
    epreuve "$ROLE" >/dev/null 2>"$erreurs" || code=$?
```

Plus d'`export PGPASSWORD` ni d'`unset` après : la variable n'existe jamais dans le script. L'`unset` de la ligne 53 reste (AC6).

**D-030 (AC8, AC10).** `MEMORY/VEILLE.md` cite déjà la page de publication de Compose v2.24.4 (section du 2026-10-16), et cette version date de 2024. Le rafraîchissement forcé d'`agent-veille` doit l'attester explicitement : date de publication, plus de 7 jours. AC8 s'applique alors, et le plancher devient 2.24.4.

- Une constante par script, `VERSION_MINIMALE_DE_COMPOSE=2.24.4`, dans `pile.sh` et dans `fumee.sh`.
- Une comparaison majeure, mineure, correctif. Le correctif est lu sur son préfixe numérique : `2.40.3-desktop.1` donne 2, 40, 3.
- Le message cite la version trouvée et le plancher, par exemple : « Docker Compose 2.24.3 : la version 2.24.4 ou plus récente est requise ; … ».
- `fumee.sh` abandonne son `awk` (majeure et mineure seulement) pour la même fonction, recopiée. Il ne peut pas sourcer `pile.sh`, qui s'exécute à son chargement.
- La couture d'AC10 tient les deux copies d'accord.

Si la veille ne l'atteste pas, D2 ne se fait pas : AC8 et AC10 ne s'appliquent pas, et D-030 est close par acceptation (spec, AC8).

`ci.yml` ne lance pas Compose et ne cite aucune version : F-055 n'y touche pas (H3). La couture vérifie qu'il n'en cite toujours aucune, ou alors la même.

## Découpage et ordre

Un commit par bloc. D1 et D2 sont indépendants. D2 attend l'attestation de la veille.

| Bloc | Qui                         | Contenu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Critères     |
| ---- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| D1   | agent-devops                | `infra/pile.sh` : `eprouver_le_mot_de_passe` (texte ci-dessus) ; l'en-tête des secrets (lignes 14-16) réécrit selon la règle d'ADR-0029, plus de « `-e PGPASSWORD` ». `infra/tests/aides-pile.ts` : le `docker` de substitution consigne son environnement entier (`env`) à chaque appel. Pour `exec … -h base`, il lit le mot de passe sur l'entrée standard (`IFS= read -r`) et le compare à `mdp-volume`. Il ne regarde plus `PGPASSWORD`. Tests, dans `pile-accorder.test.ts` ou un nouveau `pile-epreuve.test.ts`, voir la liste sous ce tableau                                                                                                                                           | AC1–AC6, AC9 |
| D2   | agent-devops                | Après l'attestation de la veille. `pile.sh` et `fumee.sh` : constante et comparaison à trois niveaux, messages qui citent le plancher par la constante. Textes à 2.24.4 : `README.md` lignes 13, 47 et 99 (fichier partagé, signalé), `infra/.env.example` ligne 4, commentaire de `infra/docker-compose.yml` ligne 2, en-tête de `fumee.sh` ligne 10. Tests de `pile-demarrer.test.ts` : 2.24.3, 2.24.0 et v1.29.2 refusés, avec la version et le plancher dans le message ; 2.24.4, v2.24.4, 2.40.3-desktop.1 et 5.6.0 admis. Pour la fumée, une règle de `tests/regles/fumee.ts` sur le même plancher. Couture d'AC10, `infra/tests/plancher-compose.test.ts`, voir la liste sous ce tableau | AC8, AC10    |
| F    | dev                         | Fumée officielle `pnpm -w fumee` sur le dernier commit de code, sortie versée dans `MEMORY/features/F-055.md` (AC7). Shellcheck sur `pile.sh` et `fumee.sh` si le dev l'active (D-033, AC9)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | AC7, AC9     |
| A    | agent-architecte-conception | Après D2, ou après D1 si D2 n'a pas lieu : `ARCHITECTURE.md` aligné (« `infra/` », F-031 : épreuve et version minimale ; « Menaces du produit » : la ligne du secret de la pile, et le risque restant de `PGPASSWORD`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | —            |

Tests de D1 :

- le mot de passe accepté donne code 0 et le même message qu'avant ; le mot de passe refusé donne le même message, sans la valeur, et un code non nul (AC3) ;
- un conteneur arrêté et un `psql` absent (la substitution sort en 1, avec un texte d'erreur) donnent code 2, et la valeur n'est sur aucune sortie (AC4) ;
- ni la valeur ni le nom `PGPASSWORD` ne sont dans l'environnement ni dans les arguments consignés du `docker` de substitution (AC1, AC2, AC5) ;
- cas fautif en donnée : l'ancienne fonction, collée en texte dans le test et lancée contre la même substitution, est détectée (AC5) ;
- une valeur `PGPASSWORD` héritée de l'appelant n'atteint pas `docker` (AC6) ;
- les tests existants qui cherchent les secrets dans les sorties et les arguments restent tels quels.

Couture d'AC10 (D2) :

- appelants attendus : `pile.sh`, `fumee.sh`, `README.md`, `infra/.env.example`, `infra/docker-compose.yml` et `ci.yml` ;
- chacun cite le même plancher, ou n'en cite aucun pour `ci.yml` ;
- tout autre fichier suivi qui cite « Compose » suivi d'un numéro est refusé, hors `docs/decisions/`, `ARCHITECTURE.md`, `MEMORY/`, `specs/` et `PROJECT_LOG.md` (historique) ;
- cas fautifs en donnée : un plancher différent dans un appelant, une mention dans un fichier non attendu.

Ordre des oracles : D1 change l'argument attendu de l'épreuve dans `pile-accorder.test.ts` (constante `EPREUVE`), et D2 change les versions admises dans `pile-demarrer.test.ts`. La spec le demande (AC1, AC2, AC8). Les messages et les codes ne changent pas (AC3).

## Règles de dépendances

Aucune : F-055 ne touche ni `apps/` ni `packages/`.

## Fichiers protégés et partagés

- **Protégés** : aucun.
- **Partagé** : `README.md` (D2), signalé au dev.
- **Fiche** : ADR-0017 écrit « La version minimale reste 2.24.0 ». Après D2, cette phrase est périmée par F-055-AC8. L'ADR est acceptée et n'est pas réécrite ; `ARCHITECTURE.md` porte l'état réel (bloc A).

## Points d'attention pour le producteur

- **Bash 3.2 de macOS.** Ni here-string (elle passe par un fichier temporaire sous bash 3.2, ADR-0029), ni `mapfile`, ni `${var,,}`. Le test `bash -n` et les constructions refusées de F-031-AC31 s'appliquent.
- **`pipefail`.** Le code de l'épreuve est celui du pipeline. Un SIGPIPE de `printf` n'est jamais pris pour une acceptation : seul le code 0 de `compose exec` l'est.
- **Rétention.** `retention.test.ts` lit tout `infra/` hors `fumee.sh`. Aucun texte nouveau ne cite `down -v`, `--volumes`, `docker volume rm` ni un `prune`.
- **Shellcheck** (AC9). Si l'outil est installé sur le poste, `shellcheck infra/pile.sh infra/fumee.sh` sans exemption écrite, même avant que le dev ne l'active.

## À confirmer par la veille (rafraîchissement forcé)

- Compose v2.24.4 : date de publication, depuis plus de 7 jours (condition d'AC8). Si la veille le confirme, `!reset` et `--progress quiet` en 2.24.4, que les notes de la version laissent probables (correction de la fusion de plusieurs fichiers).
- `docker compose exec -T` : entrée standard transmise (déjà constatée par `accorder`) ; ce que montre `docker inspect` de l'exec (aucune `Env` portée par le client).
- Corriger la ligne de bonnes pratiques de la section Compose du 2026-10-16 (« passer les secrets par `-e NOM` »), périmée par ADR-0029.
