# Question q002: 401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md

- Task: 401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md
- Question file: .claude/maestro-tasks/notes/401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.question-2.md
- Written: 2026-12-25T18:20:01.395Z

# 401: the session's hooks recorded nothing (blocked, environment)

**Blocked:** this worker session's Maestro hooks recorded nothing. The @backend step is finished and its report ends `HANDOFF: success`, but the plan cannot move past it.

**Evidence:** the session log `.claude/maestro_sessions/a3ccd044-5b94-4c66-afb2-fa7f2554a0cf/log.jsonl` in the worktree holds only the two Step 1 phase lines from 18:09. It has no tool-call lines, no `dispatch` entry and no `handoff` entry, although @backend was dispatched at 18:11 and handed back at 18:19. So `maestro-task-status.cjs next` has nothing to settle: it still prints `NEXT: Task @backend`, and `handoff-issues` records no problems. The installed plugin is maestro 0.16.155, from `~/.claude/plugins/cache`, with `hooks.json` present. The likely cause is that tool calls made through the REPL wrapper (Agent, SendMessage) do not fire the plugin's PreToolUse, SubagentStart and SubagentStop hooks in this container. That is unconfirmed.

**What I need decided:** how @backend's step gets settled. Either:

(a) the hooks are fixed and this worker is restarted with `--resume`, then @backend is re-run or resumed so its hand-back is logged; or
(b) you authorise me to mark it by hand with `node .claude/scripts/maestro-task-status.cjs plan-step "@backend" done`. The orchestrator rules say agent steps are marked only from their reports, so I will not do this without your answer.

**If unanswered I wait.** I will not mark the agent step by hand, and I will not request the manager review on an unsettled plan.

**Ready for review once settled:** @backend's change is uncommitted in /Users/samuel-d/Documents/gits/maestro-task-401. The type check and the 13 affected test files (392 tests) pass. Full verification is left to the landing. The `.claude/scripts` mirrors are stale until `pnpm refresh:runtime` runs on the host.
