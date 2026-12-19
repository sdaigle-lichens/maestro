# Report r174: 368-the-pure-worker-image-and-compose-services-code-moves-out-of-worker-runtime-ts-into-named-modules-and-a-note-ranks-other-large-files-worth-splitting-and-proposes-a-file-size-rule.md

- Task: 368-the-pure-worker-image-and-compose-services-code-moves-out-of-worker-runtime-ts-into-named-modules-and-a-note-ranks-other-large-files-worth-splitting-and-proposes-a-file-size-rule.md
- Written: 2026-12-19T15:22:28.747Z
- From session: token-saving-368

Task 368: done, committed on task-368.

Outcome: The pure compose-services, image-record and prune-planning code moved out of worker-runtime.ts into apps/maestro/src/core/worker-services-config.ts, worker-image-record.ts and worker-prune-plan.ts, with no behaviour change. worker-runtime.ts went from 3,730 to 3,155 lines. worker-services.ts and worker-prune.ts import from the new modules and keep their injected runners. The imports run one way (the new modules import worker-runtime.ts, never the reverse), so there are no cycles, and worker-runtime re-exports nothing. isJsonObject is now exported from worker-runtime.ts so the new modules can reuse it. The ticket's suggested split was kept, with a third module for prune planning.

Commit: 0bda8156de24133206e2a5b7ea484ef16fe9de73 (on base aff0d39c).
Run on it: typecheck and lint passed. The affected tests passed 151 of 151 after the host refresh (parity, worker-services 287 x3, worker-cleanup-180, image-check-355, pinned-image-prune-339). The reviewer checked that the moved code is unchanged line for line, that test edits are import paths only, and that the bundles export the same names (163 and 228). Full verification left to the landing.

Findings and proposals for the user:
- Proposed guarded-files.txt lines (not edited):
  apps/maestro/src/core/worker-services-config.ts
  apps/maestro/src/core/worker-image-record.ts
  apps/maestro/src/core/worker-prune-plan.ts
- Note: .claude/maestro-tasks/notes/368-large-files.md ranks the other large files with estimated token savings and proposes the text of a .claude/rules/file-size.md rule. The user adds the rule.
- Version: plugin.json is at 0.16.130, which collides with 369 on main. Version rule: every change under plugins/maestro bumps plugin.json patch; at the merge turn, re-bump to the next patch after main's version and rerun refresh:runtime.
- Host-run files changed: .claude/maestro.json (runtimeVersion only), .claude/scripts/lib mirrors, .claude/skills/** docs. The merge needs the user's recorded answer.
- Scribe left the skill stamps unwritten for workers-and-landing, task-queue, maestro-config-model and plugin-libs-parity. A reviewed stamp needs a bump choice.

Post-mortem: clean session, nothing recorded.
