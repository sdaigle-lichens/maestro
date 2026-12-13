# Report r003: 225-the-orchestrator-dispatches-the-test-agent-in-narrow-batches-and-treats-a-stop-without-a-handoff-line-as-missing-not-done.md

- Task: 225-the-orchestrator-dispatches-the-test-agent-in-narrow-batches-and-treats-a-stop-without-a-handoff-line-as-missing-not-done.md
- Written: 2026-12-13T13:28:12.703Z
- From session: agent-hand-offs-225

# Task 225: done

Commit: d57bbeb9 on task-225 (rebased onto main 669dec1c; 9cdda2cd is the work, d57bbeb9 the 0.16.64 bump).

## What changed
- Orchestrator template Step 3 (plugins/maestro/templates/maestro/SKILL.md): resume an agent that stopped part-way, never treat it as done; a `blocked` stop goes to the epic manager first (manager fixes only environment problems, never task work, never approval); payload fallback asks the agent for the payload in its final message and names the shape; "document final code only" with a re-review after a post-review code change; only an empty, exit-0 `maestro-epic.cjs of` means no epic; guard sentence matches maestro-architecture.
- .claude/agents/test.md: focused passes, one file or concern at a time, ending with a HANDOFF line that names what is left.
- apps/maestro/.claude/skills/plugin-libs-parity: search core, plugin-entries, plugin scripts and libs before saying a subcommand does not exist.
- maestro-architecture skill and handoff-contract sub-concept updated (scribe); ordered-term tests in orchestrator-template-commands.test.ts with 15 template mutants as negative controls.
- Plugin 0.16.64; refresh:runtime run by the user; rendered STEPS in sync.
- Guard probes and the part 6 / part 9 findings are in notes/225-notes.md.

## Verified
- On d57bbeb9: parity, orchestrator-template-commands and refresh-runtime-script tests: 82 passed.
- `tested` on d57bbeb9 (base 669dec1c), run by the user outside the sandbox: `pnpm verify` exit 0, recorded green.
- full verification green on it.
- An earlier sandboxed run on the pre-239 commit failed only worktree-broken-registration-281.test.ts (fixed /tmp path, already 239's p002); that commit is superseded.

## Post-mortem
p003 (sandbox replaced .git/config, high), p004 (handoff payload path), p005 (rot-prone word pins), p006 (plan included mark-task-done), p007 (stale ticket premise).

## Follow-ups
Follow-ups 1 to 3 in notes/225-notes.md, to be ticketed by the manager per m002. Part 6 cause: hook output truncation (host-workers task 300).

Merge approval stays with the user.
