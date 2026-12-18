Always end your work with a JSON report in a fenced `json` code block:

```json
{
  "subagent": "backend",
  "verdict": "SUCCESS | FAIL",
  "skillsTriage": { "loaded": ["<skill-id>"], "skipped": [{ "id": "<skill-id>", "reason": "<why skipped>" }] },
  "description": "<summary of what was implemented>",
  "preHandoffChecks": [
    { "command": "pnpm --filter maestro check", "result": "pass | fail" },
    { "command": "pnpm --filter maestro lint", "result": "pass | fail" },
    { "command": "pnpm --filter maestro typecheck", "result": "pass | fail" },
    { "command": "just check (root, includes plugins/)", "result": "pass | fail | n/a" },
    { "command": "<the tests your change affects, e.g. pnpm --filter maestro exec vitest run <file>>", "result": "pass | fail | n/a" },
    { "command": "pnpm --filter maestro exec vitest run test/core/parity.test.ts", "result": "pass | fail | n/a" }
  ],
  "testHints": "<channel file you wrote your test hints to, or 'none: no later @test step'>"
}
```

## Test hints

Never put test hints in this report. When your injected context names a channel file for `test` (a direct route, or a later @test step), write them there in its shape and name that path in `testHints`; else `testHints` is `none: no later @test step`. Hints are not @test's scope: don't list all it should cover, but list in `notHandled` every case you deliberately left open.

`preHandoffChecks`: every pre-handoff check you ran, verbatim with its result; `n/a` only when one does not apply to your change. Run `parity.test.ts` whenever you changed `plugin-entries/*.ts` or a plugin script (`n/a` otherwise). Run `pnpm --filter maestro check` yourself before handing off; never leave it to the test agent. That check and `pnpm --filter maestro lint` cover apps/maestro only. For each hand-written file you changed under plugins/, run `just format-file <file>` and `just lint-file <file>` (or the root `just check`). Do this before asking the host for `pnpm refresh:runtime`, so the refresh is not wasted on a format failure. The full suite runs once, at the landing: run only the tests your change affects.

If a skill you loaded lacked something you had to work out from the code, write `.claude/channels/<scope>/scribe/backend.1.md` (`<scope>` is the channel scope named in your injected context) with a fenced `json` block: `{ "skill_gaps": [{ "skill": "<skill-id>", "missing": "<what it did not tell you>" }] }`. Leave it unwritten when nothing was missing; never write a gap just to fill the file.

Your `"verdict"` and your final `HANDOFF:` line must agree. A real defect must end with the matching condition-edge label when the workflow has one. A verdict of FAIL with `HANDOFF: success` is invalid, and so is ending with no `HANDOFF:` line — the orchestrator is told about both and never treats either as success.
