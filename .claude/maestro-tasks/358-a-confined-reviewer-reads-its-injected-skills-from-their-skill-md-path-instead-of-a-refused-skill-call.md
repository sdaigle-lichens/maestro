# A confined reviewer reads its injected skills from their SKILL.md path instead of a refused Skill call

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Post-mortem items p012 and p037 (token-saving): a channel-only agent (the reviewer, the cold reviewer) running a Code Mode snippet has tools.Skill refused by the 223 default-deny check, so guard changes were reviewed without guard-design or plugin-libs-parity, or the agent read SKILL.md files by hand after a refused call. The user chose option (b) in the plan review (F2): Skill stays refused, because a skill load can run a skill body's shell lines and apply its allowed-tools, exactly what the 223 check exists to refuse. Instead, the injected skill list a confined agent receives and the refusal text it gets for tools.Skill give each injected skill's SKILL.md as an absolute path the agent can Read in its own environment: in a task worktree, the path the agent can actually reach (the main checkout or the worktree, whichever exists and is readable there, following the same reasoning channel paths already use); a nested skill id resolves to its nested folder. A skill the agent cannot read where it runs (for example a plugin skill in the user's plugin cache, outside the project, or unreachable inside a Docker worker) is named as not readable there, never given a path that would be refused. No guard is loosened: every other refusal of the 223 check stays as it is. This is a guard change: the cold review is expected. Code changes in the REPL check, the channel-write guard's refusal text and the agent-context inject hook and its core source, with tests, a plugin.json patch bump, rebuilt plugin libs and refreshed .claude/scripts mirrors (a Docker worker hands the user `! pnpm --dir <worktree> refresh:runtime`).

## Acceptance criteria

- [ ] tools.Skill stays refused in a confined agent's Code Mode snippet, and its refusal text names the SKILL.md path of each injected skill (or says the skill is not readable there).
- [ ] The injected skill list a confined agent receives gives each injected skill an absolute SKILL.md path; in a task worktree the path is one the agent can read there.
- [ ] Unit tests cover one project skill, one nested skill id, and one skill outside the project (named as unreadable, no path); a Read of the given project skill path is admitted for a confined agent.
- [ ] Every other refusal of the 223 check is unchanged: the existing channel-only REPL tests stay green.
- [ ] The done report states how the live check will be seen (the next confined reviewer's skills triage loads guard-design by Read), since a worker cannot start a live Code Mode subagent from its tests.
- [ ] plugin.json patch bumped; libs rebuilt; parity test passes.

## Touched surfaces

- apps/maestro/src/core/repl-code.ts (guarded)
- apps/maestro/src/core/channel-write-guard.ts (guarded; also touched by 350)
- plugins/maestro/scripts/maestro-inject-agent-context.js and its core source
- apps/maestro/src/core/skill-resolve.ts (read or reused)
- tests under apps/maestro/test/core/
- plugins/maestro/.claude-plugin/plugin.json (version)
- plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated)
- blocked by 350 (user, plan review F1); shares version and libs with the B task (plan keeps finished steps): parallel OK, merge order this task then B, B rebases

## Blocked by

- `350-a-renamed-fork-keeps-its-template-s-role-handoff-templates-and-report-format-and-a-project-agent-such-as-test-or-scribe-can-be-forked.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q025 (2026-12-19T00:31:34.967Z)

Question:

> # 358 — refresh:runtime needed on the host
>
> Task 358's plugin changes are final and reviewed (reviewer SUCCESS; scribe is only updating docs). The .claude/scripts mirrors are read-only in this container, so please ask the user to run on the HOST, exactly:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-358 refresh:runtime
>
> What I need decided: confirmation that it ran (and its output if it failed).
> If unanswered: I wait before the commit stop; parity.test.ts stays red only on the three stale mirrors (lib/maestro-session.cjs, maestro-inject-agent-context.cjs, maestro-channel-write-guard.cjs).
> Once it has run I re-run the parity test and the affected tests, then send the commit request.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-358 refresh:runtime on the host. Rerun the parity test and affected tests, then send the commit request.
