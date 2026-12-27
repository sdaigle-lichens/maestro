# Settled decisions: manager-sidebar

Moved from `EPIC.md` once every task they name had merged.

## Decisions

- **A picked option sends `<number>. <option text>`** (user decision, 2026-12-18, task 362).
- **Worker clean-up needed the user until task 271 landed** (containerized-workers epic). No longer
  true: after 362's merge on 2026-12-26 the manager closed the worker, removed its worktree and
  branch, and ran the prune itself.

## Merged rows of the merge plan

| Order | Task | Base | Shared surfaces with siblings |
| --- | --- | --- | --- |
| 1 | 266 plain-question setting + hook | main | marker constant (owner); plugin.json, generated libs, `.claude/scripts` mirrors (other epics: 212, 213, 217); IPC files |
| 2 | 267 managers rail | main after 266 merged | herdr module (owner); `agent-sdk.ts`; IPC files; `__root.tsx`; isolation test |
| 3 | 268 manager page | main after 267 merged | managers + herdr modules; IPC files; route tree |
| 4 | 269 approval/permission buttons | main after 268 merged | manager page; managers + herdr modules; IPC files — merges before 270 |
| 5 | 270 reply-box easy wins | main after 268 merged | reply box component; IPC files — merges after 269, rebases onto it |
| 6 | 362 arrow-key options for a plain question | main | `managers.ts`; manager page; page payload types — merged 2026-12-26 as `429458ec` |
