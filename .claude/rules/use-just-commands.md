# Use just commands

A hook denies the tools `just` wraps. Run `just` from the repo root; `just --list` has the rest.

- `just build`, `typecheck`, `test`, `verify`, `format`; `lint` is ESLint, then the secret scan and the plugin version check (they read the allowlist from HEAD: commit allowlist edits first); `check` is Prettier. They print a summary, or the last 80 lines and a log path on failure: read the log, don't rerun the raw tool (`FULL_OUTPUT=1` streams all).
- `just affected-tests`: before the landing, the tests the change affects (imports, changed message or command text, a fixed guard list), run once: counts, failures, a log path; exit 2 `INCOMPLETE` when it can't work out the selection. `--list` selects only. Reply with the count and result, never the list; the exact command goes in `commands_run`. When the code changed after the test agent's run, or that run failed or was `INCOMPLETE`, the main session runs it once on the final code before the review and gives the reviewer the command, the result and the tree (its commit, plus the `git write-tree` id of a copied index after `git add -A`, untracked files included). A complete, passing run on the tree under review counts, whoever ran it, and is not repeated; a failed, `INCOMPLETE` or older one never counts. The full run at the landing is unchanged.
- `just plugin-libs`: regenerate `plugins/maestro/scripts/lib/*.cjs`
- `just install-git-hooks`: once per clone, and after a plugin update that changes the scan: installs or refreshes the secret-scan `pre-commit` hook from the installed (protected) plugin copy; with `secret_scan` on in `.claude/maestro.json`, `/maestro-update` does the same
- One file: `just format-file <file>`, `just lint-file <file>`
- `just context-report <transcript.jsonl>...`: what filled a session's context
- Still run directly: `pnpm --filter <pkg> ...`, `pnpm exec <tool>` (e.g. one vitest file), `pnpm refresh:runtime`, `docker compose ... exec|logs|ps`.
- `apps/maestro/` has its own justfile and rule.
- No recipe fits? Ask before running the raw tool.
