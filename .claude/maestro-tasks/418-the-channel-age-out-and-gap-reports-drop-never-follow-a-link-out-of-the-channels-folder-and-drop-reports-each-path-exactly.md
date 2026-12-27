# The channel age-out and gap-reports --drop never follow a link out of the channels folder, and --drop reports each path exactly

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Follow-up of 416 (reports r366, guard-design unsandboxed-writes row 45, its 'Not covered' sentence). A code change with tests, regenerated plugin libs and mirrors, a plugin version bump and the guard-design and channel notes.

**Problem 1, deletes by path.** 416's finished-task cleanup lists and deletes through the no-follow helpers, with the channels root as root. Two older paths, both run on the host outside the sandbox or by a user, still act by path name:
- `sweep()`, called by the SessionEnd hooks: ages out files after 14 days, empties the ending session's own delivered and context folders, and prunes empty folders.
- `dropGapReports`, behind `maestro-task-status.cjs gap-reports --drop`: moves a named report to its scope's delivered folder through `acknowledgeGaps`.

A worker that swaps a lane, delivered, context or scope folder for a link between the listing and the action can make the host delete, or move, a regular file in a folder the worker chose. Make both act only through the same no-follow helpers as 416's cleanup, reusing them rather than writing a second copy. A link met on the way is refused and nothing behind it is touched. For `sweep()`, a refusal or an unreadable folder must never fail or delay the hook.

**Problem 2, wrong report.** The command compares dropped and wanted reports by file name only. File names such as `reviewer.2.md` repeat across scopes, so when one of two same-named paths is dropped and the other is not, the second is reported as dropped and the exit code is 0. Compare full resolved paths of the requested reports. The drop itself already selects by full path; only what it returns and the message are wrong.

**Does not change:** what is aged out and when, what is kept (undelivered gap reports included), the resumable-end rule, how agents exchange messages, the silence of the hooks, and 416's rule for finished tasks. No new instruction text in the orchestrator template, the manager skill and its references, or any agent file.

Load guard-design before editing: these are guarded files (p156: the builder of 416 skipped it, which cost two extra review rounds).

## Acceptance criteria

- [ ] Tests written first show both problems on today's code: a folder swapped for a link lets sweep() or --drop touch a file outside the channels folder, and two same-named reports in different scopes are misreported. They pass after the change.
- [ ] sweep() never deletes a file or folder outside the channels root when a scope, lane, delivered or context folder is a link, or is swapped for one between listing and delete; tests cover each. A test that can only run on Linux says so.
- [ ] gap-reports --drop never reads, moves or writes outside the channels root in the same cases, for the report and for the folder it is moved to.
- [ ] gap-reports --drop with two same-named paths, one valid and one not, names only the invalid one as left alone and exits 1; with both valid it drops both and exits 0.
- [ ] The existing sweep, finished-scope and gap-report tests pass unchanged except for what a criterion here changes, and the hooks still print nothing and never fail the session.
- [ ] The done report gives the sweep time before and after on about 100 channel folders.
- [ ] The no-follow helpers have one implementation, shared with 416's cleanup.
- [ ] guard-design row 45 no longer lists the two paths as not covered and names any remaining limit; the channel notes of maestro-architecture are current; libs and mirrors are regenerated, plugin.json gets a patch bump and the parity test passes.

## Touched surfaces

- apps/maestro/src/core/handoff-channels.ts (sweep, acknowledgeGaps)
- apps/maestro/src/core/finished-scopes.ts (dropGapReports) and apps/maestro/src/core/no-follow-fs.ts (shared helpers, owned by this task while it runs)
- plugins/maestro/scripts/maestro-task-status.cjs (gap-reports command)
- plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated)
- plugins/maestro/.claude-plugin/plugin.json (version)
- .claude/skills/guard-design/ (row 45) and .claude/skills/maestro-architecture/sub-concepts/channels.md
- apps/maestro/test/core/ (sweep, link and gap-report tests)
- 417 also bumps plugin.json and regenerates libs: parallel OK, whoever merges second takes the next patch

## Blocked by

None — can start immediately
