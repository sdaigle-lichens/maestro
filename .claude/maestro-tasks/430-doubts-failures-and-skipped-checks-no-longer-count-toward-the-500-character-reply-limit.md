# Doubts, failures and skipped checks no longer count toward the 500-character reply limit

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A wording change to the subagent reply rule wherever it is stated: the reply formats and the shared agent style text in code, the orchestrator template, the bundled agent files and this repository's own agent and report files. It comes with tests, regenerated plugin libs, a plugin patch bump and the developer docs on replies.

Today the 500-character limit covers the whole final reply, and doubts may pass it only when no handoff file holds them. An agent can therefore leave out a doubt to stay short. New rule (user, 2026-12-28): the 500 characters cover everything except doubts, failures, and failed or skipped checks. Those take the room they need, one short line each, and only when they could change a decision. A failed or skipped check is always named.

The other exceptions stay: a refused handoff-file or channel write (the reply carries the payload), and a `blocked` or unrouted `partial` ending. The rest of the reply stays short: no explanations, no file lists, nothing the handoff file, task file or diff already holds. The rule on when to add a `more:` line stays as task 428 leaves it.

Start from the texts as task 428 leaves them. Keep one wording of the rule and reuse it where the code allows. The shared agent style text has its own limit of 400 characters, which stays.

Out of scope: the size of handoff files, reports to a manager, the Docker landing texts, any added test run.

## Acceptance criteria

- [ ] Every place that states the 500-character limit says that doubts, failures, and failed or skipped checks do not count toward it; a search for the limit in the code, templates, bundled agents, project agents, reports and docs finds no old wording outside prior versions, tests and history
- [ ] Each doubt is asked for as one short line, only when it could change a decision; failed and skipped checks are always named
- [ ] The exceptions for a refused write and for a blocked or unrouted partial ending are still stated
- [ ] The shared agent style text stays within 400 characters and its two copies match
- [ ] The reply formats task 428 shipped are kept as a prior version, so an unedited project copy still updates; a test shows it
- [ ] The done report says how to check the next Docker task: average reply size against 424 and 426 (799 and 661 characters), and whether a doubt in a handoff file that could change a decision is missing from the reply
- [ ] Libs are rebuilt, the plugin gets one patch bump, the docs are updated, and the parity test passes after the host refresh

## Touched surfaces

- apps/maestro/src/core/report-defaults.ts, apps/maestro/src/core/writing-style.ts
- plugins/maestro/templates/maestro/SKILL.md, .claude/skills/maestro/SKILL.md (rendered)
- plugins/maestro/agents/*.md, .claude/agents/{test,scribe,reviewer--cold-review}.md, .claude/reports/*.md
- plugins/maestro/scripts/lib/ (generated), .claude/scripts/ mirrors
- .claude/skills/maestro-architecture/sub-concepts/handoff-contract.md
- plugins/maestro/.claude-plugin/plugin.json (version)
- apps/maestro/test/core/: short-reply-425, report-seeds-reconcile-340, writing-style-415, report-defaults
- parallel OK with 427 and 429: plugin.json, generated libs and mirrors overlap; whoever merges second bumps and rebuilds

## Blocked by

- `428-agent-replies-lose-their-last-filler-and-a-docker-worker-writes-its-done-report-once.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q098 (2026-12-29T01:27:46.437Z)

Question:

> Refresh request, task 430: the plugin changes are complete. Please run on the host:
>
> ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-430 refresh:runtime
>
> It updates the 3 stale .claude/scripts/lib mirrors (maestro-session, maestro-report-defaults, maestro-report-reconcile) in the task worktree. Reply when it has run; I then re-run the parity test and the affected tests before the commit request.

Answer:

> The host refresh:runtime ran in this worktree. The 3 .claude/scripts/lib files (maestro-session, maestro-report-defaults, maestro-report-reconcile) now match the plugin libs. Go on: parity test, affected tests, then the commit approval request. In it, give the final length of the agent line and whether the 200 bound is back (m067 note).
