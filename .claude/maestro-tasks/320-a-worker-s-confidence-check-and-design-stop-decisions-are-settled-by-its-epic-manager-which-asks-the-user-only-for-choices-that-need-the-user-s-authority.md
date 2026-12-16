# A worker's confidence-check and design-stop decisions are settled by its epic manager, which asks the user only for choices that need the user's authority

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

When a worker covered by manager_approval reaches a confidence-check clarification, a design-check question or a design-approval stop, the decision belongs to its epic manager. The user wants the epic flow to run without them except where their authority is needed. On 2026-12-16, task 292's worker correctly sent its confidence-check question to the manager (q047). The manager then pushed the design approval back to the user, because the manager skill's 'A worker's question' section says 'Never decide an implementation the ticket leaves to the worker's agents'. The routing worked; the manager skill's rule is the cause. This is a plugin change: plugin skill and template text plus one regression test, a plugin.json patch bump, and the rendered orchestrator copy refreshed with `pnpm refresh:runtime` (a host step the user runs).

(1) Manager skill, the main change. Deciding among the design options a worker presents, and answering confidence-check clarifications, become the manager's job. The manager decides only from the worker's written proposal (options, rejected alternatives, trade-offs), EPIC.md, the ticket and the sibling tickets, and never reads code. The user-only cases are the existing escalation list (the manager skill's Rules that never bend, and the worker template's escalation list), plus one new explicit item added to both lists: a security trade-off, meaning anything that lets a worker bypass or weaken one of its own guards or stops. Those cases always win over the new rule: the manager asks the user and relays the answer. Make the manager-review section's 'never decide the implementation' wording consistent with this. State that a ticket criterion saying 'the user approves' at a design stop is met by the manager's recorded answer, unless the stop falls in the user-only list.

(2) Worker template, a small change. Presenting a design for approval is a question to the manager, sent with `maestro-epic.cjs question`, never plain text left waiting in the pane. A ticket's 'the user approves' at a design stop is read as 'the manager approves', with the same user-only exception.

(3) A regression test only, with no classifier change expected. In worker-question-250.test.ts, a design-approval-shaped AskUserQuestion ('Approve this design?' with Approve and Reject options), asked while the plan's current step is not a review stop, is refused for a covered worker and is not classified as a commit or merge approval.

Out of scope: detecting a worker that waits on plain text without making a tool call. That would need a new hook and is a separate decision.

## Acceptance criteria

- [ ] The manager skill's worker-question and manager-review sections say design and confidence decisions are the manager's, decided from the written proposal only, never from code, and that the user-only list always wins. The two sections no longer contradict each other.
- [ ] Both user-only lists (manager skill and worker template) name the security trade-off case explicitly: anything that lets a worker bypass or weaken one of its own guards or stops.
- [ ] The worker template routes a design-approval stop through `maestro-epic.cjs question`. It reads a ticket's 'user approves' at a design stop as the manager's decision, except for the user-only list.
- [ ] The regression test passes: a design-approval-shaped question, asked outside a review step, is refused for a covered worker and is not classified as commit or merge.
- [ ] Parity green (pnpm --filter maestro exec vitest run test/core/parity.test.ts) after `pnpm refresh:runtime`.
- [ ] Full verification green at the landing.

## Touched surfaces

- plugins/maestro/skills/maestro-manager/SKILL.md
- plugins/maestro/templates/maestro/SKILL.md and the rendered .claude/skills/maestro/SKILL.md (via pnpm refresh:runtime)
- apps/maestro/test/core/worker-question-250.test.ts
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 319: whichever of the two merges second rebases and re-bumps the version. Both merge before 292, which merges last and re-bumps.

## Blocked by

None — can start immediately
