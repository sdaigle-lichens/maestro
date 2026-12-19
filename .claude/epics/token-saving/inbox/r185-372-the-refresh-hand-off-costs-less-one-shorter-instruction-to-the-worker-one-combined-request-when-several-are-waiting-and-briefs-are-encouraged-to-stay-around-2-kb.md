# Report r185: 372-the-refresh-hand-off-costs-less-one-shorter-instruction-to-the-worker-one-combined-request-when-several-are-waiting-and-briefs-are-encouraged-to-stay-around-2-kb.md

- Task: 372-the-refresh-hand-off-costs-less-one-shorter-instruction-to-the-worker-one-combined-request-when-several-are-waiting-and-briefs-are-encouraged-to-stay-around-2-kb.md
- Written: 2026-12-19T15:45:35.813Z
- From session: token-saving-372

Done: 372 (refresh hand-off costs less; ~2 KB brief guidance)

Commit: 557685a305b8ba74cdcb67fd21d31f42ff8d5fb2 on task-372 (base 8bd30a42). Commit approved by the user's recorded answer (r184).
Run on it: typecheck clean; just check clean; affected pin files (containerized-merge-wording-189, launch-failed-355, merge-turn-297, worker-runtime) 117/117. Known stale-render failures, waiting on the host refresh: parity.test.ts, refresh-runtime-script.test.ts (1) and orchestrator-template-commands.test.ts (2). Full verification left to the landing.

Outcome: template refresh paragraph -> one pointer line; full instruction only in land-the-task step 5 (exact --dir, on the host, never plain, parity + affected re-run); maestro-manager combined && refresh request (merge-plan order, never main checkout, no waiting for siblings, own reply + parity per worker), word count 12681 -> 12669; 2 KB recommended (not enforced) for direction and human-review briefs; worker-runtime.ts unchanged; plugin.json 0.16.132 (to be re-bumped after main).

Findings: maestro-manager SKILL.md is ~7 chars under the launch-failed-355 cap.
Merge turn plan (per your note): merge the handed SHA, re-apply the manager SKILL.md edits on 370's wording, re-bump plugin.json to the next patch after main's, then one host refresh request (pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-372 refresh:runtime), then parity + affected tests, then tested --base.
Post-mortem: clean session, nothing recorded.
Suggested ticket changes: none.
