# Agent replies carry only relevant facts and don't repeat what the main session already knows

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Tighten the rule for a subagent's final reply to the main session, so each reply carries only facts that are new and useful to its reader, and communication between agents stays solid: nothing that could change a decision is lost, and each agent starts with the problems already known.

Why: on task 432, the first run under 430's rule, 11 replies averaged 1,292 characters. The larger part, about 780, is the text outside `not run or failed` and `doubts`, which has a limit of 500 that 9 of the 11 replies missed. The other 510 are doubts, failures and skipped checks. No decision-changing doubt was missing. If every reply had kept the first part to 500, the average would have been about 1,010 with no doubt shortened, so point 1 below matters most.

What filled the first part on 432 (quotes from the replies; the records are gone):

- how the change is built: "Both installers and uninstallers, the Step 0 check and the verify script read the new `secret_scan` setting through the same code in `secret-scan-hook.ts`."
- a tour of the reviewed code: "The scan is copied only from the protected plugin copy (`protectedPluginCopy`, through `copy.script`). A Maestro copy with no version, and the old pre-commit from the 424 installer, are replaced."
- a `Files:` list with absolute paths, though the rule bans it
- what each test covers, one paragraph per screen, in a reply that used none of the headings (1,257 characters)

What filled the second part without need: the same two known failures explained again by most agents ("parity.test.ts: 2 failures, both stale `.claude/scripts` mirrors. This was known and accepted; it clears once the host runs `pnpm refresh:runtime`."), points checked and found fine ("Criterion 5 is met: ..."), and the full suite left to the landing.

The new rule for the reply:

1. `result:` is one sentence on the outcome: not how the change is built, no files, no tour of the code, no list of what the tests cover. `checks:` gives each check, its result and the commit or tree it ran on, nothing else. The reply always uses the format's headings.
2. A failure, skipped check or doubt the main session already has (it is in the prompt it sent, in the task file, or in this agent's own earlier reply) is only named in a few words, for example `known: parity.test.ts (2)`, unless something about it changed. A new or changed one takes one short line that stands on its own: what, why, what is needed. One the agent knows only from a handoff file counts as new, because the main session opens a handoff file only on a `more:` line.
3. `doubts:` holds only open points that could change a decision. A point checked and found fine is not a doubt.
4. The full suite left to the landing is not mentioned at all.

The formats' opening sentence tells agents to leave out what the handoff file, the task file or the diff already holds. Reword it so it no longer covers doubts, failures and skipped checks; otherwise it contradicts point 2 and a doubt can be lost. A resumed run still gives its verdict, its checks on the current tree and its `HANDOFF:` line.

The other half: in the orchestrator's instructions, add one short sentence telling the main session to name the known failures and open doubts in each agent's dispatch prompt. Without it a newly started agent cannot tell what is known and explains it again. The orchestrator text has a size ceiling checked by a test (about 87 characters were free in the plugin template), so shorten existing wording if needed, without dropping a rule.

The 500-character limit, what does not count toward it, and the two exceptions (a refused handoff-file write, a `blocked` or unrouted `partial` ending) stay as they are. Handoff files keep their shape and full detail: this rule shortens the reply, never the payload the next agent works from. The average of 1,000 characters is a target checked after the merge, not a limit written into the agents' instructions, so no agent drops a doubt to meet it.

This changes source code (the default reply formats, with the format shipped by 430 kept as an earlier default so unedited projects are upgraded), the published agent files that carry their own reply format, the published orchestrator template and this repo's rendered copy, this repo's own report files and agent forks, tests, the generated plugin libraries, the maintainer skill that documents the handoff contract, and the plugin version. The new wording replaces existing wording: existing size ceilings in the tests are not raised (the backend default had about 20 characters free under its 2,055). A test that pins a sentence this rule replaces, such as `The full suite left to the landing is no check "not run"`, is updated to pin the new one.

## Acceptance criteria

- [ ] The default reply formats state the four points above, and the reviewer and refactor agents, which carry their own reply format, state them too; every agent that ends with a final reply receives the rule from its own file or its injected format.
- [ ] No reply format tells an agent to leave out a doubt, failure or skipped check because its handoff file, the task file or the diff holds it. A new or changed one takes one self-contained line, a known one is still named, and one known only from a handoff file counts as new.
- [ ] The orchestrator's instructions tell the main session to name known failures and open doubts in each agent's dispatch prompt, in the plugin template and in this repo's rendered copy.
- [ ] The 500-character limit, its exemption for doubts, failures and failed or skipped checks, and the two exceptions are unchanged; handoff file shapes are unchanged.
- [ ] No existing size ceiling in the tests is raised (backend, test and scribe default formats, the shared agent style, both orchestrator files), and for each agent the instructions it receives (agent file plus injected reply format) grow by at most 300 characters.
- [ ] A project whose reply format is an unedited earlier default, including the one shipped by 430, gets the new one on update; a customized format is kept. Tests cover both cases.
- [ ] The generated plugin libraries match the source, this repo's own report files and agent forks carry the new rule, and the plugin version is bumped once.
- [ ] The done report asks for a size check on the next task run under this rule: average reply size (target 1,000 characters or less), given separately for the text under `not run or failed` and `doubts` and for the rest, and whether a decision-changing doubt in a handoff file is missing from the replies.

## Touched surfaces

- apps/maestro/src/core/report-defaults.ts
- apps/maestro/src/core/writing-style.ts (only if its wording must change)
- plugins/maestro/agents/*.md
- plugins/maestro/templates/maestro/SKILL.md and .claude/skills/maestro/SKILL.md (the dispatch prompt sentence)
- plugins/maestro/scripts/lib/*.cjs (generated)
- plugins/maestro/.claude-plugin/plugin.json (version)
- .claude/reports/*.md, .claude/agents/{test,scribe,reviewer--cold-review}.md, .claude/agent-forks.json
- .claude/skills/maestro-architecture/sub-concepts/handoff-contract.md
- apps/maestro/test/core/short-reply-425.test.ts, apps/maestro/test/core/report-once-428.test.ts, apps/maestro/test/core/report-seeds-reconcile-340.test.ts and the reply-limit tests of 430
- parallel OK with 431: it is an exploration that changes no reply rule

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q099 (2026-12-29T15:47:33.273Z)

Question:

> # 433: host refresh:runtime needed before the commit request
>
> Blocked: 2 parity.test.ts mirror tests fail because .claude/scripts/lib in the worktree is stale. The container may not run the refresh.
> Needed: run on the HOST: `! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-433 refresh:runtime`, then reply that it ran.
> After the reply: rerun parity.test.ts and the affected tests, then send the commit request.
> Without a reply: wait; the commit request does not go out while parity is red.

Answer:

> The host refresh:runtime ran in this worktree and the changed plugin libs now match .claude/scripts/lib. Go on: parity test, affected tests, every test file that uses priorReportSeeds or the PRIOR bodies (m068), then the commit approval request, with its file in .claude/maestro-tasks/notes/ (the host cannot open the container's /tmp). In it, give the growth per agent (cap 300).
