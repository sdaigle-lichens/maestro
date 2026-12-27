# 410 manager review, round 1 (direction brief)

## Goal
Giving a Docker worker its merge turn also writes the ordinary commit approval record for the branch tip on the host (when every ticket condition holds), so the worker asks for none before merging the handed default-branch commit. Landing gate unchanged.

## Deviations
- No new test file yet: auto mode blocked @backend's write of `apps/maestro/test/core/merge-turn-handover-410.test.ts` (its fixture assembles git merge/commit strings from pieces, read as undermining oversight). The case list is in the @test hints; the acceptance tests are not written. Existing `merge-turn-297.test.ts` updated for the new opening line.
- Parity test fails until the host runs `pnpm refresh:runtime` (expected; not a code failure).

## Decisions
- Turn given through the already exempt `approve` command: `approve --merge-turn <task> --base <sha>` (ticket's preferred option). No new pinned exemption, no PINNED_COMMANDS_MIN_VERSION rise; only `approve` writes manager approval records, as before. Plain `merge-turn` still gives the turn, never writes, and names the pinned form.
- Tip == approved commit: nothing new written (existing record covers it). Tip == single direct child: new record, same suite result, note says merge-turn hand-over.
- Any unreadable fact, host worker, user route, rejection, pending escalation, tip ≥2 past or a merge commit, no prior approval: no write, turn still given, output names today's `approval-request`. Failed write: same fallback, said so.
- Worker containers cannot give the turn. Skills/plugin/rules branches still written; merge stop unchanged.
- Docker order everywhere: approval check first, request only if it fails, merge, tested, merge approval. Host worker order unchanged.

## Touches
manager-approval.ts (handOverCommitApproval), merge-turn-gate.ts (printed steps), runtime-instructions.ts, plugin-entries/maestro-epic.ts, plugins/maestro/scripts/maestro-epic.cjs and maestro-task-status.cjs, rebuilt libs, plugin.json 0.16.162 → 0.16.163, maestro-manager SKILL.md + references/containerized-worker.md, land-the-task SKILL.md + references/containerized-worker.md, developer skills guard-design (merge-turn-gate), task-queue (SKILL, landing), workers-and-landing (SKILL, approval-records, landing-code).

## Sibling impact
Managers in every epic give Docker merge turns with `approve --merge-turn` once this lands; until a project's plugin updates, the old flow (request) still works.

## Questions
1. Is the `approve --merge-turn` entry point the direction you want (vs. a pinned `merge-turn` exemption)?
2. The blocked test file: should @test write the acceptance tests as the workflow's next step (the user may need to approve the write if auto mode blocks it again), or do you want it handled otherwise?
