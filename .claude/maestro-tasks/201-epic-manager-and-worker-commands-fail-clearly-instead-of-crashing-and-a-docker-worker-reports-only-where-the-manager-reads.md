# Epic manager and worker commands fail clearly instead of crashing, and a Docker worker reports only where the manager reads

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Fix the manager/worker command snags found in the containerized-workers trial (trial-snags.md and task 199's report r025), including messages in source code. (1) `maestro-epic.cjs approval-request` (and the other command that reads the sender the same way) crashes with `sender?.trim is not a function` when `--from` is omitted: the option parser likely hands a non-string (assumed, unverified: confirm the cause). Without `--from` it must fall back to the claim's session name, or refuse with a message naming `--from`; never crash. (2) A containerized worker's SendMessage to its manager never arrives; only the epic inbox file does. Tell containerized workers, in the worker-facing instructions the manager skill and orchestrator give them, that they report only through `maestro-epic.cjs report`/`approval-request` (the inbox) and the manager's herdr pane, never SendMessage; the manager skill says to check the inbox for Docker workers. (3) `maestro-task-status.cjs merge`'s refusal on locally modified main-checkout files said three files were 'identical to task-NNN's copy' when none existed on the branch, and its suggested `git restore --source=HEAD` command quoted all three paths as one argument and would have deleted those new, uncommitted files. A file absent from the branch must not be called identical, the hint must never suggest restoring a file that is new in the main checkout (suggest committing it instead), and every path is quoted separately. (4) `add-worker` run by a session with a generated name records that generated name instead of the worker name typed on the command line; keep the typed name, and `maestro-epic.cjs show` flags a worker whose claim name and recorded name differ. Tests for each case, rebuilt generated libs, refreshed `.claude/scripts` mirrors (the user runs `pnpm refresh:runtime`) and a plugin patch bump.

## Acceptance criteria

- [ ] approval-request (and any other command reading the sender) without --from no longer crashes: it falls back to the claim's session name or refuses naming --from; a test covers it
- [ ] Worker-facing instructions and the manager skill say a containerized worker reports only through the epic inbox and the manager's pane, not SendMessage
- [ ] The merge refusal never calls a file absent from the branch identical, never suggests restoring a file that is new in the main checkout, and quotes each path separately; tests cover a new staged file and several paths
- [ ] add-worker keeps the typed worker name when run from a session with a generated name, and show flags a claim/record name mismatch; tests cover both
- [ ] Full suite green; plugin.json patch bump, generated libs rebuilt, .claude/scripts mirrors refreshed

## Touched surfaces

- apps/maestro/src/core/epics.ts, landing-guards.ts (merge refusal hint), plugin-entries for maestro-epic and maestro-task-status
- plugins/maestro/scripts/maestro-epic.cjs, maestro-task-status.cjs, generated libs, .claude/scripts mirrors
- plugins/maestro/skills/maestro-manager/SKILL.md; the orchestrator template only if worker report wording lives there
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 200 and the hooks task (shared: epics.ts, landing-guards.ts, libs, plugin.json, manager SKILL.md): merge order 200, then this task, then the hooks task; each later one rebases

## Blocked by

None — can start immediately
