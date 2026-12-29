# Use just commands (apps/maestro)

A hook denies the tools these `just` recipes wrap: use the recipe. Run `just` from `apps/maestro`; `just --list` shows the rest.

- `just build`, `just typecheck`, `just test`, `just format`
- `just lint`: Prettier check, not ESLint (ESLint is `pnpm --filter maestro lint`, or `just lint` at the root)
- `just build-plugin-libs`: after any edit under `src/core/plugin-entries`
- `just verify`: typecheck + lint + test
- Before the landing, from the repo root: `just affected-tests` (`438`) runs the tests this change affects; the full suite stays at the landing
- Others: `just install`, `just dev`, `just start`
- `build`, `lint`, `typecheck`, `test`, `format` print a summary on success, the last 80 lines and a log path on failure: read the log, don't rerun the raw tool (`FULL_OUTPUT=1` streams all).
- No recipe fits? Ask before running the raw tool.
