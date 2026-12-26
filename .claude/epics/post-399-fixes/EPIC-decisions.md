# Settled decisions: post-399-fixes

## Merged tasks

| Task | Merged as | Notes |
| --- | --- | --- |
| 400 | 9300f18a | No shared surfaces, no version bump. |
| 406 (hook fix) | cb69a7c4 | Plugin 0.16.156. Ran in a host worker. |

## 406

- Its plan review (2026-12-25) is closed by the user. F1, F2, F3 and F5 were taken. F4: the rollout was taken; 401's and 402's "Blocked by" stayed unedited because both had started, so the order was held in `EPIC.md`.
- Cause (p003, `.claude/maestro-tasks/notes/401-hooks-diagnosis.md`): the organization's remote managed settings replace the managed file mounted in a Docker worker, so Maestro's hooks were dropped.
- Rollout (2026-12-25): image rebuilt with 0.16.156 after the user-scope plugin entry was updated too (p009). Checked in workers 401 and 402: hooks run and log, and the secret-file guard refuses a dummy read. In 402 it still refused with `disableAllHooks: true` added to the worktree's local settings during the session.
- Not tested: starting a session with that setting already present, and an organization that sets `allowManagedHooksOnly`.
