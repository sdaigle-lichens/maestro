## Goal

Add the `land-the-task-with-pr` landing skill and a `pr_skill` setting (default `git:create-pr`). The skill runs `land-the-task` sections 0–7 by reference. It then asks the user to approve the push, invokes the PR skill with `base: <default branch>`, records `land-result … pr-opened <url> --head <sha>`, and reports to the epic.

## Deviations

- Added a `pr-plan` command to `maestro-task-status.cjs` (logic in `landing-pr.ts`). It prints `PR-READY`, or `PR-STOPPED (missing-base|missing-skill)` naming the skill and `pr_skill`, and exits 1. This is how the missing-skill and missing-base stops become testable.
- Added `lib/maestro-skill-availability.cjs` to both install manifests, since `pr-plan` needs it in a project-local install.
- The pr-opened status.json write dirtying main before the user's pull is handled in prose only (discard that one file with `git checkout`, pull, `mark-merged --merged-as <sha>`). There is no code fix.
- `mark-merged` does not remove the worktree or branch (only `merge` does). They survive while the PR is open, as required. A follow-up may be wanted.

## Decisions

- Both landing skills are excluded from the Maestro end list, compared by bare name.
- The push question starts with `Push`, so the commit/merge review gate does not catch it. It always asks the user in-session, never a manager record.
- A clean worktree is required before `create-pr`, so its pre-commit sweep only has the task's work.
- Installed `git` plugin 0.5.4 has the `base:` argument. It does not say it is invocable by another skill; the skill checks the PR base with `gh pr view` when available.

## Touches

- `plugins/maestro/skills/land-the-task-with-pr/` (new), `land-the-task/SKILL.md`, `maestro-manager/SKILL.md` (a separate "A pull request was merged" section, merge paragraph untouched), `templates/maestro/SKILL.md`
- `apps/maestro`: `core/{config,types,skill-lists,install,landing-pr}.ts`, `main/ipc.ts`, `shared/ipc.ts`, `routes/maestro.tsx`, `pr-skill-picker.tsx`, `landing-skill.ts`
- `plugin.json` 0.16.0; regenerated libs

## Sibling impact

- 209 edits `merge` and `rebase`, the libs and the manager merge paragraph. This work stays out of those, so the rebase should be mechanical.
- The `.claude/scripts` mirrors need `pnpm refresh:runtime` (user step).

## Questions

- Is prose-only handling of the status.json pull conflict acceptable, or should a code fix be queued as a follow-up ticket?
- Should `mark-merged` also remove the worktree and branch (follow-up)?
