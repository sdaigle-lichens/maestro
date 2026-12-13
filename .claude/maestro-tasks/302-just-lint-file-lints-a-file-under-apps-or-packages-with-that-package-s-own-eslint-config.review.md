# 302 — direction brief (round 1)

## Goal

`just lint-file <file>` lints a file under `apps/<pkg>/` or `packages/<pkg>/` with that package's own ESLint config. Files covered by the root config are linted as before. A file the applicable config ignores fails with a "NOT linted" message, never a silent exit 0.

## Deviations

None from the ticket. The `.claude/rules/use-just-commands.md` wording stays correct, so it is unchanged.

## Decisions

- The recipe stays `[no-cd]` and plain sh, with no shebang. A relative path resolves from the invocation directory and is then made absolute.
- A file under `apps/<pkg>` or `packages/<pkg>` is linted by running `pnpm exec eslint` from that package's folder, which gives it the same ESLint and config as the package's own `pnpm lint`. Any other file is linted from the repo root with the root config.
- ESLint's "File ignored" warning becomes exit 1 with `lint-file: NOT linted: <rel> is ignored by the ESLint config of <pkg | the repository root>`. A missing file, or one outside the repo, exits 2.
- A package with no config of its own (`packages/styles`, `packages/typescript-config`) falls through to the root config. Its files are ignored there, so they get the NOT-linted message.

## Touches

- `justfile` (root): the `lint-file` recipe and its doc comment.

## Sibling impact

- Task 299 adds a different root justfile recipe. Either can merge first; the later one rebases.
- `.claude/hooks/auto-lint-format.json` and `.mjs` call the recipe from the root and from inside a package directory. The hook passes an absolute path, so both calls keep working.

## Questions

None.

## Proposed commit (landing)

Branch `task-302`, on top of `669dec1c`. Files staged by path:

- `justfile`
- `.claude/hooks/auto-lint-format.json`
- `.claude/hooks/auto-lint-format.mjs`
- `.claude/rules/auto-lint-format.md`

Message:

```
fix: just lint-file lints apps and packages files with their own ESLint config (task 302)

lint-file now runs ESLint from the containing package's folder for files
under apps/<pkg> or packages/<pkg>, keeps the root config for the rest, and
exits non-zero with "lint-file: NOT linted: ..." when the applicable config
ignores the file (exit 2 for a missing or outside-repo file), never a silent
pass.

The auto-lint hook's globs are narrowed to what each ESLint config lints, and
a per-rule ignore lets it skip linting (but still format) files such as
apps/maestro/src/renderer/public/**, so the new exit no longer fires on hook
edits. The auto-lint-format rule notes that the hook globs mirror each
package's ESLint scope.
```

Scope widened beyond the ticket, with the user's approval: the `.claude/hooks/auto-lint-format.{json,mjs}` changes.

## Proposed merge (landing)

Merge `task-302` at `8513bc97` (rebased onto `main` `39ccc4d8`, 0 behind, merges clean) into `main` with `--no-ff`; then the worktree is removed and the branch deleted.

Verified: `pnpm verify` ran on `8513bc97` and exited 0, recorded with `tested`. Full verification green on it, so the merge skips its own run when the merged code is identical.

Merge plan (`merge-plan`, READY):
- The merge commits the bookkeeping itself: epic inbox r017 and r018, the epic's `post-mortem.json` and `state.json`, this review file, and `status.json`.
- STEP 1 is `maestro-task-status.cjs merge` for this task. It is SANDBOX-BLOCKED, so the user runs it with `!`.

Host-run files in the branch: `.claude/hooks/auto-lint-format.{json,mjs}` and `.claude/rules/auto-lint-format.md`.

## Earlier verification notes

Verified so far: @test checked all four acceptance criteria live, and ran the real hook on all 832 candidate files (0 NOT-linted exits; planted errors exit 2). @reviewer approved. Full verification is left to the landing; it runs after the rebase, before the merge.
