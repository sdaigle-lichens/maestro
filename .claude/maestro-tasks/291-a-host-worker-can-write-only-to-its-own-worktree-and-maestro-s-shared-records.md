# The docs say a host worker is not isolated from the main checkout, and a Docker worker is the isolated runtime

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Rewritten 2026-12-11 with the user. This task first planned to narrow what a host worker can write. Three rounds of a live host probe showed that settings cannot do it (results in `## Manager direction`), so it is now documentation only: no change to the prepare command, the commit grant or any guard. The file keeps its old name because other tasks refer to it.

Say plainly, wherever a reader chooses or runs a worker, that a host worker is not isolated and a Docker worker is the isolated runtime. Find existing text that claims or implies a host worker can write only its own worktree, and correct it. That includes user-facing messages in source code and the app's text about the worker runtime; if a message changes, it is a code change with its tests.

**What the docs must state:**
- A host worker's session can write the main checkout's branches and almost all of its `.git`, because Claude Code itself grants a linked worktree's session the whole shared `.git`. It also merges the main checkout's `.claude/settings.local.json` into the session, so every folder granted there is open to the worker, whatever the worktree's own file says. When one of those folders contains the main checkout, as in this repository, main's source files are writable too. Whether that file's excluded commands are merged the same way was not tested: say so.
- The worktree's settings file holds 218's commit grant. It is not a boundary.
- Use a host worker only for a task you trust with the main checkout. Use a Docker worker when isolation matters.

**What the developer docs must also record, so nobody retries it:** write denies on the main checkout and its `.git` override every narrower allow beneath them, so the worker can no longer write the shared records or commit; `--setting-sources user,project` drops main's local settings but also the worktree's, and the `.git` grant stays; an `Edit(...)` allow rule is also a sandbox write grant; `denyWrite` binds the shell, not the Write and Edit tools. Say that this was observed on Linux with the Claude Code version of 2026-12-11 and may change. Denying only named source folders was not tested; it would guard against accidents, not isolate.

## Acceptance criteria

- [ ] The published docs that describe worker runtimes and the sandbox state that a host worker is not isolated from the main checkout, what it can write, and that Docker is the isolated runtime
- [ ] The developer docs record the probe's findings and the rejected approaches, with the platform and date, and mark what was not tested
- [ ] No doc, skill, message or app text still says or implies that a host worker can write only its own worktree; the done report lists the places searched and changed
- [ ] The documented commit flow is the one 293 merged
- [ ] No behaviour changes: the prepare command's grant, the guards and the Docker launcher are untouched
- [ ] Maestro plugin patch bump; if a generated or mirrored file changed, the user ran `pnpm refresh:runtime` and the parity test passes; full suite green

## Touched surfaces

- plugins/maestro/skills/maestro-install/references/sandbox.md, plugins/maestro/skills/maestro-manager/SKILL.md
- .claude/skills/{task-queue,maestro-architecture,guard-design} (worker and sandbox notes)
- the app's worker-runtime text on the /maestro page, only if it implies isolation
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- Order: starts after 293 merges, so the docs describe its corrected commit flow (not a hard blocker). Shares the manager, task-queue and maestro-architecture skills with 222, 288, 293 and 294: whoever merges later rebases and re-bumps

## Manager direction

**Decision (user, 2026-12-11, after round 3 and a second plan review): documentation only.** Below is the probe record the docs are written from. "The plan", "this ticket's narrow list" and the HOLD decision refer to the earlier version of this task. Finding 6 is corrected here: the session folder in the worktree is the intended design (`074`), with a pointer in main that the first task command writes. The check ran before that command. Finding 2's note that `.claude/scripts` is protected by Claude Code is unproven: Maestro's own `denyWrite` names it too.

**Step 0 host probe result (2026-12-11, two rounds; files in `.claude/epics/containerized-workers/probe-291/`, `result.md` and `result2.md`).** Throwaway worktree `maestro-task-991`, its `settings.local.json` cut to this ticket's narrow list (verified unchanged on disk), session started inside it with the user's login; round 2 with the guardrails hook off so the sandbox answered. It CONTRADICTS the plan:

1. **The worktree's own settings do not decide the sandbox.** The session's sandbox write list also held `~/gits` (as an additional working directory), the pnpm store, the herdr socket and both worker caches: exactly the main checkout's `.claude/settings.local.json`, which was never copied into the worktree's narrowed file. It also listed `MAIN/.claude/settings.local.json` among its protected settings files. Assumed, unverified: Claude Code loads the main checkout's local settings for a session in a linked worktree, and lists merge.
2. **Claude Code itself grants the whole common `.git`.** `MAIN/.git` was in the write list with no settings entry naming it (assumed: added for a linked worktree). Result: `git update-ref refs/heads/main` (A1), a new branch (A2) and a file in `MAIN/.git` (A4) all succeeded. Only `.git/hooks`, `.git/config` and `.claude/scripts` stayed read-only (Claude Code's own protections).
3. Main source files were writable from the shell and the Write tool (A5, A6), through `~/gits`.
4. Reads of main work (shell, Read tool, `git -C MAIN log`). The six shared-record folders are writable. The claim file lands in main's `claims/` and the release finds it.
5. **Commit:** `git commit` failed with `fatal: couldn't set 'refs/heads/task-991'` (not the `.lock` message 218 documents; the ref is its own rw bind). 218's detached-HEAD plus advance-branch fallback was not run in the probe.
6. **Channels (separate bug, not this ticket's):** the test agent's lane file was written to `WT/.claude/channels/session-<id>/...`, stamped with a run_id, nothing in main's `.claude/channels`. The session folder was also written only in `WT/.claude/maestro_sessions`, none in main.
7. `just verify` with `allowAllUnixSockets` off: one failure only, `worktree-broken-registration-281.test.ts` writing a hardcoded `/tmp` path (EROFS). No socket failures: the switch is not needed by the tests.
8. `Edit(...)` allow rule for a folder: that folder appeared in the sandbox write list, and shell and Write tool both wrote it. An Edit allow rule IS a sandbox write grant.
9. Side finding: the empty read-only `.git/config.lock` on the host is Claude Code's sandbox placeholder for a protected name (a `/dev/null` bind inside the session), left on disk by sandboxed worktree sessions (reappeared at 17:23 after round 2).

**Decision (user, 2026-12-11, after a plan-reviewer re-read of both rounds): HOLD. Do not build "What to build" as written.** Narrowing the worktree's own `settings.local.json` does not narrow the sandbox (finding 1), so tests on that file's contents would pass while the worker stays wide. Next:
1. A separate ticket fixes 218's commit guidance and test model (finding 5).
2. A separate ticket fixes the channel and session-folder split (finding 6), the one 292 expects.
3. A probe round 3, run by the user, tests whether write denies in the worktree's file hold: deny the main checkout and `MAIN/.git`, re-allow the six shared-record folders, `worktrees/<wt>`, `objects` and the task's own ref, plus `Edit(...)` permission denies for main. It also checks where cause 1 comes from (main's local settings tier) and whether Claude Code grants a common `.git` with no local settings anywhere.
   - If the denies hold: 291 is rewritten around them, and the narrowing and the main-local-file refusal are dropped.
   - If not: 291 becomes documentation that host workers are not isolated, and Docker workers are the isolated runtime. The user decides on lifting the epic's host-worker hold and unblocking 222.

**Probe round 3 result (2026-12-11; S1a, S1b, S2, S3, instructions in `probe-291/PROMPT3.md`):**
- Both causes show in a scratch repository's displayed write list (its shell commands could not run, so no write was tried there; real writes to `.git` were proven in round 2). A worktree session loads the main checkout's `settings.local.json` as well as its own and merges the lists (both markers were in the write list). Claude Code grants the whole common `.git` with no settings entry naming it.
- `--setting-sources user,project` drops both local files, the worktree's included, but the whole `.git` grant stays.
- `denyWrite` on the main checkout and `MAIN/.git` refuses shell writes to main's ref, new branches and `.git`. Main's source is inferred: the permission layer refused that check before the sandbox did. It does not bind the file tools: the Write tool still wrote into `MAIN/.claude/epics`. It also overrides every narrower allow beneath it: the six shared-record folders were read-only from the shell, and so was `worktrees/maestro-task-992`, so `git add` and the detached commit both failed. These broad denies cannot be used.
- Permission denies `Edit(//MAIN/apps/**)` refused the Write tool, and a Bash `touch` naming the path. Scripts and interpreters were not tested, so this is not a shell barrier.
- Another repository under `~/gits` stayed writable.
- Not tested: denying only named existing paths (main's source folders, `refs/heads/main`, `HEAD`, `packed-refs`) while leaving the shared records and the task's git paths alone.

## Blocked by

- `256-a-docker-worker-cannot-write-into-the-main-checkout-except-its-shared-records-and-its-scribe-stamp-lands-in-its-own-worktree.md`
