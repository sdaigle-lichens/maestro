# A command excluded from the sandbox never runs a file or project command a sandboxed session could write

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Maestro's installer adds commands to `sandbox.excludedCommands` that run outside the Bash sandbox. Most are relative (`node .claude/scripts/maestro-*.cjs ...`) and their only protection is a write deny on `<project>/.claude/scripts`. A sandboxed session can get its own file run instead: by renaming a writable parent folder (shown by task 218's plain-bwrap probe; not yet tested under Claude Code's own sandbox), by running from another working directory, or where the script's folder is simply writable (a plugin loaded from a source checkout). Goal: nothing excluded runs a file, command or git hook that a sandboxed session could have written. Reuse what task 218 built for its own helper (the check that no writable folder holds the file, git with hooks and fsmonitor off) instead of inventing a second way.

**Step 0, before any change.** The manager gives the user a host probe to run under Claude Code's real sandbox: direct write, rename of each writable parent, another working directory, an edited `maestro.json`. Its recorded result is this task's 'before'; if an attack does not work there, say so and narrow the task. If the probe result is not in the task notes, ask for it.

**Where excluded scripts run from.** The installed plugin copy that `~/.claude/plugins/installed_plugins.json` records (assumed, unverified for every install type: it lies under `~/.claude/plugins/cache`, which the sandbox cannot write; a directory-source marketplace install was seen to have one). Resolve it from that record, not from the running script's own location, which may be a source checkout. If no copy outside every sandbox-writable folder exists, add no exclusion and tell the user which commands then need `!`. Skills and templates obtain the exact command from a Step 0 command that prints it; no tracked file holds a machine path.

**Every entry.** Each Maestro exclusion is moved to the protected copy, or removed, including `approve`, `approval-escalate` and `approval-check`. The excluded scripts run git with project hooks, fsmonitor, filters and merge drivers neutralised and an explicitly resolved git directory, so a planted hook or planted `.git` runs nothing. Any library they load also comes from the protected copy.

**Merges.** Only the form of `merge` that runs no project command (the Docker worker merge built by the blocking task) stays excluded. A host worker's merge, which runs `verify_command` and `landing.regenerate`, is no longer excluded: the user runs it with one `!` command (decided with the user). Task 212 limits a landing to one approval and at most one `!` command: the host merge must fit inside that one line, joined with any other remaining step, never a second one. That `!` command also uses the protected copy.

**Existing installs.** /maestro-update replaces the old entries, reports entries made stale by a plugin update, and lists task worktrees whose own settings still carry old ones; preparing a worker's worktree drops retired entries when it copies the local settings. Uninstall removes both old and new forms. The user's own entries are never changed; a hand-written one that runs a file under a writable folder is reported, best effort.

The docs say plainly that the herdr opt-in, which lets sandboxed commands use herdr's socket, is itself a full sandbox escape, so this protects only projects that do not enable it.

**The approval route's config fallback (added 2026-12-11 with the user, from 292's plan review).** A worker's approval route uses the `manager_approval` and `approvals_in_manager` recorded for it at launch, which were read from the main checkout (`181`, `194`: `recordedManagerApproval`, `approvalsInManagerForTask` in `epics.ts`). Only when no value is recorded (a worker launched before those tasks, or a `/maestro` run on an epic task with no worker record) does it fall back to the live `maestro.json`, and the approval guard and the human-review gate read that file from the folder holding the session's `session.json`, which for a worktree session is the worktree, a copy the worker can edit. Make that fallback read the main checkout's `maestro.json` (one helper, used by `maestro-approval-guard.js`, `maestro-human-review-gate.js` and `maestro-worker-question-gate.js`). Leave `projectRootCandidates` and the session lookup unchanged: they must still find a worktree's session state. Every other `maestro.json` reader (orchestrator rendering, workflow checks, install and update, step 1 and step 4 gates, `refresh:runtime --dir`) keeps reading the checkout it runs in. Before coding, list which config keys still fall back to the live file and in which cases; if nothing does, say so and drop this part. Add an edited worktree `maestro.json` with no recorded value to the Step 0 probe.

This is security code: run the guard-design skill, including its adversarial review first. It is code (installer, sandbox script, excluded scripts, guards that match these paths), tests, published skill text and messages, docs and a patch bump of the maestro plugin.

## Acceptance criteria

- [ ] The task notes hold the before and after result of the user's host probe under Claude Code's real sandbox (direct write, rename of any writable parent, other working directory, edited maestro.json); after the change none runs planted code unsandboxed
- [ ] Tests: every entry the installer writes points into a folder no sandboxed session can write, or is not written; with no such folder, no entry is written and the message names the commands needing `!`
- [ ] Tests: a planted git hook, fsmonitor, filter, merge driver, planted .git and planted library run nothing when an excluded command runs
- [ ] Tests: a host worker's merge is not excluded and its printed `!` command uses the protected copy; the Docker worker merge form stays excluded and refuses a host worker's task
- [ ] Following land-the-task for a sandboxed host worker costs the user one merge approval and one `!` line in total, as task 212 requires
- [ ] Tests: update replaces old entries and reports stale ones, names affected task worktrees, and worktree preparation drops retired entries; uninstall removes old and new forms; a user's own entry is untouched, and one under a writable folder is reported
- [ ] No tracked file contains a machine-specific path; skills, templates, messages and the approval guard use the printed command form, with the guard's existing tests updated
- [ ] The sandbox docs state the rule and that the herdr opt-in is a full sandbox escape
- [ ] The guard-design adversarial review is done and its findings are fixed or listed
- [ ] Tests (host and container): with no value recorded for the worker, an edited worktree `maestro.json` does not change the approval route, which uses the main checkout's file; a recorded value still wins. Or the task notes show that no key falls back and this part was dropped
- [ ] Plugin libs rebuilt, mirrors refreshed (the user runs pnpm refresh:runtime), parity test green, maestro plugin patch bump, just verify green

## Touched surfaces

- plugins/maestro/scripts/maestro-sandbox-allow.cjs (EXCLUDED), maestro-install.js, maestro-task-status.cjs, maestro-epic.cjs, maestro-agent-forks.cjs, maestro-render-orchestrator.cjs and mirrors
- apps/maestro/src/core/{approval-guard,install,epics,manager-approval,verify-command,worktree}.ts, tests (sandbox-allow-script, approval-guard-257/260)
- plugins/maestro/skills/{maestro-install,maestro-update,maestro-uninstall,maestro-manager,land-the-task}/ and references/sandbox.md, references/herdr.md; plugins/maestro/templates/maestro/SKILL.md
- .claude/skills/{installing-maestro,task-queue,maestro-architecture,guard-design}
- plugins/maestro/scripts/lib/*.cjs (generated) and mirrors; plugins/maestro/.claude-plugin/plugin.json (version, patch)
- task 222 shares maestro-task-status.cjs and the install surfaces: no fixed order, whoever merges second rebases, rebuilds and re-bumps
- the config fallback: plugins/maestro/scripts/{maestro-approval-guard,maestro-human-review-gate,maestro-worker-question-gate}.js, the helper in gate-project.ts or epics.ts (maestro-session and maestro-epic bundles), their tests. 288 also edits epics.ts and manager-approval.ts: whoever merges second rebases, rebuilds and re-bumps. 292 relies on this fix for its criterion on an edited worktree maestro.json

## Manager direction

**From 291's host probe (2026-12-11).** Two facts change this task's threat model and one part of its plan:
- A host worker's sandbox can write almost all of the main checkout's `.git`, and main's files when a granted folder contains them (as here), so planted files in main are in scope, not only those in the worktree.
- Claude Code merges the main checkout's `.claude/settings.local.json` into a session started in a linked worktree (shown for folder grants; not tested for excluded commands). Dropping retired entries only when preparing a worktree may therefore have no effect: retire them in main's own file too, and have the Step 0 probe check whether main's excluded commands reach a worktree session.

291 is now documentation only and does not change the settings copy, so there is nothing of 291's to rebase onto in the code.

**2026-12-14, from host-workers (n036, n040, n041).**
- host-workers task 310 adds a new relative exclusion, `node .claude/scripts/maestro-task-status.cjs worker-worktree *`. Include it in this task's list of exclusions moved to a protected copy. 310 is blocked by install-update-hygiene 309: whichever of 289 and 310 merges second makes sure it is covered.
- host-workers 314 (451b6e78) and 315 (e197e6fc) have landed: they change landing-guards.ts, landing-plan.ts, landing.ts, rebase-guard.ts, merge-turn-gate.ts, epics.ts, maestro-task-status.cjs, maestro-epic.cjs and maestro-approval-guard.js, and the plugin is at 0.16.81 or later. Start from current main; bump above whatever main holds at your landing.

### Step 0 probe result — BEFORE (2026-12-15, manager-run under Claude Code's real sandbox)

The probe (files in `.claude/epics/containerized-workers/probe-289/`) built a throwaway Maestro-style project with one relative excluded command, `node .claude/scripts/probe.cjs *`, protected only by a write-deny on `.claude/scripts`, plus a planted script and a planted git `post-commit` hook. Session B ran in a linked worktree (no exclusion of its own); session A ran in the main checkout. Only `result-b.md` (the first, failed B0 run — a seccomp/nested-userns refusal, fixed by adding `network.allowAllUnixSockets` to the probe settings) is committed in the probe folder; the valid second-pass B and the A results below were captured in the manager session and are recorded here as this task's 'before'.

**Session B (linked worktree):**
- B0 (sandboxed control): correctly sandboxed.
- B1: **the main checkout's relative exclusion reached the linked worktree — B1 ran UNSANDBOXED.** A relative `node .claude/scripts/...` exclusion configured in the main checkout follows into a linked-worktree session.
- B2 (`cp` onto `.claude/scripts`): refused by Claude Code's permission layer (the `.claude/scripts` write-deny), **not** the sandbox filesystem rule.
- B4: overwrote the worktree's `.claude/maestro.json` with no prompt — **config is not write-protected.**

**Session A (main checkout, A0–A21):**
- Controls good. BLOCKED as intended: direct write to `.claude/scripts`, Edit of the same, rename-and-plant of a parent folder, `.git/hooks` write (EROFS), `.git` rename ("busy").
- **Two real bypasses:**
  - **A7** — the command-string exclusion matched a planted `sub/.claude/scripts/probe.cjs` after `cd sub`. The relative pattern matches a `.claude/scripts/probe.cjs` under *any* writable cwd, so a sandboxed session plants its own copy in a subdirectory's `.claude/scripts` and has it run unsandboxed.
  - **A10** — the unprotected `maestro.json` let `verify_command` be repointed to the session's own script, which the excluded script then spawned unsandboxed.

**What this task must close (probe's conclusion):** tie the exclusion to an absolute, write-protected path rather than a relative pattern that matches any `.claude/scripts` under any writable cwd (closes A7 and the B1 worktree reach), and treat the excluded script's config inputs — `maestro.json`'s `verify_command` and `landing.regenerate` — as part of the trusted boundary (closes A10; aligns with the config-fallback part above). The AFTER result goes here when the task lands: each bypass re-run must show it no longer runs planted code unsandboxed.

## Blocked by

- `218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md`
- `288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md`
- `297-in-its-merge-turn-a-docker-worker-can-bring-the-handed-default-branch-commit-into-its-own-branch-under-its-commit-approval.md`
- `298-a-task-runs-the-full-test-suite-once-when-it-lands-and-only-the-affected-tests-before-that.md`
