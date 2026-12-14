# 303 — manager review (direction brief, round 1)

## Goal

`maestro-epic.cjs of <task>` tells an unreadable tracker apart from "no epic": missing or unparseable status.json → one stderr line naming the tracker path, empty stdout, exit 1. Listed task with no epic → nothing, exit 0; in an epic → slug, exit 0. The orchestrator's manager-review fallback treats a non-zero `of` as a fallback and names the unreadable tracker as the reason.

## Deviations

- None from the ticket's scope. The skill line in `.claude/skills/maestro-architecture/SKILL.md` is left to the @scribe step of this workflow.
- Extra case covered: status.json that is valid JSON but not an object (e.g. `[]`) is also reported as "could not be parsed" (exit 1).

## Decisions

- **Unlisted task = error** (exit 1, stderr names the task and the tracker, "does not list it"). Reason: with a readable tracker, an unlisted task means a wrong project folder, a typo or a stale tracker, exactly the silent "no epic" 225 measured; a worker's own task is always listed, so normal runs never hit it; and a non-zero `of` now lands on the same human-review fallback with the reason recorded. Pinned by a test.
- Other readers unchanged: a new strict pair `readTaskTrackerStrict` / `epicOfTaskStrict` is used only by `of`; `readTaskTracker` / `epicOfTask` keep treating an unreadable tracker as empty.
- Template: a non-zero `of` (after one retry) starts the fallback; its `## Fallback to human review` section quotes the stderr line and says the tracker could not be read, never "no epic". A *refused* call (never ran) still starts no fallback: retry once, then stop and tell the user.
- The Step 3 mark-task-done paragraph keeps "any error from `of` → stop and tell the user": marking done / reporting to the epic should not proceed on a guessed epic.

## Touches

- apps/maestro/src/core/tasks.ts (strict tracker read), apps/maestro/src/core/epics.ts (`epicOfTaskStrict`), apps/maestro/src/core/plugin-entries/maestro-epic.ts (export)
- plugins/maestro/scripts/maestro-epic.cjs (`case "of"`), regenerated plugins/maestro/scripts/lib/maestro-epic.cjs
- plugins/maestro/templates/maestro/SKILL.md (manager-review fallback paragraph)
- plugins/maestro/.claude-plugin/plugin.json 0.16.68 → 0.16.69
- apps/maestro/test/core/epic-of-tracker-303.test.ts (new), apps/maestro/test/core/orchestrator-template-commands.test.ts (rule updated)

## Sibling impact

- plugin.json version is shared across the epic's tasks: whoever merges second rebases and takes the next patch.
- tasks.ts is also edited by 213 (a different function).
- Mirrors and the rendered STEPS need the user's `pnpm refresh:runtime`; until then the parity test and the rendered-STEPS check fail, as expected.

## Proposed commit (commit stop)

Base commit c18f627b4cef5ee963ea9a106aad61ee52b649c1 on branch task-303, 20 files: the `of` code and tests, the plugin template, skills and script, regenerated libs and `.claude/scripts` mirrors, the rendered orchestrator, plugin.json 0.16.68 -> 0.16.69, `maestro.json` runtimeVersion, the scribe's maestro-architecture and task-queue skill edits and their scribe-output files.

Verified on the uncommitted work: affected tests green (epic-of-tracker-303, orchestrator-template-commands, epics-cli, run-script, late-verdict-note-196, land-the-task skill tests), parity green (44) after `pnpm refresh:runtime`, typecheck, lint-file and Prettier clean. Full verification left to the landing.

Message (no Co-Authored-By line, at the user's request):

```
fix(maestro-epic): `of` fails loudly when the task tracker cannot be read

A missing or unparseable status.json, or a task the tracker does not
list, now exits 1 with one stderr line naming the tracker path (and the
task) instead of answering "no epic". Other tracker readers stay
lenient. The manager-review fallback, the blocked bullet and the landing
skills treat a non-zero `of` as "could not tell", never "no epic".
Plugin 0.16.68 -> 0.16.69.

Task: 303
```

## Proposed merge (merge stop)

Committed as 23a04d73, rebased onto main f26646e0 as **9cbbe202850738d193f176c1d9dd08810eb566d2** (clean rebase). Full verification (`pnpm verify`) green on 9cbbe202, recorded with `tested`.

Merge plan (`merge-plan`: READY, BEHIND 1 main, merges=clean):

- STEP 1 merge (sandbox-blocked, run by the user): `CLAUDE_PROJECT_DIR=/home/superadmin/gits/maestro node /home/superadmin/gits/maestro-task-303/.claude/scripts/maestro-task-status.cjs merge 303-...md` (`--no-ff` into main, removes the worktree and branch, records the landing; verify skipped if the merged code is identical to 9cbbe202).
- Bookkeeping the merge commits by itself: epic inbox r011 and r012, `post-mortem.json`, `state.json`, this review file.

## Questions

- Do you agree that an unlisted task is an error rather than "no epic"?
