# A Maestro worker reaches its first agent without reading source code, with a shorter maestro skill

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A change to two published plugin skills (the maestro orchestrator template and confidence-check), the script that prints the Step 1 line, and the command family that prints on-demand instructions, with tests, a plugin libs rebuild, a patch version bump, the developer skills that describe these steps, and one setting of this repo's own Maestro config.

The problem: a worker's main session reached about 64,000 tokens of context before it started its first agent (task 417). It opened the source files named in its task to answer the confidence check, and the implementing agent then read the same files again. A test run with the start checks off (task 418) opened no source file and started its first agent at about 45,000. That run had no start checks at all, so it shows the setup cost, not that a reworded check stops the reads.

The user's decision on who checks the code: the implementing agent is the one that checks the code; Maestro only makes sure the task is well understood on a global basis.

Part 1, an understanding check only.

- While running the start skills and choosing the workflow (Steps 1 and 2), the main session opens no source file. It uses the request or the task file, and the skill list. A skill step of the workflow itself (the Refactor workflow starts with one) follows its own skill and may read code.
- The line printed for Step 1 of /maestro says so, before its closing 'Then continue to Step 2.', and names no skill. The line printed for /to-maestro-tasks, and the line for a project with no start skills, stay as they are.
- confidence-check says how each of its four pillars is scored in a /maestro run. Context Discovery and Architecture Alignment: judged from the task text and the skill list; what needs code is left to the implementing agent and is not scored down. Root Cause / Intent: the goal, the scope and, for a bug, the symptom and expected behaviour are clear; finding the cause belongs to the implementing agent. Verification Plan: the request or its acceptance criteria say how to tell it is done; the exact test belongs to the agents. Only an unclear goal, scope or expected result lowers the score, and it still stops the run with a question. The same rule holds for task files and freeform requests. Its use from /to-maestro-tasks and direct use are unchanged.
- This repo's own .claude/maestro.json drops the code-graph design check from start_skills.maestro and keeps confidence-check there. start_skills.to_maestro_tasks and the published defaults are unchanged. The design check itself belongs to another plugin and is not edited.

Part 2, a shorter orchestrator skill.

The published template goes from 27,272 characters to at most 14,000 (JavaScript string length). Text a normal run needs before its first dispatch stays in the core or is shortened: moving it to a command that every run calls before that point saves nothing. For each kind of step and each stop, the core keeps its trigger, its first command and its hard-stop rule, plus every prohibition that applies whatever the case, including that no message is ever the user's approval. The procedure moves to an on-demand part, together with the prohibitions that matter only inside it. Step 2 keeps its normal path; the special cases (a freeform request, ignored folders, a lost claim) move and are printed only in that case. Missing dependencies are a normal case for a task in a fresh worktree: those rules are shortened and go in the STOP: notice that the worktree and freeform-check commands already print, not in a separate part, and the core keeps one line: on a STOP: notice, dispatch nothing and follow it. Step numbers and headings stay as they are, because other files refer to them. The on-demand parts are printed by the existing command family (stop, runtime), with new names for the late steps. Which command gets each new name is the worker's choice. The core says once that after a compaction the part's command is run again, and that stop needs --full for it. The three lines the template injects with a shell command (Step 1 start skills, Step 4 gate, end skills) stay in the core, or the command that takes over their section prints their live output.

Size of each section today, in characters: opening 1,098; how to orchestrate 544; Step 1 213; Step 2 4,535; Step 3 12,098; Step 4 779; Step 5 548, and its post-mortem block 1,100; Step 6 1,039; Step 7 810; Step 8 2,739; Principles 1,770.

No rule or edge case is lost. If the text does not fit in 14,000 characters, stop and ask with a proposal: never drop a rule or raise the limit alone.

Expected result: about 42,000 to 43,000 tokens at the first dispatch on the host. This is an estimate, not a pass mark.

Out of scope: a landing or setup subagent, a single setup script, the manager's opening, and the context a run gains after its first dispatch.

## Acceptance criteria

- [ ] The /maestro Step 1 line says the main session opens no source file while running the start skills and choosing the workflow, that a skill step of the workflow follows its own skill, and names no skill beyond the configured ones; tests cover it, the unchanged /to-maestro-tasks line, the unchanged line for no start skills, and a covered Docker worker's line carrying both this sentence and the manager note
- [ ] confidence-check states the scoring of all four pillars for a /maestro run, and covers a freeform bug report with no known cause: it proceeds when the symptom and expected behaviour are clear; its rules for other uses are unchanged
- [ ] In this repo's .claude/maestro.json, start_skills.maestro is confidence-check only and start_skills.to_maestro_tasks is unchanged; the published default skill lists are unchanged
- [ ] A test fails when the published maestro template is over 14,000 characters, and its message says why the limit exists
- [ ] Tests against the core text alone find, for every stop and step kind, its trigger, its first command and its hard-stop rule, plus every prohibition that applies whatever the case, including that no message is ever the user's approval; a prohibition that matters only inside a moved part is in that part, and a test finds it there; every on-demand part the core names is printed by its command, for a host and for a Docker worker
- [ ] The STOP: notice printed for a worktree with missing dependencies carries the shortened dependency rules, and a test covers it; the core's step numbers and headings are unchanged
- [ ] Tests show the configured end skills and landing skill still reach the orchestrator, and the Step 1, Step 4 and end-skills lines still print live output
- [ ] Every existing test that pins orchestrator wording still guards the same rule where that rule now lives; none is deleted or weakened
- [ ] The done report lists every passage moved, reworded or removed, with its new place or why removing it is safe
- [ ] The done report gives the characters loaded up to the first dispatch before and after, counting any on-demand part read before it
- [ ] The done report gives the user the exact host check to run after landing: one worker on the host, on a workflow whose first step is an agent (such as Backend), with the log lines that show no source file opened by the main session before the first dispatch, and its context at that dispatch recorded against the estimate; if a source file was still opened, Part 1 is reported as not met with a proposed follow-up
- [ ] The developer skills that describe these steps match the new text
- [ ] plugin.json gets one patch bump, the plugin libs are rebuilt, and the parity test passes after the user runs pnpm refresh:runtime

## Touched surfaces

- plugins/maestro/templates/maestro/SKILL.md and its rendered copy .claude/skills/maestro/SKILL.md (user runs pnpm refresh:runtime)
- plugins/maestro/skills/confidence-check/SKILL.md
- plugins/maestro/scripts/maestro-step1-gates.cjs
- apps/maestro/src/core/stop-instructions.ts, runtime-instructions.ts, plugin-entries/maestro-stop-instructions.ts
- apps/maestro/src/core/worktree-deps.ts and its tests
- plugins/maestro/scripts/maestro-task-status.cjs
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors (user runs pnpm refresh:runtime)
- .claude/maestro.json (start_skills.maestro only)
- apps/maestro/test/core tests that read the template, the Step 1 line or the printed instructions
- .claude/skills/maestro-architecture/ and other developer skills that describe the orchestrator's steps, apps/maestro/.claude/skills/ included (maestro-config-model, plugin-libs-parity)
- plugins/maestro/.claude-plugin/plugin.json (version; this task bumps it)

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q089 (2026-12-28T02:42:32.217Z)

Question:

> # 419 — question: refresh:runtime before the reviewer step
>
> Blocked: the @reviewer step. Rule: any known failing test blocks a reviewer step. 3 affected tests and 3 parity tests fail. All 6 are stale rendered or mirror copies (.claude/skills/maestro/SKILL.md STEPS/PRINCIPLES, .claude/scripts/lib, .claude/scripts assets). Only `pnpm refresh:runtime` fixes them, and a containerized worker never runs it.
>
> Options:
> 1. The host runs, in this task's worktree: `! cd /Users/samuel-d/Documents/gits/maestro-task-419 && pnpm refresh:runtime`. I re-run the parity test and the affected tests, then dispatch @reviewer with a green run. (My pick.)
> 2. Accept these 6 known parity failures as pending landing and dispatch @reviewer now.
>
> Unanswered: I wait on option 1 and dispatch nothing.
> Work is uncommitted (base 7689c485). Full verification left to the landing.

Answer:

> Option 1: the user ran `pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-419 refresh:runtime` on the host. All 49 .claude/scripts mirrors match their plugin sources byte for byte, and every template STEPS and PRINCIPLES line is in the rendered .claude/skills/maestro/SKILL.md. Rerun the parity test and the affected tests, then dispatch @reviewer on a green run. If a lib, script or the template changes again, ask for another refresh. For the done report: the opening lines outside the managed regions of the rendered skill keep their old text (an update never rewrites them), so give the before/after characters for an existing install as well as for the template.
