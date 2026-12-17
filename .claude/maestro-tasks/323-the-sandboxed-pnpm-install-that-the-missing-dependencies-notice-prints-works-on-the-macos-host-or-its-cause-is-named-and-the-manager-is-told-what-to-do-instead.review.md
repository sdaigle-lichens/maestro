# Task 323 — manager review (direction brief, round 1)

## Goal
Find why the sandboxed notice install fails on the macOS host with ERR_PNPM_INVALID_NODE_VERSION "24.12.0\nv25.8.2", and fix it where it belongs, or name the cause in the notice and the manager guidance.

## Deviations
None from the ticket. The printed command is unchanged, so nothing goes upstream to claude-tools and the guard files are untouched.

## Decisions
- Cause found. Inside the macOS Seatbelt sandbox, `posix_spawnp` (which pnpm 12's Rust binary uses to run `node --version`) starts BOTH `~/.nvm/versions/node/v24.12.0/bin/node` (first on PATH; the sandbox can run it but not read it) and then `/opt/homebrew/bin/node`. Both print into the same pipe. pnpm reads all of stdout and strips one leading `v`, which gives "24.12.0\nv25.8.2". Shell lookup, execvp, Python subprocess and libuv start only one node, which is why the earlier separate probes looked clean.
- Evidence: in a $TMPDIR fixture with a throwaway HOME and store, the same failure appears. Removing the nvm folder from PATH gives exit 0. Python `os.posix_spawnp` under the session PATH returns 'v24.12.0\nv25.8.2\n' from one pid. A fake `node` shows pnpm calls `node --version` exactly once.
- Fix: the user's environment (remove the nvm bin folder from the PATH Claude Code starts with), not Maestro. The notice now names the cause and says the `!` install is expected on such a host. The fallback (a non-zero exit means hand the user `! pnpm --dir <worktree> install`) stays, now that the cause is documented.
- p041 / p043: close as the known macOS PATH cause; it is not a Maestro defect. Filing a pnpm report upstream is optional (pnpm could resolve node to an absolute path before spawning it).

## Touches
- apps/maestro/src/core/worktree-deps.ts: a `323` header note beside the 311 note, and a new PNPM_NODE_VERSION_CAUSE sentence in the GUARDRAILS_PNPM_STORE notice
- plugins/maestro/scripts/lib/maestro-session.cjs (regenerated)
- plugins/maestro/skills/maestro-manager/SKILL.md, step 4.0 install paragraph
- plugins/maestro/.claude-plugin/plugin.json: 0.16.95 to 0.16.96

## Sibling impact
Parallel 319/321/322: whoever merges later re-bumps the version. The .claude/scripts mirror waits for `pnpm refresh:runtime` on the host.

## Questions
- Is it right to keep the cause as a user-side PATH fix (recorded in the notice), rather than adding `--config.node-version` to the command upstream? That flag pins one machine's version, so we don't propose it.
- Host check for you: at the next host-worker prepare, run the notice's command as printed and report its exit code. Expect 1 until the PATH changes, 0 after.

## Proposed commit (commit stop)

On branch task-323, base fe64cfde. These 9 files are staged by path:
- apps/maestro/src/core/worktree-deps.ts
- apps/maestro/test/core/worktree-deps.test.ts, apps/maestro/test/core/worker-worktree-311.test.ts
- plugins/maestro/scripts/lib/maestro-session.cjs (generated), .claude/scripts/lib/maestro-session.cjs (mirror, from the user's refresh:runtime)
- plugins/maestro/skills/maestro-manager/SKILL.md, plugins/maestro/.claude-plugin/plugin.json (0.16.95 to 0.16.96)
- .claude/maestro.json (runtimeVersion 0.16.96, from refresh:runtime)
- .claude/skills/task-queue/sub-concepts/task-claims.md (dev doc)

Message:

    fix(worktree-deps): name the macOS cause of the sandboxed pnpm install failure (task 323)

    Inside the macOS sandbox, posix_spawnp (used by pnpm 12 for `node --version`)
    starts both a run-but-not-read nvm node first on PATH and the homebrew node,
    so pnpm reads "24.12.0\nv25.8.2" and fails with ERR_PNPM_INVALID_NODE_VERSION.
    The opt-in notice and the manager's step 4.0 now name the cause and the
    user-side PATH fix; the printed command is unchanged.

Verified on the uncommitted tree: typecheck passes, lint passes, the worktree-deps, worker-worktree-311 and parity tests pass (90/90). Full verification is left to the landing (the `tested` run in the merge turn). The merge turn is still to come: main moved to f8746e4c (319, plugin 0.16.96), so the version gets re-bumped above main's in that turn.

## Merge turn (commit stop at 0e179e4e)

Branch task-323 is at 0e179e4e1e141718e2fedc0aa8e446db150b6348 (the commit approved under r262). The plan:
1. `git switch --detach`, then `git merge 088d4c6750327a19c59571faa88b82e3f6c7e54d` (main, plugin 0.16.97).
2. Resolve the plugin.json conflict to 0.16.98. In .claude/maestro.json keep main's runtimeVersion.
3. Commit the merge with the default message ("Merge commit '088d4c67' into HEAD").
4. Move task-323 with maestro-advance-branch.
5. Run `tested --base 088d4c67`, the full verification, then ask for the merge approval.

## Merge plan (merge stop at 2525a1f0)

task-323 is at 2525a1f0e9228b23f1cf4896009944531dbee0e7, which merges main 088d4c67. plugin.json is at 0.16.98 and .claude/maestro.json keeps main's runtimeVersion (0.16.96). The rebuilt libs are byte-identical to the auto-merged ones, and parity plus the affected tests pass (90/90). Full verification green on it: `tested --base 088d4c67` ran `pnpm verify`, exit 0, recorded GREEN (log .claude/logs/verify-20261217T031930.log).

merge-plan (BEHIND 0, merges clean):
1. set-aside: stash the main checkout's local .claude/maestro.json change (it differs from task-323's copy) as maestro-merge-task-323.
2. merge: `maestro-task-status.cjs merge 323-...` (--no-ff, remove the worktree, delete the branch; VERIFY should be SKIPPED as identical to the green 2525a1f0). The sandbox blocks this step, so the user runs it with `!`.
3. restore-stash: put the maestro.json local change back.
The inbox, state.json, post-mortem.json and review files are bookkeeping that the merge commits itself.
