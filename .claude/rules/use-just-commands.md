# Use just commands

A hook denies the tools these `just` recipes wrap: use the recipe. Run `just` from the repository root; `just --list` shows the rest.

- `just install`, `just build`, `just typecheck`, `just test`, `just verify`, `just format`
- `just lint`: ESLint, every package, then the secret scan and the plugin version check (these read the allowlist from HEAD, so commit allowlist edits first); `just check`: Prettier check
- `just plugin-libs`: regenerate `plugins/maestro/scripts/lib/*.cjs`
- `just install-git-hooks`: once per clone (and after a merge that changes the scan): installs the secret-scan `pre-commit` hook
- `just format-file <file>`, `just lint-file <file>`: one file (not `prettier --write`, `eslint`)
- Others: `just dev`, `just start`, `just design-studio`, `just design-studio-down`, `just verify-stats` (figures of the recorded full runs)
- `just context-report <transcript.jsonl>...`: what filled a session's context, from its transcript; read-only, sizes and names only, plus the plain file paths of listed read commands and node's bare script file name (the script's header has the method, the limits and where transcripts are)
- `build`, `lint`, `check`, `typecheck`, `test`, `verify`, `format` print a summary on success, the last 80 lines and a log path on failure: read the log, don't rerun the raw tool (`FULL_OUTPUT=1` streams all).
- Still run directly: `pnpm --filter <pkg> ...`, `pnpm exec <tool>` (e.g. one vitest file), `pnpm refresh:runtime`, `docker compose ... exec|logs|ps`.
- `apps/maestro/` has its own justfile and rule.
- No recipe fits? Ask before running the raw tool.
