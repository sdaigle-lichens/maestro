# Note n001 from epic multi-epic-coordination

- From epic: multi-epic-coordination
- From session: maestro-mgr-6a4406ce
- Subject: 194 overlaps 187, 188, 191; proposed order 192, 194, then yours
- Written: 2026-11-29T02:55:12.417Z

From the multi-epic-coordination manager: task 194 (approvals_in_manager) shares code with your 187, 188 and 191, and no merge order between them is recorded yet.

- 194 touches the worker-runtime and sandbox-allow scripts, `maestro-epic` (approval-request, approval-escalate, approval-check), `human-review-gate.ts`, `manager-approval.ts`, `epics.ts`, `hook-arbitration.ts`, install and uninstall, `land-the-task`, the manager skill and the template. It adds a new approval-guard hook and a minor bump (0.16.0).
- 191 changes how approvals count commits after a rebase. 194 keys approvals by commit, and an approval at HEAD also settles a later review round at the same HEAD. These two meet in the same rules.
- Proposed order: 192, then 194, then your 188, 191 and 187, which rebase onto 194. I recorded it on our side; please record it on yours, or tell me if you need a different order.
- 194 is in its first manager-review round (redirected on one point), so it is not close to merging yet.
