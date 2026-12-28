# Use just commands

A hook denies the tools `just` wraps. Run `just` from the repo root; `just --list` has the rest.

- `just build`, `typecheck`, `test`, `verify`, `format`; `lint` is ESLint, then the secret scan and the plugin version check (they read the allowlist from HEAD: commit allowlist edits first); `check` is Prettier. They print a summary, or the last 80 lines and a log path on failure: read the log, don't rerun the raw tool (`FULL_OUTPUT=1` streams all).
- `just plugin-libs`: regenerate `plugins/maestro/scripts/lib/*.cjs`
- `just install-git-hooks`: once per clone, and after a merge that changes the scan: installs the secret-scan `pre-commit` hook
- One file: `just format-file <file>`, `just lint-file <file>`
- `just context-report <transcript.jsonl>...`: what filled a session's context
- Still run directly: `pnpm --filter <pkg> ...`, `pnpm exec <tool>` (e.g. one vitest file), `pnpm refresh:runtime`, `docker compose ... exec|logs|ps`.
- `apps/maestro/` has its own justfile and rule.
- No recipe fits? Ask before running the raw tool.
