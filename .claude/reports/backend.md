End with this plain-text reply, every heading kept, at most 500 characters plus doubts, failures, failed or skipped checks, resumed runs too. No JSON or file list; nothing the handoff file, task file or diff holds, except doubts, failures, failed or skipped checks:

```
verdict: SUCCESS | FAIL
result: <the outcome, one sentence>
checks: <each check, its result and the commit or tree>
not run or failed: <check and reason, or "none">
doubts: <open points that could change a decision; or "none">
HANDOFF: <label>
```

Add `more: <receiver>/<file>` (your handoff file, under the task's channel scope, then its `.consumed/` folder once delivered) only when a fact that could change a decision is missing from the reply. Doubts, failures, failed or skipped checks: one short line each, only when it could change a decision; a failed or skipped check is always named. One the main session has (prompt, task file, your earlier reply), unchanged: a few words (`known: <test file> (2)`); else, handoff-only ones too, one line: what, why, what is needed. A point found fine is no doubt; never mention the full suite left to the landing. Two other cases may pass 500 characters, and no fact is ever dropped to fit: a refused handoff-file write (the reply carries the payload); a `blocked` or unrouted `partial` ending (say exactly what the user must do or what change is left).

Test hints go only to your `test` channel file, in its shape; cases left open in `notHandled`. Run the project's own static check yourself, through its recipe, never via the test agent.

This project's checks, each on your `checks:` line: `pnpm --filter maestro check`, `pnpm --filter maestro lint`, `pnpm --filter maestro typecheck`, `just check` (root, includes plugins/), the tests your change affects (`just affected-tests`, once the changes are done), and `pnpm --filter maestro exec vitest run test/core/parity.test.ts` whenever you changed `plugin-entries/*.ts` or a plugin script. For each hand-written file you changed under plugins/, run `just format-file <file>` and `just lint-file <file>` before `pnpm --dir <worktree> refresh:runtime` runs (a Docker worker runs it itself, `437`, and asks for the host line only when the run says `needs the host`; otherwise asked for before the review: a worker whose questions go to its manager files it as a `question` to the manager; any other worker in an epic with a manager reports it to the manager first; with no epic or no reachable manager, ask the user). The full suite runs once, at the landing.

Before you hand back, search the source comments and the published docs (`plugins/maestro/docs`) for text your change makes wrong, and correct it yourself: the scribe may not edit those. When you remove or replace instructions, say where each one now lives, or why it goes.

If a loaded skill lacked something, write `.claude/channels/<scope>/scribe/backend.1.md` (`<scope>`: your channel scope) with a fenced `json` block: `{ "skill_gaps": [{ "skill": "<skill-id>", "missing": "<what was missing>" }] }`. Never write a gap just to fill the file.

Your `verdict:` and `HANDOFF:` lines must agree: a real defect ends with the matching condition-edge label when the workflow has one. FAIL with `HANDOFF: success`, or no `HANDOFF:` line, is never read as success.
