# Agent messages and working files are short and complete, and the manager tells the user only what they need in plain language

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Writing rules that depend on who reads the text. This changes instruction text in skills, manager references and the stop, payload and runtime instructions in source code, code in the SubagentStart hook, tests, the regenerated libs and the plugin version. It is not a docs-only change.

**Who reads the text decides the style.**

- *Agent style*, for text only agents read: result, facts and required fields; fragments are fine; no story, no recap, each fact once. Short but complete: a later session with none of today's context must understand it.
- *User style*, for text the user reads: answer first, short plain sentences, only what was asked plus anything that changes their decision (a risk, a failure, a skipped step), details on request.

**Agent style never shortens or rewords:** commands, paths, error text, commit ids, failed or skipped checks, doubts and assumptions, any required field, or any line or phrase a script or another instruction looks for (the HANDOFF line, verdicts, the full-verification phrases, markers, headings of required formats). A format an instruction requires wins over the style.

**User style never drops** a notice, or rewords a text, that the manager skill, its references or a script's output requires the manager to tell or relay (which workers started, a small fix made, the printed approval question with its marker and commit).

**Extend or replace existing lines, never add a second copy.** Some of these rules partly exist (what a question file holds, the size of a review file, the denied-write note, "keep it short" for manager messages).

**Where each rule goes.** One short shared agent-style text, with a line elsewhere only where a file needs something different.

1. Subagents running a workflow step get the shared text from the hook that injects their context, inline, on a first run and not again on a resume. A team-meeting participant, an owner run and an agent outside the workflow (the plan reviewer) do not get it.
2. The /maestro orchestrator template carries the same text once, for its dispatch prompts, its messages and its epic reports, plus one line: when it talks to the user directly (no manager relays for it), it uses user style. Both sit inside the STEPS region, near its top: only the STEPS and PRINCIPLES regions are re-synced into existing projects, and PRINCIPLES is last, so a compaction is most likely to cut it.
3. The manager skill's core carries user style for everything the manager tells the user, and a short agent-style definition with its never-shorten list for everything the manager writes for agents: messages to workers (what to do, and why only when it changes how), EPIC.md, EPIC-decisions.md, notes and side notes. Something else in the core is shortened to make room, dropping no rule, so the core does not grow.
4. A line where each of these is written:
   - Handoff files: facts the next agent cannot get from the diff or the task file. The final message does not repeat the payload, except when the channel write was denied: then it carries the full payload, as the existing fallback needs. The rule and its exception stay together, in the required-payload instruction that a resumed agent also gets.
   - EPIC.md and EPIC-decisions.md: a new decision is one line with what, why, who decided and when to reopen it, without a story. The merge-plan table, moved rows, standing rules and open live checks keep their form, and nothing recorded is deleted.
   - Post-mortem items: what went wrong first, then its cost and the evidence, in one or two fragments. When the user reviews items, the manager explains each one in user style. For a task in no epic, the post-mortem bullets in the task file are user style, since no manager explains them.
   - Epic reports and notes between managers: result, facts and open points, in agent style. A report that is a merge request is user style.
   - Worker questions: what is blocked, the options, the worker's pick. A question filed through the gate, which the manager relays as written, is user style. A plain question file is agent style, and the manager restates it in user style when it escalates it, with its facts and options intact. The existing rule that an escalated gate-filed question goes to the user unchanged stays.
   - Human-review files, commit requests and merge requests: user style, no background story. A manager-review brief too, because it becomes the user's review file on a fallback or an escalation.
   - Side notes in the task notes folder: findings first; a message passes on the path, not the content.

**Compact wording (user, 2026-12-27).** Use these texts, adjusted only if a rule above would be lost:

- Shared agent style: "Agent-only text: result, facts, required fields. Fragments fine, no story or recap, each fact once, clear to a reader without today's context. Keep verbatim: commands, paths, errors, commit ids, and anything a script or instruction looks for (HANDOFF line, verdicts, markers, headings). Never omit failed or skipped checks, doubts or assumptions. Required formats win."
- Handoff files: "Only facts the next agent can't get from the diff or task file. Don't repeat them in your final message, unless this write is denied: then put the full payload before your HANDOFF line."
- Orchestrator to the user: "Talking to the user directly: answer first, short plain sentences, only what was asked plus what changes their decision (risk, failure, skipped step)."
- The orchestrator template holds the shared text with no second introduction before it. The other new lines are kept as short.

New text only: existing epic files, notes and reports are not rewritten. Task files stay detailed.

Out of scope: text the scripts print (hook messages, command output) beyond the instructions named above, agent and skill instructions beyond these lines, concept skills, docs, changelog, commit messages and pull request text, state and log files. Removing the project rule explain-simply is a separate follow-up after the merge.

## Acceptance criteria

- [ ] A workflow subagent's first-run context holds the shared agent-style text inline, also when large blocks are moved out for size; a resumed run, a meeting participant, an owner run and an agent outside the workflow do not get it. Tests cover each case.
- [ ] The shared text is at most 400 characters and names what is never shortened (limit lowered from 600 by the user, 2026-12-27).
- [ ] The hook and the orchestrator template use the same shared text, and a test fails when they differ. In the template it sits inside the STEPS region near its top, with the line saying to use user style when talking to the user directly; a test pins both positions.
- [ ] The manager core holds the user-style rule with its exception for required notices and relayed text, and the agent-style definition with its never-shorten list for everything the manager writes for agents. A test pins both. The core is no longer than before this change, all size-cap tests pass, and the done report lists each core passage that was shortened and where its rule still stands.
- [ ] Each file type in item 4 has its rule where that file is written, by extending or replacing an existing line where one exists. Tests pin the user-style ones, the two kinds of worker question, and the denied-write exception beside the handoff-file rule.
- [ ] No existing test that pins a parsed line, phrase or required field is weakened.
- [ ] The done report gives the baseline with its counting method: characters added per subagent run, per /maestro session and per manager session, and today's median size of handoff payloads (from the consumed channel files of earlier tasks), epic reports, worker questions, commit requests, merge requests, and the subagents' final messages in the building worker's own session. A figure the worker's environment cannot read is named as missing, with the host command that gives it.
- [ ] The done report says, for each agent in this repository's workflow, which context blocks move out to a file before and after the change, and whether the over-budget log entry appears.
- [ ] The done report gives the host steps for the live check after the merge, which the epic's manager runs on the next worker run with the updated plugin and records in EPIC.md: the same medians, and whether any required fact was missing. A smaller size is not a condition of the merge.
- [ ] plugin.json gets a patch bump; the generated libs, mirrors and rendered orchestrator are refreshed and the parity test passes.

## Touched surfaces

- plugins/maestro/scripts/maestro-inject-agent-context.js and its .claude/scripts mirror
- apps/maestro/src/core/ (new small module for the shared text, owned by this task; stop-instructions.ts, handoff-payload.ts, runtime-instructions.ts, and the plugin entry that exports the text)
- plugins/maestro/scripts/lib/*.cjs and their .claude/scripts mirrors (generated)
- plugins/maestro/templates/maestro/SKILL.md and .claude/skills/maestro/SKILL.md (rendered)
- plugins/maestro/skills/maestro-manager/SKILL.md and references/ (reports.md, opening.md, other-epics.md, post-mortem-review.md, containerized-worker.md)
- plugins/maestro/skills/land-the-task/SKILL.md and references/containerized-worker.md, plugins/maestro/skills/land-the-task-with-pr/SKILL.md (commit requests, merge requests, epic reports)
- plugins/maestro/skills/maestro-post-mortem/ (item wording)
- apps/maestro/test/core/ (injection, orchestrator, payload, stop-instruction and manager core tests)
- plugins/maestro/.claude-plugin/plugin.json (version)

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q087 (2026-12-27T13:37:48.742Z)

Question:

> # 415: host refresh needed before the commit request
>
> Blocked: land-the-task step 5. Container cannot write .claude/scripts; parity.test.ts fails on 3 stale mirrors only (lib/maestro-session.cjs, lib/maestro-stop-instructions.cjs, maestro-inject-agent-context.cjs).
>
> Need: the host runs, exactly:
> `! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-415 refresh:runtime`
> then replies that it ran. I then re-run the parity test and affected tests and request the commit approval.
>
> Options: (a) run it now (my pick); (b) commit without the refresh, leaving the mirrors stale on the branch (parity red; not acceptable for landing).
> If unanswered: I wait; nothing is committed.

Answer:

> (a): the user ran `pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-415 refresh:runtime` on the host. The three mirrors now match their plugin sources byte for byte (checked with cmp). Re-run the parity test and the affected tests, then request the commit approval. If a lib changes again, ask for another refresh.
