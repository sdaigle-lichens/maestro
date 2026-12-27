# Commit request — task 415

Commit on task-415 (base 165f4ada, nothing committed yet).

## Proposed message
```
feat(plugin): short, complete agent text and plain user text (task 415)

One shared agent-style text (writing-style.ts, 368 chars), injected inline on a
workflow subagent's first run and placed at the top of the orchestrator STEPS
with the user-style line. Manager core carries user style and the agent-style
never-shorten list (core 13,758 -> 13,744 chars). One rule line per written
file: handoff payloads (with the denied-write exception), epic decisions,
post-mortem items, epic reports, worker questions, review/commit/merge
requests, side notes. Libs, mirrors and rendered orchestrator refreshed;
plugin 0.16.167. Tests: writing-style-415.test.ts.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Files (28)
All listed by `git status --short` in /Users/samuel-d/Documents/gits/maestro-task-415: the task's source, plugin skills and template, generated libs and their .claude/scripts mirrors (refreshed on the host), the rendered orchestrator, three concept sub-files, the new test, plugin.json (0.16.167), and two runtime version stamps from the refresh (.claude/maestro.json runtimeVersion, .claude/agent-forks.json pluginVersion).

## Verified
Uncommitted tree on 165f4ada: type check pass; 11 affected test files 451/451 pass, parity included (after the host refresh). Full verification left to the landing.

## Note
The branch changes files the host runs (.claude/scripts, .claude/skills, .claude/maestro.json), so the merge will need the user's recorded answer.
