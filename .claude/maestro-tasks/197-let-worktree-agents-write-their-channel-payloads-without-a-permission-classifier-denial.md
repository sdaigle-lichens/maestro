# Let worktree agents write their channel payloads without a permission-classifier denial

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In a host worktree run (task 194, worktree maestro-task-194, resumed 2026-11-29) the reviewer and test subagents could not write their channel payload files: Claude Code's permission classifier denied the writes, and the user had to pass each result inline in the next dispatch, a manual step on every handoff. Tasks 104, 139, 144, 147 and 163 each closed part of this path (orchestrator-writes-it fallback, the `Write(/.claude/channels/**)` allow rule the installers add, per-task scoping, the worktree write guard, absolute main-checkout paths in a worktree), so either a gap remains or something regressed.

First establish the cause, then fix it. Unknown: whether the agents tried a worktree-relative path or the main checkout's absolute path (report r003 does not say, and the 194 worker is closed). Leading hypothesis, assumed and unverified: since 163, a worktree agent is shown the main checkout's absolute channel path, while the allow rule's single leading slash anchors to the root of the project the session runs in; a session started in the worktree would then anchor it to the worktree, so the main checkout's lanes are not covered and the classifier decides. Confirm or refute this against Claude Code's documented permission-rule anchoring (and the worktree's own copy of the settings file) before designing around it. Also check why the orchestrator's own worktree fallback (it writes the missing channel file from the agent's final message, task 104) did not spare the user the manual step.

The fix may touch the allow rule's form or the installers that write it (both implementations, kept in agreement), the paths shown to worktree agents, or the fallback, whichever the cause calls for. It includes code, tests, regenerated plugin libs and their tracked mirrors, a plugin patch version bump, and the concept-skill notes that describe the allow rule and worktree channel writes.

## Acceptance criteria

- [ ] The task's notes state the cause found: which path a worktree agent writes, whether the allow rule covers it, and why the 104 fallback did not avoid the manual step.
- [ ] In a host worktree session, a subagent's channel payload write to the path it is shown is covered by an allow rule (or otherwise not left to the classifier), with no manual inline step.
- [ ] A test covers the worktree case: the path a worktree agent is shown falls under the rule the installers write.
- [ ] Non-worktree sessions keep their current behaviour and the existing channel tests stay green.
- [ ] Projects that already have the old rule get the corrected one from a re-install or /maestro-update.
- [ ] The concept-skill notes on the channel allow rule and worktree runs match the new behaviour.
- [ ] Full suite green and the parity test passes on the final commit; plugin.json patch-bumped.

## Direction (manager, after m007; decided by the user)

The machine-specific absolute rule (`Edit(//<main checkout>/.claude/channels/**)`) goes in the
gitignored `.claude/settings.local.json`, never in the committed `.claude/settings.json`. The
committed file keeps only the portable `Edit(/.claude/channels/**)` rule. Uninstall and the
old-rule migration cover both files.

## Touched surfaces

- plugins/maestro/.claude-plugin/plugin.json (version)
- apps/maestro/src/core/plugin-entries/*.ts and generated plugins/maestro/scripts/lib/*.cjs with their .claude/scripts mirrors
- installer channel allow rule (app installRuntime and plugin maestro-install.js), .claude/settings.json
- handoff-channels.ts worktree path presentation, maestro-channel-write-guard.js
- .claude/skills/maestro-architecture/sub-concepts/channels.md, .claude/skills/installing-maestro/
- Shares plugin.json and generated libs with other epics' open tasks (multi-epic-coordination 188, 191, 187): whoever merges later rebases, rebuilds with pnpm refresh:runtime and takes the next patch

## Blocked by

None — can start immediately

## Notes

- **Cause:** the `139` rule `Write(/.claude/channels/**)` never matched anything. File rules are checked as `Edit(path)`, so a `Write(...)` rule is dead. A single leading slash also anchors at the session's primary working directory, so a session started in a worktree did not cover the main checkout's absolute channel paths shown to worktree agents since `163`. Both faults hit the same write.
- **Fix:** the portable `Edit(/.claude/channels/**)` goes in the committed `settings.json`, and the machine-specific `Edit(//<main checkout real path>/.claude/channels/**)` goes in the gitignored `settings.local.json`. Installers add `**/.claude/settings.local.json` to the `.gitignore` `# Maestro` block, and remove the legacy `Write` rule and any leftover absolute rule from `settings.json`.
- **Why the `104` fallback did not avoid the manual step (inferred):** the orchestrator's own write of the missing file ran into the same dead rule, so the fallback did not remove the user's inline step.
- **Caveats:** not reproduced against a live classifier. `main_root` is not `realpath`'d in `worktree.ts`. An ignored-mode plugin install does not migrate a leftover absolute rule out of `settings.json`.

## Post-Mortem

- **Problem:** the first build put the machine-specific absolute rule in the committed `.claude/settings.json`; the manager escalated it and the user chose the gitignored `settings.local.json`, costing a redirect round.
  **Fix:** none
- **Problem:** `pnpm refresh:runtime` had written the first-round absolute rule into the repo's own tracked `settings.json`, and the option (b) installer never removed it. `@test` caught it (`HANDOFF: FAIL: backend code`), which the Backend workflow had no matching route for, so the user had to choose the routing by hand.
  **Fix:** none
- **Problem:** the new install-always-creates-`settings.local.json` behaviour exposed a docker stub in `worker-runtime-cli.test.ts` that wrote a stray file into the cwd, failing the prettier check.
  **Fix:** none
