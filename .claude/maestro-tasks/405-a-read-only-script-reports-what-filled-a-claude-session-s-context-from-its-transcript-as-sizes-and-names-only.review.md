# Manager review brief — 405 (round 1)

## Goal
A read-only developer script, `scripts/context-report.mjs`, run with `just context-report <transcript.jsonl>...`. It reports where a session's context went: the starting size, growth by group, an explicit unattributed amount, the peak and final size, the request count and any compactions, plus a comparison by group when given several paths. It prints sizes and names only.

## Deviations
- The test file is not written yet. @backend left it to the @test step that comes next on the Backend path, which has the list of cases to cover (the hand-off in channel test/backend.1.md). The test file is still part of this ticket.
- An `Agent`/`Task` result is credited to the agent's name. A background agent's completion notification is counted as a user/meta message instead, because its form in a transcript has not been seen yet.

## Decisions
- The Code Mode assumption was checked against this worker's own real transcripts, read only, with nothing copied into the repo. Inner calls appear as `<synthetic>` lines whose results never reach the model, so the outer `REPL`/`Poll` result is credited and inner calls are listed as names only. One exception: a skill an inner call loads does reach the context, and is credited to the skill by name.
- When several results land between two requests, growth is split by estimated size (characters ÷ 4), each capped at twice its estimate. The remainder goes to `unattributed`, so a small visible item is never charged with the whole increase. Split figures are marked as estimates.
- Subagent traffic lives in separate files (`<session>/subagents/agent-<id>.jsonl`). Any subagent lines inside a main file are reported apart.
- A command's label is its program name; for this project's scripts, the script name and the first word of its arguments when that word is lowercase.

## Touches
- scripts/context-report.mjs (new)
- justfile (recipe `context-report`)
- apps/maestro/test/core/ (new test file, from @test)
No plugin files, no version bump, no generated libs.

## Sibling impact
None. 403 and 404 share no files with this task, and the merge order is free.

## Questions
None blocking. Does the 2× cap on split estimates suit the user's "unattributed stays honest" intent? Any other choice is a one-line change.
