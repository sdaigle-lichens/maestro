// The hook registrations the install writes into a project's `.claude/settings.json`.
//
// PURE ON PURPOSE: no imports, so the renderer (the dev-stub install report) can read the same list
// the real install writes. It lives apart from install.ts, which imports node fs, and install.ts
// re-exports everything here, so existing importers are unchanged. test/isolation.test.ts holds the
// no-imports rule for this file.

export type HookEvent =
  | "UserPromptExpansion"
  | "UserPromptSubmit"
  | "SessionStart"
  | "SubagentStart"
  | "SubagentStop"
  | "PreToolUse"
  | "PostToolUse"
  | "SessionEnd";

export interface HookRegistration {
  event: HookEvent;
  /** Claude Code's tool/agent matcher. Mirrors plugins/maestro/hooks/hooks.json. */
  matcher: string;
  /** Basename of the target script — the idempotency key, and what the UI lists. */
  script: string;
  /** Exact `command` string written into settings.json. */
  command: string;
  /** `<Event>:<script>`; unique because one script is registered on two events. */
  id: string;
}

/**
 * The scripts dir as a hook command spells it. Claude Code sets `$CLAUDE_PROJECT_DIR` to the
 * directory it was launched from, which in a monorepo can be a subfolder (apps/web) that has its own
 * `.claude/settings.json`; the repo-root settings still load, and a command rooted at the subfolder
 * then points at scripts that only exist at the repo root. The git toplevel is the same directory
 * everywhere in the repo; outside a git repo it falls back to `$CLAUDE_PROJECT_DIR`.
 */
const SCRIPTS_VAR = '$(git rev-parse --show-toplevel 2>/dev/null || echo "$CLAUDE_PROJECT_DIR")/.claude/scripts';

/** The /maestro and /maestro-manager entrances, as one UserPromptExpansion matcher (`113`). */
export const SESSION_NAME_EXPANSION_MATCHER = "^(maestro|(maestro:)?maestro-manager)$";

/** The file-write tools the channel write guard watches (`078`); identical to hooks.json. */
export const CHANNEL_GUARD_MATCHER = "Write|Edit|MultiEdit|NotebookEdit|REPL";

/** `194`: the tools that could touch the approval records or the key; identical to hooks.json. */
export const APPROVAL_GUARD_MATCHER = "Write|Edit|MultiEdit|NotebookEdit|Bash|Monitor|REPL";
/** `233`: the secret-file guard also judges Read. */
export const SECRET_GUARD_MATCHER = "Read|Edit|MultiEdit|Write|NotebookEdit|Bash|Monitor|REPL";
/** `351`: the subagent dispatch tools the named-step guard watches; identical to hooks.json. */
export const AGENT_STEP_GUARD_MATCHER = "Agent|Task";

function nodeHook(event: HookEvent, matcher: string, script: string): HookRegistration {
  return { event, matcher, script, command: `node "${SCRIPTS_VAR}/${script}"`, id: `${event}:${script}` };
}

/**
 * What the app registers in the project's `.claude/settings.json`.
 *
 * Mirrors the plugin's hooks.json one-for-one: every script hooks.json registers has a project
 * twin here, with the same event and matcher (the plugin's SessionEnd `.sh` twin is the `.cjs`).
 * The channel write guard was missing from this list for a while (`121`) even though this comment
 * claimed parity; it is registered now because a project-local install can run the reviewer and
 * refactor agents without the plugin, and the guard is the only thing confining them. If this list
 * and hooks.json ever differ again, that is a bug in one of them.
 *
 * SubagentStop IS included even though the plan lists only four events — without it the session log
 * has dispatch entries with no matching handoff, and a chat view's Log tab renders half a conversation.
 *
 * UserPromptExpansion is back, for a different reason than the container launches M5 deleted: it is
 * the one event that fires when a user TYPES `/maestro`, matched on the command name, which is what
 * lets the readiness check run before the orchestrator's prompt reaches the model. Its PreToolUse
 * twin covers the other entrance — the model invoking the skill through the Skill tool — because
 * no expansion happens on that path. Both point at the same script.
 */
export const HOOK_REGISTRATIONS: HookRegistration[] = [
  nodeHook("UserPromptExpansion", "maestro", "maestro-step0.cjs"),
  nodeHook("PreToolUse", "Skill", "maestro-step0.cjs"),
  // `047`: the same two entrances, watching for /to-maestro-tasks instead of /maestro.
  nodeHook("UserPromptExpansion", "to-maestro-tasks", "maestro-enable-task-routing.cjs"),
  nodeHook("PreToolUse", "Skill", "maestro-enable-task-routing.cjs"),
  // Same two entrances again, watching for /maestro-post-mortem.
  nodeHook("UserPromptExpansion", "maestro-post-mortem", "maestro-post-mortem-context.cjs"),
  nodeHook("PreToolUse", "Skill", "maestro-post-mortem-context.cjs"),
  // `113`: session names. ONE UserPromptExpansion entry for both commands, not one per command:
  // a registration is keyed on event + script (`hasHook`), so a second UserPromptExpansion entry
  // for the same script would read as already registered and never be written. The anchored regex
  // covers `maestro`, `maestro-manager` and the plugin-namespaced `maestro:maestro-manager`.
  nodeHook("UserPromptExpansion", SESSION_NAME_EXPANSION_MATCHER, "maestro-session-name.cjs"),
  nodeHook("PreToolUse", "Skill", "maestro-session-name.cjs"),
  nodeHook("UserPromptSubmit", "", "maestro-session-name.cjs"),
  // `348`: a subagent report arriving as a prompt gets its next action from code.
  nodeHook("UserPromptSubmit", "", "maestro-next-action.cjs"),
  nodeHook("SessionStart", "", "maestro-session-name.cjs"),
  // `141`: the session heartbeat (claim liveness while the session waits on the user).
  nodeHook("SessionStart", "", "maestro-session-heartbeat.cjs"),
  nodeHook("SubagentStart", ".*", "maestro-inject-agent-context.cjs"),
  nodeHook("SubagentStart", ".*", "maestro-subagent-log.cjs"),
  nodeHook("SubagentStop", ".*", "maestro-subagent-log.cjs"),
  nodeHook("PreToolUse", ".*", "maestro-session-log.cjs"),
  nodeHook("PostToolUse", "TaskCreate", "maestro-validate-tasks.cjs"),
  nodeHook("PreToolUse", CHANNEL_GUARD_MATCHER, "maestro-channel-write-guard.cjs"),
  nodeHook("PreToolUse", APPROVAL_GUARD_MATCHER, "maestro-approval-guard.cjs"),
  // `233`: refuses file tools and commands that name a secret file; acts only in a Docker worker.
  nodeHook("PreToolUse", SECRET_GUARD_MATCHER, "maestro-secret-guard.cjs"),
  // `351`: refuses dispatching a named step whose generated agent file this checkout lacks.
  nodeHook("PreToolUse", AGENT_STEP_GUARD_MATCHER, "maestro-agent-step-guard.cjs"),
  // `132`: also SendMessage, so a manager review request waits for that round's review file.
  nodeHook("PreToolUse", "AskUserQuestion|SendMessage", "maestro-human-review-gate.cjs"),
  // `177`: the same script records the user's answer to a manager's escalation question.
  nodeHook("PostToolUse", "AskUserQuestion", "maestro-human-review-gate.cjs"),
  // `250`: a covered Docker worker's non-approval question goes to its epic manager, not the user.
  nodeHook("PreToolUse", "AskUserQuestion", "maestro-worker-question-gate.cjs"),
  // `266`: with manager_plain_questions on, the epic manager asks in plain marked text, not the menu.
  nodeHook("PreToolUse", "AskUserQuestion", "maestro-manager-question-gate.cjs"),
  // `275`: refuses a workflow subagent's unroutable hand-back once per wrong label and run, naming the accepted labels.
  nodeHook("PreToolUse", "SubagentHandback|SendMessage", "maestro-handback-gate.cjs"),
  nodeHook("SessionEnd", "", "maestro-session-cleanup.cjs"),
];
