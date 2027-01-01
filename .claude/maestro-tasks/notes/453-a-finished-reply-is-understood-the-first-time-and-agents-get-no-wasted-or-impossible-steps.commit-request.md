# Commit request — 453

Branch task-453, on base d886e588. The work is uncommitted; this commit is the first on the branch.

## Proposed commit message
    feat(maestro): finished replies are read right the first time (task 453)

    Payload notes after a HANDOFF label are ignored, and a later clean reply clears that agent's unrouted issues.
    Work left to do is not 'blocked': the orchestrator resumes the same agent with it.
    Blocked, unrouted, ambiguous and ASK messages point to whom 'stop handoff-issues' names.
    A reopened build step may be skipped when the fix touched nothing it uses.
    Builder-listed broken tests may stand before the test step, never after it.
    The cold-review command needs no range, and the Refactor workflow gets a full route.
    Builders build the ticket as written; the reviewer defines blocker, doubt and pre-existing defect.
    Stale texts fixed, plugin libs rebuilt, plugin version bumped (patch).

## Files
All 47 modified files in `git status`, plus 3 new files:
- .claude/handoffs/frontend/reviewer--cold-review.md
- apps/maestro/test/core/handoff-payload-453.test.ts
- apps/maestro/test/core/handoff-wording-453.test.ts

No secret or credential files are included.

## Beyond the ticket (accepted by the manager; the user approves workflow and agent changes)
- `apps/maestro/src/core/plan.ts`, `advanceOffPlan`: an off-plan success goes to its edge's agent. This replaces "(no plan.ts)" (q010).
- `apps/maestro/src/core/step-names.ts`, `PATHS_ONLY_PAYLOAD`: gains a `broken_tests` path (m024).
- Refactor workflow in .claude/maestro.json (q010): success edges from each builder to the cold review; the two post-review re-review edges removed; the fix labels reworded.
- This change touches agents, skills, workflows and rules (.claude/agents, .claude/skills, .claude/maestro.json, plugins/maestro/agents), so it needs the user's answer.

## Known limits (out of scope)
- Repeated off-plan rounds reuse the same handoff file.
- The two-cold-round limit is not enforced in code.

## Verified
- Commit: d886e588 plus this work, `git write-tree` e3a6d66ecac01a736190a8ba2fb80c0ba589f5c8, after the host refresh:runtime.
- `just affected-tests`: 241 files, 5058 passed, 0 failed, 9 skipped.
- `just typecheck` and `just check`: pass (reviewer).
- `just lint`: the plugin-version check fails because main is now at 0.16.192 (task 454). The merge turn must set plugin.json to the next patch after the handed base (0.16.193), per .claude/rules/plugin-publishing.md.
- full verification left to the landing.

## Reviews
- Manager review m024: on-track.
- Cold review: SUCCESS, 2 rounds.
- @test: PASS, round 3.
- Final @reviewer: SUCCESS.
- @scribe: no edits needed.
