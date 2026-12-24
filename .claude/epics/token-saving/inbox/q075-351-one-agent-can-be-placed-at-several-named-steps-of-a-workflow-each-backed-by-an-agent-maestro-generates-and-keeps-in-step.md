# Question q075: 351-one-agent-can-be-placed-at-several-named-steps-of-a-workflow-each-backed-by-an-agent-maestro-generates-and-keeps-in-step.md

- Task: 351-one-agent-can-be-placed-at-several-named-steps-of-a-workflow-each-backed-by-an-agent-maestro-generates-and-keeps-in-step.md
- Question file: .claude/maestro-tasks/notes/351-scribe-partial.question.md
- Written: 2026-12-24T17:22:01.465Z

# 351: does @scribe's PARTIAL loop back to @backend for comment-only fixes?

@reviewer gave SUCCESS: 345 tests passed, 5 skipped, typecheck green, parity green after the host refresh. @scribe updated five concept skills (agent-fork-sync, workflow-view, agents-view, maestro-config-model, plugin-libs-parity), then ended with `HANDOFF: PARTIAL: a code change or published plugin doc the scribe may not make`. That label routes to @backend.

The leftover is comments only. They still give the old example name `reviewer-cold`:
- apps/maestro/src/core/fork-template.ts:3
- apps/maestro/src/core/channel-write-guard.ts:26 and :71. This file is bundled into the plugin libs and is a guard file.
- plugins/maestro/scripts/maestro-workflow-drift.cjs:26 and :39. This is a published plugin script that has a `.claude/scripts` mirror.

If I follow the edge, the loop costs:
1. a @backend round;
2. another host `pnpm refresh:runtime` (the plugin script and the lib change their mirrors);
3. a @reviewer re-review, because code changes after the review;
4. @scribe again.

The plugin version is already bumped once in this task (0.16.154), so no new bump is needed.

**Need decided:** follow the PARTIAL edge now, or record the stale comments as a follow-up?

**What I would otherwise assume:** record them as a follow-up. I would list them in the done report and the post-mortem, mark @scribe done, and go on to `done` and the epic report. They are example names in comments and change no behaviour; the reviewer already called them non-blocking.
