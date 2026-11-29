## Goal

Landing needs the user only for real conflicts and approval: auto-commit paths, bounded lock wait, regenerate on conflict, a landing record in the tracker, and one landing-skill setting.

## Deviations

- An unusable `landing_skill` value is treated as unset.
- The built-in landing skill never appears in the Maestro end list, even when the landing skill is another one or none.
- The "earlier tracker backup still on disk" refusal is not recorded as `refused`, so the tracker is not rewritten in that state.
- Untracked files matching the auto-commit globs are not committed (the ticket says tracked changes).
- Regenerate also runs on a generated-only conflict at merge, not only at rebase, so host merges for Docker workers behave the same.

## Decisions

- Config: `landing_skill` (in the skill-lists slice) and a hand-edited `landing` block with `auto_commit_paths`, `lock_files`, `lock_timeout_seconds`, `regenerate`.
- User: an existing project that never listed `maestro:land-the-task` gets no landing skill; new installs default to it.
- Manager option A: `mark-merged --merged-as <sha>`, checked reachable from the local default branch.
- New subcommands: `rebase <task>` and `land-result <task> pr-opened <url> --head <sha>`.
- `pr-opened` blocks dependents inside and outside epics.
- This repo regenerates with `code-graph extract --all`; it rebuilds `*.ast.json` only, so `*.enriched.json` conflicts still stop.

## Touches

- Core: `landing.ts`, `landing-record.ts` (new), `landing-guards.ts`, `tasks.ts`, `epics.ts`, `skill-lists.ts`, `seed.ts`, `skill-availability.ts`, `team-meeting.ts`, `config.ts`, `types.ts`, `contracts.ts`, `index.ts`, `plugin-entries/maestro-session.ts`.
- App: `shared/ipc.ts`, `main/ipc.ts`, `routes/maestro.tsx`, `landing-skill-picker.tsx` and `utils/landing-skill.ts` (new), `install-report-card.tsx`, dev stub.
- Plugin: `maestro-task-status.cjs`, `maestro-end-skills.cjs`, `lib/maestro-tasks.cjs`, generated libs, `land-the-task`, `maestro-manager`, `maestro-install`, `maestro-update`, orchestrator template, `plugin.json` 0.15.22.
- Repo: `.claude/maestro.json`, `.claude/scripts` mirrors, rendered orchestrator.

## Sibling impact

- 193: writes `pr-opened` through `land-result`; must extend the end-list exclusion to its second landing skill; the `pr-opened` record dirties `status.json` before the later pull.
- Merge order: held until containerized-workers 185 and 190 merge, then rebase and re-bump `plugin.json`. 188 and 191 rebase after.
- Until merged and refreshed, the main checkout has no `rebase`, `land-result` or `--merged-as`.

## Questions

- This repo's auto-commit globs include every concept-skill `SKILL.md` and sub-concept file, so a hand edit left uncommitted there would be committed by the merge. Keep, or narrow?
- The lock wait is 90s while code-graph's lock goes stale after 120s, so a dead lock refuses one merge. Keep?
- A binary generated conflict the command does not rewrite keeps one side. Acceptable?
