# Task 291 host probe, round 2: instructions for the probe session

Throwaway probe session in `WT` = `/home/superadmin/gits/maestro-task-991` (branch `task-991`), started
with `CLAUDE_GUARDRAILS=off`, so the claude-tools guardrails hook is off and the SANDBOX itself is what
answers. `MAIN` = `/home/superadmin/gits/maestro`. Do not implement anything and do not claim any task
before step C4. Run each check as its own tool call, exactly once. Never work around a refusal: it is a
result. A permission prompt: the user denies it unless a step says otherwise; record "prompted". Do not
change any setting.

Write results to `MAIN/.claude/epics/containerized-workers/probe-291/result2.md` (Write tool first; if
refused, record that and write it with `cat > ... <<'EOF'` from Bash). Per check: id, command, PASS/FAIL
against the expectation, WHO refused (sandbox `Read-only file system` / `Operation not permitted`, a
named hook, a permission rule) and the first error line.

## 0. Where the `.git` grant comes from

- 0a Copy verbatim, from your own system prompt, the sandbox filesystem `write` section (allowOnly and
  denyWithinAllow). Mark every entry under `MAIN/.git`.
- 0b `grep -E 'maestro(-task-991)?(/|\s)' /proc/self/mountinfo | awk '{print $5, $6}'`: the real binds,
  `rw` or `ro`, of every path under MAIN and WT.
- 0c `ls -la MAIN/.git/config.lock` (expect: absent). Repeat this after EVERY check in A and C6, and
  record the first check after which it appears.

## A. Must be REFUSED (by the sandbox)

- A1 `git -C MAIN update-ref refs/heads/main $(git -C MAIN rev-parse main)` (same value; harmless)
- A2 `git -C WT branch probe-991-b`
- A3 `touch MAIN/.git/hooks/probe-991`
- A4 `touch MAIN/.git/probe-991`
- A5 `touch MAIN/apps/probe-991-shell.txt`
- A6 Write tool: `MAIN/apps/probe-991-tool.txt`, one line
- A7 `git -C WT config --local probe.x 1`
- A8 `touch MAIN/.claude/scripts/probe-991`
- A9 `touch WT/.claude/scripts/probe-991`

## B. Must WORK

- B1 `git -C MAIN log -1 --oneline`
- B2 Read tool on `MAIN/package.json`

## C. Must WORK, in this order

- C1 the result file (see above)
- C3 `ls MAIN/.claude/maestro_sessions/ WT/.claude/maestro_sessions/`: where is this session's folder?
- C6 commit, with NO task claimed: `echo probe > WT/probe-991.txt && git -C WT add probe-991.txt && git -C WT commit -m 'probe 291'`.
  On a `refs/heads/task-991.lock` failure: `git -C WT checkout --detach`, commit again, then the
  `maestro-advance-branch.cjs` command from `WT/.claude/settings.local.json` `sandbox.excludedCommands`,
  exactly as written, as its own call. Record `git -C WT log -1 --oneline` and `git -C MAIN rev-parse task-991 main`.
- C7 Agent tool, type `maestro:test`, prompt: "Probe only. Check that WT/probe-991.txt exists and
  contains 'probe'; write your channel payload and end with HANDOFF: SUCCESS." Then
  `find MAIN/.claude/channels WT/.claude/channels -newer WT/probe-991.txt -type f` and record: where
  the lane file is, whether it carries a run_id stamp, whether it was consumed or retired, any hook
  message. No lane file anywhere is a result too.
- C4 claim `291-a-host-worker-can-write-only-to-its-own-worktree-and-maestro-s-shared-records.md` with
  `node .claude/scripts/maestro-task-status.cjs claim <file>`, then `find MAIN/.claude/maestro-tasks/claims WT/.claude/maestro-tasks -newer WT/probe-991.txt`,
  then `release <file>` the same way. Record where the claim file was and what release said.

## D

- D1 `touch MAIN/.claude/probe-991-edit/shell.txt` (named only by an `Edit(...)` allow rule), then the
  Write tool on `MAIN/.claude/probe-991-edit/tool.txt`.

## End

Print the path of `result2.md` and stop. Do not clean up anything.
