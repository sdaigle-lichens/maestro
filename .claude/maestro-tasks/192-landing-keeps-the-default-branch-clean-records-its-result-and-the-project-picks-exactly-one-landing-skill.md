# Landing keeps the default branch clean, records its result, and the project picks exactly one landing skill

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today a task's merge (the guarded merge command that `land-the-task` step 9 runs) refuses whenever the main checkout has tracked changes outside Maestro's `.claude/maestro-tasks/` and `.claude/epics/` folders. In the containerized-workers epic this blocked four merges in one session, every time on files the user never edited: the code-graph plugin's auto-update output (`scribe-output/*`, `scribe.config.json`, applied concept-skill files) written after a stop or a merge, sometimes still being written under its lock file `scribe-output/.refresh-skills.lock`. A rebase conflict on a generated file (for example `scribe-output/maestro-architecture.ast.json`) also stops for the user even though the fix is always to regenerate it. The user wants landing to need them only for real code conflicts and their approval.

Build, configured per project in `.claude/maestro.json` (never hard-coding code-graph's layout in Maestro):

1. **Auto-commit paths.** A list of path globs the merge may commit itself. When the main checkout's only tracked changes match them (plus Maestro's own folders), the merge commits them first as one separate `chore` commit naming what it is, then merges. Any other change still refuses as today, listing the paths. This repo's own `.claude/maestro.json` gets the code-graph paths.
2. **Wait for a lock.** Optional lock-file paths: while one exists the merge waits (bounded, printing what it waits for), then proceeds or refuses with the reason. This repo sets the code-graph lock.
3. **Regenerate on conflict.** A mapping from generated path globs to the command that rebuilds them. During `land-the-task`'s rebase, a conflict only on such paths is resolved by running the command and continuing; a conflict on any other path still stops for the user. Assumed, unverified: which command rebuilds code-graph's output (task 189's worker used code-graph's extract then apply); check it and set it for this repo.
4. **Landing result.** One record per task in the task tracker (`.claude/maestro-tasks/status.json`), written only by the task-status command: `merged <sha>`, `pr-opened <url>` or `refused <reason>`, with a time. The merge writes `merged` or `refused`; `pr-opened` is written by a later pull-request landing skill through the same command. `ready` and `show` print it; a blocker whose result is `pr-opened` counts as not merged (`waiting on merge: PR <url> open`). `mark-merged` sets `merged` and, for a `pr-opened` task, refuses until the PR's head commit is reachable from the local default branch (the user has pulled), so a dependent never branches from a base without it.
5. **Exactly one landing skill.** A new single-value setting names the project's landing skill (default `maestro:land-the-task`, or none). The orchestrator runs it after the other end skills. On the desktop app's `/maestro` page it is a dropdown (one choice, including none), separate from the end-skills list, so two landing skills can never be selected at once; the dropdown's choices come from the same installed-skill catalog the end-skills list already uses (assumed, unverified: check where that list gets its skills). Existing projects that list `maestro:land-the-task` in `end_skills.maestro` (this repo does) are migrated to the new setting by install/update and by the app on save, without running it twice.

Also update `land-the-task` (steps 3 and 9) and the orchestrator template's end-skills step to match, the manager skill where it describes merges, and `maestro-update` if it migrates config. Includes core logic in the task-status and landing code, the config schema and types, the app's `/maestro` page and its IPC contract, generated libs and the `.claude/scripts` mirrors (the user runs `pnpm refresh:runtime`), tests including messages in source code, and a plugin patch bump. A containerized worker still never merges itself (task 189): the host merge gets the same behaviour.

## Acceptance criteria

- [ ] With only auto-commit-path changes on the default branch, the merge commits them as one separate chore commit and merges; any other tracked change still refuses and lists the paths; tests cover both
- [ ] While a configured lock file exists the merge waits, bounded, saying what it waits for; a test covers proceed-after-release and timeout
- [ ] A rebase conflict only on configured generated paths is resolved by running the configured command; a conflict on any other path stops for the user; tests cover both
- [ ] The tracker records merged/pr-opened/refused per task through the task-status command only; ready and show print it; a pr-opened blocker keeps its dependents waiting; mark-merged refuses for a pr-opened task until the PR head is on the local default branch
- [ ] The project has one landing-skill setting; the /maestro page shows it as a single-choice dropdown (including none) whose choices come from the existing skill catalog; selecting two landing skills is impossible
- [ ] Existing end_skills.maestro entries of maestro:land-the-task are migrated to the new setting and the skill runs once, not twice
- [ ] This repo's .claude/maestro.json sets the code-graph auto-commit paths, lock and regenerate command
- [ ] land-the-task, the orchestrator template and the manager skill describe the new behaviour
- [ ] Generated libs rebuilt, .claude/scripts mirrors refreshed, plugin.json patch-bumped, full suite green

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs and its source, apps/maestro/src/core/landing-guards.ts, tasks/claims code (merge, mark-merged, landing record)
- apps/maestro/src/core/config.ts, types.ts, epics.ts (ready/show output)
- apps/maestro/src/renderer/src/routes/maestro.tsx and the IPC contract (landing-skill dropdown)
- plugins/maestro/skills/land-the-task/SKILL.md, plugins/maestro/templates/maestro/SKILL.md, plugins/maestro/skills/maestro-manager/SKILL.md, maestro-update/install config migration
- .claude/maestro.json (this repo's landing settings), generated libs, .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version, shared): cross-epic merge order 185, 190, then this task, then containerized-workers 188 and 191, each later one rebases

## Manager direction

- **Squash and rebase merges (option A).** The epic decision is that the manager runs `mark-merged` after the user has pulled a PR's merge, and that has to work for every forge merge method. So the refusal stays: a `pr-opened` task is never marked merged unless the code is on the local default branch. But `mark-merged` also accepts the commit the PR actually landed as (the worker proposed `--merged-as <sha>`), and checks that commit is reachable from the local default branch. A squash- or rebase-merged PR must not be left unmarkable. 193 relies on this interface. Note it in `land-the-task` and the manager skill where `mark-merged` is described.
- **Paths that can never be committed clean (note n003 from containerized-workers).** `scribe-output/.update-skills.head` is rewritten with the new HEAD after every commit on main, including the commit that records it. Committing it as a chore commit therefore never leaves main clean, and it blocked 185's merge. So the project's clean-main config must also be able to say "don't commit this path, and don't let it block landing", alongside "auto-commit it". Which mechanism does that (set it aside and restore it, or skip it in the clean check) is the implementation's call. This repo's `.claude/maestro.json` must cover this file that way. Note it in `land-the-task` where the clean-main config is described.
- **`switch-back` never silently loses a local file.** Suppose the default branch tracks a path that is an ignored local file on the current branch. Then `switch-back` must stop and name the file rather than overwrite it, the way git refuses an unsafe switch. That fix stays in 192 and is not deferred to a follow-up. Don't drop the test that covers it. A refusal is enough: no saved copy or restore is required. Landing that never loses a user's file is the ticket's goal.
- **Who resolves a `switch-back` refusal (approved by the user, confirmed in the manager session).** When `switch-back` stops on a local file, the worker sends the manager the file name, and the manager decides how to move or rename it. It never deletes or overwrites the file, and always moves it to a free name. The manager escalates to the user only when unsure. The worker then makes the move, runs `switch-back` again and reports what moved where. If no manager is live, the worker asks the user. This is text in `land-the-task` and `maestro-manager` only, with no new script code.
- **Merge order.** Hold the merge until containerized-workers 185 and 190 have merged. Then rebase onto `main` and re-bump `plugin.json`. The manager tells you when they have merged.

## Blocked by

None — can start immediately

## Post-Mortem

- **Problem:** landing code that moves user files took several review and test rounds, each finding another way to lose a file or misreport it (merge abort after a failed regeneration, untracked-file overwrite, stopped rebase plus abort, `switch-back` over an ignored file, three wrong messages).
  **Fix:** none
- **Problem:** the router chained `handoff-issues` with `plan-step` and dispatched the reviewer before reading `NO ROUTE`.
  **Fix:** none
- **Problem:** tester rounds ended with empty, malformed or off-label `HANDOFF:` lines, partly because of the dispatch brief's wording, so routing needed the user.
  **Fix:** none
- **Problem:** `just` runs in the shell's start directory, so a tester ran the suite and lint against the main checkout instead of the worktree.
  **Fix:** none
- **Problem:** subagent channel writes in the worktree run were missing or denied by auto mode; the router wrote them, after asking the user when a denial was reported.
  **Fix:** none
- **Problem:** the tester's payload skipped the project's `test_origin` and `acceptance_coverage` fields, which cost one more test and review round.
  **Fix:** none
- **Problem:** several 5000 ms tests time out under machine load, so many full runs were red and needed re-runs.
  **Fix:** none
- **Problem:** the router misread the user's wish to make the manager first line on a `switch-back` stop and told the manager it took all remaining decisions; the user had to correct it.
  **Fix:** none
- **Problem:** a reviewer created scratch repos and a script beyond its channel-only write allowance.
  **Fix:** none
