# Epic show and ready print one count line for merged tasks instead of a row for each

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A manager reads the text output of the epic commands `show` and `ready` on every open, and `ready` again after each finished task. In a long epic almost all of it is about merged tasks: on token-saving (62 tasks, 60 merged) `show` printed 13,292 bytes and `ready` 10,413. This is a code change with tests, a small skill text edit, a plugin version bump and a rebuild of the generated libs.

By default the text output replaces every settled task with one count line that names `--all`, the new flag that prints every row as today. A task is settled only when all of these hold: its status is done, its landing result is `merged`, it is not flagged unmerged, no live session is running it, and no active (unfinished) worker is recorded for it. Everything else keeps its full row, with its extra lines (runtime, resume, name mismatch, open pull request, refused landing). Done tasks with no landing record are not settled by this rule: count them on a separate line, so they are not mistaken for merged ones, unless an active worker, live session or unmerged flag means their row must stay. In `ready`, the landing results section follows the same rule: `pr-opened` and `refused` results always stay visible.

`show` also lists the name of every finished worker, which grows with the epic: print their count by default and the names with `--all`.

Only the text output changes. `--json` stays complete and unchanged, and so does what the commands decide (what is ready, slots, waits, cross-epic edges). The same rules apply to a lone-task scope (`task:<NNN>`), where the single task's row is always printed, since a count of one would hide the only thing there.

The maestro-manager skill says that these commands print each task's status and recorded result, and tells a reviewing manager to use `show` to find sibling tickets. Bring those passages up to date, including when to pass `--all`. That skill file is under a size cap (see the project rule on maestro-manager size caps): the edit must fit it, and the base commits must not move.

## Acceptance criteria

- [ ] `show` and `ready` print one count line for settled tasks, naming `--all`; with `--all` every row and every finished worker's name is printed as before the change
- [ ] Tests show that each of these keeps its row by default: a done task with an active worker (with its runtime line), a done task flagged unmerged, a `refused` landing, a `pr-opened` landing, a running task and a ready task
- [ ] Done tasks with no landing record are counted on their own line, never as merged
- [ ] `--json` output is unchanged for both commands, with and without `--all`
- [ ] A lone-task scope always prints its task's row
- [ ] The command's usage text documents `--all`, and the maestro-manager skill's passages about what `show` and `ready` print are correct; both size cap tests pass without moving a base commit
- [ ] The done report gives the byte size of `show` and `ready` before and after on an epic fixture with at least 50 merged tasks
- [ ] The plugin version has one patch bump and the generated libs and mirrors match their sources (the parity test passes after the refresh)

## Touched surfaces

- apps/maestro/src/core/epics.ts (formatEpic, formatReady)
- plugins/maestro/scripts/maestro-epic.cjs (the show and ready flags and usage text)
- plugins/maestro/skills/maestro-manager/SKILL.md (size-capped)
- apps/maestro/test/core/ (the epics tests)
- .claude/skills/task-queue/ (only if it describes this output)
- plugins/maestro/scripts/lib/ and the .claude/scripts mirrors (generated; the user runs the refresh)
- plugins/maestro/.claude-plugin/plugin.json (version; whoever merges second takes the next one)
- parallel OK with the two other context tasks of this batch: merge this one first

## Blocked by

- `401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md`
- `402-the-rebase-command-checks-uncommitted-changes-first-and-never-suggests-erasing-them.md`
- `406-a-docker-worker-keeps-maestro-s-hooks-and-guards-when-the-organization-sends-its-own-managed-settings.md`
