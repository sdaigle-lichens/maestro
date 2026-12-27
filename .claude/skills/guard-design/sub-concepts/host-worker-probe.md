# Host worker isolation: probe record (2026-12-11)

The one home for what the host-worker probe found. `task-queue`, `maestro-architecture` and `workers-and-landing` link here.

**Verdict:** a host worker is not isolated from the main checkout. Its sandbox does not keep it to its own worktree. Use a Docker worker when isolation matters (its read-only mount is the isolation). Published wording: `plugins/maestro/skills/maestro-install/references/sandbox.md`, "A host worker is not isolated from the main checkout".

**Platform and date:** Linux, the Claude Code version of 2026-12-11. May change.

**Setup:** a throwaway worktree (`maestro-task-991` in rounds 1 and 2, `maestro-task-992` in round 3) with its `settings.local.json` narrowed, and a session started inside it with the user's login. Round 2 ran with the guardrails hook off so the sandbox answered. Records: `.claude/epics/containerized-workers/probe-291/` (`result.md`, `result2.md`, `round3-results/`).

## Observed

| Finding | Round |
| --- | --- |
| The worktree session loads main's `settings.local.json` as well as its own, and merges the lists: both files' markers were in the displayed write list. The narrowed worktree file did not narrow the sandbox. | 1, 3 |
| Claude Code grants the whole common `.git`, with no settings entry naming it. `git update-ref refs/heads/main`, a new branch and a new file in `MAIN/.git` all succeeded. The displayed write list held `MAIN/.git` and `~/gits`. | 2 |
| Main's source files were writable from the shell and the Write tool, through the `~/gits` grant. | 2 (A5, A6) |
| `.git/hooks`, `.git/config` and `.claude/scripts` stayed read-only (mount list). The source was not shown: see Unproven. | 2 |
| Main work is readable. The shared-record folders (`maestro-tasks`, `epics`, `maestro_sessions`, `maestro-metrics`, `logs`, `channels`) are writable, and the claim file lands in main's `claims/`. | 2 |
| `git commit` on the task branch fails with `fatal: couldn't set 'refs/heads/task-991'`: the granted ref is its own bind mount. See `task-claims.md` (`218`, `293`). | 2 |
| `just verify` with `allowAllUnixSockets` off: one failure, a test writing a hardcoded `/tmp` path (EROFS). No socket failures. | 2 |
| An `Edit(...)` allow rule for a folder is also a sandbox write grant: the folder joined the write list, and the shell and the Write tool both wrote it. | 1 |
| `denyWrite` on the main checkout and `MAIN/.git` refuses shell writes to main's ref, new branches and `.git`. It does not bind the Write tool, which still wrote into `MAIN/.claude/epics`. | 3 |
| Permission denies `Edit(//MAIN/apps/**)` refused the Write tool and a Bash `touch` naming the path. | 3 |
| `--setting-sources user,project` drops both local files, the worktree's included. The whole `.git` grant stays (displayed write list). | 3 |
| Another repository under `~/gits` stayed writable. | 3 |
| An empty, read-only `.git/config.lock` appeared in main: the sandbox placeholder for a protected name, left by sandboxed worktree sessions. | 2 |
| A worktree agent's channel file was written under `WT/.claude/channels/session-<id>/`, not main's. The session folder in the worktree is the intended design (`074`); the channel path is a separate bug. | 2 |

The worktree's own `settings.local.json` commit grant (`218`) is not a boundary. Claude Code's `.git` grant does not come from that file.

## Inferred (not probed)

Claude Code merges main's `settings.local.json` at session start, so a grant added to main's file after prepare reaches the worker. Prepare reads main's local settings once, when it seeds the worktree file. Only the merged write list was seen, not the merge itself.

## Unproven

That Claude Code itself protects `.claude/scripts`. Maestro's own `denyWrite` names it too, so the probe cannot tell the two apart. The same goes for the source of the `.git/hooks` and `.git/config` read-only binds.

## Not tested

- macOS, and Claude Code versions other than 2026-12-11.
- Whether main's `excludedCommands` are merged into a host worker session. The seed copies them into the worktree file (`204`), so count on them being there.
- Denying only named existing paths (main's source folders, `refs/heads/main`, `HEAD`, `packed-refs`) while the shared records and the task's git paths stay open. It would guard against accidents, not isolate.
- Scripts and interpreters under `Edit(...)` permission denies. Only the Write tool and a `touch` were tried, so these denies are not a shell barrier.
- The detached-HEAD commit with the `advance-branch` helper inside this probe.

## Rejected approaches (do not retry)

| Approach | Result | Round |
| --- | --- | --- |
| Narrow the worktree's `settings.local.json` to the task's own grants | Main's grants still reached the sandbox write list. The file was verified unchanged on disk: it does not decide the sandbox. | 1 |
| `denyWrite` on the main checkout and `MAIN/.git` | Overrides every narrower allow beneath it. The shared records became read-only from the shell, and `worktrees/<wt>` too, so `git add` and the commit failed. The Write tool still wrote. | 3 |
| `--setting-sources user,project` | The whole `.git` grant stays. | 3 |
| `Edit(...)` allow rules to keep a folder narrow | An allow rule is a sandbox write grant, so it widens rather than limits. | 1 |
| `Edit(...)` permission denies on main as a shell barrier | Refused the Write tool and a `touch` only. | 3 |

Task 291 is therefore documentation only: no change to the prepare command, the commit grant or any guard. Run a new probe before retrying a rejected or untested approach.
