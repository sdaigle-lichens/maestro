# just lint-file lints a file under apps or packages with that package's own ESLint config

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Follow-up from task 253's report. The root justfile's `lint-file <file>` recipe, which the project rules tell agents to use instead of running ESLint directly, runs ESLint from the repository root, whose config only covers the plugin's hand-written scripts and ignores `apps/**` and `packages/**` (verified). For a file under `apps/` or `packages/` it prints only an ignored-file warning and exits 0, which reads as a pass, so a lint error in app code goes unnoticed until `just lint`. Make the recipe lint such a file with the ESLint config of the package that contains it (the same config that package's own lint uses), keep today's behaviour for files the root config covers, and fail with a clear message, never a silent pass, when the file is ignored by the config that applies to it. This is a justfile change; update the project rule that lists the recipe only if its wording becomes wrong.

## Acceptance criteria

- [ ] `just lint-file` on a file under apps/maestro with a lint error reports that error and exits non-zero; on a clean file there it passes
- [ ] `just lint-file` on a file under packages/ uses that package's ESLint config
- [ ] `just lint-file` on a plugin hand-written script still lints it with the root config
- [ ] `just lint-file` on a file no config lints exits non-zero with a message saying it was not linted
- [ ] The full suite is green

## Touched surfaces

- justfile (root: lint-file recipe; parallel OK with task 299, which adds a different root recipe; merge order either, the later one rebases)
- .claude/rules/use-just-commands.md (only if its lint-file wording changes)

## Blocked by

None — can start immediately
