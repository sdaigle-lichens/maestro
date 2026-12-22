# 395 — commit approval request (round 2)

## Changed
- Plugin: apps/maestro/src/core/{handback-gate,types,stop-instructions,worker-delivery}.ts, plugin-entries/maestro-session.ts; plugins/maestro/scripts/{maestro-handback-gate.js,maestro-task-status.cjs}; templates/maestro/SKILL.md; regenerated scripts/lib (5 libs); comment-only edits in install.ts, hook-registrations.ts, maestro-install.js
- Tests (new): apps/maestro/test/core/handback-gate-395.test.ts, next-action-395.test.ts
- Host-run paths (need the user's recorded answer): .claude/scripts/** mirrors (5 libs, maestro-handback-gate.cjs, maestro-task-status.cjs), .claude/skills/maestro/SKILL.md (rendered STEPS), .claude/skills/{guard-design,installing-maestro,maestro-architecture} docs, .claude/maestro.json
- .claude/maestro.json: only "runtimeVersion" 0.16.147 -> 0.16.150, written by the host's pnpm refresh:runtime
- scribe-output/{guard-design,installing-maestro,maestro-architecture}.ast.json (code-graph extract)
- Not in this commit: plugin.json version (the merger bumps, per the ticket)

## Did
- @backend: both fixes with reproducing tests
- manager review: on-track (m048)
- @reviewer-cold: pass (guard-diff-check printed cold-review)
- @test: pass, 2 tests added for the cold reviewer's gaps
- @reviewer: pass
- @scribe: skill docs updated

## Deviations from the ticket
- None. Cap of 3 refusals a run accepted by the manager. Open gap: a plain-text HANDOFF with no hand-back call never reaches the gate (the stop hook flags it).

## Verified
- On the working tree at base 75ff9c1aa0f6fdb9513f6d18c3076245ea0c698b (uncommitted): typecheck clean, just check and just lint clean (reviewer); 7 affected test files 161/161 pass after the host refresh (parity, orchestrator-template-commands, refresh-runtime-script, handback-gate-395/275, next-action-395/348-hooks).
- full verification left to the landing (the tested run in the merge turn).

## Proposed commit message
```
fix(maestro): plan-step prints the next action and the hand-back gate re-refuses wrong labels (395)

- plan-step <label> done|skipped now ends with the same next-action line as
  next (shared printNextAction), so the cold-review RUN line reaches the
  orchestrator right after the manager review; 0 chars of route text added
- the hand-back gate refused at most once per run; it now refuses a different
  wrong label again and a channel-path label every time, capped at 3 a run,
  naming the valid labels
- tests: next-action-395, handback-gate-395
- libs rebuilt, .claude/scripts mirrors and STEPS refreshed (host refresh),
  runtimeVersion 0.16.147 -> 0.16.150 written by that refresh
- docs: guard-design, maestro-architecture, installing-maestro skills

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
Staged by path: every file listed under "git status" except none (all are the task's own).
