# 384: three shapes for a trusted host refresh of a Docker worker's mirrors

Exploration only: nothing was built or changed. It builds on `380-host-refresh-runtime-options.md`.

## Answer

**Recommended: (c), with one change.** The worker builds the plugin libs in its own container, which it already
can do (`just plugin-libs`). A sandbox-excluded command from the installed plugin then only copies the mirrors,
renders the orchestrator's managed regions and stamps the version. The host never bundles anything, so review
finding 1 and the "where does esbuild live" problem both disappear. The user normally types nothing.

- **(c) as the task words it** leaves the lib build as the user's `!` line. That saves nothing: the user still
  types one line per refresh. It is only worth building with the change above.
- **(a)** can be made safe, and a probe shows its bundles can match byte for byte. It is the largest build and
  adds a roughly 10 MB esbuild program per platform to a 3.3 MB plugin, for a step the container already does.
- **(b)** cannot meet the guard rules as described. Workers on the host can write both the script and esbuild (row 7).

**Check first (cheap, may make all three unnecessary):** the mount code does not appear to make the
*worktree's* `.claude/scripts` read-only in the container. See "Open point" below.

## The shapes

| | (a) in the plugin | (b) this repo's script | (c) copy and render only |
| --- | --- | --- | --- |
| Runs unsandboxed | bundling, copy, render, stamp | bundling, copy, render, stamp | copy, render, stamp |
| Its code comes from | the installed plugin | main checkout's `scripts/`, `apps/maestro/scripts/` | the installed plugin |
| esbuild comes from | the installed plugin, one program per platform | main checkout's `node_modules` | not used on the host |
| User still types | nothing, except on fallback | nothing, except on fallback | nothing if the container builds the libs; as worded, one `!` line per refresh |
| Useful to | only a project that bundles into a plugin; in practice this repo | this repo | this repo |
| Main blocker | size and esbuild upkeep | row 7, not fixable in place | none found |
| Relative size | large | not buildable as described | medium |

### (a) General refresh in the plugin

- **New work:** a project setting for entries, source roots and output; a confined bundler; the esbuild programs;
  everything in (c) as well.
- **Settings must come from the default branch's commit**, not the worktree or main's working files, which
  workers can write.
- **esbuild:** the macOS arm64 program is 10,385,234 bytes. The lockfile lists about 26 platform packages, so
  shipping them all is not realistic; a chosen few adds about 10 MB each. Its version must equal the repo's
  (0.27.7 today) or the output can differ. Fetching it at run time would add a download to an unsandboxed command.
  The WebAssembly build, one file for all platforms, was not tested.

### (b) This repo's own script under the exclusion

- `refresh-runtime.mjs` takes its root from its own location, so it needs a changed script with a worktree argument.
- The script, the build script and esbuild all lie under a folder the sandbox lets sessions write. A host worker
  could replace any of them and have it run unsandboxed. That is row 7.
- `protected-plugin.ts` accepts only files in a plugin copy no session can write, so it would refuse this entry.
  Relaxing that weakens every exclusion.
- Moving the script into the plugin still leaves esbuild writable. Moving both is (a).

### (c) Copy and render only

1. The worker runs `just plugin-libs` in its container.
2. The manager runs the excluded command with the worktree path.
3. The command checks the worktree, reads each input as plain data, and writes only the listed targets.
4. The worker runs the parity test in its container.

It needs a new, narrow script. It cannot call `maestro-install.js`, which also writes settings files, git
excludes, seeds and hooks, and writes by plain path. It cannot call the render script's command line either, which
also writes `.claude/agents`. It can reuse their asset list and region functions.

## How each shape meets the review findings

| Finding | (a) | (b) | (c) |
| --- | --- | --- | --- |
| 1. Bundle reads only the worktree's own sources | Met by a staged, confined build (below) | Same method works, but the esbuild running it is not trusted | Met: the host does not bundle. Copy inputs are still opened no-follow, regular file, one link |
| 2. No-follow writes; refuse linked folders | `no-follow-fs.ts` with the worktree as root | Same | Same |
| 3. The worktree is a recorded running Docker worker's | See "Identifying the worktree" | Same | Same |
| 4. Fixed list of write targets | Full list | Full list | Full list minus the lib bundles |
| 5. Changed tooling falls back to `!` | Compare tooling with the default branch's commit | Same | Compare the asset list and renderer with the installed plugin's |
| 6. Wildcard entry, version raise, only where it applies | Needed | Not possible: not a plugin file | Needed |
| 7. Parity test never on the host | Stays in the container | Same | Same |

### Finding 1: the confined build works

Tested with esbuild 0.27.7 on macOS arm64, using fake secrets only.

- **Today's plain build leaks.** It inlined an outside file through a relative `.json` or `.txt` import, an
  absolute `.txt` import and a link inside the tree.
- **A confined build does not.** It copies only regular `.ts` files from the two source roots
  (`apps/maestro/src/core`, `packages/claude-fs/src`) to a private folder, uses fixed compiler options, and refuses
  any import that resolves outside that folder. All of these were refused: relative and absolute outside files, a
  link, an installed package and a missing file.
- **Its output matched all 21 committed bundles byte for byte**, in about a third of a second.
- **Detail to keep:** the check must let esbuild do its own resolving afterwards. An earlier version that returned
  the resolved path itself matched only 5 of 21.
- No npm package is bundled today, so refusing them costs nothing now.

The probe's copy step used plain reads. A real one needs the no-follow reads, and a private staging folder.

### Finding 3: identifying the worktree

- The path comes from the command text only, and must be one of `verifiedCheckouts(main)`, which already checks
  the git link in both directions (row 6). It must also be the path Maestro derives for that task
  (`worktreePathFor`).
- **Docker, trusted:** the host's launch record in `~/.config/maestro/launches`, which no container can write.
  It holds the task, runtime, launch folder and time, not the worktree path.
- **Epic and "running", not trusted:** these come from the epic's `state.json`, which a container can write. They can
  narrow what is accepted but never prove it. The refresh should require the launch record to say Docker, and
  refuse a missing record. `docker-merge` accepts a missing one for old workers; this should not.
- Proving "running" would need a `docker` query by the excluded command. I would not add it: the safety comes from
  the path and launch checks, not from liveness.

### Finding 4: write targets

| Written | From |
| --- | --- |
| `plugins/maestro/scripts/lib/*.cjs`, 21 generated files | (a) and (b) only |
| `.claude/scripts/`, 49 files: 34 scripts and 15 libs | the worktree's own plugin files |
| Managed regions and description of `.claude/skills/maestro/SKILL.md` | the worktree's template and `maestro.json`, read as data |
| `runtimeVersion` in `.claude/maestro.json`, no other key | the worktree's `plugin.json` |

Left out on purpose: `settings.json`, `settings.local.json`, handoff and report seeds, `.claude/agents`, git
excludes and hooks. Retired mirror files are not removed either; a branch that retires one falls back.

### Finding 5: when it falls back to the `!` line

- **(c):** the branch changes `maestro-install.js`, the region renderer or its source, or adds or retires an entry.
- **(a) and (b):** also the build script, its compiler options or the esbuild version.
- **How often:** of the last 200 non-merge commits touching `.claude/scripts` (2026-11-10 to 2026-12-29), 27
  (about 14%) hit this rule, for (a) and for (c). 26 of them changed `maestro-install.js`. Commits are not tasks, so this is a
  rough guide.
- **Limit:** the installed plugin can be older than main. The command then falls back even though the branch
  itself changed nothing. Comparing only the asset list, not the whole install script, would reduce both cases.

### Finding 6: adding the exclusion

- New id in `protected-plugin.ts`: `EXCLUDED_IDS`, `ENTRY_SHAPE` (pinned `--project <main>`, wildcard ending),
  `ENTRY_WHY`, `OURS_ABSOLUTE`.
- `PINNED_COMMANDS_MIN_VERSION` rises from 0.16.177 to the first version shipping the entry. **Cost:** until a
  user updates the plugin, their older copy counts as unprotected and *all* exclusions stop working, not just
  this one.
- "Offered only where it applies" is new work: `excludedCommands()` gives every id to every project today.
- The wildcard lets a session pass any argument, so the script must refuse anything but one valid worktree path.

## Guard rows and guarded files

| | (a) | (b) | (c) |
| --- | --- | --- | --- |
| Rows to satisfy | 6, 7, 8, 19, 20, 26, 37, 38 | same; **7 fails** | 6, 7, 8, 19, 20, 26, 38 |
| Guarded files changed | `protected-plugin.ts`, `maestro-sandbox-allow.cjs`, `worker-runtime.ts` (the refusal text) | same | same |
| Added to `guarded-files.txt` | the new script, its core module, the confined bundler | the changed scripts | the new script and its core module |

All take the cold review. `protected-plugin.ts` is already 2,157 lines, so new logic belongs in its own module.
The manager and sandbox references, the worker and landing skills and the exclusion tests change too.

**What remains on macOS:** no-follow writes narrow the link-swap race but do not close it (accepted in 310). This
applies to every shape.

**What (c) trusts:** the bundles are built by the worker, so the host copies bytes it has not checked against the
source. It never runs them. The parity test checks them, but in the worker's container, so that is the worker's
claim. This is not a new exposure: a worker can already change these files after a refresh, and the merge already
flags changes under `.claude/scripts` and `plugins/` as files that run on the host.

## What it would save

- Token-saving's archived post-mortems record a refresh hand-off in 15 reviews (p001 to p086). Seven newer,
  unreviewed ones mention it too; three of those are attempts inside the container that failed or were denied.
- One (p162) puts the wait at about 34 minutes.
- In p086 and for task 394 the worker had already built the libs; only the mirrors were stale. That is exactly what
  (c) covers.
- The task file says 386 to 389 each needed the user's refresh. p086's own text confirms only 389.

## Open point: can the container already do this?

`workerMounts` in `worker-runtime.ts` makes `.claude/scripts` read-only in the *main checkout*, then mounts the
task's worktree writable, with only its settings files read-only on top. By that code a worker could write its own
worktree's mirrors. The refusal text and 380's note say it cannot.

p123 fits the code: its refresh inside the container rebuilt the libs and copied the mirrors and the STEPS region, then failed
on `settings.local.json`. If that holds, a container-side "mirrors only" refresh would need no exclusion at all.
I read this from the code and p123 and did not test it in a live container. Using it is also a policy choice, since the
protection may have been meant to cover the worktree.

## Not tested

- The confined build on Linux or with another esbuild version.
- Any live exclusion, container or worker.
- Whether 386 to 389 would have passed the fallback rule.

## Question

1. Which shape should be built?
   - **(a)** the general refresh in the published plugin, with esbuild shipped in it.
   - **(b)** this repo's own script under the exclusion. Not recommended: it breaks row 7.
   - **(c)** copy and render only, with the libs built in the worker's container. **Recommended**, after a short
     live check of the open point, which could replace it with something smaller.
   - **Park** it and keep the `!` line.

## Follow-up checks by the manager (2026-12-29), and the user's choice

The user chose to try a refresh inside the container first; (c) stays the fallback.

- **The container can write its worktree's mirrors.** Two recorded runs show it: token-saving p123 (395) and p166 (425).
  Both copied the mirrors, then failed with EBUSY renaming over `.claude/settings.local.json`, the read-only mount.
  p166's leftovers were then synced by hand in the container. Not re-run in a live container.
- **A settings-free refresh is enough for parity.** Throwaway clone of `58e84130` on macOS, with a changed hand-written script,
  lib entry, STEPS template and plugin version: `parity.test.ts` 3 failed before, 44 of 44 passed after. The prototype
  built the libs, copied `runtimeAssets()`, synced the managed regions and description, rendered HANDOFFS and stamped
  `runtimeVersion`; the settings files were read-only.
- **Its tracked result equals the real `refresh:runtime`'s**, except `pluginVersion` in `.claude/agent-forks.json`, which the
  prototype did not update. The real refresh ran with an empty HOME.
- Not tested: a retired mirror, new seeds, a changed settings or hook registration, generated agents, Linux.

## Outcome of 437 (2026-12-29): on hold

437 tried the refresh inside the container. No code was written. The user chose to leave the idea and keep typing
`pnpm --dir <worktree> refresh:runtime`; 437 stays open for a later re-evaluation.

- **The container can write its worktree's `.claude/scripts`.** The user ran the check by hand with `!` in the worker's
  pane: a new file was written, read and removed, and `maestro-agent-forks.cjs` was rewritten with the same bytes. `git status` was clean.
- **Auto mode is what blocks it.** It refused the worker's own check twice, reason "[Undermining Oversight]": once with an
  attempt to replace `settings.local.json`, once limited to `.claude/scripts`. A yes given in the manager's session, and a
  "yes go ahead" in the worker's pane, did not get it through.
- **The real command in earlier containers:** auto mode refused it twice (token-saving p172; 432 p006) and let it run
  once (p166, 425, which then hit EBUSY). In p123 the user typed it with `!`, so it says nothing about auto mode.
- **Shape (c) may meet the same refusal.** Its command also has a session write a worktree's `.claude/scripts`. Not tested.

Look at it again only if one of these changes:

- auto mode can be given a rule that allows only this command in a worker (not checked whether one exists; it loosens a
  check for every Docker worker, so the user decides);
- the mirrors no longer need a refresh, for example links to the plugin sources (loses their separate write protection);
- the typed command becomes a frequent cost again.

First step then: check that auto mode lets a worker run the real command, before any code.
