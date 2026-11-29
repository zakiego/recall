---
name: recall-pr
description: Open a pull request in zakiego/recall the repo's way. Branches from origin/main, runs the checks for the packages touched, makes sure the changelog has the change, and opens a draft PR against main with a TL;DR-first body. Use when asked to "open a PR", "create a PR", "ship this", or "/pd" in the recall repo. Overrides the generic github-create-pr skill here.
---

# Recall PR

## Before pushing

1. The branch is based on `origin/main`, and the PR targets `main`.
2. Commits are Conventional Commits, one logical change each, tests passing at every commit (`docs/style/git.md`). Scopes in use: `server`, `app`, `site`, `edge`, `hooks`. Breaking changes get `!`.
3. Run the checks for every package the diff touches (find them with `git diff --name-only origin/main...`):
   ```bash
   cd apps/server && test -z "$(gofmt -l .)"                 # format
   cd apps/server && go vet -tags sqlite_fts5 ./...           # vet
   cd apps/server && go test -tags sqlite_fts5 ./...          # server tests (need the model and ONNX Runtime)
   cd apps/app && npx tsc --noEmit                           # dashboard typecheck
   cd apps/app && npx vitest run                             # dashboard tests
   cd apps/app && npx vite build                             # dashboard build
   node --test integrations/claude-code/test/*.test.mjs      # hooks tests, from the root
   bash scripts/check-style.sh
   ```
4. Changelog: if the change is user-visible, `## Unreleased` in `apps/site/content/docs/changelog.mdx` has its line (`recall-changelog`), one short sentence. `node scripts/release.ts check` passes. Don't bump the version in the PR: that happens in the release PR (`recall-release`).
5. Schema changed? Follow the Migrations section of `AGENTS.md`.
6. An MCP tool changed? `apps/server/internal/mcp/playbook.md` is updated.
- Visible change? You have before and after screenshots.
- No em dashes in code, comments, docs or the PR. English everywhere.

## Open it

- Draft, assigned to `zakiego`, labels picked from `gh label list`.
- Body through `--body-file`, never inline. No session links.
- Title is the main commit's subject, Conventional Commits style.

```bash
gh pr create --draft --base main --assignee zakiego --label <label> --title "<type(scope): subject>" --body-file /tmp/recall-pr.md
```

Body shape (one line per paragraph, GitHub reflows them):

```md
TL;DR: <one or two sentences on what changes for someone running Recall>

## What changed
- <one line per logical change>

## How I checked
- <commands run and their result>
- <screenshots for visible changes>

## Changelog
<the Unreleased lines this PR adds, or "None: internal only">
```

Right after `gh pr create`, end the changelog line with the new PR's link (`([#N](https://github.com/zakiego/recall/pull/N))`), commit it as `docs(changelog): link the PR` and push.

When the user asked for the PR, push and create it without showing a draft first, then send the link. Otherwise show the title and body and wait.
