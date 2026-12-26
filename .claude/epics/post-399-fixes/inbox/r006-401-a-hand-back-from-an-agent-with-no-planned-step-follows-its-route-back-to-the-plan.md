# Report r006: 401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md

- Task: 401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md
- Written: 2026-12-25T18:22:22.212Z

# 401 worker: why no Maestro hook records anything (read-only diagnosis, answer to q002 follow-up)

**Status:** blocked on q002. Nothing was changed. @backend is not marked done, nothing is committed, and no manager review was requested. Every check below only read files.

**Bottom line:** in this worker session no Maestro hook has run or written anything, from either the managed registration or the plugin registration. Hooks do run in general: the launcher's `--settings` hook (herdr-state) fires on every tool call. So the fault is specific to the Maestro registrations. The exact cause is not proven.

## (1) Claude Code version — PROVEN
`claude --version` → `2.1.358 (Claude Code)`. The binary is `/usr/local/lib/node_modules/@anthropic-ai/claude-code/bin/claude.exe`, node v22.24.0 is at `/usr/local/bin/node`, and code mode is on (`CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`: every tool call goes through the REPL tool).

## (2) Plugin enabled? Hooks disabled? — PROVEN
- `maestro@maestro: true` is set in `~/.claude/settings.json` (user) and in the worktree's `.claude/settings.json` (project). `.claude/settings.local.json` disables only bxl-devops, mattpocock-skills and pyright-lsp.
- `disableAllHooks` and `allowManagedHooksOnly` are absent from all four settings files: user, project, project local, and `/etc/claude-code/managed-settings.json`. `~/.claude/settings.local.json` does not exist.
- `/etc/claude-code/managed-settings.json` (mtime 18:09:51.8, about 0.3 s before the session's project folder was created at 18:09:52.1) registers every Maestro hook in project form: `node '/Users/samuel-d/Documents/gits/maestro/.claude/scripts/<name>.cjs'`, for SessionStart, UserPromptSubmit, PreToolUse (`.*` session log and the guards), SubagentStart/Stop, PostToolUse and SessionEnd. Its `env` sets `MAESTRO_WORKER_HOOKS=project` and `CLAUDE_GUARDRAILS=off`, which the live environment confirms.
- Launch command (from `/proc/7/cmdline`): `claude -n post-399-fixes-401 --settings {…} --model claude-opus-5-5 /maestro <task>`. The inline `--settings` adds sandbox off, one additional directory (main), a statusLine, and herdr-state hooks only (`node /usr/local/lib/maestro/herdr-state.cjs`) on SessionStart, UserPromptSubmit, PreToolUse, PostToolUse, Notification, Stop and SessionEnd.
- `CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS=0` is set in the environment. Its meaning is not verified.

## (3) Install path and scripts — PROVEN
- `installed_plugins.json` records `maestro@maestro` twice, both pointing at `/home/worker/.claude/plugins/cache/maestro/maestro/0.16.155`: one at user scope and one at project scope (`projectPath` this worktree, installed 18:09:52.6Z).
- That folder exists. It holds `hooks/hooks.json` (`${CLAUDE_PLUGIN_ROOT}/scripts/*.js` entries) and every script it names (`maestro-session-log.js`, `maestro-session-heartbeat.js`, `maestro-subagent-log.js`, `maestro-next-action.js`, `maestro-inject-agent-context.js`, the guards, and `maestro-session-cleanup.sh`).
- Every managed-registration target `/Users/samuel-d/Documents/gits/maestro/.claude/scripts/*.cjs` that I checked exists in the container and is readable: session-log, heartbeat, subagent-log, next-action, inject-agent-context, session-name, approval-guard, and `lib/maestro-session.cjs`.

## (4) Did any Maestro hook run this session? — PROVEN: none wrote anything
- The worktree session folder `.claude/maestro_sessions/a3ccd044-…/` holds only `log.jsonl` and `session.json`, with no `heartbeat` or `heartbeat.pid`. The log has exactly two lines, `phase` markers at 18:09:53 from the Step 1 and Step 4 `!` gate injections, not from hooks. It has no tool-call lines, although this session has made more than 60 REPL calls (the `.*` PreToolUse session-log hook would log each one), and no dispatch or handoff lines for @backend.
- `session.json` keys: `workflow, generated_instances, active_task, plan, worktree`. It has no `session_name`, so the UserPromptSubmit and SessionStart `maestro-session-name` hooks have not written either.
- Main's `.claude/maestro_sessions/a3ccd044-…/` holds only `worktree.json` (from the `worktree` command), so the hooks did not write there instead.
- In this session I saw no Maestro hook context line, guard refusal, hook error message or `NEXT:`/`STOP:` action line after either of @backend's reports. `~/.claude/debug/` is empty.
- **Hooks in general do run.** `~/.claude/projects/-Users-…-maestro-task-401/maestro-herdr-state` was rewritten at 18:21:41.638Z during one of my REPL calls (`{"state":"working","seq":13}`). So the `--settings` PreToolUse hook fires on REPL calls.

## (5) The project's own guardrails hook — PROVEN not active
`.claude/hooks/guardrails.mjs` exists but is registered in none of the four settings files or the inline `--settings`. In any case it exits at once when `CLAUDE_GUARDRAILS=off` (line 523), and the managed env sets that. The project's own `use-just-commands.mjs` (PreToolUse Bash) and `auto-lint-format.mjs` (PostToolUse) are registered in `.claude/settings.json`. I have no evidence either way whether they ran, and I did not probe them, since a probe could run a command or write files.

## Guesses, not proven
1. **The managed-settings hooks are not loaded at all.** The `--settings` hooks fire and these do not, although their scripts exist and `node` is on PATH. Possible reasons: managed-settings hooks are read from a different path in this Claude Code build or on Linux, or the file was not yet complete when the process read it (it was written about 0.3 s before the session folder appeared). A plain `cat` of the file at session start would settle the second.
2. **The plugin copies stand down.** `approval-guard.js` and `secret-guard.js` check `MAESTRO_WORKER_HOOKS === "project"` to defer to project-form registrations, and `maestro-session.cjs` exports `CONTAINER_HOOKS_ENV`. If the other plugin hooks also defer to the managed copies under `MAESTRO_WORKER_HOOKS=project`, both registrations end up silent at once. That fits everything seen, but I did not trace the code path.
3. **A trust gate.** Hooks loaded from settings may wait on workspace trust for this folder. I cannot check this without reading `~/.claude.json`, which I did not read.
4. **Code mode.** This is less likely as the whole cause: inner tool calls made from the REPL (`$`, Agent, SendMessage) may not fire PreToolUse or Subagent hooks with their own tool names. But SessionStart and UserPromptSubmit also left no trace, and neither depends on the REPL.

## What would settle it (host side, your call)
- Run one hook by hand with this session's id, e.g. `echo '{"session_id":"a3ccd044-5b94-4c66-afb2-fa7f2554a0cf","hook_event_name":"SessionStart","cwd":"/Users/samuel-d/Documents/gits/maestro-task-401"}' | node /Users/samuel-d/Documents/gits/maestro/.claude/scripts/maestro-session-heartbeat.cjs`, inside a throwaway container, to see whether the script itself works. I did not run it: it writes state.
- Start a fresh worker with `claude --debug hooks` (or check `/hooks` in the pane) to see which registrations Claude Code loaded.

## The task work
@backend's change is uncommitted in /Users/samuel-d/Documents/gits/maestro-task-401 and ends `HANDOFF: success`. It reports the type check and the 13 affected test files (392 tests) passing, with full verification left to the landing. q002 (how to settle the @backend step) is still open. I am waiting.
