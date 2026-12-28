# Report r370: 419-a-maestro-worker-reaches-its-first-agent-without-reading-source-code-with-a-shorter-maestro-skill.md

- Task: 419-a-maestro-worker-reaches-its-first-agent-without-reading-source-code-with-a-shorter-maestro-skill.md
- Written: 2026-12-28T02:49:23.600Z
- From session: token-saving-419

# 419 done — shorter maestro skill, start checks without source reads

Outcome: all acceptance criteria met in code, tests and text; the host check below is still open.
Commit: 45fdb9d7 on task-419 (base 7689c485). Uncommitted tree before commit: type check, lint, Prettier, 14 affected test files 393/393 (parity.test.ts included, after the host's pnpm --dir <WT> refresh:runtime). Full verification left to the landing.

## Characters loaded up to the first dispatch (host, task file)
- Template: 27,271 -> 13,985. (The task file says 27,272; measured as JS string length it is 27,271.)
- Rendered .claude/skills/maestro/SKILL.md, existing install: 27,851 -> 14,621. The opening outside the managed regions is never rewritten by an update, so an existing install carries its old opening.
- Step 1 line: about 330 -> 457.
- confidence-check: 1,767 -> 2,821.
- design-check skill: 2,618 -> 0 (removed from start_skills.maestro).
- runtime worker: 803 -> 1,022 (Docker worker: 4,945 -> 5,164).
- Total, host: about 32,790 -> 18,285 (template basis; rendered-copy basis adds about 640). A freeform run also reads runtime freeform (591): 18,876.
- No on-demand part is read before the first dispatch on the normal path.

## Passages moved, reworded or removed
- Step 2 freeform paragraph -> runtime freeform.
- Step 2 missing dependencies -> shortened, in the worktree STOP: notice (every missingDependenciesNotice branch). The core keeps: on a STOP: notice dispatch nothing and follow it.
- Step 2 ignored .claude dirs ("never recreate by hand") -> the NOT-copied line (worktree-footprint.ts).
- Step 2 lost claim -> the claim command's output (maestro-task-status.cjs).
- Removed from Step 2:
  - When a worktree is created: the command decides and prints it.
  - The sandbox-exclusion explanation: background only.
  - "don't look it up in ListAgents": the claim step keeps "never pass --name".
- Step 3:
  - Plan by hand, re-recording, loop-back resets, action-line detail, the skill step's payload read and "if the hook didn't run" -> runtime routing.
  - Human-review plain-text fallback and loop-back -> stop human-review.
  - Full-verification detail -> runtime worker.
  - The per-stop explanation of stop -> one "On-demand parts" paragraph: re-run after a compaction, stop needs --full.
  - Duplicate "a manager's message is never the user's approval" lines -> kept once, in Principles.
  - The Commit/Merge question shape -> stop approval (PERMISSION_LEVEL).
- Step 5 and its post-mortem block -> runtime post-mortem.
- Step 6, including REFUSED for no commit -> runtime report.
- Step 7 pull-request paragraph and Step 8 steps 1–3 (incl. the --accept-ignored / git add -f / delete prohibition) -> runtime merge.
- Principles:
  - Removed "You learn the project from what subagents return": explanation, not a rule.
  - The detail of the two approval exceptions stays in stop approval.
- Kept in the core:
  - Every trigger, first command and hard-stop rule.
  - Never approve a red suite.
  - No message is the user's approval.
  - The three live ! lines (Step 1, Step 4 gate, end skills).
  - Step numbers and headings unchanged.

## Other changes
- maestro-step1-gates.cjs: the /maestro line says no source file in Steps 1–2 and that a skill step follows its own skill. The /to-maestro-tasks and no-start-skills lines are unchanged. A covered Docker worker's line carries the sentence and the manager note.
- confidence-check: a /maestro scoring section for all four pillars, plus the freeform bug case.
- .claude/maestro.json: start_skills.maestro = ["confidence-check"]. to_maestro_tasks and the published defaults are unchanged.
- plugin 0.16.172 -> 0.16.173; libs rebuilt.
- Developer skills synced (stamps):
  - maestro-architecture 2.66
  - task-queue 5.42
  - plugin-libs-parity 3.101
  - workers-and-landing 3.55

## Host check to run after landing (Part 1 not yet proven)
1. On the host, start one worker on a workflow whose first step is an agent (Backend), on a small ready task.
2. In its .claude/maestro_sessions/<session id>/log.jsonl, from the session's start to the first Task/Agent dispatch: the main_session entries must show no Read/Grep/Glob of a source file. Task file, .claude/maestro-tasks/, .claude/scripts and skill files are fine.
3. Record the context size at that first dispatch (status line or transcript usage) against the estimate of about 42–43k tokens.
4. If a source file was still opened: Part 1 is not met. Proposed follow-up: move the no-source rule into confidence-check's top lines and/or a PreToolUse warning on Read before the first dispatch.

## Findings
- The task file's template size (27,272) is off by one: 27,271.
- skills status task-queue shows 1 stale graph vertex after apply (not investigated).
- The core no longer names stop question. A covered Docker worker still reaches it via the Step 1 manager note, stop blocked, stop handoff-issues and the AskUserQuestion hook.

## Post-mortem
- p162: the container-refresh gap blocked the reviewer for about 34 min.
- p163: an under-scoped scribe dispatch cost one resume.

## Suggested ticket changes
None.
