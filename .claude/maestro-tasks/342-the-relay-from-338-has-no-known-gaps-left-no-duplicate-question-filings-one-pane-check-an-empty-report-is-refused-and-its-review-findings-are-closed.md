# The relay from 338 has no known gaps left: no duplicate question filings, one pane check, an empty report is refused, and its review findings are closed

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Task 338 cut model turns from the worker-manager relay and landed with known gaps and code-review findings it did not fix. Close them, in code, tests, skill text and messages in source code (usage text included), with a plugin patch bump and regenerated libs and mirrors.

Known gaps from 338's done report (token-saving inbox r052):
1. The worker-question hook (#2): re-asking a question after the hook filed it and showed its refusal files a duplicate question.
2. The same hook: a filing that fails part-way through a multi-question call can lead to a double filing.
3. deliverToWorker and sendToWorker each carry their own copy of the pane checks; keep one.
4. Re-run 338's negative controls against the landed commit and record the result in the task's notes.
5. The plugin-libs-parity skill (apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md) export list was not updated for 338's new maestro-epic exports. The builder updates it.
6. `maestro-epic.cjs report` accepts an empty or whitespace-only body with no commit SHA (assumed, unverified: declaresDone("") is false so checkReportCommit skips it; see maestro-epic.cjs and landing-guards.ts). It happened twice in token-saving (r044, r051; post-mortem p020). Refuse such a report, with a test.

Code-review findings on 338 the user moved here (inbox r054):
- S3: O1's fresh `of` call adds a turn at every stop in an epic or container, and 338's totals miss it. Present O1's design to the user again with the real cost; the user re-decides it before anything is built.
- S4: approval-escalate types nothing into the worker's pane. Either correct 338's candidate and follow-up notes to say so, or build it; the user picks.
- S5: end-to-end tests: the CLI approve and review-verdict --note reaching the pane runner; a container's confirming review-verdict getting the note on both branches; a rejection's typed approve line at CLI level.
- M1: maestro-epic.cjs usage text lacks 338's new flags.
- M2: filed question files are left untracked in the worktree's notes/ folder.
- M3: the manager skill contradicts itself on verdict notes (a file versus typed text) and sets no length cap.
- M4: one line in the guard-design skill on worker text shown to the manager; the "(N lines: read the file)" hint is printed when the character cap is hit.

No security guard denial text is shortened or removed. A rejected approval never produces text that reads as an approval.

## Acceptance criteria

- [ ] Re-asking after a filed question's refusal, and a multi-question call that fails part-way, each file every question at most once, proven by tests.
- [ ] One shared pane check serves deliverToWorker and sendToWorker; their existing tests still pass.
- [ ] 338's negative controls are re-run against the landed commit and the result is written in the task's notes.
- [ ] The plugin-libs-parity skill lists maestro-epic's current exports.
- [ ] `maestro-epic.cjs report` refuses an empty or whitespace-only body, proven by a test.
- [ ] S3: O1's real cost is shown to the user and their decision is recorded before any O1 change is built.
- [ ] S4: either the notes say approval-escalate types nothing, or it types a line, as the user chose, with a test if built.
- [ ] S5's three end-to-end tests exist and pass.
- [ ] M1 to M4 are fixed: usage text names the new flags, no filed question file is left untracked, the manager skill gives one rule for verdict notes with a length cap, guard-design has the line and the hint matches the cap that was hit.
- [ ] No security guard denial text is shortened or removed, and a rejection never reads as an approval anywhere this task touches.
- [ ] plugins/maestro plugin.json is bumped one patch version, the generated libs and mirrors match their sources (parity test), and the full verification is green at the landing.

## Touched surfaces

- plugins/maestro/scripts/maestro-worker-question-gate.js
- apps/maestro/src/core/worker-question-filing.ts, worker-delivery.ts, landing-guards.ts, epics.ts, manager-approval.ts
- apps/maestro/src/core/plugin-entries/maestro-epic.ts and plugins/maestro/scripts/maestro-epic.cjs
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors (pnpm refresh:runtime)
- plugins/maestro/skills/maestro-manager/SKILL.md
- .claude/skills/guard-design/SKILL.md (host-run change at merge)
- apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md (host-run change at merge)
- .claude/maestro-tasks/notes/
- plugins/maestro/.claude-plugin/plugin.json (version)

## Blocked by

- `338-maestro-workflows-drop-or-script-steps-the-model-does-not-need-to-take.md`
