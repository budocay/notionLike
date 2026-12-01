# STATE — notionLike — 2026-12-01

## Où on en est

Dépôt : `git@github.com:budocay/notionLike.git` (SSH cassé : HTTPS par `gh auth git-credential`). Clone neuf : `pnpm install --frozen-lockfile`. Prérequis : Node 26, pnpm 12.10.1, gitleaks, semgrep, trivy (`README.md`). Prompt de reprise sur une autre machine : `REPRISE.md`.

`main` (`b4a7f14`, PR #22 `zero-dette`) porte vingt-huit features DONE (liste dans `MEMORY/INDEX.md`) et les specs validées F-048 à F-057. Décision du dev : zéro dette ouverte, puis tag `v0.1.0` (RC2) quand tout est fusionné et les e2e manuels joués.

Toutes les branches en cours sont poussées sur GitHub au 2026-12-01 ; les worktrees `../notionLike-<F-id>` sont à recréer (`git worktree add ../notionLike-F-0xx F-0xx`, `pnpm install`, puis `pnpm -w pile preparer`, qui crée `infra/.env` et `apps/server/.env` s'ils manquent). État de chaque branche :

- F-040 (`73c2cad`) : tour 8 codé (AC12 souris puis tactile), traçabilité et `ARCHITECTURE.md` alignés. Reste : dossier + 4 gates (reviewer-frontend, agent-securite, agent-architecte, craft). Si le relecteur rejette encore : proposer au dev une DEROGATION. D-051 à clore.
- F-038 (`94cadb9`) : spec amendée validée, AC13/AC14 cités. Dernier dossier FAIL par délais sous charge (pas par le code) : relancer dossier + gates à charge basse.
- F-021 (`e4ff28d`) : corrections d'architecture du tour (dossier `vues-de-table/calendrier/`, `resterFocalisable` retiré). Reste : alignement `ARCHITECTURE.md` par l'architecte, dossier, gates.
- F-034 (`b6dec68`) : spec structurelle validée (ADR-0026). Bloquée par le commit dev de `.dependency-cruiser.cjs` (règle `document-coeur-pur` élargie à `table-tenue` et `suite-ordonnee`). Puis `dossier-revue.sh --conception`, gate architecte, blocs 2 à 8 par agent-frontend.
- F-049 (`485225f`) : code complet (serveur, contrats, sonde `packages/db`), `ARCHITECTURE.md` aligné. Reste : dossier + gates (reviewer-backend, reviewer-api, reviewer-bdd, agent-securite, agent-architecte, craft), fiche `MEMORY/features/F-049.md` avec la mesure d'AC11 (rapport 8,22 avant, 0,5 à 1,96 après). À juger en revue : test F-008-AC17 « requête en vol rejetée à la fermeture » supprimé car contraire à AC9.
- F-054 (`3ea482b`) : délais mesurés (pire ×3) web, document, serveur, db. Reste : diff `vitest.config.*` à commiter par le dev (`testTimeout`/`hookTimeout` 27 000), deux décisions du dev ci-dessous, dossier, gates (frontend, backend, bdd). Ajouter à D-049 : `compte-zone.test.tsx:119` (F-010-AC1, dépassement de 5 s sous charge le 2026-11-10).
- F-051 (`5005df6`), F-052 (`e4547fd`), F-055 (`310ea58`) : conception faite (ADR-0027, 0028, 0029 proposées, notes `docs/decisions/F-05x-conception.md`), veille commitée. Reste : `dossier-revue.sh --conception` + gate architecte, une feature à la fois ; puis blocs producteurs ; le dev commite les diffs de `ci.yml` (F-051, F-052).
- F-015, F-016, F-023, F-026 : conception faite, fichiers protégés à commiter par le dev. F-037, F-039, F-041 à F-045, F-047 : specs validées, revues de conception à faire.
- Pas commencées : F-048, F-050, F-053 (bloque la RC), F-056, F-057 (après F-038).

ADR à accepter par le dev : 0020 (F-023), 0025 (F-015), 0026 (F-034), 0027 à 0029 (F-051, F-052, F-055).

Lancer l'application : `pnpm -w pile preparer` (une fois), `pnpm -w pile demarrer`, puis `pnpm --filter @notionlike/web dev` sur `http://127.0.0.1:5173`. Jamais `docker compose down -v`.

## Prochaine action prévue

Recréer les worktrees de F-038, F-040, F-049, puis lancer à charge basse, l'un après l'autre, `dossier-revue.sh` et les gates de F-038, F-040, F-049 ; en parallèle, conception de F-051, F-052, F-055 et alignement `ARCHITECTURE.md` de F-021.

Décisions attendues du dev :

1. F-034 : commiter `.dependency-cruiser.cjs` (règle `document-coeur-pur`).
2. F-054 : F-017-AC25 (`table-contrat.test.ts:203`, `pnpm typecheck` imbriqué, 43 s sous charge) — retirer de `pnpm test` (recommandé, le job CI `typecheck` le couvre), découper, ou dérogation ; AC1 « 12 000 » contre AC3 « pire ×3 » (recommandé : AC3, amender AC1).
3. F-051 : empreinte `postgres:18.6` — garder `74935e72…` (celle de `infra/docker-compose.yml`, recommandé) ou passer à `e3d24f69…` (tag republié le 2026-11-06) dans les deux fichiers.
4. Retenu sauf avis contraire : F-051 service dans le job `controles` et étape `if: !cancelled()` ; F-052 dates du registre écrites par le dev seul, `e2e` requis après F-053 et dix passages verts ; F-055 plancher Compose 2.24.4 (publication confirmée ; `!reset` et `--progress quiet` non confirmés).
5. Au dev : alléger le crochet `Stop` ; shellcheck dans `.agents/outils.env` ; `LC_ALL=C sed` dans `controles.sh:32` ; règle `espaces-par-un-seul-module` ; e2e manuels avant le tag.

## Dettes ouvertes

Chacune a sa feature ; une dette sans feature est close au `PROJECT_LOG.md`.

- D-002 Tests d'intégration sur PGlite, pas PostgreSQL réel — F-051.
- D-003 Bout en bout, captures, `preuve:construction` hors CI — F-052.
- D-010 Lecture brute sans borne ; D-050 redistribution du rang non prouvée — F-048.
- D-011 Sonde hors délai qui garde sa connexion ; D-023 débit WebSocket, copie du document d'espace, plafond 500 — F-049 (code fait, en revue).
- D-016 Coutures de `creerApplication`, `lireConfiguration` ; D-024 F-013 AC41, AC10, AC45 — F-056.
- D-020, D-022, D-037, D-038 Écran étroit, `demonstration.spec.ts` rouge à 360 px — F-053, bloquante pour la RC.
- D-030 Compose sous 2.24.4 ; D-031 `PGPASSWORD` dans l'environnement du client `docker` — F-055.
- D-041 `creerLigne` quadratique — F-034.
- D-043 Non-bloquants de F-019 — F-050.
- D-046 Reprise du dev sur F-021 — close à la fusion de F-021.
- D-049 Tests lents et instables sous charge (crochet `Stop`) — F-054.
- D-051 Escalade reviewer-frontend de F-040 — close quand le gate passe.

## État des contrôles / gates

Verdicts dans `MEMORY/gates.log` de chaque branche. F-040 tour 7 : sécurité, architecture, craft PASS sur `1b3c6780bb58` ; reviewer-frontend CHANGES_REQUESTED (AC12), corrigé au tour 8, non relu. F-021 : reviewer-frontend APPROVED, sécurité et craft PASS, architecture FAIL (corrigé, non relu). F-038 : dossier FAIL (délais sous charge) sur `937810a6c750`. F-049, F-054, F-051, F-052, F-055 : aucun dossier encore. UNVERIFIED : aucun.

## Pièges actifs

- L'orchestrateur ne code pas : producteurs (frontend, backend, bdd, devops), agent-planif (specs, ROADMAP), architecte (conception ; `ARCHITECTURE.md` toujours aligné avant le dossier).
- Réservé au dev (`Agent: dev`) : validations de spec, lignes DEROGATION/REPRISE, `.agents/**`, `.github/**`, `.dependency-cruiser.*`, `eslint.config.*`, `vitest.config.*`, `pnpm-workspace.yaml`, `.trivyignore`, clés `scripts` des `package.json`. Ne jamais lire ni copier les `.env*`.
- Gates : 0 PASS, 2 FAIL, 3 ESCALADE (REPRISE du dev), 4 UNVERIFIED. Gates en parallèle ; dossiers l'un après l'autre et à charge basse (`sysctl -n vm.loadavg` sous 15) : le crochet `Stop` relance la suite complète à chaque fin de tour.
- zsh : `$b:r` est un modificateur, écrire `${b}` ; `$G` n'est pas découpé en mots.
- Check `commits` : trois `--trailer` (Agent, Feature, Co-Authored-By) dans le dernier paragraphe. Jamais de squash, jamais de push sur `main`.
- Fusion : `gh pr merge N --repo budocay/notionLike --merge` quand les 4 checks sont verts, puis `git merge --ff-only origin/main` dans le clone principal.
- Toute correction après revue change l'empreinte : dossier et gates à refaire.
- Deux agents dans le même arbre commitent par chemins explicites, jamais `git add -A`.
- Branches d'archive à ne pas fusionner : `planification-reunie`, `F-008`, `archive-arbre-2026-10-08`, `archive-F-008-dernier-tour`, `rc-1` (locale).
- Tests lents : délai explicite et commentaire identique, attente par `waitFor`, jamais par délai fixe.
