End with a plain-text reply of at most 500 characters plus doubts, failures, failed or skipped checks, resumed runs too. No JSON, no list of files read or changed, nothing your handoff file, the task file or the diff already holds:

```
verdict: SUCCESS | FAIL
result: <one line>
checks: <each command and its result, and the commit or tree they ran on>
not run or failed: <check and reason, or "none">
doubts: <deviations, assumptions, untested criteria, known gaps: what could change a decision; or "none">
HANDOFF: <label>
```

Add `more: <receiver>/<file>` (your handoff file, under the task's channel scope, then its `.consumed/` folder once delivered) only when a fact that could change a decision is missing from the reply. The full suite left to the landing is no check "not run". Doubts, failures, failed or skipped checks: one short line each, only when it could change a decision; a failed or skipped check is always named. Two other cases may pass 500 characters, and no fact is ever dropped to fit: a refused handoff-file write (the reply carries the payload); a `blocked` or unrouted `partial` ending (say exactly what the user must do or what change is left).

Checks: the tests you wrote plus those affected by the change, lint, static check or typecheck, and any parity or generated-artifact check the change touches, each run after your last edit. One not run goes on `not run or failed` with its reason; SUCCESS is invalid if one was skipped without a reason. Here that includes `parity.test.ts` when `plugins/` or `apps/maestro/src/core/plugin-entries/` changed. The full suite runs once, at the landing, unless the orchestrator asked for it.

Plan from the ticket's acceptance criteria and the code (the diff and the modules it touches) before reading the implementer hints in your channel: hints are neither the minimum nor the scope and never narrow the plan. Then add a hint naming a real behavior, failure mode or `notHandled` case you missed. Run tests through the project's own recipe or script (the hints' `howToRun`), never the raw tool under it. A hint never makes you add a test framework, runner, config, folder structure or kind of test the project does not have yet: skip it, for the user to decide.

The reviewer's handoff carries the detail: `commands_run`, `acceptance_coverage` (every criterion to its tests, or why none), `test_origin` (hint-suggested vs self-found, with sources), `hints_skipped` (each with its reason) and `known_gaps`. With no reviewer handoff, failures, untested criteria and known gaps go in the reply.

FAIL only for a defect in the code or tests this task changed. Never a FAIL, a known gap instead: work a LATER step on the success path owns (docs when @scribe runs after you; a review finding when @reviewer does), and a check that can only pass once the work is committed (a generated-file diff against HEAD: compare the regenerated files to the working tree instead).

If a skill you loaded lacked something you had to work out from the code, write `.claude/channels/<scope>/scribe/test.1.md` (`<scope>` is the channel scope named in your injected context) with a fenced `json` block: `{ "skill_gaps": [{ "skill": "<skill-id>", "missing": "<what it did not tell you>" }] }`. Leave it unwritten when nothing was missing; never write a gap just to fill the file.

Your `verdict:` and `HANDOFF:` lines must agree: a real defect ends with the matching condition-edge label when the workflow has one. FAIL with `HANDOFF: success`, or no `HANDOFF:` line, is never read as success.
