# Post-mortem notes are never lost to a doubled heading, and the past-fix search is shorter

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Small core and script changes, two published skill text edits, tests, rebuilt plugin libs and refreshed runtime copies, and a plugin version bump (patch).

(1) Doubled heading. The Step 5 instruction's example shows the bullets under a `## Post-Mortem` heading, and the `post-mortem --file` command adds that heading itself, so a task file can get it twice (tasks 426 and 460 have). The section reader then stops at the second heading and returns an empty section: the context given to /maestro-post-mortem misses the problems, and deleting the task logs an empty entry. Fix both sides. Writing: the command ignores a `## Post-Mortem` heading at the top of the file it receives, and the app's matching function does the same; the example no longer shows the heading. Reading: everything that reads the section (the /maestro-post-mortem context, the team meeting, the log written when a task is deleted) follows one rule: another `## Post-Mortem` heading never ends the section, only a different `## ` heading does, and repeated heading lines are left out of what is returned. Existing files then work with no hand edit. The rule is for Post-Mortem sections only: the shared section reader also serves `Blocked by` and `Touched surfaces`, which keep their behaviour. A save finds the section by its exact text in the file, so it must use the raw section; only the readers get the one with repeated headings removed.

(2) Past-fix search. In the fix-placement guide, the epic search drops file paths and cuts each line at 250 characters; the guide says in one sentence that any line may be cut, and that the full entry is found by searching `.claude/epics` and `.claude/managed-tasks` for a few words of its description. The command keeps its `grep -rsE` start, which an existing test relies on, and works on macOS and Linux. The first search is unchanged and keeps its file names. Measured in this repository: 18,116 bytes before, 11,816 after; no decision note is cut today.

(3) Team meeting. Its last step also runs /maestro-update after any change to `.claude/maestro.json`, as apply-kinds.md already says.

## Acceptance criteria

- [ ] Bullets saved with or without the heading give the same task file, with one heading, on a first save and on a later one
- [ ] A bullets file containing only the heading is refused with a message, and the task file is unchanged
- [ ] For a task file with repeated headings (one right after the other; old bullets between two headings; two headings, new bullets, a third heading, old bullets), the post-mortem context, the team meeting brief and the deleted-task log all contain every problem, and a later save keeps old and new problems together
- [ ] The script and the app write the same text, tested with a bullets file that carries the heading
- [ ] The shorter search still finds every item decided as fix or task, prints no file path, and ends cleanly in an empty project; the guide says how to open a full entry; the report gives the search's size before and after
- [ ] The team meeting's last step and apply-kinds.md agree on when to run /maestro-update
- [ ] The full verification passes at the landing

## Touched surfaces

- apps/maestro/src/core/tasks.ts, apps/maestro/src/core/runtime-instructions.ts
- plugins/maestro/scripts/lib/maestro-tasks.cjs (hand-written twin of tasks.ts, edit it directly: it is the one lib file that is not generated)
- plugins/maestro/scripts/maestro-task-status.cjs, maestro-post-mortem-context.js, maestro-team-meeting.cjs
- plugins/maestro/skills/maestro-post-mortem/references/fix-placement.md, plugins/maestro/skills/maestro-team-meeting/SKILL.md
- apps/maestro/test/core (tests), .claude/skills/task-queue (only if its post-mortem passage becomes wrong)
- generated: the other plugins/maestro/scripts/lib/*.cjs, .claude/scripts copies; plugins/maestro/.claude-plugin/plugin.json (version, patch)
- parallel OK with 437 and 462 (shared: version, generated files): whichever merges later rebases and sets the next version

## Blocked by

None — can start immediately
