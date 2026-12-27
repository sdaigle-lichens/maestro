# Report r363: 415-agent-messages-and-working-files-are-short-and-complete-and-the-manager-tells-the-user-only-what-they-need-in-plain-language.md

- Task: 415-agent-messages-and-working-files-are-short-and-complete-and-the-manager-tells-the-user-only-what-they-need-in-plain-language.md
- Written: 2026-12-27T13:41:28.397Z
- From session: token-saving-415

# 415 done report

Outcome: done; all 5 plan steps finished (@backend, manager review on-track m059, @test, @reviewer, @scribe). One loop-back: compact wording (user decision, 400-char cap).
Commit: c717a2c6b63d5f3060d231550c305c26ee6c63a0 on task-415 (base 165f4ada).
Run on it: type check pass; 11 affected test files 451/451 pass, parity.test.ts included (after host `pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-415 refresh:runtime`, q087).
full verification left to the landing

## Result
- New apps/maestro/src/core/writing-style.ts: AGENT_STYLE (368 chars, the user's text verbatim), USER_STYLE (150). Exported via maestro-session bundle.
- Hook injects AGENT_STYLE as a required part on a workflow step's first run only; not on resume, meeting participant, owner run, plan-reviewer. Template + rendered SKILL.md: AGENT_STYLE then USER_STYLE directly under "## How to orchestrate" (STEPS region).
- payloadRequirement: the handoff-file rule and its denied-write exception in one sentence (first run and resume).
- Manager core: Writing bullet (user style + exception, agent style + never-shorten list); 13,758 -> 13,744 chars.
- Item-4 lines extended in reports.md, containerized-worker.md (manager + land-the-task), other-epics.md, post-mortem-review.md, land-the-task SKILL.md, maestro-post-mortem SKILL.md, stop-instructions.ts, runtime-instructions.ts.
- plugin.json 0.16.166 -> 0.16.167. Tests: apps/maestro/test/core/writing-style-415.test.ts (28).

## Done-report figures
All in /Users/samuel-d/Documents/gits/maestro/.claude/maestro-tasks/notes/415-baseline.md: counting method; chars added (first subagent run +561, +375 without payload; resume +186; plan-reviewer 0; /maestro template +837; manager core -14); today's medians; per-agent blocks moved to a file before -> after (no context_over_budget before or after; 31 of 204 first-run cases change which blocks move); shortened core passages with where each rule stands; host steps for the live check.
Missing: median of subagents' final messages (transcripts are on the host); host command in the note.

## Findings / open points
- Merge touches host-run files (.claude/scripts, .claude/skills, .claude/maestro.json, .claude/agent-forks.json): needs the user's recorded answer (approval-escalate --reason host-run-change).
- Reviewer, non-blocking: land-the-task-with-pr "PR request:" report has no user-style note; could count as a merge request (follow-up candidate).
- Reviewer: core reports-loop "if SendMessage or ListAgents is unavailable, tell the user" cut; rule still in references/reports.md step 4. No rule lost.

## Post-mortem
p153 (stopped agent left @test WAIT; resume round numbering -> missing_payload), p154 (backend 1,540 Reads in a row for baseline), p155 (late direction after manager review).

## Suggested ticket changes
None.
