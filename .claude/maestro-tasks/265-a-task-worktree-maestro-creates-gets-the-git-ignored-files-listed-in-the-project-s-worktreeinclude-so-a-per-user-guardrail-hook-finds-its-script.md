# A task worktree Maestro creates gets the git-ignored files listed in the project's .worktreeinclude, so a per-user guardrail hook finds its script

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Reported 2026-12-07 by the code-graph epic's manager (code-graph tasks 094 and 095): in code-graph the guardrails setup is per-user and untracked. .claude/settings.local.json wires a PreToolUse hook to .claude/hooks/guardrails.mjs, the rules live in .claude/rules/guardrails.md, and all three are in .git/info/exclude and listed in .worktreeinclude (Claude Code's standard list of git-ignored files to copy into a new worktree). `maestro-task-status.cjs worker-worktree` (the manager's prepare step for a host worker, task 204) runs a plain `git worktree add`, then seeds the worktree's settings.local.json from the main checkout's and writes the commit grant into it. So the worker got the hook wiring but not guardrails.mjs or guardrails.md: every worker Bash call failed the hook ("Cannot find module …/guardrails.mjs") and ran without the guardrail checks until the user copied the file in by hand.

Confirmed by this epic's manager: nothing in apps/maestro/src or plugins/maestro/scripts reads .worktreeinclude today. Task 244 copies the ignored .claude scripts, skills and settings a worker needs in an ignored-mode install, but not arbitrary .worktreeinclude entries.

Wanted: when Maestro creates a task worktree, it copies every path listed in the main checkout's .worktreeinclude that exists there and is git-ignored (files and folders; follow Claude Code's documented .worktreeinclude format, gitignore-style patterns, and say in the code which subset is supported if not all), before the commit grant is written. A tracked path is never copied (git already put it there). An existing file in the worktree is not overwritten, except settings.local.json, which is merged (keys the worktree lacks are added) the way the grant seeding already does, never replaced. The command's output names what was copied and what was skipped and why. The builder checks every place Maestro creates a task worktree (worker-worktree for host workers, the orchestrator's own worktree creation, and a Docker worker's worktree made inside the container) and applies the same copy to each, or states in the done report why one does not need it (assumed, unverified: the Docker worker's mounts may already cover this).

Includes code in the plugin script(s) and their TypeScript sources where a lib is generated, tests (a fixture repo with .git/info/exclude and .worktreeinclude listing a hook script, a rules file and settings.local.json: the new worktree has the first two copied and settings.local.json merged with the grant present), the generated libs and .claude/scripts mirrors refreshed (pnpm refresh:runtime, handed to the user from a sandbox), the docs that describe worktree preparation (task-queue / maestro-architecture skills and the maestro-manager skill's prepare step if its wording changes), and a plugin.json patch bump.

## Acceptance criteria

- [ ] A test: a project with .worktreeinclude listing a git-ignored hook script, a git-ignored rules file and settings.local.json gets a worker worktree in which the script and rules file are present and identical, and settings.local.json holds both the main checkout's keys and the commit grant.
- [ ] A tracked path or a path missing in the main checkout listed in .worktreeinclude is not copied, and the output says so; an existing worktree file other than settings.local.json is not overwritten.
- [ ] The command output names each copied path.
- [ ] Every place Maestro creates a task worktree applies the copy, or the done report names the place and why it does not need it.
- [ ] Docs describing worktree preparation mention .worktreeinclude.
- [ ] Plugin patch bump; libs and .claude/scripts mirrors refreshed and the parity test passes; just verify green.

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs (worker-worktree) and its .claude/scripts mirror
- worktree creation code in apps/maestro/src/core (claims / plugin-entries) and generated plugins/maestro/scripts/lib/*.cjs (generated)
- maybe plugins/maestro/skills/maestro-manager/SKILL.md (prepare step wording)
- task-queue / maestro-architecture skill docs
- plugins/maestro/.claude-plugin/plugin.json and .claude/maestro.json runtimeVersion (version)
- Overlaps 264 (generated libs, plugin.json) and 222 (worker-worktree for ignored-mode installs): parallel OK; whoever merges second rebases and takes the next patch

## Blocked by

None — can start immediately
