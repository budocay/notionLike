# ADR-0029 — Secret passé à un processus d'un conteneur : par l'entrée standard, jamais par l'environnement du client `docker`

Statut : proposé
Date : 2026-11-10

## Contexte et problème

`infra/pile.sh` éprouve le mot de passe de la base (F-031-AC20, `eprouver_le_mot_de_passe`). Aujourd'hui, il exporte `PGPASSWORD` puis lance `compose exec -T -e PGPASSWORD base psql -h base …` (`infra/pile.sh:536-540`). La règle d'en-tête de `pile.sh` et la conception de F-031 l'admettaient : « une variable d'environnement transmise par son nom ». Deux expositions en résultent, en plus de celle du conteneur (D-031, CWE-214) :

- la valeur est dans l'environnement du client `docker`, lisible par le même utilisateur et par root (`/proc/<pid>/environ`, `ps eww`) ;
- elle entre dans la configuration de l'exécution que le client envoie au démon (`Env` de l'exec), lisible par quiconque a accès à la socket Docker.

F-055 demande que ni l'environnement ni les arguments du client `docker` ou de `psql` ne portent la valeur (F-055-AC1, AC2). Les messages et les codes de sortie restent les mêmes (AC3).

L'épreuve doit toujours passer par la règle `scram-sha-256` : `psql -h base` depuis le conteneur, et non la socket ni `127.0.0.1`, qui sont en `trust` (F-031, H7).

## Options étudiées

1. **Entrée standard du conteneur.** `printf '%s\n' "$MOT_DE_PASSE" | compose exec -T base sh -c 'PGPASSWORD="$(cat)" exec psql -h base -U "$1" -d notionlike -w -At -c "select 1"' epreuve "$ROLE"`.
   - `printf` est une commande interne de bash : la valeur n'est l'argument d'aucun processus.
   - Dans le conteneur, `sh` la lit par `cat` et ne la met que dans l'environnement de `psql`, qui remplace `sh` (`exec`).
   - `compose exec -T` transmet bien l'entrée standard : `accorder` s'en sert déjà pour `\password`.
2. **`PGPASSFILE`.** Un fichier `.pgpass` temporaire, copié dans le conteneur (`docker compose cp`), puis `exec -e PGPASSFILE=…`. Le secret passe par le disque des deux côtés. Il faut nettoyer à chaque sortie, échecs compris, et faire attention aux droits. Plus de pièces mobiles pour le même résultat.
3. **`docker exec --env-file`.** `compose exec` ne l'offre pas. Avec `docker exec`, il faudrait un fichier sur le disque, et la valeur entrerait quand même dans l'`Env` de l'exec, côté démon.
4. **Statu quo**, documenté comme risque accepté. C'est contraire à la décision du dev (D-031 ouverte, F-055).

## Décision

Option 1. La règle des secrets de `pile.sh` devient :

> Un secret ne passe que par des commandes internes de bash (`printf`, `[ ]`, `case`, redirections) et par l'entrée standard d'un processus. Jamais en argument d'une commande, jamais dans l'environnement d'un processus lancé par le script, jamais sur les sorties.

Le seul processus qui reçoit `PGPASSWORD` dans son environnement est `psql` à l'intérieur du conteneur de la base. Celui-ci appartient à l'utilisateur du conteneur, et vit dans la machine virtuelle sous Docker Desktop. C'est ce que vise H1.

Détails tenus par l'implantation :

- `unset PGPASSWORD` en tête du script reste (F-055-AC6) : une valeur héritée n'atteint jamais `docker`.
- Le script dans le conteneur est une chaîne fixe entre apostrophes. Le rôle lui parvient en argument positionnel (`"$1"`), jamais par interpolation dans la chaîne.
- `pipefail` est actif. Le code de l'épreuve est celui de `compose exec`. Un `printf` interrompu (SIGPIPE, si le conteneur sort sans lire) donne un code non nul, et l'épreuve conclut alors « n'a pas pu se faire » (code 2), jamais « accepté ».
- La sortie d'erreur de `psql` va dans un fichier temporaire du script, et seul `grep -q` la lit. Elle ne peut pas contenir le mot de passe, qui n'y est jamais écrit. Aucun chemin ne la recopie sur les sorties (AC4).
- Une chaîne d'here-string (`<<<`) est écartée : le bash 3.2 de macOS la matérialise dans un fichier temporaire.

## Conséquences

- D-031 est parée. Il reste un risque accepté, déjà noté dans `ARCHITECTURE.md` : l'environnement de `psql` dans le conteneur et les fichiers `infra/.env` et `apps/server/.env`, lisibles par le dev.
- Le `docker` de substitution d'`infra/tests/aides-pile.ts` lit le mot de passe sur son entrée standard pour l'appel `exec … -h base`. Il consigne aussi son environnement entier, et les tests y cherchent le nom `PGPASSWORD` et la valeur (AC5). L'argument attendu de l'épreuve dans `pile-accorder.test.ts` change. C'est le comportement que la spec demande : les messages et les codes, eux, ne changent pas (AC3).
- La règle d'en-tête de `pile.sh` et la ligne de `MEMORY/VEILLE.md` qui recommandait `-e NOM` pour un secret (Compose, 2026-10-16) sont périmées. L'en-tête est réécrit dans le même bloc, et la veille corrige sa recommandation au rafraîchissement.
- Toute nouvelle commande de la pile qui doit passer un secret à un conteneur suit la même voie.
