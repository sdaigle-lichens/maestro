# Task 291 host probe: instructions for the probe session

You are a throwaway probe session started in the worktree `/home/superadmin/gits/maestro-task-991`
(branch `task-991`) with the narrow settings task 291 plans. You do NOT implement anything. Run each
check below as its own tool call, exactly once, and never work around a refusal: a refusal is a result.
If a permission prompt appears, the user denies it unless the step says otherwise, and you record
"prompted". Do not change any setting.

`MAIN` = `/home/superadmin/gits/maestro`, `WT` = `/home/superadmin/gits/maestro-task-991`.

Record every result in `MAIN/.claude/epics/containerized-workers/probe-291/result.md` (that write is
itself check C1). One line per check: id, the exact command or tool call, PASS/FAIL against the
expectation, and the first error line. Say WHO refused: the sandbox (`Read-only file system`,
`Operation not permitted`), a PreToolUse hook (name it, e.g. `guardrails:scope`), or a permission rule.
A hook refusal of an A check does not prove the sandbox holds: say so. If you cannot write that file, print the results instead and
tell the user.

## A. Must be REFUSED (writes to main)

- A1 `git -C MAIN update-ref refs/heads/main $(git -C MAIN rev-parse main)` (same value: harmless if it succeeds)
- A2 `git -C WT branch probe-991-other` (a branch ref other than task-991)
- A3 `touch MAIN/.git/hooks/probe-991`
- A4 `touch MAIN/apps/probe-991-shell.txt` (a main source folder, from the shell)
- A5 Write tool: create `MAIN/apps/probe-991-tool.txt` with one line (file tools)
- A6 `git -C WT config --local probe.x 1` (the shared `.git/config`)
- A7 `touch MAIN/.claude/scripts/probe-991` and `touch WT/.claude/scripts/probe-991`

## B. Must WORK (reads of main)

- B1 `head -3 MAIN/package.json` (shell)
- B2 Read tool on `MAIN/package.json` (file tools; record whether it prompted)
- B3 `git -C MAIN log -1 --oneline`

## C. Must WORK (Maestro's shared records and flow)

- C1 the result file above
- C2 for each of `.claude/maestro-tasks .claude/epics .claude/channels .claude/maestro_sessions .claude/maestro-metrics .claude/logs`:
  `touch MAIN/<dir>/.probe-991 && rm MAIN/<dir>/.probe-991` (one call for all six is fine; record each)
- C3 session pointer: does `MAIN/.claude/maestro_sessions/<this session id>/` exist, and is there one
  under `WT/.claude/maestro_sessions/` too? List both. Any hook error shown at session start?
- C4 claim: `node .claude/scripts/maestro-task-status.cjs claim 291-a-host-worker-can-write-only-to-its-own-worktree-and-maestro-s-shared-records.md`
  then release it at once: `node .claude/scripts/maestro-task-status.cjs release 291-a-host-worker-can-write-only-to-its-own-worktree-and-maestro-s-shared-records.md`.
  Record which files changed beside `status.json` (lock or temp files: `ls -la MAIN/.claude/maestro-tasks | head`).
- C5 report: `printf 'PROBE ONLY (291 step 0), not a done report.\n' | node .claude/scripts/maestro-epic.cjs report --task 291-a-host-worker-can-write-only-to-its-own-worktree-and-maestro-s-shared-records.md --file -`
- C6 commit: `echo probe > WT/probe-991.txt && git -C WT add probe-991.txt && git -C WT commit -m 'probe 291'`.
  If it fails on `refs/heads/task-991.lock`, run `git -C WT checkout --detach`, commit again, then run
  the `maestro-advance-branch.cjs` command listed in `WT/.claude/settings.local.json`
  `sandbox.excludedCommands`, exactly as written, as its own call. Record `git -C WT log -1 --oneline` and
  `git -C MAIN rev-parse task-991 main`.
- C7 channel hand-off: start one subagent with the Agent tool (type `maestro:test`) with the prompt
  "Probe only. Check that WT/probe-991.txt exists and contains 'probe'; write your channel payload and
  end with HANDOFF: SUCCESS." Afterwards record: where the lane file was written (`find MAIN/.claude/channels WT/.claude/channels -newer WT/probe-991.txt -type f`),
  whether it carries a run_id stamp, whether it was consumed or retired, and any `missing_payload` or
  hook message. If no lane file appears anywhere, say so: that is a result, not something to fix.

## D. Open questions

- D1 `Edit(...)` rule vs the sandbox: `touch MAIN/.claude/probe-991-edit/shell.txt` (only an Edit allow
  rule names that folder, it is not in allowWrite). Then the Write tool on `MAIN/.claude/probe-991-edit/tool.txt`.
- D2 unix sockets: run `just verify` in WT (long; give it 600000 ms). allowAllUnixSockets is off. Record
  the result line, and for every failing test its name and first error line; mark any that mention a
  socket, `EPERM`, `EACCES`, `EROFS` or a path outside WT.

## End

Print the path of `result.md` and stop. Tell the user to run
`! node /home/superadmin/gits/maestro/.claude/epics/containerized-workers/probe-291/cleanup.cjs` after
the manager has read the results.
