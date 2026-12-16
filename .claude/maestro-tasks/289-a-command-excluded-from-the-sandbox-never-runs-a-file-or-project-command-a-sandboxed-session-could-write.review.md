# 289 — manager review (direction), round 1

## Goal

No sandbox-excluded command runs a file, project command or git hook a sandboxed session could write. This closes the probe's B1 (main's relative exclusion reaching a worktree), A7 (a planted `sub/.claude/scripts` matched after `cd`) and A10 (`verify_command` repointed through an editable `maestro.json`).

## Deviations

- Every exclusion is now an absolute path into the installed plugin copy that `installed_plugins.json` records. It is refused when any worker-writable root holds that copy, and it fails closed on hidden user settings. Each run is pinned with `--project <main checkout>`, which must be the main checkout or one of its registered worktrees, and a second `--project` is refused. Git is hardened through `GIT_CONFIG_*` overrides (hooks, fsmonitor, filters and merge drivers off), with `GIT_*` dropped, instead of `--git-dir`/`--work-tree` on every call.
- Only the Docker-worker merge (`docker-merge`) stays excluded, and it refuses a host task. A host worker's merge is printed as one `!` line through the protected copy (`merge-plan`).
- The exact command text comes from two print paths: `maestro-sandbox-allow.cjs --print <id>` and `maestro-task-status.cjs excluded <id>`. Messages point to `excluded <id>` rather than embed a machine path.
- `maestro-install.js` and `install.ts` are unchanged. Neither writes `excludedCommands`; that is `maestro-sandbox-allow.cjs`'s job, as before.
- The resolver ships inside the existing `maestro-skill-availability` lib bundle; no new bundle was added.

## Decisions

- **Config fallback, which was kept, not dropped:** `manager_approval` and `approvals_in_manager` still fall back to the live file when no value is recorded for the worker (no worker record, or a worker from before 181/194). The three gates now read that fallback from the MAIN checkout through `mainCheckoutConfig`. The main checkout is confirmed by the admin folder's `gitdir` back-pointer and must lie outside the worktree; anything else gives null, never the worktree's file. A recorded value still wins.
- **Migration:** the retired relative entries are recognised by exact text, and update and worktree prep retire them, in main's `settings.local.json` too. User entries are untouched; a user entry that runs a file under a writable folder is reported.
- **Accepted limits in the backend's own adversarial pass:**
  - an env-prefix preload such as `NODE_OPTIONS`, left to the permission layer;
  - render's output follows an editable `maestro.json`;
  - the installer's writes by path are not link-checked;
  - a host worker can forge a fake main checkout in a writable folder (host workers are not isolated);
  - the `excluded <id>` print runs from the project copy, but it only prints;
  - the `merge-plan` rebase-start step still names the project copy, a follow-up.

## Touches

- New: `apps/maestro/src/core/protected-plugin.ts`, holding `protectedPluginCopy`, `excludedCommands`, the print helpers, `hardenExcludedRun`, `linkOnPath` and the retired-entry sets.
- `gate-project.ts` (`mainCheckoutConfig`), `approval-guard.ts`, `epics.ts`, `manager-approval.ts`, and `plugin-entries/maestro-skill-availability.ts` and `maestro-session.ts`, with the libs rebuilt.
- Plugin scripts: `maestro-sandbox-allow.cjs`, `maestro-task-status.cjs`, `maestro-epic.cjs`, `maestro-agent-forks.cjs`, `maestro-render-orchestrator.cjs`, and the three gates (approval guard, human-review gate, worker-question gate).
- Published skills: `land-the-task`, `maestro-install`, `maestro-manager`, `maestro-update`, `maestro-uninstall`, and `templates/maestro/SKILL.md`.
- `plugin.json` goes from 0.16.89 to 0.16.90.
- Still to do: the tests (@test rewrites about 30 old-form assertions and adds the new coverage), then the review, then @scribe for `.claude/skills` and `references/sandbox.md`/`herdr.md` (including the herdr opt-in being a full escape).

## Sibling impact

- **292:** relies on `mainCheckoutConfig` for an edited worktree `maestro.json`.
- **288 and 315:** both edit `epics.ts` and `manager-approval.ts`; whoever merges second rebases, rebuilds and re-bumps.
- **310:** its `worker-worktree` entry is covered here.
- After landing, every project's exclusions are stale until `/maestro-update` (or `sandbox-allow --apply`). Existing task worktrees (`staleWorktrees` listed 260, 261, 264, 265, 289 and 299) need prepare re-run.

## Questions

1. Do you accept the two direction changes from the ticket's wording: hardening git with the `GIT_CONFIG_*` env and `--project` pinning instead of explicit `--git-dir`/`--work-tree` on every call, and two print commands (`sandbox-allow --print`, `task-status excluded`)?
2. Is the rebase-start `!` step in `merge-plan`, which still names the project copy, acceptable as a follow-up, or in scope here?
3. Will you run the AFTER probe (B1, A7, A10 and an edited worktree `maestro.json`) once the user has run `pnpm refresh:runtime`, updated the plugin and run `/maestro-update`?

## Proposed commit (commit stop, task-289, on 151336ae)

Stages every file in `git -C <WT> status --short` (all are task 289's: sources, tests, plugin scripts and docs, generated libs and their `.claude/scripts` mirrors after the user's `pnpm refresh:runtime`, concept skills, scribe-output). Nothing else.

```
feat(maestro): 289 excluded commands run only the protected plugin copy, with git pinned

- every sandbox exclusion points at the installed-plugin copy from installed_plugins.json
- excluded scripts run git with hooks, fsmonitor, filters and drivers neutralised
  (protected-plugin.ts: pinned env, subcommand allowlist, shell tokenizer refusals)
- only the Docker-worker merge stays excluded; the host merge and rebase-start are one `!` line
- merge preview writes objects to a user-owned scratch folder, never main (212 leak)
- /maestro-update and uninstall migrate entries; the three gates fall back to the
  main checkout's maestro.json
- docs: the herdr opt-in is a full sandbox escape
- plugin 0.16.90 (re-bumped above main at the merge turn)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Checks on the uncommitted tree: parity 44/44 and worktree-merge 17/17 after the refresh; affected pinning tests 96/96 in the user's unsandboxed run; @test round 9 452 passed, 3 skipped. Full verification left to the landing.

## Proposed commit (commit stop, task-289, on 75df9c1c, red-suite #2 fix)

Stages the 16 files in `git -C <WT> status --short`, all task 289's: gate-project.ts, maestro-session.ts, the three gate scripts, the rebuilt lib and the `.claude/scripts` mirrors (user's `pnpm refresh:runtime`), three tests, three concept skills (user's scribe apply). Plugin stays 0.16.92 (one patch above main's 0.16.91).

```
fix(maestro): 289 gates refuse an unconfirmable or forged maestro.json instead of failing open

- gateProjectConfig replaces mainCheckoutConfig: a main checkout or non-git folder reads its
  own file, a confirmed worktree reads main's, anything else is a refusal and the gates deny
- a confirmed worktree's missing, unreadable, non-v3 or non-boolean main config is refused
- read only through real folders and a regular file (O_NOFOLLOW, fstat, nlink 1, FIFO-safe)
- refuse nested fake layouts, roots under .claude/.git (case-folded), case-variant names
- tests: config-fallback-289 (71), stale 083/094 assertions updated; guard-design rows 27-31

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Checks on the uncommitted tree: typecheck pass; config-fallback-289 71/71; gate set + parity 2495 passed, only failure `team-meeting-hooks` export-vs-HEAD (clears once the rename is committed; no caller of mainCheckoutConfig remains); parity 44/44 after the refresh; final guard-design review: approve. Full verification left to the landing.

## Merge plan (merge stop, task-289 at b42dfe2726967ddf6158219a557f80b07dae0876 into main)

`tested` recorded green on b42dfe27 against base 36af0888 (full verification green on it; log .claude/logs/verify-20261216T011822.log). `merge-plan`: BEHIND 0 main, merges clean. The branch changes host-run files (`.claude/scripts/**`, `.claude/skills/**`, `.claude/maestro.json` runtimeVersion 0.16.92, plugin source), so the user's answer covers those.

1. set-aside: main's uncommitted `.claude/maestro.json` change (removes `"manager_channels": true`) goes into stash `maestro-merge-task-289`.
2. merge (sandbox-blocked, run by the user): `maestro-task-status.cjs merge 289-…md` (--no-ff, removes the worktree, deletes task-289, records the landing; VERIFY skips if identical to b42dfe27).
3. restore-stash: puts the `manager_channels` removal back on main.

Bookkeeping committed by the merge itself: inbox r235-r240, post-mortem.json, state.json, this review file, status.json.
