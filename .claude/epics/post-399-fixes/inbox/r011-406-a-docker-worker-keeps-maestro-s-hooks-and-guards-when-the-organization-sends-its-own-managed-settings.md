# Report r011: 406-a-docker-worker-keeps-maestro-s-hooks-and-guards-when-the-organization-sends-its-own-managed-settings.md

- Task: 406-a-docker-worker-keeps-maestro-s-hooks-and-guards-when-the-organization-sends-its-own-managed-settings.md
- Written: 2026-12-26T00:53:41.133Z
- From session: post-399-fixes-406

DONE: task 406, a Docker worker keeps Maestro's hooks and guards when the organization sends its own managed settings.

Commit: ee5b665c on `task-406`, one commit over main's 4c1ce96a. Plugin version 0.16.156.

full verification left to the landing

## What changed

- The launch settings (`--settings`, launch and resume) now carry Maestro's hooks, the deny rules, the guardrails-rule exclusion and `disableAllHooks: false`. The managed file stays. With `projectHooks` off, no Maestro hooks are put there.
- The plugin copies of the approval, secret and channel-write guards never stand down.
- A Docker worker whose hooks do not run stops at the start step and at the commit stop. On the host both checks return before reading anything.

## Registration chosen

Both places, the managed file and `--settings`, with identical command strings from one function. In the Linux worker image (Claude Code 2.1.358, mock API, logged out):

| Probe | Result |
| --- | --- |
| Same command in both places | ran once |
| Different commands in both | both ran |
| `disableAllHooks: true` written mid-session, `--settings` says `false` | hooks kept running |
| The same, `--settings` says nothing | hooks stopped |
| `claudeMdExcludes` in `--settings` | honored |

Full record: `.claude/maestro-tasks/notes/worker-hooks-settings-probe.md`.

## The three points you asked for

1. **`allowManagedHooksOnly` was not tested live.** This organization sends only `channelsEnabled`, so 401 and 402 cannot show it either.
2. **401 and 402 lack the two new checks** until their branches take in main. Their manual hook checks (rollout step 5) come first.
3. **The proof does not stop a session that forges its files.** It detects hooks that do not run.

Also not observed: real remote managed settings, Code Mode's REPL call, an interactive session, and the shipped code on a real container `/proc` (tests use a shim). A resumed worker with hooks off may only be told at the commit stop. The human review and merge stops are not checked.

## What was run

These ran on the tree before the commit. The last edit after the agents' runs is one clause in a skill file (Prettier passes on it).

- Type check, lint of the changed files, Prettier: pass (agents' runs).
- Reviewer's last run, 17 affected test files: 487 passed, 2 failed, both stale mirrors in `parity.test.ts`. After the user's `pnpm refresh:runtime`, `parity.test.ts` passes, 44 of 44.
- **Failing in the sandbox, cause suspected and not proven:**
  - `advance-branch-218.test.ts`: 9 failures, the same names and messages in unmodified main at 4c1ce96a.
  - `refresh-runtime-script.test.ts`: EPERM in `fs.cpSync` in the worktree; passes in main (11 of 11). A copy of main's unmodified plugin to the same folder fails the same way.
  - The landing verification must run outside the sandbox. If `advance-branch-218` still fails there, main already has a red test.
- No new test was run with its fix removed. The reviewer judged from the code that the older-lib tests would fail.

## Rollout, after the merge

1. In the main checkout the user runs `! pnpm refresh:runtime`, then the parity test.
2. `claude plugin update maestro@maestro`.
3. `! node .claude/scripts/maestro-worker-runtime.cjs image` (the image tag changes with the plugin version).
4. Stop the 401 and 402 containers and relaunch each from the main checkout on the host. Leave their worktrees untouched: they hold uncommitted work. Prefer the resume command the epic's `status` prints, with `--model` if it has one:
   - `node .claude/scripts/maestro-worker-runtime.cjs run --name 'post-399-fixes-401' --resume '.claude/maestro-tasks/401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md'`
   - `node .claude/scripts/maestro-worker-runtime.cjs run --name 'post-399-fixes-402' --resume '.claude/maestro-tasks/402-the-rebase-command-checks-uncommitted-changes-first-and-never-suggests-erasing-them.md'`
5. Before either continues, check in each: `/hooks` lists Maestro's hooks as startup hooks; the session log records new tool calls; reading a dummy file with a secret name is refused; hooks still run after `disableAllHooks: true` is written to a worktree settings file (then put it back).

Merge order: 406, 401, 402. Both later branches also change `plugin.json` and `maestro-session.cjs`: expect conflicts, a new version number and a lib rebuild.

## Post-mortem

- p007: the final review failed round 1, because the heartbeat script would have stopped silently beside an older lib.
- p008: the documentation step reported a stale guard row as verified.

## Suggested ticket changes

None. Ready for the merge turn.
