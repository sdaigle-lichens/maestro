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
