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
