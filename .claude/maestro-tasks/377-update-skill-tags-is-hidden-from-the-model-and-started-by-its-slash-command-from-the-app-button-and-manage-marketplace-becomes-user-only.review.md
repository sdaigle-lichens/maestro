# 377 — direction brief (round 1)

## Goal
Hide update-skill-tags and manage-marketplace from the model (disable-model-invocation: true); the "Update skill tags" button starts the skill by sending `/maestro:update-skill-tags` as a real user turn, with the seed's context kept.

## Deviations
- Precondition probe (throwaway HOME, pane SDK options: settingSources [], PANE_SKILLS, plugin by path) PASSED: the slash command expands into the hidden skill's body; the model's skill listing omits both skills. End-to-end with a model reply still needs one click in the app (no login in the probe).
- Seed + command as two steps lost the command turn in the probe, so the context now travels as the command's ARGUMENTS in one turn.
- Touched beyond the named files: contracts.ts (optional `sent` on the context event), renderer session-context.tsx (goes busy on a sent context, so Stop shows), a comment in skills.tsx.

## Decisions
- New pure `handoffTurn(handoff, seed)` in session-handoff.ts: command + seed for update-skill-tags, null for every create-*.
- New `PaneSession.command(text)` in agent-sdk.ts: slash-only, no `origin` (origin: human stays with `say`), counts as a real turn for busy/spend.
- update-skill-tags stays in PANE_SKILLS (probe passed with it there).
- plugin.json 0.16.134 -> 0.16.135 (patch).

## Touches
plugins/maestro/skills/{update-skill-tags,manage-marketplace}/SKILL.md, plugin.json; apps/maestro/src/core/{session-handoff,agent-sdk,claude-preview,contracts}.ts; src/main/claude-session.ts; renderer session-context.tsx, routes/skills.tsx (comment); test/isolation.test.ts.

## Sibling impact
create-plugin / create-marketplace, their prose prompts and create-preview.test.ts unchanged (create-* still seed without a turn).

## Questions
None.

## Verified
No commit yet (uncommitted in worktree task-377). Typecheck, lint, Prettier check and the affected tests (isolation, session-handoff, skill-disable, create-preview, claude) pass. full verification left to the landing.
