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
