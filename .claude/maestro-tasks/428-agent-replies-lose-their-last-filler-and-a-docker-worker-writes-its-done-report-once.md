# Agent replies lose their last filler and a Docker worker writes its done report once

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Changes to the reply formats in code and in the bundled and project agent files, to the Docker worker's landing and report instructions, tests, regenerated plugin libs, a plugin patch bump, and the developer docs on landing and replies.

**Replies.** (a) `more:` leaves the standard reply format everywhere it is listed. A sentence says to add it only when a fact that could change a decision is missing from the reply, in one form: `more: <receiver>/<file>`, under the task's channel scope, then its `.consumed/` folder once delivered. The orchestrator's rule that opens a handoff file on that line says the same. (b) The test and builder agent files carry one line with the reply limit and the field names, because a resumed agent gets no injected text. (c) Scribe does not list files it checked and left unchanged. This repository's own test and scribe agent files get only these short reply rules (approved by the user on 2026-12-28); the rest of those files stays different from the plugin's, as decided earlier.

**One done report for a Docker worker.** When a landing skill will commit the work, no report goes out on uncommitted work: the done report is written once, after the commit, and names it. That report and the later `Merge request:` report both stay. The mark-task-done task closes after the done report. If the commit is refused or cannot be made, the worker sends a blocked report saying so. The post-mortem still runs before the done report. Change only the Docker text: the report instructions are shared by host and Docker today, so they need a Docker variant. Host landings read as before. A Docker worker opening a pull request also reports once, after the commit.

**Fewer round trips for a Docker worker.** The container landing reference groups read-only git checks in one call, and says not to run again a check whose result is already in the conversation. Approval checks, requests, commits and merges stay separate calls, unchanged.

Out of scope: a separate container landing guide, the end-skills line, the approval guard, records and texts, what the commit, approval, test-run and merge commands print, the host landing, the manager's side, any added test run.

## Acceptance criteria

- [ ] No reply format lists `more:` as a standing field; each says when to add it and in the one form above, including the bundled reviewer and refactor agents and this project's cold reviewer; the orchestrator's rule matches
- [ ] The old seeded formats are kept as prior versions, so an unedited project copy still updates
- [ ] The test and builder agent files, bundled and this project's own, state the limit and the fields in at most 200 added characters each; scribe's says not to list unchanged files
- [ ] No text drops failed or skipped checks, doubts or the three cases that may pass 500 characters
- [ ] A Docker worker's instructions ask for one done report, after the commit, keep the merge request report, and say what to send when the commit is refused; the host's instructions read as before
- [ ] The landing skill's core stays within its pinned size, and no approval rule changes
- [ ] The done report says how to compare the next Docker task with 424 and 426: average reply size (799 and 661 characters) and main session growth from the scribe's reply to the end (424 about 20 points, 2 of them a merge conflict; 426 about 32, including a fix round)
- [ ] Libs are rebuilt, the plugin gets one patch bump, the docs are updated, and the parity test passes after the host refresh

## Touched surfaces

- apps/maestro/src/core/report-defaults.ts, apps/maestro/src/core/runtime-instructions.ts
- plugins/maestro/templates/maestro/SKILL.md, .claude/skills/maestro/SKILL.md (rendered)
- plugins/maestro/skills/land-the-task/references/containerized-worker.md
- plugins/maestro/agents/*.md, .claude/agents/{test,scribe,reviewer--cold-review}.md, .claude/reports/*.md
- plugins/maestro/scripts/lib/ (generated), .claude/scripts/ mirrors
- .claude/skills/workers-and-landing/, .claude/skills/maestro-architecture/
- plugins/maestro/.claude-plugin/plugin.json (version)
- apps/maestro/test/core/: report-seeds-reconcile-340, short-reply-425, writing-style-415, containerized-merge-wording-189, merge-turn-297, merge-turn-handover-410, landing-192*, landing-212, runtime-374-cli
- parallel OK with 427: plugin.json and generated libs overlap; whoever merges second bumps and rebuilds

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q097 (2026-12-28T23:54:56.291Z)

Question:

> # 428: host refresh:runtime needed before the commit stop
>
> blocked: landing step 5. Plugin changes are complete (0.16.178, libs rebuilt). The parity test fails only on 3 stale .claude/scripts/lib mirrors, and the container can't refresh them.
> need: run on the HOST, exactly:
> ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-428 refresh:runtime
> then reply that it ran (with its output).
> after: I re-run the parity test and the affected tests in the container, then request the commit approval.
> otherwise assumed: nothing; I wait.

Answer:

> The host refresh:runtime ran in this worktree. The 3 .claude/scripts/lib files (maestro-report-defaults, maestro-report-reconcile, maestro-stop-instructions) now match the plugin libs. The refresh also changed .claude/maestro.json: check that change is only what the refresh writes, and name it in the commit request. Go on as you planned: parity test, affected tests, then the commit approval request.
