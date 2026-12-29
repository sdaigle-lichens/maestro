# Agent replies carry only relevant facts and don't repeat what the main session already knows

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Tighten the rule for a subagent's final reply to the main session, so each reply carries only facts that are new and useful to its reader, and communication between agents stays solid: nothing that could change a decision is lost.

Why: on task 432, the first run under 430's rule, 11 replies averaged 1,292 characters: about 510 under `not run or failed` and `doubts`, about 780 for the rest, against a limit of 500 for the rest. No decision-changing doubt was missing, but the same two known test failures were explained in almost every reply, checked-and-fine points were listed as doubts, and the full suite left to the landing was mentioned although the rule already says it is not a skipped check.

The new rule:

1. A failure, skipped check or doubt the main session already has (it is in the prompt it sent, in the task file, or in this agent's own earlier reply) is only named in a few words, for example `known: parity.test.ts (2)`, unless something about it changed. A fact the agent knows only from a handoff file does not count as known to the main session: it is reported in full.
2. `doubts:` holds only open points that could change a decision. A point checked and found fine is not a doubt.
3. The full suite left to the landing is not mentioned at all.
4. `result:` is one sentence on the outcome; `checks:` gives each check, its result and the commit or tree it ran on, without telling how the work went.

The 500-character limit, what does not count toward it, and the two exceptions (a refused handoff-file write, a `blocked` or unrouted `partial` ending) stay as they are. Handoff files keep their shape and full detail: this rule shortens the reply, never the payload the next agent works from. The average of 1,000 characters is a target checked after the merge, not a limit written into the agents' instructions, so no agent drops a doubt to meet it.

This changes source code (the default reply formats, with the format shipped by 430 kept as an earlier default so unedited projects are upgraded), the published agent files that carry their own reply format, this repo's own copies and forks, tests, the generated plugin libraries, the maintainer skill that documents the handoff contract, and the plugin version. Put the new wording in place of existing wording where possible.

## Acceptance criteria

- [ ] The default reply formats state the four points above, and the reviewer and refactor agents, which carry their own reply format, state them too; every agent that ends with a final reply receives the rule from its own file or its injected format.
- [ ] The rule says a new or changed doubt, failure or skipped check is written in full, a known one is still named, and a fact known only from a handoff file is not treated as known to the main session.
- [ ] The 500-character limit, its exemption for doubts, failures and failed or skipped checks, and the two exceptions are unchanged; handoff file shapes are unchanged.
- [ ] For each agent, the instructions it receives (agent file plus injected reply format) grow by at most 300 characters.
- [ ] A project whose reply format is an unedited earlier default, including the one shipped by 430, gets the new one on update; a customized format is kept. Tests cover both cases.
- [ ] The generated plugin libraries match the source, this repo's own report files and agent forks carry the new rule, and the plugin version is bumped once.
- [ ] The done report asks for a size check on the next task run under this rule: average reply size (target 1,000 characters or less) and whether a decision-changing doubt in a handoff file is missing from the replies.

## Touched surfaces

- apps/maestro/src/core/report-defaults.ts
- apps/maestro/src/core/writing-style.ts (only if its wording must change)
- plugins/maestro/agents/*.md
- plugins/maestro/scripts/lib/*.cjs (generated)
- plugins/maestro/.claude-plugin/plugin.json (version)
- plugins/maestro/templates/maestro/SKILL.md and .claude/skills/maestro/SKILL.md (only if the shared style wording changes)
- .claude/reports/*.md, .claude/agents/{test,scribe,reviewer--cold-review}.md, .claude/agent-forks.json
- .claude/skills/maestro-architecture/sub-concepts/handoff-contract.md
- apps/maestro/test/core/short-reply-425.test.ts, apps/maestro/test/core/report-once-428.test.ts and the reply-limit tests of 430
- parallel OK with 431: it is an exploration that changes no reply rule

## Blocked by

None — can start immediately
