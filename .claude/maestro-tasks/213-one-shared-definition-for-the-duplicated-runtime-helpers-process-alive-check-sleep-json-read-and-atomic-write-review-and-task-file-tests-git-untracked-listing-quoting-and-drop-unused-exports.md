# One shared definition for the duplicated runtime helpers (process-alive check, sleep, JSON read and atomic write, review and task file tests, git untracked listing, quoting) and drop unused exports

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Builds on multi-epic-coordination task 211, which already folded part of an earlier scout's duplicates (writeAtomic, realPathOrResolved, seed successChain/conditionEdger, TASKS_SUBDIR): read its diff first and reuse those helpers, never add a second copy. The containerized-workers epic-end refactor scout found helpers copied across the core modules, and one copy pair that behaves differently. Give each one a single shared definition and make every caller import it, with no change in behaviour except where named below.

1. isProcessAlive: worker-lock.ts rejects pid <= 0 (pid 1 counts as alive) while session-heartbeat.ts rejects pid <= 1. Pick one rule (check what each caller needs; pid 1 is init/launchd and is never a Maestro session or worker), share one definition, and add a test that pins the chosen rule for pid 0, 1 and a live pid.
2. sleepSync (Atomics.wait): one copy, used by worker-lock.ts, epics.ts and run-metrics.ts.
3. Read-JSON-or-null: reuse config.ts readJsonSafe from manager-approval.ts, worker-runtime.ts and the other local readJson variants that do the same thing (detect, skill-availability, session-runtime, marketplaces: check each is really equivalent before replacing).
4. Atomic JSON write: task 211 adds a shared writeAtomic; make manager-approval.ts writeJson and shared-stamp.ts writeStamped use it too if 211 left them out.
5. Review-file test: tasks.ts and shared-stamp.ts inline the review-file regex; use the existing REVIEW_FILE_PATTERN / isReviewFile. The "## Acceptance criteria" task-file test is also in both; move it to one fs-only module both import (shared-stamp cannot import tasks.ts without a cycle).
6. Git untracked listing (ls-files --others --exclude-standard --full-name -z): one exported helper used by landing-guards.ts (twice) and rebase-guard.ts. Same for the bare-when-safe shell quote helper, which leaves a safe string unquoted (rebase-guard's `quote`, landing-guards' `shellQuote`, and any copy in landing.ts) (211 skipped shellQuote on purpose, so it is this task's). worker-runtime.ts's exported `shellQuote` always quotes: it is a different function, so keep it separate and give the two distinct names so nobody merges them later. Any realpath-or-resolve closure that 211's realPathOrResolved did not already replace moves to it, except the resolvers of item 11 and the approval guard's own path resolver (it expands ~ and never returns null), which stay out of this item. And the project-prefix normalisation repeated in landing-guards isMaestroStatePath and isBookkeepingPath.
7. mainCheckoutRoot exists twice with different methods (install.ts spawns git rev-parse --git-common-dir; worktree.ts reads the .git file). Keep one, or if they must differ, rename one and say why in a comment.
8. worktree-adoption.ts rebuilds the claim path by hand; use claims.ts claimPathFor.
9. Drop the export keyword from symbols nothing else imports: workerLauncherPath, runWorkerLauncher (worker-launcher.ts), channelWriteAbsoluteRule, channelLocalAllowRule, LEGACY_CHANNEL_WRITE_ALLOW_RULE (install.ts). Recheck with a search first.
10. One shell walker for the approval guard (folded in from task 255, ticket review 2026-12-10). The approval guard picks shell commands apart twice: once for its general judgement of a command and once for finding landing stops (git commit / git merge), each with its own recursion through `sh -c`, `eval`, heredocs, pipes and command substitution. In a security guard the two copies can drift: teach one to see through a new wrapper and not the other, and a commit hidden that way stops counting as a landing stop. Replace both with one shared walker that yields the simple commands to judge. No guard verdict may change.
11. One resolver for the two write guards (from 255). channel-write-guard.ts and worktree-write-guard.ts each have a private `realResolve` (the real path of the deepest existing ancestor plus the missing tail, null on a dangling symlink). Move it to one shared module both import. It is not 211's realPathOrResolved (that one never returns null), so do not merge the two.

Every shared helper must live in a module that imports only node fs/path/child_process (no node:sqlite), because the plugin's generated libs bundle these modules. Then rebuild the plugin libs, bump the maestro plugin patch version, and the user runs pnpm refresh:runtime so the .claude/scripts mirrors and the parity test agree. Out of scope: the ipc.ts handler helpers, the seed.ts chain helper, and switching rebase-guard from git status --porcelain to diff --name-only.

## Acceptance criteria

- [ ] isProcessAlive has one definition and one documented rule for pid 0 and pid 1, pinned by a test; worker-lock and session-heartbeat both use it
- [ ] sleepSync, read-JSON-or-null, the review-file test, the task-file test, the untracked listing and the quote/literal helpers each have one definition, the atomic-write and realpath-or-resolve callers all use 211's helpers, and a search finds no remaining copy
- [ ] mainCheckoutRoot has one definition, or two differently named ones with a comment explaining the difference
- [ ] worktree-adoption.ts reads claims through claimPathFor
- [ ] The five unused exports are no longer exported
- [ ] The bare-when-safe quote helper has one definition; worker-runtime's always-quote helper stays separate under a distinct name
- [ ] One shared walker feeds both the approval guard's general command check and its landing-stop check; a test shows a git commit hidden in sh -c, eval, a heredoc, a pipe and a command substitution is caught by both
- [ ] The channel and worktree write guards import one shared resolver that still returns null for a dangling symlink; the approval guard's own path resolver is unchanged
- [ ] Every existing guard test passes unchanged (no verdict changes); the maestro-architecture hooks sub-concept is updated if it names the walkers
- [ ] No shared helper module imports node:sqlite; the generated plugin libs are rebuilt and the parity test passes after pnpm refresh:runtime
- [ ] plugins/maestro plugin.json patch version bumped
- [ ] just verify passes

## Touched surfaces

- apps/maestro/src/core/{worker-lock,session-heartbeat,epics,run-metrics,config,manager-approval,worker-runtime,install,uninstall,shared-stamp,tasks,human-review-gate,landing-guards,landing,rebase-guard,hook-arbitration,worktree,worktree-adoption,claims,worker-launcher}.ts
- new shared fs-only helper module(s) under apps/maestro/src/core (owner: this task)
- plugins/maestro/scripts/lib/*.cjs (generated)
- plugins/maestro/.claude-plugin/plugin.json (version)
- .claude/scripts mirrors (pnpm refresh:runtime)
- apps/maestro/src/core/{approval-guard,channel-write-guard,worktree-write-guard}.ts (items 10 and 11, from 255)
- .claude/skills/maestro-architecture (hooks sub-concept) if it names the walkers
- 211 is merged (reuse its helpers). Blocked by 212 (maestro-task-status, landing-guards, libs, plugin.json). 234 also edits approval-guard.ts but may change no code: not a blocker; if it lands first, rebase onto it

## Blocked by

- `212-landing-a-task-asks-for-one-merge-approval-and-at-most-one-command-with-the-merge-sequence-owned-by-the-land-the-task-skill.md`

## Manager direction

Added 2026-12-14 from other epics' end-of-epic refactor scouts (notes n033, n034, n035, n039; n034 and n039 agreed by the user in those epics). These join the scope above:

12. **worktree.ts always-quote copy (n034, user-agreed).** worktree.ts has a private `shq` byte-identical to worker-runtime.ts's always-quote `shellQuote` (item 6's distinct-name helper). worker-runtime.ts imports worktree.ts, so worktree.ts must NOT import from worker-runtime.ts (cycle): move the always-quote helper into the shared fs-only module this task owns, and have both import it from there.
13. **gitdir read (n034, user-agreed).** worktree.ts reads a `.git` file with `/^gitdir:\s*(.+?)\s*$/m` twice (`mainCheckoutRoot`, `brokenRegistrations`), and worker-runtime.ts has the same regex (n033). Fold into one small helper as part of item 7.
14. **taskStem (n033, optional).** merge-trust.ts and manager-approval.ts each define `taskStem`; share one if they are really equivalent.
15. **sha256 (n035).** Task 307 (agent-hand-offs) has merged: `sha256(text)` is exported from `shared-stamp.ts`. Reuse it; add no second sha256 helper.
16. **session-title CLAUDE_CONFIG_DIR (n039, user-agreed; a small behaviour fix, not only a dedup).** `session-title.ts` `claudeHome` re-derives the config folder as `CLAUDE_CONFIG_DIR || ~/.claude` without the `~` expansion and `path.resolve` of `userConfigDirs(env).configDir` in `user-settings-files.ts`. Call that instead, with a test using a `~`-prefixed value.

Item 1 note (n033): inside a container the main process is often pid 1; check that the chosen pid rule is right there too.

Extra acceptance criteria: worktree.ts has no private copy of the always-quote helper or of the gitdir read, and a search finds one definition of each; no new sha256 helper; session titles resolve under a `~`-prefixed `CLAUDE_CONFIG_DIR`.

Extra touched surfaces: `merge-trust.ts`, `session-title.ts`, `user-settings-files.ts`. Overlap: 307 already merged (no order needed); the version and libs overlap every open plugin task, whoever merges second brings in main, rebuilds and takes the next patch.

## User decisions (2026-12-14, during the run)

- **Pipe gap closed here (one deliberate verdict change).** The approval guard's general check did not read text piped into a bare shell (`echo "<approve>" | bash`, `sh`, `bash -s`, `sh -s`), while the landing check did. Pre-existing gap; the user chose to close it in this task: the general check reads piped shell input like the landing check. It only adds a deny; every existing guard test still passes unchanged, and the done report names it.
- **"Caught by both" reading.** The general check never judges `git commit` (it judges the approve, the recorder and the key). The criterion is met when the landing check catches the hidden commit and the general check catches the hidden approve through the same five wrappers (sh -c, eval, heredoc, pipe, command substitution).
- **pid rule (manager m059).** pid <= 1 (and non-integer) is dead everywhere, worker-lock included (a behaviour change for worker-lock; name it in the done report).
