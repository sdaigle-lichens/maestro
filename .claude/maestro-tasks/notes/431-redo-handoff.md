# 431: handoff for the redo in a plain Claude session

The user chose (2026-12-29) to redo 431 in a plain session: the first report was written by the scribe, on Haiku, and failed review three times. `431-landing-cost-report.md` is that failed draft: do not reuse its verdicts, payback or build cost.

## Inputs, all readable from the sandbox
- 424 worker: /Users/samuel-d/.cache/maestro/workers/maestro-94acb429/task-424/eb63380c-8333-4a5b-b774-d28fd1262f65.jsonl (subagents in the folder beside it)
- 427 worker: /Users/samuel-d/.cache/maestro/workers/maestro-94acb429/task-427/e147c11b-2323-4cd7-9be6-a3d1634642e5.jsonl (same)
- Manager of 424, 427, 432: /tmp/claude-501/431/c82c53c2-9968-47fe-a8fb-8a5afdc367fd.jsonl
- Manager of 426, 429: /tmp/claude-501/431/d07df4be-a31a-4d58-a27d-2836cff35fe5.jsonl
- The last two are copies the user made on 2026-12-29. `~/.claude/projects` itself is blocked. If the copies are gone, ask the user.

## Counting rules that caused errors
- Count each API request once per `message.id`; one request spans several JSONL lines.
- Price each request by its own model: some subagents run on Haiku.
- Cache writes: 1-hour in the worker and manager main sessions, 5-minute in the subagents.
- `excluded merge` and `excluded worktree` only print a command. A task name in a transcript is not proof that a command ran.

## Recomputed by the reviewer (measured)
| Landing | Worker | Manager | Total |
|---|---|---|---|
| 424 | requests 57-76, 20 requests, $0.91 | 108-136, 29 requests, $1.70 | $2.61, 49 requests |
| 427 | requests 38-67, 30 requests, $1.23 | 172-209, 38 requests, $1.74 | $2.98, 68 requests |
- Unrelated work inside: 424 manager requests 120-122 ($0.09), 427 manager requests 190-195 ($0.30).
- Merge questions: manager request 135 for 424, 207 for 427.
- Context, landing skill start: 111,417 (424), 82,847 (427). Scribe reply: 95,773 and 72,410.
- 429 manager, report to merge question: requests 143-163, 21 requests, $0.84.
- Whole task (worker main session + subagents + manager landing window): 424 $10.0, 427 $6.2.
- 424's merge ran on the host, most likely pasted by the user; the worker's own attempt was refused.
- 418 was landed by a sandboxed host session (420's task file, line 10).

## Estimates, not measurements
- Command saving per landing: $0.3-0.5 under today's approval rules, $0.5-0.9 if the rules and the approval guard change. The manager-side request cuts are assumed.
- Build cost $6-10, by analogy with 424 and 427; upkeep not priced. Payback 12-33 landings, or 7-20 with the rule change (safety cost not priced).
- Landing rate: 228 `Merge task-` commits on main from 2026-11-29 to 2026-12-29, 38 in the last 7 days.

## To weigh
- `landingStops` in apps/maestro/src/core/approval-guard.ts does not read a commit made inside `node <script file>`: a command that commits needs a guard change or its own check of the recorded approval.
- Whether the guard sees a helper subagent's calls: not verified.
- 424's manager on one landing command (its transcript, line 2267): "Don't write it as planned. The merge itself was already one command." It blamed the extra pastes on permissions tied to the old plugin version.
- Clean up nothing of 424 or 427 until 431 is finished and the user agrees.
