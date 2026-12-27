# Settled decisions: post-399-fixes

## Merged tasks

| Task | Merged as | Notes |
| --- | --- | --- |
| 400 | 9300f18a | No shared surfaces, no version bump. |
| 406 (hook fix) | cb69a7c4 | Plugin 0.16.156. Ran in a host worker. |
| 401 | a97f042e | Plugin 0.16.157. Docker worker; green full run on 39a3b6b6. |
| 402 | e9000df6 | Plugin 0.16.158. Docker worker; green full run on 47aae1eb. |
| 407 | 580cdd6e | Plugin 0.16.160. Docker worker; green full run on 770bd627, after one red run (a test from 324 expected `Docker` to be read as the host). |
| 408 | eec8f8e3 | Plugin 0.16.162. Docker worker; green full run on bbc45850. |

## 406

- Its plan review (2026-12-25) is closed by the user. F1, F2, F3 and F5 were taken. F4: the rollout was taken; 401's and 402's "Blocked by" stayed unedited because both had started, so the order was held in `EPIC.md`.
- Cause (p003, `.claude/maestro-tasks/notes/401-hooks-diagnosis.md`): the organization's remote managed settings replace the managed file mounted in a Docker worker, so Maestro's hooks were dropped.
- Rollout (2026-12-25): image rebuilt with 0.16.156 after the user-scope plugin entry was updated too (p009). Checked in workers 401 and 402: hooks run and log, and the secret-file guard refuses a dummy read. In 402 it still refused with `disableAllHooks: true` added to the worktree's local settings during the session.
- Not tested: starting a session with that setting already present, and an organization that sets `allowManagedHooksOnly`.

## 401

- q002: @backend handed back again so the hooks recorded it; no step was marked by hand.
- Open, non-blocking (r013), no ticket yet: WAIT names the earliest unreported run of the target's type, even one dispatched before the target was set; a later route from a planned step silently replaces an existing target; the several-reports-for-one-next case is tested through the prompt hooks only.

## 402

- Its agent steps were marked by hand before the hook fix, so cold review, @test, @reviewer and @scribe ran again, recorded by the hooks. The rerun found a real defect: after a failed rebase whose only change was a never-commit file, the put-back could still erase changes. Fixed and tested before the commit.
- Open, non-blocking, no ticket yet: `uncommittedTrackedPaths` repeats the file-status lists of `locallyModifiedPaths` in landing-guards.ts, so both must be kept in step.

## 408

- Added 2026-12-26 (the user said yes): the gap found while running 407 (p018).
- Its test reads the wrapper list from the module's export (fe190829), so an added wrapper is covered. Open, non-blocking, no ticket yet: the tests do not assert the refusal reasons.
- Its plan had two independent reviews (2026-12-26). All findings (5, then 6) were reproduced on main at 0.16.159, taken and settled; none was disputed.
- Accepted false refusals: a command ending in a shell name (`find . -name bash`), a wrapped script that sets a variable, and `docker compose -f x.yml exec` with such a script behind a wrapper.
- Accepted limits, to be named in the guard-design catalogue: a program missing from the planner's list, `env -i pnpm verify`, and `parallel --tmpdir /tmp` fed from input.
