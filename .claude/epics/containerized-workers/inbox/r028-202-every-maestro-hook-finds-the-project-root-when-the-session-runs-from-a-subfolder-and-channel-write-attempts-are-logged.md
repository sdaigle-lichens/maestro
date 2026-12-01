# Report r028: 202-every-maestro-hook-finds-the-project-root-when-the-session-runs-from-a-subfolder-and-channel-write-attempts-are-logged.md

- Task: 202-every-maestro-hook-finds-the-project-root-when-the-session-runs-from-a-subfolder-and-channel-write-attempts-are-logged.md
- Written: 2026-12-01T15:04:44.378Z
- From session: containerized-workers-202

# Task 202 done report

**Outcome:** done, committed on task-202 and rebased onto main. Not merged yet.

**Commits (verified tree = ddc78dd):**
- 2c5136c fix(hooks): every Maestro hook finds the project root from a subfolder, and channel write attempts are logged (task 202)
- ddc78dd chore(plugin): bump maestro to 0.15.34 and refresh the runtime mirrors (task 202)

**Verification on ddc78dd: the full suite is RED, only on the 8 known failures.** `just verify`: lint, check and typecheck pass; the parity test passes (44); tests 4723 passed, 8 failed, 237 of 238 files passed. All 8 failures are in `worker-code-mode-cli-187.test.ts`, the same 8 as before the rebase. They are known and not this task's (the manager said so in m018: they fail only where `claude` is not on PATH, task 201 saw them too). The suite is not green and is not claimed to be.

**What changed:**
- `hookProjectDir(cwd, env)` in `gate-project.ts` resolves the Maestro project root from a subfolder cwd (checkout or task worktree); session-log, session-heartbeat, enable-task-routing, subagent-log and validate-tasks use it. The two cleanup twins (`.cjs` and the `.sh`, a seventh hook the ticket did not list) use it too, with a fallback to the checkout root when the folder has no `maestro.json`.
- The channel write guard appends one JSON line per attempted `.claude/channels` write (ts, path, cwd, decision, reason on deny, tool, agent, session) to `<main checkout>/.claude/logs/channel-write-guard.jsonl`, gitignored (`**/.claude/logs/`). The guard's verdict is unchanged, and a failed log write is ignored.
- maestro-architecture `hooks.md` has the PreToolUse human-review gate row (`AskUserQuestion|SendMessage`) and notes on the resolver and the log; `session-state.md` has the log's row.
- Tests: `hooks-subfolder-202.test.ts`, 19 tests (each hook from a subfolder in a checkout and a task worktree; the guard log; the log surviving SessionEnd cleanup).
- Plugin 0.15.33 to 0.15.34 (rebased after task 201 took 0.15.33); generated libs rebuilt, unchanged by the rebase; `refresh:runtime` run in the worktree; parity passes.

**Findings and suggested ticket changes:**
- Gap, not fixed here: `GITIGNORE_ENTRIES` in `apps/maestro/src/core/install.ts` and its mirror in `maestro-install.js` do not include `.claude/logs/`, so a project installed through Maestro will show the guard log as untracked. Suggest a follow-up task; `installing-maestro/sub-concepts/manifest.md` (the "other two writes" section) needs the new glob once it lands.
- Known limits of the log: no rotation or size cap; Bash redirects into channel paths are not seen by the guard (task 122); the gitignore test is a substring match, not `git check-ignore`.
- Not run by anyone: a nested project with its own `maestro.json`, and a worktree with no `maestro.json` of its own.

**Post-mortem notes:** the session went through the workflow cleanly on the first pass. Friction only: the backend, test and reviewer agents each had their channel write denied or not written (a reviewer wrongly said it wrote the file), so the orchestrator wrote the payloads; and in a worktree run the sandbox blocks index writes under `.git/worktrees/`, so commits and the rebase were run by the user through scripts.

**After the merge:** the main checkout's `.claude/scripts` mirrors need `pnpm refresh:runtime` on the host.
