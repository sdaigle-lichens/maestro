# Question q043: 382-settle-353-s-refresh-runtime-hook-strip-and-356-s-unreachable-hookdelivery-branch-and-tighten-the-verify-runs-assertions.md

- Task: 382-settle-353-s-refresh-runtime-hook-strip-and-356-s-unreachable-hookdelivery-branch-and-tighten-the-verify-runs-assertions.md
- Question file: .claude/maestro-tasks/notes/382-question-1.md
- Written: 2026-12-20T22:24:14.950Z
- From session: token-saving-382

# 382 — two decisions for the user (relay through the epic)

Evidence: .claude/maestro-tasks/notes/382-hook-strip-and-hookdelivery.md on branch task-382; summary in the round-1 brief (m037).

## Q1 — Maestro hooks in the tracked .claude/settings.json (cause 1: all-or-nothing hook delivery is still live; cause 2 was fixed by 356)
- (i) Keep the strip in scripts/refresh-runtime.mjs and fix its comment so it names cause 1 only. Project-side, no plugin bump. [default if unanswered]
- (ii) Change the published all-or-nothing delivery rule (plugin change: hook-delivery.ts / protected-plugin.ts, lib rebuild, mirrors, patch bump, cold review). Trade-off: bigger, guarded change; the missing hook would still land in settings.json unless the strip stays or it gets another target.

## Q2 — hookDelivery's fail-closed branch (hook-delivery.ts:104-109): unreachable after 356 except by a filesystem race between two identical checks; no test possible
- Keep it as defence in depth with a comment saying so. Comment-only: generated lib unchanged, no bump; still a guarded-file edit → cold review. [default if unanswered]
- Remove it. Trade-off: lib rebuild, .claude/scripts mirror refresh (host-run `pnpm refresh:runtime`), plugin patch bump, cold review; loses the guard against the race.
