# Report r001: 239-the-shipped-default-and-tdd-workflows-route-a-builder-s-or-scribe-s-partial-hand-off-and-a-fix-made-after-the-review-back-to-the-right-step.md

- Task: 239-the-shipped-default-and-tdd-workflows-route-a-builder-s-or-scribe-s-partial-hand-off-and-a-fix-made-after-the-review-back-to-the-right-step.md
- Written: 2026-12-13T03:17:33.586Z
- From session: agent-hand-offs-239

# Task 239 report

**Outcome:** done. The seeded default and tdd workflows carry the three routes per builder:
- builder to test (PARTIAL test file or run)
- scribe to builder (PARTIAL code change or published plugin doc; ` (<builder>)` suffix when there are several builders, as approved in m001)
- builder to reviewer (re-review after a post-review fix)

The maestro-update drift check offers the missing routes and never applies them. The scribe's three-way ending rule (from 254) and the "once per task" wording ship with the previous bodies kept as prior seeds.

**Commit:** a40e2940b876 on task-239, rebased onto main 657535d44fba. Plugin 0.16.63: main had already taken 0.16.62.

**Run on it:**
- `pnpm verify`: VERIFY PASSED, recorded GREEN with `tested --base 657535d44fba`. Full verification green on it.
- Before that: parity 44/44, 256 affected tests, typecheck clean.

**Findings:** two non-blocking reviewer warnings.
1. A builder ending with a bare `HANDOFF: partial` now routes to @test through near-miss.
2. The infra/test body is reached only when infra runs alongside an application builder.

**Post-mortem:** p001 (the test agent wrote its payload to the backend lane, not the reviewer lane) and p002 (`worktree-broken-registration-281.test.ts` writes under /tmp, which the host sandbox refuses).

**Suggested ticket changes:** 275 must accept the ` (<builder>)` suffix on the scribe-to-builder label, and must take the next plugin version after 0.16.63.

**Next:** merge approval from the user. Git is blocked in this session by the sandbox, so the user runs the merge.
