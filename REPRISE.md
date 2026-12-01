# Reprise de notionLike sur une autre machine

## Avant de lancer Claude Code

```bash
git clone https://github.com/budocay/notionLike.git ~/dev/notionLike
cd ~/dev/notionLike && pnpm install --frozen-lockfile
pnpm -w pile preparer   # crée infra/.env et apps/server/.env (mots de passe locaux tirés au hasard)
```

Outils : Node 26, pnpm 12.10.1, gitleaks, semgrep, trivy, Docker, `gh auth login`.

## Prompt à coller dans Claude Code (depuis `~/dev/notionLike`)

```text
Tu es l'orchestrateur de notionLike. Lis AGENTS.md, puis MEMORY/STATE.md : c'est l'état complet au 2026-12-01, avec la prochaine action, les décisions attendues de ma part et les pièges.

Objectif : finir le lot de zéro dette, fusionner toutes les branches en cours, puis taguer v0.1.0 (RC2) après mes e2e manuels. Va vite : parallélise les agents, une passe par correctif, dossiers de revue l'un après l'autre à charge basse.

Règles : tu délègues le code aux producteurs (agent-frontend, agent-backend, agent-bdd, agent-devops), les specs et la ROADMAP à agent-planif, la conception et ARCHITECTURE.md à agent-architecte-conception. Ne lis ni ne copie jamais les .env*. Ne commite jamais en mon nom ; tout fichier protégé ou ligne DEROGATION/REPRISE m'est donné en bloc de commandes. Jamais de push sur main, jamais de squash. Réponds en français, de façon concise.

Commence par : recréer les worktrees de F-038, F-040 et F-049 depuis leurs branches distantes (git worktree add ../notionLike-<F-id> <F-id>, pnpm install, puis `pnpm -w pile preparer` dans chaque worktree), et lance leurs dossiers de revue et leurs gates. Liste-moi ensuite les décisions de la section « Prochaine action prévue » de STATE.md qui m'attendent.
```
