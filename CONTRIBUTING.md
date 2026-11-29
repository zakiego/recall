# Contributing

Thanks for looking. Recall is a personal project with one maintainer, so small, focused pull requests get reviewed fastest. For anything bigger than a bug fix, open an issue first so we can agree on the approach.

## Setup

See [Development](README.md#development) in the README. In short: Go (the version in `apps/server/go.mod`), Node 24, and pnpm 10.17.0 run through `npx -y pnpm@10.17.0` (a newer global pnpm breaks this repo's `node_modules`). Every Go command takes `-tags sqlite_fts5`.

## Before you open a PR

```bash
cd apps/server && test -z "$(gofmt -l .)"
cd apps/server && go vet -tags sqlite_fts5 ./...
cd apps/server && go test -tags sqlite_fts5 ./...
cd apps/app && npx tsc --noEmit && npx vitest run && npx vite build
node --test integrations/claude-code/test/*.test.mjs
bash scripts/check-style.sh
node scripts/release.ts check
```

CI runs the same checks. The server tests need the embedding model and ONNX Runtime (README, Development). Many tests compare against golden files in `apps/server/testdata`. If your change alters behavior on purpose, edit the golden by hand and say why in the PR.

## Conventions

- Commits, branches, pull requests and changelog entries follow [docs/style/git.md](docs/style/git.md). In short: [Conventional Commits](https://www.conventionalcommits.org), one logical change per commit, and a change someone running Recall would notice adds one line under `## Unreleased` in `apps/site/content/docs/changelog.mdx`.
- Text follows [docs/style/writing.md](docs/style/writing.md), code follows [docs/style/code.md](docs/style/code.md), and anything visible follows [docs/style/ui.md](docs/style/ui.md). `bash scripts/check-style.sh` checks the writing rules.
- Schema changes are new SQL files in `apps/server/internal/db/migrations`. Never edit a migration that has shipped. `AGENTS.md` has the full checklist.
- An MCP tool change also updates `apps/server/internal/mcp/playbook.md`.
- Don't put real names, phone numbers, emails or tokens in tests, fixtures or docs. Use placeholders that are plainly made up.

`AGENTS.md` has the full set of conventions.

## Security

Found a vulnerability? Don't open an issue or a pull request. Follow [SECURITY.md](SECURITY.md).

## Code of conduct

Taking part means following the [code of conduct](CODE_OF_CONDUCT.md).

## License

By contributing, you agree your work is released under the [MIT License](LICENSE).
