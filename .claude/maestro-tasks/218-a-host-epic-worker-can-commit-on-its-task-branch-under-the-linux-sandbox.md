# A host epic worker can commit on its task branch under the Linux sandbox

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A host epic worker prepared with the worker-worktree command (task 204's commit grant written into the worktree's own gitignored settings.local.json) and launched from its worktree must be able to commit on its task branch from inside Claude Code's sandbox on Linux (bubblewrap), with no hand commit by the user. Today it can't: reported from code-graph's epic concept-skills-auto-update (tasks 091 and 092, Linux, bubblewrap, relayed as note n019), both workers' commits failed because the sandbox blocked the update of refs/heads/task-NNN, and the user committed by hand both times.

Verified: the grant is built in the plugin's maestro-task-status.cjs (the worker-worktree prepare path). It allows writing the worktree's git directory, the shared objects folder, the branch ref file refs/heads/task-NNN, refs/heads/task-NNN.lock and the branch reflog, denies the worktree's config.worktree, gitdir and commondir, and deliberately does not grant packed-refs (it holds every branch).

Assumed, unverified (confirm first, on Linux with the sandbox on, before designing the fix): bubblewrap can only bind paths that exist when the sandbox starts, so the not-yet-existing task-NNN.lock grant has no effect, and git creates that lock inside refs/heads/ (not writable) and renames it over the ref, so file-level grants cannot work. The same may hold for the reflog of a branch with no reflog file yet, and for the ref file itself on a branch that is packed or new. Also check how macOS (Seatbelt) behaves, so the fix keeps working there.

The fix must keep the grant's intent: a worker can move only its own task branch, never main or another task's branch, and never packed-refs or the worktree's config, gitdir or commondir. Granting all of refs/heads/ would let a worker move main; if that turns out to be the only working option on Linux, stop and ask the manager and the user before taking it, and name what else protects main (for example the existing guard hooks). Candidate directions to weigh (not prescribed): creating the lock and reflog paths before the sandbox starts so they can be bound, a ref layout or git setting that keeps the branch's writes inside a path the grant can cover, or a narrow excluded helper command that performs only the ref update for that branch.

Also: tests for the grant (the paths written, including any pre-created ones) and, where the sandbox is available, a check that a commit on the task branch succeeds and an update of main is refused; a plugin version bump (patch); any regenerated libs and their .claude/scripts mirrors; and the docs that describe the grant (maestro-manager skill, the task-queue and maestro-architecture skills). A worker without the sandbox may not be able to run the live Linux check: the done report then gives the user exact host steps.

## Acceptance criteria

- [ ] The root cause is confirmed on Linux with the sandbox on (or the hypothesis is refuted and the real cause named) before the fix is chosen
- [ ] A host worker prepared with worker-worktree and launched from its worktree commits on its task branch under the Linux bubblewrap sandbox without a hand commit, including the first commit on a new branch
- [ ] The worker still cannot move main or another branch, write packed-refs, or write the worktree's config.worktree, gitdir or commondir
- [ ] macOS behaviour is unchanged or explicitly checked
- [ ] Re-running the prepare command stays idempotent and keeps existing local settings
- [ ] Tests cover the grant's written paths and, where the sandbox is available, a successful task-branch commit and a refused main update; the full suite is green
- [ ] The plugin version is bumped (patch), any libs are regenerated, parity passes, and the docs describing the grant are updated
- [ ] The done report gives exact host steps to verify the commit live on Linux if the worker could not

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs (worker-worktree prepare, commit grant)
- any plugin-entries source and generated plugins/maestro/scripts/lib/*.cjs if the grant moves there, plus .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version)
- plugins/maestro/skills/maestro-manager/SKILL.md, .claude/skills/task-queue, .claude/skills/maestro-architecture
- tests under apps/maestro/test
- version and mirrors overlap 216, 217, 213 and multi-epic-coordination 212: merges after 216; whoever merges second rebases and rebuilds

## Manager direction

- Updated in the ticket review (2026-12-10): the 2026-12-04 precondition (the host was macOS, so start only on a Linux host) no longer applies. This project's host is now Linux with the Claude Code sandbox on (`/usr/bin/bwrap`), so a HOST worker here can run the root-cause check itself. A Docker worker still runs with the sandbox off and cannot: run this task as a host worker.
- Of the candidate directions, prefer the narrow helper command if the file-level grant cannot work: it matches the existing pattern of sandbox-excluded `node .claude/scripts/...` commands (as `approval-check` is), and it can refuse any ref but the worker's own `task-NNN`.

## Blocked by

None — can start immediately (216 is merged)

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q029 (2026-12-10T23:24:11.772Z)

Question:

> Blocked at Step 2 for task 218: `maestro-task-status.cjs worktree` stopped before any git step. /home/superadmin/gits/maestro/.git/config.lock is a leftover empty, read-only file (likely a sandbox placeholder). While it exists every git command that writes .git/config fails ("could not lock config file"). Nothing was changed; the command did not delete it.
>
> Needed from the host: if no git command is running, run `rm -f '/home/superadmin/gits/maestro/.git/config.lock'` on the host.
> I will re-run `worktree` once you tell me it is removed. Task 218 is already recorded (workflow Backend) and claimed.

Answer:

> q029: the user removed /home/superadmin/gits/maestro/.git/config.lock on the host at about 18:16 local. The manager confirmed it is absent on the host. Re-run `worktree` after q030 is settled.

### q032 (2026-12-11T01:51:28.648Z)

Question:

> Diagnostic report for q031 follow-up (read-only commands only; worktree not run; nothing deleted).
>
> (1) bwrap: `command -v bwrap` prints nothing (bash: bwrap: command not found, exit 127), so there is no bwrap --version. Not installed in this container.
>
> (2) ps: not installed (ps: command not found). From /proc instead: PID 1 = /sbin/docker-init -- docker-entrypoint.sh claude --resume d6ce27a8... -n containerized-workers-218 --settings {...}; PID 7 = claude (parent 1); my Bash call chain is PID 7 -> /bin/bash -c "source ...shell-snapshots/snapshot-bash-...sh ..." (1588) -> my command. Other processes: node maestro-epic-channel.cjs (45, child of 7), node maestro-session-heartbeat.cjs (98, child of 1). No bwrap, seatbelt or other wrapper process between claude and the Bash call. /proc/self/status: CapEff 0, NoNewPrivs 0, Seccomp 2 (a seccomp filter, the container's profile).
> Mounts seen from the call (mountinfo): /home/superadmin/gits/maestro/.git is a bind mount, ro, from /run/host_mark/home; read-only sub-binds on .git/config, .git/hooks, .git/packed-refs, .git/worktrees; read-write binds on .git/lfs, logs, objects, refs, and .git/worktrees/maestro-task-218. That is the container launcher's layout, not Claude Code's sandbox. There is no bind on .git/config.lock itself, and .git is ro, so the file cannot be created or removed from the Bash call, but it is also not a bind-mounted placeholder. Its timestamps (23:21:53Z on 2026-12-10) are mine to explain only as "something created it then".
>
> (3) Sandbox as Claude Code reports it here: effectively DISABLED. Sources, in order: the launch command line of the claude process (PID 7) carries --settings {"permissions":{"additionalDirectories":["/home/superadmin/gits/maestro-task-218"]},"sandbox":{"enabled":false},"hooks":{...herdr-state.cjs on every event...}}; /etc/claude-code/managed-settings.json (root-owned, 0664) = {"sandbox":{"enabled":false}}; ~/.claude/settings.json = {}. BUT the project's .claude/settings.local.json (modified Dec 11 01:36, i.e. today, after the earlier runs) carries "sandbox":{"enabled":true,"allowUnsandboxedCommands":false, ... filesystem.denyWrite ["/home/superadmin/gits/maestro/.claude/scripts", ".../check-worker-verify.sh"], excludedCommands including "node .claude/scripts/maestro-task-status.cjs worktree *", ...}. So two sources conflict: managed + --settings say false; project local says true. Managed settings win by precedence, and no bwrap exists in the image, so I believe no sandbox runs; I cannot read a "sandbox status" field directly from here (the REPL has no such call). Also CLAUDE_GUARDRAILS=off and CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1 are set in my env.
>
> (4) PreToolUse hooks that match Bash, effective set:
>  Project .claude/settings.json (all commands as written there):
>   - matcher "Bash": node "$CLAUDE_PROJECT_DIR/.claude/hooks/use-just-commands.mjs"
>   - matcher "Write|Edit|MultiEdit|NotebookEdit|Bash|Monitor|REPL": node "$(git rev-parse --show-toplevel 2>/dev/null || echo "$CLAUDE_PROJECT_DIR")/.claude/scripts/maestro-approval-guard.cjs"
>   - matcher "Read|Edit|MultiEdit|Write|NotebookEdit|Bash|Monitor|REPL": same prefix + /.claude/scripts/maestro-secret-guard.cjs
>   - matcher ".*": same prefix + /.claude/scripts/maestro-session-log.cjs
>   - from --settings: PreToolUse with no matcher (all tools): node /usr/local/lib/maestro/herdr-state.cjs
>  Maestro plugin 0.16.47 (cache) hooks.json, with args form `node ${CLAUDE_PLUGIN_ROOT}/scripts/<x>.js`:
>   - ".*": maestro-session-log.js
>   - "Write|Edit|MultiEdit|NotebookEdit|Bash|Monitor|REPL": maestro-approval-guard.js
>   - "Read|Edit|MultiEdit|Write|NotebookEdit|Bash|Monitor|REPL": maestro-secret-guard.js
>  (so the approval and secret guards and session-log are registered twice, project copy and plugin copy; the other plugin matchers, Skill / AskUserQuestion / SendMessage / Write-family, do not match Bash.)
>  code-graph 0.3.65 and the other enabled plugins (ci, claude-tools, git, react-*, turborepo-scaffold): no PreToolUse hooks in their cached hooks.json (only maestro and code-graph have one at all, and code-graph's has no PreToolUse entry).
>  Note: this REPL runs shell commands through the same Bash path; the hooks that name REPL also apply to my REPL scripts.

Answer:

> q030-q032: cause found. The empty read-only .git/config.lock was a placeholder left on the host by the MANAGER session's Linux sandbox (overlapping sandboxed commands, one of them the long-running inbox watch), not by this container. Confirmed by a host-only test. The watch now runs outside the sandbox and the user removed the lock. Your diagnostics (no bwrap, sandbox off, .git read-only) were what ruled the container out. Continue: run answer-check, then re-run `worktree` and carry on with task 218. If the lock appears again, report it as before and do not delete it.

### q031 (2026-12-11T01:51:28.821Z)

Question:

> Follow-up to q030, diagnostics as requested (nothing deleted, no retry of worktree since the last refusal at 23:24:23Z).
>
> stat /home/superadmin/gits/maestro/.git/config.lock:
>   regular empty file, size 0, mode 0444, uid/gid 1000 worker, inode 25468071 (device 0,40), links 1
>   Access/Modify/Change all 2026-12-10 23:21:53.413 +0000, Birth: -
>
> findmnt on the file itself: no output, exit 1 (the file is not a mount point).
> findmnt -T on it: target /home/superadmin/gits/maestro/.git, source /run/host_mark/home[/superadmin/gits/maestro/.git], fstype fakeowner, options ro,nosuid,nodev,relatime,fakeowner.
>
> Reading: .git is a read-only bind of the host path in this container. The lock's timestamps (23:21:53) are from this session's own earlier worktree run, not from before the host's removal, so it is not an old file the host failed to delete; something created it at that time, which fits a sandbox placeholder for a denied path. Since .git is read-only here, I cannot remove it from the container. Your call on how to proceed (for example a restart with --resume, or a host-side check of whether the file reappears when a worker command runs).

Answer:

> q030-q032: cause found. The empty read-only .git/config.lock was a placeholder left on the host by the MANAGER session's Linux sandbox (overlapping sandboxed commands, one of them the long-running inbox watch), not by this container. Confirmed by a host-only test. The watch now runs outside the sandbox and the user removed the lock. Your diagnostics (no bwrap, sandbox off, .git read-only) were what ruled the container out. Continue: run answer-check, then re-run `worktree` and carry on with task 218. If the lock appears again, report it as before and do not delete it.

### q030 (2026-12-11T01:51:29.018Z)

Question:

> Follow-up to q029: after your note that the host removed .git/config.lock, I re-ran `maestro-task-status.cjs worktree` for task 218. It still stops on the same message: /home/superadmin/gits/maestro/.git/config.lock is visible in this container as an empty read-only file. Nothing changed, I did not delete it, and I have not retried.
>
> Either the file is back on the host (a sandbox placeholder can be recreated), or this container's view of the main checkout is stale. Please check on the host: ls -l /home/superadmin/gits/maestro/.git/config.lock. If it exists, remove it again; if it is gone, the worker needs a restart with --resume so the container sees the current state.
> Also: answer-check still says q029 is waiting (your note says the answer is recorded only after my merge request, which I cannot make before the worktree exists). Please record the answer to q029 so I can continue.

Answer:

> q030-q032: cause found. The empty read-only .git/config.lock was a placeholder left on the host by the MANAGER session's Linux sandbox (overlapping sandboxed commands, one of them the long-running inbox watch), not by this container. Confirmed by a host-only test. The watch now runs outside the sandbox and the user removed the lock. Your diagnostics (no bwrap, sandbox off, .git read-only) were what ruled the container out. Continue: run answer-check, then re-run `worktree` and carry on with task 218. If the lock appears again, report it as before and do not delete it.

### q033 (2026-12-11T01:53:04.654Z)

Question:

> Task 218 worktree adopted (/home/superadmin/gits/maestro-task-218, branch task-218, no commits ahead of 67d3155f, deps installed). Thanks for q029-q032.
>
> A blocker before I dispatch @backend: the ticket's Manager direction says "A Docker worker still runs with the sandbox off and cannot [run the root-cause check]: run this task as a host worker." I am a Docker worker (MAESTRO_WORKER_RUNTIME=docker). Per my q032 diagnostics there is no bwrap in this container and the sandbox is off, so I cannot (a) confirm the root cause under bubblewrap, (b) check that a task-branch commit succeeds and a main update is refused under the sandbox, or (c) check Seatbelt/macOS. The first acceptance criterion requires the root cause confirmed on Linux with the sandbox on BEFORE the fix is chosen.
>
> Options, your call:
>  1. Reassign 218 to a host worker (I release the claim; nothing is written yet).
>  2. I proceed anyway in the container: implement the preferred design (a narrow sandbox-excluded helper that updates only refs/heads/task-NNN and refuses any other ref, plus pre-creating nothing outside that), with tests that run here (grant paths, helper refusing main/other branches/packed-refs), and the done report gives exact host steps for the live Linux bubblewrap check and the root-cause confirmation. The root cause would stay UNCONFIRMED in my report, so criteria 1, 2 and 4 would be handed to the host check.
> Which one? I will not start implementation until you answer.

Answer:

> q033: option 1, the user's choice. Release your claim on task 218 now and write nothing more. Keep the worktree /home/superadmin/gits/maestro-task-218 and branch task-218 as they are: a host session will continue from them. Then say "released" in your pane and stop; the user will close this session.

## Post-Mortem

- **Problem:** The first advance-branch helper trusted the worktree's writable `.git` file to find its admin folder, so a sandboxed worker could make the unsandboxed helper move its branch to another worker's commit and rewrite that worker's HEAD. Only @reviewer caught it; @backend's and @test's tests did not.
  **Fix:** none
- **Problem:** The live root-cause check and the bubblewrap test could not run in the worker: the session's sandbox made all of `/home/superadmin/gits` writable (masking the grant) and nested bwrap fails with ENOSPC. Every live check needed a user host run.
  **Fix:** none
- **Problem:** The bubblewrap test first failed on the host because the sandbox runner merged stderr into stdout, so git's non-fatal packed-refs warning was read as the commit SHA.
  **Fix:** none
- **Problem:** The repo's own skills (`.claude/skills`) are read-only to the sandbox, so @scribe could not update task-queue, maestro-architecture or guard-design. It applied them through the Edit tool, the user then chose to skip them, and the sandbox also blocks reverting them; they are left uncommitted in the worktree.
  **Fix:** none
