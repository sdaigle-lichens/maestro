# Question q032: 218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md

- Task: 218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md
- Question file: .claude/maestro-tasks/notes/218-config-lock-diagnostic.md
- Written: 2026-12-11T01:40:49.626Z
- From session: containerized-workers-218

Diagnostic report for q031 follow-up (read-only commands only; worktree not run; nothing deleted).

(1) bwrap: `command -v bwrap` prints nothing (bash: bwrap: command not found, exit 127), so there is no bwrap --version. Not installed in this container.

(2) ps: not installed (ps: command not found). From /proc instead: PID 1 = /sbin/docker-init -- docker-entrypoint.sh claude --resume d6ce27a8... -n containerized-workers-218 --settings {...}; PID 7 = claude (parent 1); my Bash call chain is PID 7 -> /bin/bash -c "source ...shell-snapshots/snapshot-bash-...sh ..." (1588) -> my command. Other processes: node maestro-epic-channel.cjs (45, child of 7), node maestro-session-heartbeat.cjs (98, child of 1). No bwrap, seatbelt or other wrapper process between claude and the Bash call. /proc/self/status: CapEff 0, NoNewPrivs 0, Seccomp 2 (a seccomp filter, the container's profile).
Mounts seen from the call (mountinfo): /home/superadmin/gits/maestro/.git is a bind mount, ro, from /run/host_mark/home; read-only sub-binds on .git/config, .git/hooks, .git/packed-refs, .git/worktrees; read-write binds on .git/lfs, logs, objects, refs, and .git/worktrees/maestro-task-218. That is the container launcher's layout, not Claude Code's sandbox. There is no bind on .git/config.lock itself, and .git is ro, so the file cannot be created or removed from the Bash call, but it is also not a bind-mounted placeholder. Its timestamps (23:21:53Z on 2026-12-10) are mine to explain only as "something created it then".

(3) Sandbox as Claude Code reports it here: effectively DISABLED. Sources, in order: the launch command line of the claude process (PID 7) carries --settings {"permissions":{"additionalDirectories":["/home/superadmin/gits/maestro-task-218"]},"sandbox":{"enabled":false},"hooks":{...herdr-state.cjs on every event...}}; /etc/claude-code/managed-settings.json (root-owned, 0664) = {"sandbox":{"enabled":false}}; ~/.claude/settings.json = {}. BUT the project's .claude/settings.local.json (modified Dec 11 01:36, i.e. today, after the earlier runs) carries "sandbox":{"enabled":true,"allowUnsandboxedCommands":false, ... filesystem.denyWrite ["/home/superadmin/gits/maestro/.claude/scripts", ".../check-worker-verify.sh"], excludedCommands including "node .claude/scripts/maestro-task-status.cjs worktree *", ...}. So two sources conflict: managed + --settings say false; project local says true. Managed settings win by precedence, and no bwrap exists in the image, so I believe no sandbox runs; I cannot read a "sandbox status" field directly from here (the REPL has no such call). Also CLAUDE_GUARDRAILS=off and CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1 are set in my env.

(4) PreToolUse hooks that match Bash, effective set:
 Project .claude/settings.json (all commands as written there):
  - matcher "Bash": node "$CLAUDE_PROJECT_DIR/.claude/hooks/use-just-commands.mjs"
  - matcher "Write|Edit|MultiEdit|NotebookEdit|Bash|Monitor|REPL": node "$(git rev-parse --show-toplevel 2>/dev/null || echo "$CLAUDE_PROJECT_DIR")/.claude/scripts/maestro-approval-guard.cjs"
  - matcher "Read|Edit|MultiEdit|Write|NotebookEdit|Bash|Monitor|REPL": same prefix + /.claude/scripts/maestro-secret-guard.cjs
  - matcher ".*": same prefix + /.claude/scripts/maestro-session-log.cjs
  - from --settings: PreToolUse with no matcher (all tools): node /usr/local/lib/maestro/herdr-state.cjs
 Maestro plugin 0.16.47 (cache) hooks.json, with args form `node ${CLAUDE_PLUGIN_ROOT}/scripts/<x>.js`:
  - ".*": maestro-session-log.js
  - "Write|Edit|MultiEdit|NotebookEdit|Bash|Monitor|REPL": maestro-approval-guard.js
  - "Read|Edit|MultiEdit|Write|NotebookEdit|Bash|Monitor|REPL": maestro-secret-guard.js
 (so the approval and secret guards and session-log are registered twice, project copy and plugin copy; the other plugin matchers, Skill / AskUserQuestion / SendMessage / Write-family, do not match Bash.)
 code-graph 0.3.65 and the other enabled plugins (ci, claude-tools, git, react-*, turborepo-scaffold): no PreToolUse hooks in their cached hooks.json (only maestro and code-graph have one at all, and code-graph's has no PreToolUse entry).
 Note: this REPL runs shell commands through the same Bash path; the hooks that name REPL also apply to my REPL scripts.
