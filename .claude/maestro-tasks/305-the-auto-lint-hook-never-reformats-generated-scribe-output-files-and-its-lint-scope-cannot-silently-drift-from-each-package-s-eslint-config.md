# The auto-lint hook never reformats generated scribe-output files and its lint scope cannot silently drift from each package's ESLint config

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Two gaps in the Claude auto-lint-format hook, found by task 302 (report r018). Suggested workflow (user): Backend - Simple.

1. The hook's format rule runs Prettier on every *.json, including the generated scribe-output/*.json files that the code-graph extract/apply step writes. A bulk hook run reformatted 36 of them. Generated files must be left as their generator wrote them, like the other generated paths the repository already excludes from Prettier.

2. The hook's per-package lint rules (match globs and per-rule ignore lists) copy each package's eslint.config.js scope by hand. Since task 302, a file the hook sends to `just lint-file` that the package's ESLint config ignores fails with 'NOT linted', so a config change the hook does not mirror breaks every edit of such a file. Make that drift caught or impossible: either a check that fails, naming the hook config and the package config, when a file the hook would lint is ignored by its ESLint config (or a file ESLint lints is missed by the hook), or the hook takes its lint scope from ESLint itself. Which one is the run's design choice. The rule file that documents the hook (it currently says the globs mirror the configs and change in the same edit) is updated to match.

Code, a test or check, and config changes; the rule text changes with them. Nothing under plugins/ changes, so no plugin version bump.

## Acceptance criteria

- [ ] Saving a file under scribe-output/ through the hook leaves its contents unchanged
- [ ] Changing a package's ESLint scope without changing the hook makes a test or check fail with a message naming both files, or cannot cause a NOT-linted failure because the hook reads its scope from ESLint
- [ ] Every file the hook covers today still exits 0 through the hook on clean code, and a planted lint error still fails
- [ ] The auto-lint-format rule describes how the hook's lint scope stays in line with the ESLint configs
- [ ] Full verification green at the landing

## Touched surfaces

- .claude/hooks/auto-lint-format.json
- .claude/hooks/auto-lint-format.mjs (if the hook derives its scope)
- .prettierignore (likely, for scribe-output/)
- .claude/rules/auto-lint-format.md
- a new test or check (owner: this task)
- justfile (only if a recipe changes; shared with containerized-workers 299, different recipe, later merger rebases)

## Blocked by

- `302-just-lint-file-lints-a-file-under-apps-or-packages-with-that-package-s-own-eslint-config.md`
