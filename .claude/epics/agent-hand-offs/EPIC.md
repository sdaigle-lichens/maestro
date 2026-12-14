# Epic: agent-hand-offs

## Goal

Work passed between the orchestrator and its agents is never lost or misrouted: a partial, blocked or wrongly labelled hand-off goes to the right next step, or is corrected before it is accepted.

## Scope

Split from `containerized-workers` on 2026-12-11 (user). The tickets came out of that epic's post-mortems and are not about containers.

In: the orchestrator's guidance for interim, blocked and late hand-offs (225), the missing edges in the shipped default and tdd workflows (239), refusing an unroutable label at the moment it is given (275).

Out: where channel files are stored for a worktree session (294, epic `host-workers`); missing payloads as a hook check (out of scope in 275).

## Decisions

- 229 is folded into 225, and 254 into 239. 243's two findings are parts (8) and (9) of 225.
- No payload-timing rule in the template: the SubagentStart hook already injects the payload requirement (225).
- 275's hook point is decided from the Claude Code documentation, not from a live run. If the live check contradicts it, the worker stops and reports.
- 225 follow-ups (user, 2026-12-13): 1 and 4 became 303 here. 2 (a resumed agent's payload shape) is covered by host-workers 300, and 3 (a `blocked` stop sent as a report, in the manager skill) belongs to host-workers 291: both went to that manager as note n002, which needs a reply.
- Epic-end refactor scout (user, 2026-12-13; list in `boundary/end-1/code-graph-refactor-scout.md`): group A only. Items 3 and 5 became 307 here. Items 1 and 6 (worktree.ts `shq` and the `gitdir:` read) go into containerized-workers 213 (note n034). Items 2 and 7 are already in 213. Items 4 and 8–11 are dropped.
- 307 worker finding (user, 2026-12-14): agent-fork-record.ts `hashAgentBody` moves onto the shared sha256 helper as 308. The truncated hashes in manager-approval.ts and worker-runtime.ts stay out, as 307 decided. The end skills are not re-run for 307 or 308 (user).
- 239 (manager review m001, 2026-12-12): with several builders, the scribe-to-builder label ends with ` (<builder>)`, and a bare `HANDOFF: partial` with exactly one PARTIAL edge from the sender routes along it. Loop bounds are stated in the handoff details and pinned by tests, as in 227. 275 accepts the suffixed label (told 2026-12-12).
- 225 (manager review m002): the manager skill's handling of a `blocked` stop sent as a report is not in 225 (host-workers 291 is editing that skill). It goes to the user as a follow-up, with 225's follow-ups on `of` exiting 0 for a missing or corrupt status.json and on handoff-issues printing the payload shape.

## Merge plan

| Order | Task | Base branch | Version bump | Shared surfaces with siblings |
|---|---|---|---|---|
| 1 | 225 (229 folded in, after the 2026-12-04 ticket review) Step 3 guidance: an interim stop is resumed with the remaining work, a blocked stop in an epic goes to the manager first (environment fixes only, else relayed to the user), the guard sentence follows 228; the test agent's own file gets the focused-pass rule; the backend's developer skill gets the check-the-scripts rule. Amended 2026-12-05 (233 post-mortem): (6) the cause of 233's two `missing_payload` flags after 223, (7) documentation starts only on final code and a change after a passed review goes back to review | main (origin/HEAD), after 228 merges | bumps plugin.json patch | orchestrator template and rendered STEPS, `.claude/agents/test.md`, plugin-libs-parity skill, generated libs and mirrors, plugin.json; blocked by 228; overlaps 217, 218, 222, 224, 230 (version, libs): whoever merges second rebases |
| 2 | 239 (post-mortem #3) the shipped default and tdd workflows gain three edges per builder (builder → test and scribe → builder with `PARTIAL:` labels, builder → reviewer re-review; never the reserved word `blocked`), offered to existing projects by `/maestro-update`'s drift step | main (origin/HEAD), after install-update-hygiene 227 merges (blockedBy) | bumps plugin.json patch | `seed.ts`, handoff seeds, workflow drift check, maestro-update skill and workflow-drift reference, maestro-architecture skill, rendered orchestrator, libs and mirrors, plugin.json; same seed and drift check as 227; version and libs: whoever merges second rebases |
| 3 | 275 (added 2026-12-08 with the user: subagents end with labels like `HANDOFF: done`; plan review F1-F6 applied; hook point fixed from the hooks docs, not a live run) a workflow subagent's hand-back with a label its step cannot route is denied once by a PreToolUse hook on `SubagentHandback` (and SendMessage with a HANDOFF line), the reason listing the step's valid labels; second attempt flagged as today; one live check, the user's if it needs a login | main (origin/HEAD), after 239 merges (merge order, not blockedBy) | bumps plugin.json patch | handoff-check.ts, handoff-label.ts, a new hook script or entry and mirror, maestro-subagent-log.js, hooks.json, hook-registrations.ts, runtimeAssets, libs and mirrors, maestro-architecture hooks and handoff-contract, plugin.json; version and libs overlap all open plugin tasks: whoever merges second rebases |
| 4 | 303 (added 2026-12-13, 225 follow-up 1 and 4) `maestro-epic of` exits non-zero with a reason when status.json is missing or unparseable; the manager-review fallback says why | main (origin/HEAD), after 225 merges (blockedBy) | bumps plugin.json patch | `maestro-epic.cjs` and mirror, possibly tasks.ts and libs, orchestrator fallback text and rendered STEPS, maestro-architecture fallback line, plugin.json; parallel OK with containerized-workers 213 (tasks.ts) and host-workers 300 (maestro-architecture, plugin.json; recorded in both plans) and 304 (plugin.json; note n004): whoever merges second rebases |
| 5 | 307 (added 2026-12-13, epic-end scout items 3 and 5) one shared sha256 helper and one list-shortening helper in worktree-footprint; output unchanged | main (origin/HEAD), no blockers | bumps plugin.json patch | install.ts, handoff-sync.ts, report-sync.ts, worktree-footprint.ts, a shared fs-only helper module, libs and mirrors, plugin.json; parallel OK with containerized-workers 213 (install.ts, helper module, libs, plugin.json; note n034) and host-workers 300/304 (plugin.json): whoever merges second rebases |
| 6 | 308 (added 2026-12-14, 307 worker finding; user asked for it) hashAgentBody in agent-fork-record.ts uses the shared sha256 helper; digest unchanged | main (origin/HEAD), after 307 (merged) | bumps plugin.json patch | agent-fork-record.ts and its test, maestro-agent-fork.cjs / maestro-agent-sync.cjs libs and mirrors, plugin.json; parallel OK with containerized-workers 213 (libs, plugin.json) and host-workers 300/304 (plugin.json): whoever merges second rebases |

**Order:** 239, then 275 (merge order, 275 rebases). 225 in any order. 275 and `host-workers` 294 both change `maestro-subagent-log.js`: whoever merges second rebases. 275 and `host-workers` 300 both change its SubagentStop path (note n001, 2026-12-13): parallel OK, whoever merges second rebases, takes the next patch and re-runs both tasks' SubagentStop tests. 290 of containerized-workers in any order with 275.

Every open plugin task of every epic also changes `plugin.json`, the generated libs and their mirrors: whoever merges second rebases, rebuilds the libs and takes the next patch version. After each merge the merger re-runs the full suite on the merged result, and the user runs `! pnpm refresh:runtime`.
