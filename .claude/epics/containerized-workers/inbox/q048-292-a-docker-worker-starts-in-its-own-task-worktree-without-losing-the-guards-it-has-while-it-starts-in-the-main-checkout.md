# Question q048: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md

- Task: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md
- Question file: /tmp/claude-501/292-design-stop.md
- Written: 2026-12-16T20:14:00.408Z
- From session: containerized-workers-292

# Question to the manager for task 292 (design stop, parts 2 and 6)

Note: I did not receive your last message because I was prompting the user at that moment (the user declined the prompt and asked me to put these questions to you instead). Please send it again, and answer the decisions D1 to D5 at the end.


Nothing is built. The user asked me to put these questions to you.

## Followed
- Concept skills: workers-and-landing (container.md: mount order, whole folders, no single-file mounts, "290 hook registration"), maestro-architecture (hooks.md, session-state), task-queue, guard-design, maestro-config-model, plugin-libs-parity.
- EPIC.md decisions: guardrails exemption by overlaying `settings.local.json` without its hooks, not by editing a hook; the read block cannot be turned off by `--settings` (186); host workers unchanged; 290's rule that hooks resolve to a read-only copy and never to a worktree path, which I do not reopen.

## Claude Code behaviours (from the docs; no live probe, see the last section)
| Question | Result |
| --- | --- |
| Hook commands run in the session's current directory | **Confirmed.** A Bash `cd` changes it. `CLAUDE_PROJECT_DIR` stays the start directory. So today a Docker worker that `cd`s into its worktree already runs a `git rev-parse` hook form from writable scripts; that is why 290 registers absolute read-only paths. |
| Hooks are snapshotted at session start | **Refuted.** Edits to a settings file are picked up live by a file watcher. A worker's edit to a worktree settings file therefore takes effect mid-session. |
| `allowManagedHooksOnly` also blocks plugin hooks | **Confirmed**, except plugins force-enabled in managed `enabledPlugins`. It would stop code-graph's Stop hook. Ruled out. The docs do not say whether it blocks `--settings` hooks. |
| `settings.local.json` of the main checkout is also loaded from a linked worktree | **Docs say yes**: "in a worktree it uses the file at the main checkout's root". This matches 291's host probe. I assume the container does the same, so main's filtered mount stays. |
| Hooks from several scopes | They merge (add). A project file cannot remove a hook from `--settings` or managed settings. Identical handlers across settings files run once; a plugin's copy stays separate. |
| Project settings come from | The session's start directory: the worktree after this change, so main's tracked `settings.json` is no longer read. |
| `disableAllHooks` set in a worktree file vs hooks from `--settings` or managed settings | **Not confirmed.** The docs index lists it as settable in any file; whether managed hooks are exempt is not stated in the pages I could read. This is the one fact the design depends on. |

## Part 2: settings, hooks and the trade-off (D1, D2)

What changes: the worktree's tracked `.claude/settings.json` and its git-ignored `settings.local.json` become the project's settings, and both are writable by the worker. Today they come from main, read-only. After 290 this repo's tracked `settings.json` has no Maestro hook registrations, so no hook resolves to a worktree script; the risk is the worker editing the settings.

**Option A (recommended): guard hooks move to a per-launch managed settings file.**
- The launcher writes a managed settings file per launch (the image's baked deny rules from `managedSettingsJson()` plus Maestro's hooks by absolute path under the main checkout's read-only `.claude/scripts`, as 290 does) and mounts it read-only over `/etc/claude-code/managed-settings.json`, from a folder outside the repository. A hook cannot be removed by a project file; if managed hooks are exempt from `disableAllHooks`, the worker cannot switch them off either.
- `--settings` keeps the rest: sandbox off, main checkout as additional directory, status line, herdr hooks.
- The worktree's `settings.local.json` gets the filtered copy (no hooks, no read block) mounted read-only over it. It is git-ignored, so rebases are not affected. Main's filtered mount stays (docs: loaded too).
- Nothing is mounted over the worktree's tracked `settings.json` or `.claude/scripts`, so rebase, checkout and reset work, `git status` stays clean, and no root-owned placeholder is created.
- The tracked-read-block case (186): a read block cannot be lifted by any override, and a mount over the tracked file would show as a modification. The launcher refuses with an actionable message (move the key to `settings.local.json` or user settings; the container gets the filtered copy). Tested.

**Alternatives rejected**
- B, read-only mounts over the worktree's `settings.json` and `.claude/scripts`: breaks rebases that change them (every plugin task), shows a filtered file as modified, and a missing target gets a root-owned placeholder. The ticket already rules it out.
- C, `--setting-sources user` plus the project's settings injected through `--settings`: would cut the worktree files out entirely, but I found no documentation of what else the flag gates (project skills, agents, CLAUDE.md). Unverified, and I cannot probe it here.
- D, the ticket's proposed trade-off as it stands (leave the worktree settings writable and accept it): needs no new mechanism, but with `disableAllHooks` the worker could switch off every in-container guard hook.
- `allowManagedHooksOnly`: blocks plugin hooks. Ruled out.

**Trade-off statement for D2 (if the probe confirms managed hooks are exempt from `disableAllHooks`).** A worker can still change: its own permission rules, add its own hooks, its status line and `env`. It cannot: remove or disable Maestro's hooks, load an unfiltered `settings.local.json`, write the main checkout, forge an approval (read-only approvals folder, key unreadable), or merge (host approval). **If the probe refutes it**, the fallback is D: the sandbox is off in the container, so a worker that rewrites its worktree settings can skip its own in-container stops (for example commit on its own branch without asking), with the same limits on main, approvals and merge. The docs will state whichever holds.

**Hooks firing twice (the manager's question).** My design does not change it. Reading the scripts, `maestro-approval-guard.js`, `maestro-channel-write-guard.js`, `maestro-secret-guard.js` and the session-cleanup twin never call `projectOwnsHook` or `containerRunsProjectHooks`, so the plugin copy in the image fires beside the registered read-only copy. Cause read from the code, not observed. I propose a follow-up task, not this one.

## Part 6: resume (D3)

Both the transcript folder (`containerTranscriptDir`) and the herdr state file are keyed on the working directory, so they move to the worktree's key.

**Option R1 (recommended): record the launch directory in the host's launch record.**
- `writeLaunchRecord` already writes a first-write-wins record under `~/.config/maestro/launches`, which no container can reach. It gains `launch_dir`: `task-worktree` or `repo-root`.
- A fresh launch records `task-worktree` (when the record has none). `run --resume` reads it: `task-worktree` resumes with `-w <worktree>`, and a record with none, or a task with no number, resumes in the old layout (`-w <repo root>`).
- The host transcript folder is mounted at the container path for the recorded directory; the herdr state path follows it.
- Stated limit: a worker launched before this change resumes in the main checkout as before, so it keeps the old hook form and does not get code-graph stamping in its worktree until it is relaunched fresh.

**Rejected:** R2, mounting the same transcript folder at both container paths. It relies on `claude --resume` accepting a transcript recorded under another working directory, which I could not verify, and a wrong guess fails at resume time.

## Other points decided here
- D4, part 8 (ignored-mode installs): the worktree's scripts, settings and `maestro.json` are untracked copies, so no rebase argument applies. Choice: the same managed-settings design, plus a read-only mount of the lifted `settings.json` copy over the worktree's untracked file (the read-block case then works there instead of being refused). One test.
- D5: build order after approval: launch (`-w`, `CLAUDE_PROJECT_DIR`, additional directory), settings and managed file, config reads and `maestro-enable-task-routing.js` (write to main), resume record, injected note wording, docs, patch bump, then the host steps. Part 4 stays with 294; I only check that its fix holds from the worktree.

## What I could not do
My container has no login, so I ran no live Claude Code probe. A host probe under a throwaway `HOME` is needed for two facts: (1) whether `disableAllHooks` in a project file stops hooks from managed settings, and (2) whether the container loads main's `settings.local.json` from a worktree. I will hand over the exact `!` commands once you choose a direction.

## Decisions requested
- D1: Option A, or B/C/D?
- D2: accept the trade-off statement above (with its stated fallback)?
- D3: resume as R1?
- D4: the ignored-mode choice?
- D5: may I build after the host probe confirms (1), or do you want the probe first and the build only then?
