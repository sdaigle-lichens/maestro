# The land-the-task skills and the orchestrator body say the same with less text

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Shrink the text every /maestro task run loads: the bodies of land-the-task and land-the-task-with-pr; the orchestrator template body (templates/maestro/SKILL.md), including its STEPS and PRINCIPLES regions, which install/update copy verbatim into projects; and the format of the HANDOFFS table that maestro-render-orchestrator renders (TypeScript source under apps/maestro, lib rebuild). Remove repetition and explanation that changes no decision; keep every rule, landing step, approval gate, edge case and branch. Rarely taken branches may move into a references/ file loaded on demand, provided the skill says exactly when to read it. Not the frontmatter: 278 alone owns the orchestrator's description; if this task must change it anyway, it adds the description 278 shipped to the known-earlier list. Then pnpm refresh:runtime (a sandboxed worker hands the user '! pnpm refresh:runtime') and the parity test. Plugin version bump (patch).

## Acceptance criteria

- [ ] The report has a before/after character size table for each skill body and for this repo's rendered orchestrator
- [ ] The report lists every instruction removed with where it still lives or why it is safe to drop, and every item deliberately not cut with the reason
- [ ] No landing step, approval gate, edge case or branch is lost
- [ ] Tests pinning this wording pass; any changed assertion is listed with the rule it guards
- [ ] Tests, lint and typecheck of changed code pass, and the parity test passes after pnpm refresh:runtime
- [ ] plugins/maestro/.claude-plugin/plugin.json version is bumped (patch)

## Touched surfaces

- plugins/maestro/skills/land-the-task/SKILL.md, land-the-task-with-pr/SKILL.md (bodies)
- plugins/maestro/templates/maestro/SKILL.md (body) and the HANDOFFS render source in apps/maestro/src/core and its tests (render.test.ts)
- Tests pinning landing wording: landing-skill-192, landing-192*, landing-guards-170, pr-skill-picker-193, pr-setting-193, pr-record-193, stale-refs-sandbox-306, skill-lists; shared with 332: landing-guards-182-qa, merge-turn-297, pr-skill-docs-193, landing-212 (merge order this task then 332)
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors and .claude/skills/maestro (via pnpm refresh:runtime): shared with 278, 336, 330, 331; parallel OK, the later merge rebases and reruns pnpm refresh:runtime
- Same files as 278 (frontmatter): merge order 278 first, this task rebases
- plugins/maestro/.claude-plugin/plugin.json (version, shared)

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q001 (2026-12-17T20:32:37.735Z)

Question:

> # 333: host refresh needed before @test
>
> This task changes plugins/maestro (the template, the landing skills and the renderer). .claude/scripts and .claude/skills/maestro are read-only in this container, so please ask the user to run this on the HOST:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-333 refresh:runtime
>
> Then reply once it has run, with its output. After that I rerun parity.test.ts, final-stop-203, orchestrator-template-commands and refresh-runtime-script. Until then those tests fail only because the mirrors are stale. The maestro-rule-move.cjs bundle was stale before this change, and the refresh rebuilds it too.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-333 refresh:runtime on the host and reports it done (no output was relayed). Rerun parity.test.ts, final-stop-203, orchestrator-template-commands and refresh-runtime-script now; if any still fails on stale copies, report it with the failing lines.

### q002 (2026-12-17T20:39:44.808Z)

Question:

> # 333: second host refresh needed
>
> After the review I restored one clause in the template (`done` prints the ignored-files list earlier but does not refuse). The STEPS region copy in .claude/skills/maestro is read-only here, so please ask the user to run this on the HOST once more:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-333 refresh:runtime
>
> Reply once it has run. I'll then rerun parity.test.ts and orchestrator-template-commands.test.ts (each now has one failure, caused only by the stale copy) and finish the re-review.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-333 refresh:runtime on the host a second time and reports it done (no output relayed). Rerun parity.test.ts and orchestrator-template-commands.test.ts and finish the re-review; report any failure that remains with its lines.
