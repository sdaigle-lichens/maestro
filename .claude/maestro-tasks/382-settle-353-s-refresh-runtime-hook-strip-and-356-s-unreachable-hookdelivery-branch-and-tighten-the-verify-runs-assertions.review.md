# 382 — manager review (round 1), direction brief

## Goal
Settle two open questions left by 353/356 with an evidence note, put them to the user through the epic, build only what is picked; separately tighten verify-runs.test.ts (p060).

## Deviations
None. Round 1 deliberately builds nothing decision-dependent: refresh-runtime.mjs, hook-delivery.ts and plugins/ are untouched.

## Decisions (made this round)
- Note written: `.claude/maestro-tasks/notes/382-hook-strip-and-hookdelivery.md` (in the task worktree).
- (a) Cause 1 (all-or-nothing hook delivery, hook-delivery.ts:12-13, :119-123; install path maestro-install.js:1596-1603, :924-931) is still live, dormant on main only because hooks.json matches. Cause 2 was fixed by 356 (d5d430bc, installAppliesTo/recordedInstall). refresh-runtime.mjs:15-22 still names cause 2 as live.
- (b) hookDelivery's fail-closed branch (hook-delivery.ts:104-109) has no fixed reaching input: protectedPluginCopy only returns a record installAppliesTo accepted, and the second check is the same pure-on-disk check. Only a filesystem race (worktree pruned / gitdir or symlink changed between the two checks) reaches it — not testable, so no test.
- verify-runs.test.ts: host and docker rows now asserted via validRunCount ("2" and "1"); the now-duplicate host check dropped. File passes (57, 1 macOS-only skip); typecheck/lint/check pass.

## Touches
Done: notes/382-*.md, apps/maestro/test/core/verify-runs.test.ts.
Pending pick: scripts/refresh-runtime.mjs comment (i), or plugin delivery rule + protected-plugin.ts + libs/mirrors + patch bump (ii); hook-delivery.ts comment or removal.

## Sibling impact
Parallel size-cap task: only collides if option (ii) or branch removal changes plugins/ (then the second to merge re-bumps and reruns refresh:runtime). A comment-only edit to hook-delivery.ts leaves the generated lib unchanged (comments stripped), so no bump; it is still a guarded-file edit for the cold review.

## Questions (for the user, through the epic)
1. Hook strip: (i) keep the strip and fix the refresh-runtime.mjs comment [builder recommends], or (ii) change the published all-or-nothing delivery rule as a plugin change (patch bump + cold review; would still need the strip or another target for the missing hook)?
2. hookDelivery fail-closed branch: keep as defence in depth with an "unreachable after 356 except by a race" comment [builder recommends], or remove it (lib rebuild, mirror refresh, patch bump)?

## Commit request (stop: commit, HEAD ab745f057dbc53f19fdc6dcac0a5b104a5dbad3a before committing)
Files (task's own only):
- .claude/maestro-tasks/notes/382-hook-strip-and-hookdelivery.md (new)
- scripts/refresh-runtime.mjs (comment only)
- apps/maestro/src/core/hook-delivery.ts (comment only; guarded — cold review passed)
- apps/maestro/test/core/verify-runs.test.ts
- .claude/skills/installing-maestro/SKILL.md + scribe-output/installing-maestro.ast.json (scribe: 356 case marked fixed) — a skill change, so per the approval rules this needs the user's recorded answer
No plugins/ change → no version bump, no refresh:runtime.

Proposed message:
```
fix(maestro): settle 353's hook strip and 356's unreachable hookDelivery branch (382)

- note: cause 1 (all-or-nothing hook delivery) still live, cause 2 fixed by 356;
  hookDelivery's fail-closed branch reachable only by a filesystem race
- per q043: keep the refresh-runtime strip, comment names cause 1 only;
  keep the fail-closed branch with an unreachable-after-356 comment, no test
- verify-runs.test.ts: host and docker rows checked through validRunCount (p060)
- installing-maestro skill: 356 case marked fixed

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Verified
Working tree on ab745f05 + the changes above: typecheck clean, lint/prettier clean, vitest verify-runs + refresh-runtime-script + hook-delivery-290 + recorded-install-356 + parity: 152 passed, 1 skipped, 0 failed (test and reviewer agents). Cold review + reviewer: SUCCESS. Full verification left to the landing.
