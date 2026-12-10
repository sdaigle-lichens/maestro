# Report r183: 217-a-docker-worker-shows-in-herdr-s-agents-pane-with-its-live-state.md

- Task: 217-a-docker-worker-shows-in-herdr-s-agents-pane-with-its-live-state.md
- Written: 2026-12-10T20:17:41.192Z
- From session: containerized-workers-217

Done report: task 217-a-docker-worker-shows-in-herdr-s-agents-pane-with-its-live-state.md
Outcome: done and committed on task-217 as f99bc4278028546dbe9112b55501bd61259b4a60 (f99bc427). Approved commit stop (recorded user answer). NOT merged: the merge runs on the host.

Verified on f99bc4278028546dbe9112b55501bd61259b4a60: just verify passed (typecheck, lint, check, full test suite, all green); parity.test.ts 44/44 after the host's pnpm refresh:runtime; the relay tests 39/39.

What was built: in-container hooks (SessionStart, UserPromptSubmit, PreToolUse, PostToolUse, Notification, Stop, SessionEnd) write idle|working|blocked|released to maestro-herdr-state in the already-mounted kept-conversation folder; the launcher polls it (~300 ms) and relays it with herdr pane report-agent <pane> --source maestro-worker-<name> --agent claude --state <s> [-- <resume command>], and release-agent on exit/crash/stop. blocked = permission prompt, elicitation, AskUserQuestion; waiting for the manager is plain idle. No-op outside a herdr pane or with no herdr on PATH. docker run is an async spawn (stdio inherit, same exit code, same signal no-ops). Image layout 10 -> 11. Plugin 0.16.49. Docs: maestro-manager SKILL.md, maestro-architecture SKILL.md + sub-concepts/herdr-relay.md.
No herdr socket, binary or new mount is given to the container.

Findings: reviewer warning 1 (relay start / stale-state removal could leak the mount point) was fixed in this task (q027); warning 2 (pane-first argument order) left unchanged, herdr accepts it. Other known limits: a denied permission prompt keeps showing blocked until the next hook event; fast transitions coalesce (last state wins); a hung herdr call can stall the launcher up to 5 s per call; a SIGKILLed launcher cannot release the agent; SAFE_ARG silently turns the relay off for an unexpected pane id.
Graph step skipped: code-graph extract for maestro-architecture was refused (ast.json from code-graph 0.3.67, installed 0.3.65); apply ran. Fix: update the code-graph plugin, then extract and apply again; skills stamp not run.
Post-mortem (in the task file): payload files had to be written by me for @backend and @test lanes, and @reviewer once ended HANDOFF with trailing text; the reviewer's leak finding cost a loop-back; live-check 281 step 7 cannot work in a worker (only task-217 may move) and my script moved task-217 before I reset it (reported in r181).
Suggested ticket changes: none. 256 and 279 rebase onto this; version and libs overlap 213 and 212: whoever merges second rebases and rebuilds.

Host steps to verify the agents-pane tracking live (real herdr + Docker), after the merge or from the worktree:
1. In a herdr pane in the project, launch a Docker worker for a small ready task: node .claude/scripts/maestro-worker-runtime.cjs run --name live217 <task.md> (rebuild the image first if asked; layout 11 forces a rebuild).
2. In another pane run: herdr agent list (or look at herdr's agents pane/sidebar): the launcher's pane must show a "claude" agent, source maestro-worker-live217.
3. Watch its state: working while claude answers a prompt; idle when it waits for input and while it waits for the manager; blocked while it shows a permission prompt or an AskUserQuestion (trigger one in the worker, e.g. ask it to run a command that needs approval).
4. Type Ctrl+C in the worker pane / exit claude: the launcher exits with the worker's exit code and the agent entry disappears. Repeat with: docker stop maestro-worker-live217 from another shell; the entry must be released too.
5. Resume: node .claude/scripts/maestro-worker-runtime.cjs run --resume --name live217 <task.md>: it must be tracked the same way.
6. Outside herdr (plain terminal) and with herdr off PATH: the launch prints nothing new and behaves as before.
If herdr rejects the argument order or does not list the pane, report it; the call is built in startHerdrRelay (apps/maestro/src/core/worker-herdr-relay.ts).
