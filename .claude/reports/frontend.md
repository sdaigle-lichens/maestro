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

If a skill you loaded lacked something you had to work out from the code, write `.claude/channels/<scope>/scribe/frontend.1.md` (`<scope>` is the channel scope named in your injected context) with a fenced `json` block: `{ "skill_gaps": [{ "skill": "<skill-id>", "missing": "<what it did not tell you>" }] }`. Leave it unwritten when nothing was missing; never write a gap just to fill the file.

Your `verdict:` and `HANDOFF:` lines must agree: a real defect ends with the matching condition-edge label when the workflow has one. FAIL with `HANDOFF: success`, or no `HANDOFF:` line, is never read as success.
