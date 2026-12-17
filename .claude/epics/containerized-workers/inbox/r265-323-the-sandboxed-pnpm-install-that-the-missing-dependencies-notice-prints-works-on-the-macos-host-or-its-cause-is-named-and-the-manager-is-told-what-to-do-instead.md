# Report r265: 323-the-sandboxed-pnpm-install-that-the-missing-dependencies-notice-prints-works-on-the-macos-host-or-its-cause-is-named-and-the-manager-is-told-what-to-do-instead.md

- Task: 323-the-sandboxed-pnpm-install-that-the-missing-dependencies-notice-prints-works-on-the-macos-host-or-its-cause-is-named-and-the-manager-is-told-what-to-do-instead.md
- Written: 2026-12-17T02:18:44.516Z
- From session: containerized-workers-323

# Task 323 done report

## Outcome
Cause found and documented. The printed command is unchanged (nothing goes to claude-tools upstream, and the guard files are untouched). The notice and the manager's step 4.0 now name the cause, and the `!` fallback stays.

Commit: 0e179e4e on task-323 (base fe64cfde). Run on it: `pnpm --filter maestro typecheck` (pass), `pnpm --filter maestro lint` (pass), vitest worktree-deps + worker-worktree-311 + parity (90/90 pass; parity was green after the user ran refresh:runtime). Full verification left to the landing (the `tested` run in the merge turn).

## Source of each version string ("24.12.0\nv25.8.2")
pnpm 12 (a Rust binary) runs `node --version` once through posix_spawnp, keeps the whole stdout and strips one leading `v`. Inside macOS Seatbelt, posix_spawnp, given the session PATH, starts TWO nodes for that one call:
- "24.12.0" comes from ~/.nvm/versions/node/v24.12.0/bin/node, first on PATH. It sits under $HOME, which the sandbox can execute but not read. It prints v24.12.0, and pnpm strips the `v`.
- "v25.8.2" comes from /opt/homebrew/bin/node, which posix_spawnp also starts. It keeps its `v`.

Probes, all sandboxed (throwaway HOME except the exact notice command):
- Same call: zsh `node --version` gives v25.8.2; `env node --version` (execvp) gives v24.12.0; `sh -c 'node --version'` gives v25.8.2. `which -a node` lists /opt/homebrew/bin/node twice (it cannot stat the nvm entry).
- Python os.posix_spawnp with the session PATH: stdout 'v24.12.0\nv25.8.2\n' from one pid, status 0. With the nvm dir removed from PATH: 'v25.8.2\n'. Python subprocess and node execFileSync: 'v24.12.0\n'.
- A fake `node` first on PATH logged one call, `--version`. Printing `garbage-out` gave "The nodeVersion setting is "garbage-out", which is not exact semver version"; printing 1.2.3 gave exit 0.
- Ruled out: a throwaway HOME plus a throwaway store fails the same way (so it is not real-home state); unsetting NVM_BIN/NVM_INC/NVM_DIR still fails; chmod-000 or missing PATH entries exit 0 (only a run-but-not-read entry triggers it).
- The message is in the pnpm 12.10.1 Rust binary (@pnpm/exe.darwin-arm64, downloaded to $TMPDIR and never run).
- Not probed: the exact posix_spawn errno for the nvm path. Getting it needs a probe that names a home path, which the guard denies.

## Fixture ($TMPDIR/p323: packageManager pnpm@12.10.1, lockfile, linked worktrees with no node_modules)
- Exact notice command, real HOME: exit 1, same error.
- Same flags, throwaway HOME and store: exit 1.
- Same, nvm dir removed from PATH: exit 0.
- `--config.node-version=25.8.2`: exit 0, not proposed (it pins one machine's version; m071 agreed).

## Files
apps/maestro/src/core/worktree-deps.ts (a 323 header note beside 311, and PNPM_NODE_VERSION_CAUSE in the opt-in notice for both readers); the two test files; plugins/maestro/scripts/lib/maestro-session.cjs plus its .claude/scripts mirror; plugins/maestro/skills/maestro-manager/SKILL.md step 4.0; plugin.json 0.16.96 (becomes 0.16.98 in the merge turn); .claude/maestro.json runtimeVersion; .claude/skills/task-queue/sub-concepts/task-claims.md.

## p041 / p043
Close both as the known macOS PATH cause. It is user-side, not a Maestro defect. The `!` install is the expected fallback on this host until the user removes ~/.nvm/versions/node/v24.12.0/bin from the PATH Claude Code starts with.

## Host check for the manager
At the next host-worker prepare, run the notice's command exactly as printed and report its exit code. Already done once, for 322: exit 1, same error, as expected while the PATH is unchanged. After the PATH fix, expect 0.

## Options for the user (not steps)
- Remove the nvm bin dir from the PATH Claude Code starts with.
- File a pnpm report upstream: resolving node to an absolute path before spawning it would avoid the double start.

## Reviewer warnings (non-blocking)
The notice says "means" (definitive) for a host-specific cause; the sentence prints on all platforms under the opt-in, scoped by its "on macOS" wording.

## Post-mortem
Clean session: no items recorded.
