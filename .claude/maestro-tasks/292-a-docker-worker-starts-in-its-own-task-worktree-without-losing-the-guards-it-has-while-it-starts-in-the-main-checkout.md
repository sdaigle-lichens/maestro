# A Docker worker starts in its own task worktree without losing the guards it has while it starts in the main checkout

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today a Docker worker's agent container starts Claude Code with the main checkout as its working directory (`workerRunArgs` passes `-w <repo root>`), and works in its task worktree through an extra allowed directory. Because of that, code-graph, which picks its root from `--root`, then `CLAUDE_PROJECT_DIR`, then the working directory, stamps skills in the read-only main checkout unless every agent passes `--root`, and code-graph's own Stop/SubagentStop hook never passes it (worker 256's report; code-graph's manager prefers this fix to a change on their side). Make a Docker worker start in its task worktree, so its working directory and `CLAUDE_PROJECT_DIR` are the worktree, while keeping every protection it has today.

The exploration and a plan review were done with the user on 2026-12-11. Most of the design is decided below. Two parts still need a design stop before building (marked **Design stop**): present the chosen option, the alternatives rejected and why. Read the concept skills (maestro-architecture with its session-state sub-concept, task-queue, updating-maestro, installing-maestro, maestro-config-model, plugin-libs-parity) and the epic's EPIC.md decisions before the design stop.

**1. Launch.** The agent container runs with `-w <worktree>` and `CLAUDE_PROJECT_DIR=<worktree>`. The prepare step (`workerPrepareArgs`) still runs from the repository root, since it creates the worktree. A task with no number (no worktree path) keeps the repository root as its working directory. `containerSettingsOverride` adds the main checkout, not the worktree, as an additional directory, so the worker does not prompt when it reads the task file and `status.json` or writes channel files there.

**2. Settings, hooks and the security trade-off. Design stop; the trade-off is the user's decision.** With the worktree as project, Claude Code loads the worktree's `.claude/settings.json` and `settings.local.json`, and the hook command (`SCRIPTS_VAR` in `hook-registrations.ts`, git's top level from the hook's working directory) resolves the worktree's `.claude/scripts`. Today all three come from the main checkout, read-only, with a filtered `settings.local.json` (hooks and read block removed) and 186's read-block lift on `settings.json`.
- Do not mount anything read-only over the worktree's tracked `.claude/settings.json` or `.claude/scripts`. A rebase, checkout or reset that changes them would fail with Read-only file system (every plugin task changes the mirrors, and the epic relies on the second task to merge rebasing). A filtered `settings.json` would show as modified and could be committed. A missing target makes Docker create a root-owned placeholder in the host worktree. A single-file mount stops protecting once the file is replaced by rename.
- The worktree's `settings.local.json` is git-ignored. Prepare seeds it from main's, hooks and read block included (`writeWorktreeGrant`), so it would now load unfiltered. Mount the filtered copy read-only over it, as today for main's; being ignored, that does not hit the rebase problem. Decide and test the case of a tracked `settings.json` that sets the read block (`186`).
- Hooks run from what 290 builds: its plugin registration or protected copy, with its single firing per event (`projectOwnsHook`). Re-read 290's merged change and docs first. Hooks added through `--settings` add to the project's rather than replace them, so they would fire twice without 290's rule. If 290 still leaves the worktree's own hook registrations in effect, guard-relevant settings may go into the container's managed settings (`managedSettingsJson`, the only scope a project cannot override), generated per launch and mounted read-only from outside the repository.
- Confirm against Claude Code's documentation or a probe, and report: whether hook commands run in the session's current directory (if so, a Docker worker that `cd`s into its worktree may already run hooks from writable scripts today); whether hooks are snapshotted at session start; whether `allowManagedHooksOnly` also blocks plugin hooks (code-graph's Stop hook, the herdr hooks), which would rule it out.
- Present the trade-off as one statement of what a worker can still change. Proposed: the sandbox is off in the container, so a worker that rewrites its worktree hooks or settings can skip its own in-container stops (for example commit on its own branch without asking), but it cannot write main, forge an approval (the approvals folder is read-only and the key unreadable) or merge (host approval). The user accepts or rejects it at the design stop, and the docs say what was accepted.

**3. Config.** A worker's approval route uses the values recorded at its launch (`181`, `194`), read from main. Task 289 makes the no-record fallback read main's `maestro.json`. Do not change `projectRootCandidates` or `locateSessions`: they must still find the worktree's session state. Every other `maestro.json` reader keeps reading the checkout it runs in, including `refresh:runtime --dir <worktree>`, which must render the worktree's own file. `maestro-enable-task-routing.js` would write `use_maestro_tasks` into the worktree's tracked `maestro.json` and break the clean git status: send that write to main, or skip it in a worker.

**4. Records stay in main.** Once the worktree is the working directory, every hook that starts from it resolves to the worktree. Audit every `hookProjectDir` / `maestroProjectDirs` caller (`maestro-subagent-log.js`, `maestro-session-log.js`, `maestro-session-heartbeat.js`, `maestro-validate-tasks.js`, `maestro-enable-task-routing.js`, `maestro-session-cleanup.cjs`), the context-injection hook, `bindStartedInWorktree`, and every `path.join(<project dir>, ".claude", <shared folder>)` without `mainCheckoutRoot`. Send each record write to the main checkout. The likely silent split is channel stamping (`writeStamp` in the subagent log, `channelsRoot` in `handoff-channels.ts`), which would look in the git-ignored worktree `.claude/channels` while agents write in main. If 291's probe found that host workers already hit this, its own ticket fixes it first; otherwise fix it here. Already safe: metrics (`metricsDirFor`), tasks and epics.

**5. Session state stays in the worktree (user, 2026-12-11).** `session.json` and `log.jsonl` stay in the worktree's git-ignored `.claude/maestro_sessions/<id>/`, as task 074 designed, with the pointer in main and `restoreSessionsFrom` copying them back at merge. Docker workers already end with it there today (`bindSessionToWorktree`). Nothing else changes for it.

**6. Resume. Design stop.** The container's transcript folder and the herdr state file are keyed on the working directory (`containerTranscriptDir`), so both move to the worktree's key. A worker launched before the change must still resume, or the limit is stated plainly. Options: record the launch working directory in the worker record, and resume a worker with none in the old layout (`-w <repo root>`); or mount the same host transcript folder at both container targets (unverified whether `claude --resume` accepts a transcript recorded under a different working directory). Keep "no recorded launch directory resumes in the old layout" as the fallback.

**7. Injected notes and docs.** One block in `maestro-inject-agent-context.js` serves every session with a `worktree` block, and it is already wrong for host workers started in their worktree. Choose the wording by whether the session's directory is inside the worktree, not by Docker versus host. Keep the `--root` line only for sessions that moved into a worktree from main (`074`, `103`). The Docker note names `projectDir` as "the main checkout", which becomes the worktree: use `mainCheckoutRoot` or `wt.main_root`. Revisit `.claude/maestro-tasks/notes/256-main-checkout-writes.md` and every doc that tells a Docker worker's agents to pass `--root`.

**8. Ignored-mode installs (222).** In an ignored-mode install the worktree's `.claude/scripts`, settings and `maestro.json` are untracked copies (`provisionIgnoredTask`), so the rebase argument of part 2 does not hold. State the choice (read-only mounts over them are possible there) and add one test.

The change spans the launcher's source in the app's core and its plugin entry, the plugin scripts that resolve records, the context-injection hook's messages, tests, the maestro-architecture skill and worker-runtime docs, a plugin patch version bump, the regenerated plugin libs and the tracked `.claude/scripts` mirrors (`pnpm refresh:runtime` is a host step the worker hands to the user).

## Acceptance criteria

- [ ] The design stop presented the options for parts 2 and 6 with the alternatives rejected, the confirmed or refuted Claude Code behaviours of part 2, and the security trade-off, which the user approved; the done report repeats them and names the concept skills and EPIC.md decisions followed
- [ ] A Docker worker's container starts Claude Code with its task worktree as working directory and `CLAUDE_PROJECT_DIR`, and its `--settings` adds the main checkout as additional directory; prepare and a task with no number keep the repository root (tested on the run arguments)
- [ ] Inside the container a worker cannot change which hooks, guard scripts or Maestro config its own session uses, except what the user accepted at the design stop, which the docs state
- [ ] The worktree's `settings.local.json` the session loads has no hooks and no read block (test); the case of a tracked read block is handled and tested
- [ ] A rebase in the worktree that changes `.claude/scripts` files and `.claude/settings.json` works in the container, and git status in the worktree is clean right after launch (enable-task-routing included)
- [ ] A test shows that an edited worktree `maestro.json` does not change a guard's decision for a Docker worker started in its worktree, with and without a recorded launch value (the second relies on 289)
- [ ] A test shows that no Maestro record (status.json, claims, epic state, channels and their stamps, metrics, logs) is written under the worktree's `.claude` folder; all still land in the main checkout. A test shows the main pointer and the worktree session state both exist after a launch from the worktree
- [ ] A test shows that the container transcript mount target and the herdr state path follow the new working directory, and that a worker launched before the change resumes as designed at the design stop
- [ ] The injected worktree note is correct for a Docker worker, a host worker started in its worktree and a session that moved into one; it names the main checkout correctly and gives the `--root` advice only where it is still needed
- [ ] Ignored-mode installs: the choice is stated and tested
- [ ] The done report lists host check steps for the user: launch one Docker worker; pwd and `CLAUDE_PROJECT_DIR` are the worktree; a claim, a report and a channel hand-off land in the main checkout; hooks fire once each; code-graph's Stop hook stamps the worktree (preconditions: scribe.config.json is tracked and code-graph is in the image); git -C on the main checkout stays clean; resuming one worker launched before the change works, or the stated limit is confirmed
- [ ] just verify passes; the plugin version is bumped (patch); plugin libs are regenerated, the user ran pnpm refresh:runtime, and the parity test passes

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (workerRunArgs, workerMounts, workerPrepareArgs, containerTranscriptDir, containerSettingsOverride, managedSettingsJson, READONLY_PATHS)
- apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts and plugins/maestro/scripts/lib (generated)
- plugins/maestro/scripts/maestro-inject-agent-context.js, maestro-enable-task-routing.js, maestro-subagent-log.js, maestro-session-log.js, maestro-session-heartbeat.js, maestro-validate-tasks.js, maestro-session-cleanup.cjs, maestro-task-status.cjs (bindStartedInWorktree, writeWorktreeGrant)
- apps/maestro/src/core/gate-project.ts (hookProjectDir, maestroProjectDirs), handoff-channels.ts, hook-registrations.ts (if the hook command changes)
- .claude/scripts mirrors (refresh:runtime, host step)
- plugins/maestro/.claude-plugin/plugin.json (version)
- .claude/skills/maestro-architecture, worker-runtime docs, .claude/maestro-tasks/notes/256-main-checkout-writes.md
- Merges last in the epic, after 290 (user, 2026-12-11); 290 rewrites how hooks resolve their scripts and the Docker mounts they run under, so part 2 is designed against its merged result. 289 fixes the config fallback this task's criterion relies on
- 222 merges before this task; rebase onto it
- 283 (containerSettingsOverride, workerRunArgs): parallel OK, the second to merge rebases. Its status-line check reads "either project settings file", which become the worktree's after this task: whoever merges second points it at the right files
- 294 fixes the channel split for sessions in a linked worktree and blocks this one
- host-workers 300 (merged 57d47c32) changed the same hook, `maestro-inject-agent-context.js` (part 7's worktree and Docker notes): build on it and keep 300's size test green (the injected text stays under Claude Code's hook-output limit, every HANDOFF label present) (n030, user's decision 2026-12-13)

## Manager direction

**Part 4 (Records stay in main) moved to 294 (2026-12-11).** 294 makes channel lanes use the main checkout and gives a session started in its worktree the `worktree` block. Session state stays in the worktree, as part 5 says. Here, check only that 294's fix holds once the Docker worker starts in its worktree, and fix what is still Docker-specific.

**Correction to part 2, from 291's host probe (2026-12-11).** A host session started in a linked worktree loads the main checkout's `settings.local.json` as well as the worktree's, merged. Whether the same happens in the container is unverified. Confirm it with the other Claude Code behaviours listed in part 2, before the design stop. If it does, the main checkout's file must stay filtered too.

291 is now documentation only and no longer blocks this task.

**Design stops go to the manager (2026-12-16, the user's direction; replaces that part of the q047 answer).** Bring the designs for part 2 (settings, hooks and the security trade-off) and part 6 (resume) to the manager, not the user. Write the options, the rejected alternatives and the trade-off to a file, send it with `node .claude/scripts/maestro-epic.cjs question --task <this task> --file <file>`, and wait for the manager's decision. Do not present a design to the user in your pane, as a question or as plain text. The manager decides, and asks the user itself only when a choice needs the user's authority. The rest of q047 holds: build nothing before the decision, keep the container's hooks on the read-only copy, and say what happens to the doubled hooks. Only commit and merge approvals still ask the user in your pane.

**D2, the user's decision (2026-12-16, relayed by the manager after q048).** The user accepts the trade-off only in the first case: managed-settings hooks keep firing when a project file sets `disableAllHooks`. A worker can then still change its own permission rules, status line and env, and add its own hooks, and nothing else in your list. If the probe shows `disableAllHooks` also turns off managed-settings hooks, the fallback (option D) is rejected: build nothing, and come back to the manager with a design that keeps Maestro's hooks running in that case. Next: hand the manager the exact `!` commands for the two host probes (`disableAllHooks` against managed hooks; main's `settings.local.json` loaded from a linked worktree), each under a throwaway HOME. If one needs a login, say so and list every file and key it may write under the real home. Build only after the results confirm the first case.

## Blocked by

- `290-maestro-s-hooks-run-only-files-a-sandboxed-session-cannot-replace.md`
- `222-a-host-epic-worker-can-be-prepared-and-launched-in-a-project-installed-in-ignored-mode.md`
- `294-a-host-worker-s-channel-files-and-session-folder-land-in-the-main-checkout-not-its-worktree.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q047 (2026-12-16T20:02:54.709Z)

Question:

> # Question for the manager on task 292
>
> Confidence check scored 0.75, below the 0.9 gate. The blockers 290, 222 and 294 are all `done`. Parts 2 and 6 of the ticket are design stops that need a user decision.
>
> ## What I need decided
>
> How should I run the two design stops (part 2: settings, hooks and the security trade-off; part 6: resume)?
>
> 1. I read the concept skills, EPIC.md, and 290's and 294's merged changes, and probe Claude Code under a throwaway HOME. I then bring the options, the rejected alternatives and the security trade-off for approval.
> 2. Or the manager or the user already has a preference on part 2 or part 6 that I should design toward.
>
> ## What I will assume otherwise
>
> Option 1: I do the design work myself and present it to the user for approval. I build nothing before the approval.

Answer:

> Option 1. Neither the manager nor the user has a preference on part 2 or part 6, so design them yourself and bring the options, the rejected alternatives and the security trade-off to the user. Build nothing before the user approves.
>
> Two inputs from 290, merged as 826c7ad4, which part 2 must keep:
> - In the container, Maestro's hooks are registered through `--settings` as absolute `<repoRoot>/.claude/scripts/*.cjs` paths with `MAESTRO_WORKER_HOOKS=project`, and the mounted `settings.json` copy has Maestro's hooks stripped. The container's protection comes from the read-only mount of `.claude/scripts`, not from the plugin copy (the image's plugin folder is writable). Moving the worker into its task worktree must keep the hooks resolving to a read-only copy, never to a path in the worker-writable worktree. 290's adversarial review flagged "the old form resolving into the container's worktree" as a finding it fixed; do not reopen it.
> - Hooks were confirmed firing in your own container today (session name, step 0, the session log, the heartbeat). Three guards and session-cleanup still fire twice in the container, as before 290. Say whether your design changes that.
>
> Probes of Claude Code run under a throwaway HOME, per the project rule.

### q048 (2026-12-16T20:17:32.401Z)

Question:

> # Question to the manager for task 292 (design stop, parts 2 and 6)
>
> Note: I did not receive your last message because I was prompting the user at that moment (the user declined the prompt and asked me to put these questions to you instead). Please send it again, and answer the decisions D1 to D5 at the end.
>
>
> Nothing is built. The user asked me to put these questions to you.
>
> ## Followed
> - Concept skills: workers-and-landing (container.md: mount order, whole folders, no single-file mounts, "290 hook registration"), maestro-architecture (hooks.md, session-state), task-queue, guard-design, maestro-config-model, plugin-libs-parity.
> - EPIC.md decisions: guardrails exemption by overlaying `settings.local.json` without its hooks, not by editing a hook; the read block cannot be turned off by `--settings` (186); host workers unchanged; 290's rule that hooks resolve to a read-only copy and never to a worktree path, which I do not reopen.
>
> ## Claude Code behaviours (from the docs; no live probe, see the last section)
> | Question | Result |
> | --- | --- |
> | Hook commands run in the session's current directory | **Confirmed.** A Bash `cd` changes it. `CLAUDE_PROJECT_DIR` stays the start directory. So today a Docker worker that `cd`s into its worktree already runs a `git rev-parse` hook form from writable scripts; that is why 290 registers absolute read-only paths. |
> | Hooks are snapshotted at session start | **Refuted.** Edits to a settings file are picked up live by a file watcher. A worker's edit to a worktree settings file therefore takes effect mid-session. |
> | `allowManagedHooksOnly` also blocks plugin hooks | **Confirmed**, except plugins force-enabled in managed `enabledPlugins`. It would stop code-graph's Stop hook. Ruled out. The docs do not say whether it blocks `--settings` hooks. |
> | `settings.local.json` of the main checkout is also loaded from a linked worktree | **Docs say yes**: "in a worktree it uses the file at the main checkout's root". This matches 291's host probe. I assume the container does the same, so main's filtered mount stays. |
> | Hooks from several scopes | They merge (add). A project file cannot remove a hook from `--settings` or managed settings. Identical handlers across settings files run once; a plugin's copy stays separate. |
> | Project settings come from | The session's start directory: the worktree after this change, so main's tracked `settings.json` is no longer read. |
> | `disableAllHooks` set in a worktree file vs hooks from `--settings` or managed settings | **Not confirmed.** The docs index lists it as settable in any file; whether managed hooks are exempt is not stated in the pages I could read. This is the one fact the design depends on. |
>
> ## Part 2: settings, hooks and the trade-off (D1, D2)
>
> What changes: the worktree's tracked `.claude/settings.json` and its git-ignored `settings.local.json` become the project's settings, and both are writable by the worker. Today they come from main, read-only. After 290 this repo's tracked `settings.json` has no Maestro hook registrations, so no hook resolves to a worktree script; the risk is the worker editing the settings.
>
> **Option A (recommended): guard hooks move to a per-launch managed settings file.**
> - The launcher writes a managed settings file per launch (the image's baked deny rules from `managedSettingsJson()` plus Maestro's hooks by absolute path under the main checkout's read-only `.claude/scripts`, as 290 does) and mounts it read-only over `/etc/claude-code/managed-settings.json`, from a folder outside the repository. A hook cannot be removed by a project file; if managed hooks are exempt from `disableAllHooks`, the worker cannot switch them off either.
> - `--settings` keeps the rest: sandbox off, main checkout as additional directory, status line, herdr hooks.
> - The worktree's `settings.local.json` gets the filtered copy (no hooks, no read block) mounted read-only over it. It is git-ignored, so rebases are not affected. Main's filtered mount stays (docs: loaded too).
> - Nothing is mounted over the worktree's tracked `settings.json` or `.claude/scripts`, so rebase, checkout and reset work, `git status` stays clean, and no root-owned placeholder is created.
> - The tracked-read-block case (186): a read block cannot be lifted by any override, and a mount over the tracked file would show as a modification. The launcher refuses with an actionable message (move the key to `settings.local.json` or user settings; the container gets the filtered copy). Tested.
>
> **Alternatives rejected**
> - B, read-only mounts over the worktree's `settings.json` and `.claude/scripts`: breaks rebases that change them (every plugin task), shows a filtered file as modified, and a missing target gets a root-owned placeholder. The ticket already rules it out.
> - C, `--setting-sources user` plus the project's settings injected through `--settings`: would cut the worktree files out entirely, but I found no documentation of what else the flag gates (project skills, agents, CLAUDE.md). Unverified, and I cannot probe it here.
> - D, the ticket's proposed trade-off as it stands (leave the worktree settings writable and accept it): needs no new mechanism, but with `disableAllHooks` the worker could switch off every in-container guard hook.
> - `allowManagedHooksOnly`: blocks plugin hooks. Ruled out.
>
> **Trade-off statement for D2 (if the probe confirms managed hooks are exempt from `disableAllHooks`).** A worker can still change: its own permission rules, add its own hooks, its status line and `env`. It cannot: remove or disable Maestro's hooks, load an unfiltered `settings.local.json`, write the main checkout, forge an approval (read-only approvals folder, key unreadable), or merge (host approval). **If the probe refutes it**, the fallback is D: the sandbox is off in the container, so a worker that rewrites its worktree settings can skip its own in-container stops (for example commit on its own branch without asking), with the same limits on main, approvals and merge. The docs will state whichever holds.
>
> **Hooks firing twice (the manager's question).** My design does not change it. Reading the scripts, `maestro-approval-guard.js`, `maestro-channel-write-guard.js`, `maestro-secret-guard.js` and the session-cleanup twin never call `projectOwnsHook` or `containerRunsProjectHooks`, so the plugin copy in the image fires beside the registered read-only copy. Cause read from the code, not observed. I propose a follow-up task, not this one.
>
> ## Part 6: resume (D3)
>
> Both the transcript folder (`containerTranscriptDir`) and the herdr state file are keyed on the working directory, so they move to the worktree's key.
>
> **Option R1 (recommended): record the launch directory in the host's launch record.**
> - `writeLaunchRecord` already writes a first-write-wins record under `~/.config/maestro/launches`, which no container can reach. It gains `launch_dir`: `task-worktree` or `repo-root`.
> - A fresh launch records `task-worktree` (when the record has none). `run --resume` reads it: `task-worktree` resumes with `-w <worktree>`, and a record with none, or a task with no number, resumes in the old layout (`-w <repo root>`).
> - The host transcript folder is mounted at the container path for the recorded directory; the herdr state path follows it.
> - Stated limit: a worker launched before this change resumes in the main checkout as before, so it keeps the old hook form and does not get code-graph stamping in its worktree until it is relaunched fresh.
>
> **Rejected:** R2, mounting the same transcript folder at both container paths. It relies on `claude --resume` accepting a transcript recorded under another working directory, which I could not verify, and a wrong guess fails at resume time.
>
> ## Other points decided here
> - D4, part 8 (ignored-mode installs): the worktree's scripts, settings and `maestro.json` are untracked copies, so no rebase argument applies. Choice: the same managed-settings design, plus a read-only mount of the lifted `settings.json` copy over the worktree's untracked file (the read-block case then works there instead of being refused). One test.
> - D5: build order after approval: launch (`-w`, `CLAUDE_PROJECT_DIR`, additional directory), settings and managed file, config reads and `maestro-enable-task-routing.js` (write to main), resume record, injected note wording, docs, patch bump, then the host steps. Part 4 stays with 294; I only check that its fix holds from the worktree.
>
> ## What I could not do
> My container has no login, so I ran no live Claude Code probe. A host probe under a throwaway `HOME` is needed for two facts: (1) whether `disableAllHooks` in a project file stops hooks from managed settings, and (2) whether the container loads main's `settings.local.json` from a worktree. I will hand over the exact `!` commands once you choose a direction.
>
> ## Decisions requested
> - D1: Option A, or B/C/D?
> - D2: accept the trade-off statement above (with its stated fallback)?
> - D3: resume as R1?
> - D4: the ignored-mode choice?
> - D5: may I build after the host probe confirms (1), or do you want the probe first and the build only then?

Answer:

> Manager decisions for task 292 (q048). The message you missed said only this: design stops go to the manager, not the user. It is now in the task file's Manager direction section (last paragraph).
>
> - D1: Option A, the per-launch managed settings file mounted read-only from outside the repository. B, C, D and allowManagedHooksOnly are rejected for the reasons you gave. Keep the image's baked deny rules in that file, and keep the refusal with its actionable message for a read block in the tracked settings.json (186), with its test.
> - D3: R1. The launch record gains launch_dir. An old record, or a task with no number, resumes in the old layout, and the docs state that limit.
> - D4: accepted. Ignored-mode installs get the same managed-settings design, plus the read-only mount of the lifted settings.json copy, with one test.
> - D5: probe first, build after. Hand me the exact `!` commands for the two host facts: (1) whether disableAllHooks in a project file stops managed-settings hooks; (2) whether a session in a linked worktree loads main's settings.local.json. Each must run under a throwaway HOME. If a probe needs a login, say so: it then runs on the user's own home, and the commands must list which files and keys it may write. I relay the commands to the user. Build nothing until the probe results are back and D2 is settled.
> - D2, the security trade-off: this is the user's decision, not mine. I am asking the user now, and will relay the answer with the probe results.
> - Hooks firing twice: agreed, it stays out of 292. Name it under suggested follow-ups in your done report, with the four scripts and the cause you read from the code.

### q049 (2026-12-16T20:41:08.808Z)

Question:

> # Question for task 292: @backend ended with a label that has no route
>
> @backend ended `HANDOFF: PARTIAL: parity test needs the host's ! pnpm refresh:runtime, and 3 landing-212 failures (git author identity, unrelated code) were not checked against a baseline`. No edge in the Backend workflow matches PARTIAL.
>
> What is behind it: the build is done (typecheck, lint, check green; 1736 affected tests pass). Open: (1) parity.test.ts is red until the host runs `! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-292 refresh:runtime` (expected, host step); (2) 3 failures in landing-212.test.ts ("merge REFUSED, could not commit the bookkeeping (Author identity unknown)"). The test sets its own identity, so this looks environmental to this container; I reran it and it still fails the same way. @backend only touched merge-trust.ts for the launch_dir field; I have not run the test against the base commit.
>
> What I plan unless you say otherwise: treat PARTIAL as success for routing (nothing is a code defect I know of), go to the manager review now with a brief, and have @test confirm whether landing-212 also fails on the base commit. Please confirm or redirect.

Answer:

> Confirmed: route PARTIAL as success and go to the manager review with your brief. In the brief, list both open points as open, not as passed.
>
> - Parity: I am handing the user `! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-292 refresh:runtime` now. Rerun parity.test.ts after the user says it ran. Parity must be green before `tested`.
> - landing-212: @test runs the 3 failing tests on the base commit in this same container. If they fail there too, they are a container environment problem (git author identity), not 292's. Name them in the done report, with the base result, as a suggested follow-up. If they pass on the base, 292 caused them and they get fixed in 292. Do not weaken or skip them either way.

### q050 (2026-12-16T20:54:07.481Z)

Question:

> # Question for task 292: second host refresh needed
>
> The reviewer found 3 defects (symlinked overlay targets, fail-open tracked check, env pins); @backend fixed them and regenerated plugins/maestro/scripts/lib/maestro-worker-runtime.cjs and edited maestro-worker-runtime.cjs, so the .claude/scripts mirrors are stale again and parity.test.ts is red until the host refreshes. @test and @reviewer run now on the new code (parity excluded). Please have the user run on the host again:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-292 refresh:runtime
>
> and tell me when it ran; I rerun parity then. This is the last refresh unless the second review finds more.

Answer:

> Agreed. I am handing the user the second refresh now and will tell you in a pane line once it has run. Then rerun parity.test.ts. If the second review changes the plugin scripts or libs again, ask for one more refresh the same way.
