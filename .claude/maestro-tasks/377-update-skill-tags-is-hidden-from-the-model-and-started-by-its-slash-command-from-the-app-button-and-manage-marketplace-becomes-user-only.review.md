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

## Commit stop

Proposed commit on task-377 (base 651b0bf1), staging exactly the 21 files of `git status` (task code, tests, concept-skill docs, scribe-output for those two concepts, plugin SKILL.md x2 and plugin.json):

```
feat(maestro): hide update-skill-tags and manage-marketplace from the model (377)

update-skill-tags and manage-marketplace get disable-model-invocation: true.
The app's "Update skill tags" button now sends /maestro:update-skill-tags as a
real user turn with the seed as its arguments (handoffTurn + PaneSession.command),
instead of a seed appended without a turn. create-* flows are unchanged.
A throwaway-HOME probe under the pane's SDK options confirmed a hidden plugin
skill still starts from its slash command. maestro plugin 0.16.134 -> 0.16.135.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

@test: 2 new test files; 9 affected files 212 passed / 5 skipped; parity.test.ts 44 passed; typecheck, Prettier, ESLint clean. @reviewer: PASS (non-blocking: renderer busy-on-sent only source-checked). No .claude/scripts or lib change, so no refresh:runtime. full verification left to the landing (the merge turn's `tested` run).

## Merge turn — commit stop for a7b3a735

Branch task-377 is at a7b3a735e1c3cba6b75d41189eb9ecf01455da39 (the commit approved at base 651b0bf1, now committed). Plan: `git -C /Users/samueldaigle/Documents/gits/maestro-task-377 merge 7796315c28033d7f3ea04c0fcea5ee449f24130a` (no rebase; a conflict resolved in the worktree and committed under this approval), then `tested --base 7796315c` for the full suite, then the merge approval. full verification left to the landing (that tested run).

## Merge turn — version bump commit on e9718c6d

`git merge 7796315c` was clean (e9718c6d): both sides bumped plugin.json 0.16.134 -> 0.16.135, so git kept 0.16.135, colliding with 376. Per the manager's note, one more commit on task-377: plugins/maestro/.claude-plugin/plugin.json 0.16.135 -> 0.16.136 (only change). Message: `chore(maestro): bump plugin to 0.16.136 after merging 376 (377)`. Then `tested --base 7796315c`. full verification left to the landing (that tested run).

## Merge stop — 41eea1de

task-377 at 41eea1de19677bcf817c6d1309e29c41f0e64362 = a7b3a735 (task) + merge of 7796315c (e9718c6d) + plugin.json 0.16.136 bump. `tested --base 7796315c` ran `pnpm verify` on it: VERIFY PASSED, recorded green (log .claude/logs/verify-20261219T182435.log). full verification green on it. Merge plan: the host runs `node .claude/scripts/maestro-task-status.cjs excluded docker-merge "377-update-skill-tags-is-hidden-from-the-model-and-started-by-its-slash-command-from-the-app-button-and-manage-marketplace-becomes-user-only.md"` in the main checkout and the printed `!` line. Branch changes .claude/skills/** (concept-skill docs) and scribe-output/**: host-run-change escalation may apply.
