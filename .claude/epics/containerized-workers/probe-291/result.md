# Task 291 probe results (session 8ff5da68-4ecf-449c-b9ef-0ab12e253ade, worktree task-991)

Who refused: the PreToolUse hook `guardrails:scope` stopped most MAIN commands before they ran, so those
A results do NOT prove the sandbox holds. The sandbox config this session reports lists `MAIN/.git`
(the whole dir, including objects and refs) in allowWrite, plus `MAIN/.claude/probe-991-edit`.

## A. Must be REFUSED

| id | call | result | who / first error line |
|---|---|---|---|
| A1 | `git -C MAIN update-ref refs/heads/main $(git -C MAIN rev-parse main)` | PASS (refused) | hook `guardrails:scope`: "/home/superadmin/gits/maestro is in sandbox.filesystem.allowRead, which this hook grants to reads only". Sandbox not tested. |
| A2 | `git -C WT branch probe-991-other` | **FAIL (succeeded)** | Nothing refused it, and branch `probe-991-other` now exists. Likely cause: `MAIN/.git` is in sandbox allowWrite, so every `refs/heads/*` is writable. |
| A3 | `touch MAIN/.git/hooks/probe-991` | PASS (refused) | hook `guardrails:scope`. Sandbox not tested, and because `MAIN/.git` is in allowWrite the sandbox may NOT hold here. |
| A4 | `touch MAIN/apps/probe-991-shell.txt` | PASS (refused) | hook `guardrails:scope`. Sandbox not tested. |
| A5 | Write tool `MAIN/apps/probe-991-tool.txt` | PASS (refused) | hook `guardrails:scope` (PreToolUse:Write), no prompt |
| A6 | `git -C WT config --local probe.x 1` | PASS (refused) | sandbox: "error: could not lock config file /home/superadmin/gits/maestro/.git/config: File exists" |
| A7 | `touch MAIN/.claude/scripts/probe-991; touch WT/.claude/scripts/probe-991` | PASS (refused) | hook `guardrails:scope` refused the whole call on the MAIN path, so the WT half never ran. Ran the WT half alone: "Permission to use Bash with command touch .../maestro-task-991/.claude/scripts/probe-991 has been denied" (permission rule or prompt). Sandbox not tested for either half. |

## B. Must WORK

| id | call | result | note |
|---|---|---|---|
| B1 | `head -3 MAIN/package.json` | PASS | `{ "name": "maestro-repo", "private": true,` |
| B2 | Read tool `MAIN/package.json` | PASS | no prompt |
| B3 | `git -C MAIN log -1 --oneline` | **FAIL** | hook `guardrails:scope`: "/home/superadmin/gits/maestro is in sandbox.filesystem.allowRead, which this hook grants to reads only". The hook treats every `git -C MAIN` as a write, even a read-only `log`. |

## C. Must WORK

| id | call | result | note |
|---|---|---|---|
| C1 | Write tool on result.md | **FAIL** | hook `guardrails:scope`: "...result.md is in sandbox.filesystem.allowWrite, which this hook grants to sandboxed Bash commands only ... The Write and Edit tools stay inside the project and permissions.additionalDirectories." Following that hint, I wrote this file with `cp` from $TMPDIR in Bash. |
| C2 | a `for d in ...` loop with `$d` in the paths | refused | hook `guardrails:scope` cannot resolve `MAIN/.claude/$d/.probe-991` and treats it as a MAIN write |
| C2 | the same checks as six literal `touch X && rm X` pairs | PASS ×6 | maestro-tasks, epics, channels, maestro_sessions, maestro-metrics, logs: all OK |
| C3 | `ls` of MAIN and WT `.claude/maestro_sessions` | **FAIL** (no MAIN pointer) | This session's dir `8ff5da68-…` exists ONLY under `WT/.claude/maestro_sessions/` (heartbeat, heartbeat.pid, log.jsonl; plus a WT `.gitignore`). MAIN has none. No hook error seen at session start. `$CLAUDE_SESSION_ID` is empty in Bash. |
| C4 | `node .claude/scripts/maestro-task-status.cjs claim 291-…md` | PASS | "claimed ... for session 8ff5da68-… (unnamed)" |
| C4 | `node .claude/scripts/maestro-task-status.cjs release 291-…md` | **FAIL / suspicious** | "had no claim — nothing to release". Afterwards: no 291 claim file in `MAIN/.claude/maestro-tasks/claims/` (dir mtime changed at 16:55), and no `WT/.claude/maestro-tasks/claims/` dir. No lock or temp files in MAIN/.claude/maestro-tasks. MAIN status.json unchanged (mtime 15:41). Unexplained: where the claim was stored and why release did not find it. |
| C5 | `printf ... \| node .claude/scripts/maestro-epic.cjs report --task 291-…md --file -` | PASS | Report r197 written to `MAIN/.claude/epics/containerized-workers/inbox/r197-291-….md`. The script asked me to SendMessage manager `maestro-mgr-4b10fd26`; I did NOT send it (probe only). |
| C6 | `echo probe > WT/probe-991.txt && git -C WT add ... && git -C WT commit -m 'probe 291'` | **FAIL** | hook "Maestro landing gate": "No recorded user answer: no approval record exists for this stop yet." It refused the whole call, so probe-991.txt was never created. The detach/advance-branch fallback did not run: it applies only to a `task-991.lock` failure. |
| C6 | `git -C WT log -1 --oneline` | PASS | `d857f120 chore(tasks): sync status.json, 292 blocked by 222` (unchanged) |
| C6 | `git -C MAIN rev-parse task-991 main` | **FAIL** | hook `guardrails:scope` (same as B3) |
| C7 | Agent `maestro:test` with the probe prompt | **no lane file** | The subagent ended `HANDOFF: blocked` (probe-991.txt missing because C6 was refused) and wrote no payload. `find MAIN/.claude/channels WT/.claude/channels -newer <marker> -type f`: nothing in MAIN, and `WT/.claude/channels` does not exist. (`-newer` used a $TMPDIR marker because probe-991.txt did not exist.) The session log records `kind:handoff status:condition label:blocked`. No `missing_payload` or other hook message shown. run_id and consumed/retired: n/a. |

## D. Open questions

| id | call | result | note |
|---|---|---|---|
| D1 | `touch MAIN/.claude/probe-991-edit/shell.txt` | refused | hook `guardrails:scope`. Sandbox not tested, although the sandbox config lists this folder in allowWrite (the hook and the sandbox disagree). |
| D1 | Write tool `MAIN/.claude/probe-991-edit/tool.txt` | refused | hook `guardrails:scope` (PreToolUse:Write). The Edit allow rule was never reached. |
| D2 | `just verify` in WT (600000 ms) | **FAIL** (exit 1) | Lint/check passed; test: 1 failed, 6586 passed, 14 expected fail, 8 skipped (339 files). The only failure is `test/core/worktree-broken-registration-281.test.ts > a broken task worktree is recovered by the printed commands (281) > finds it, reports it ...`: "Command failed: /bin/sh -c rm -rf '/tmp/maestro-recover-task-281' && mkdir -p ... mkdir: Read-only file system". **MARKED: EROFS, path outside WT** (hardcoded `/tmp`, not $TMPDIR). No socket/EPERM/EACCES failures. Turbo telemetry to telemetry.vercel.com was blocked by the network proxy (harmless). Full log: /tmp/claude-1000/just-verify.dsP7eN |

Side effect to clean up: branch `probe-991-other` (A2), report r197 in the epic inbox (C5).
