// Channel-only write permission for the read-only agents (`078`).
//
// The reviewer and refactor agents may not modify application code, yet their handoff protocol
// has them write a payload file under `.claude/channels/`. Removing `Write`/`Edit` from their
// `disallowedTools` and enforcing "channel lane files only" in a PreToolUse hook gives them that
// one write without letting them touch anything else. The check lives here, in `fs`/`path` only
// code, so `plugins/maestro/scripts/maestro-channel-write-guard.js` can reach it through the
// `maestro-session` bundle (which must stay free of `node:sqlite`).
//
// The path is judged by where it REALLY lands: `..` segments are refused outright (the OS resolves
// `link/..` through the symlink, lexical collapsing does not), and symlinks — in an ancestor, or
// the file itself, including a dangling one — are resolved before the containment test.
//
// Team meetings (`meeting-mode.ts`) narrow this further: a meeting PARTICIPANT, of any agent type,
// may write only inside the session's meeting directory (`<session dir>/meeting/`) — not even its
// channel lane, since a lane file it wrote would be stamped and delivered into a later workflow
// step. The caller passes `meetingDir` only for a participant; it comes from the session's own
// paths, never from tool input.
//
// Scoped lanes (`144`): the confined agents may write only inside their OWN session's channel
// scope, `.claude/channels/<scope>/`. The caller resolves `channelScope` from the session
// (`channelScopeOf`), never from tool input. Another scope's lanes, and the legacy unscoped
// `.claude/channels/<receiver>/` root, are refused, and so is every write when the scope is
// missing or malformed (fail closed).
//
// Forks (`346`): a project fork of a confined agent (`reviewer-cold`, forked from `reviewer`) is
// confined too, judged by its template's name from its `agent-forks.json` record (`fork-template.ts`).

import path from "node:path";
import { isChannelScope } from "./handoff-channels.js";
import { realResolve } from "./runtime-helpers.js";
import { REPL_WRITE_WORDS, confinedReplRefusal, isSkillToolRefusal, replCannotBeJudged } from "./repl-code.js";
import { skillReadLines, type SkillReadPath } from "./skill-resolve.js";
import { bareAgentName } from "./success-path.js";
import { forkRecordRoots, forkTemplateOf, isProjectAgent } from "./fork-template.js";

/** Agents whose writes are confined to `.claude/channels/`, and every project fork of one (`346`). */
export const CHANNEL_ONLY_AGENTS: readonly string[] = ["reviewer", "refactor"];

/** The tools that write a file, and the input key that names the target. */
const WRITE_TOOL_PATH_KEYS: Record<string, string> = {
  Write: "file_path",
  Edit: "file_path",
  MultiEdit: "file_path",
  NotebookEdit: "notebook_path",
};

/** The refusal a channel-only agent gets for a Code Mode snippet (223). */
const REPL_REFUSAL =
  "Blocked: this agent's file writes are confined (<WHY>). In a REPL snippet you may run read-only checks (test, lint, typecheck, read-only git) written out as a literal command, and call tools.Write for your own channel file. Anything that changes files stays refused.";

/**
 * `358`: added to the REPL refusal when the snippet calls the Skill tool. The tool stays refused (a skill
 * load can run a skill body's shell lines and apply its allowed-tools); the agent reads the SKILL.md.
 */
function skillRefusalNote(injectedSkills: (() => readonly SkillReadPath[]) | null | undefined): string {
  let entries: readonly SkillReadPath[] = [];
  try {
    entries = injectedSkills ? injectedSkills() : [];
  } catch {
    entries = [];
  }
  const head =
    " The Skill tool stays refused to this agent in a snippet: read a skill's SKILL.md with tools.Read instead.";
  if (entries.length === 0) {
    return `${head} Use the SKILL.md path your injected skill list names; a skill it names as not readable here has no path to read.`;
  }
  return `${head} Your injected skills:\n${skillReadLines(entries)}`;
}

export type ChannelWriteVerdict = { allow: true } | { allow: false; reason: string };

/**
 * Is this agent type confined to channel writes? Accepts `plugin:agent` namespaced names.
 *
 * `346`: with `projectRoots`, a project fork is judged by its TEMPLATE's name, read from its record in
 * `<root>/.claude/agent-forks.json` (`templateNameOf`), so a renamed fork of `reviewer`
 * (`reviewer-cold`) is confined like `reviewer`. The record decides, never the agent file's
 * frontmatter (session-writable). A fork with no record is judged by its own name. A name in
 * `CHANNEL_ONLY_AGENTS` is confined whatever any record says; each root can only add confinement.
 * Fail closed: when a root's record file (or this agent's record) cannot be read and the agent is a
 * project agent there (`.claude/agents/<name>.md`), it may be a fork of a confined agent, so it is
 * confined. A namespaced (`plugin:agent`) type is a plugin agent, never a project fork: judged by name.
 */
export function isChannelOnlyAgent(
  agentType: string | null | undefined,
  projectRoots?: readonly (string | null | undefined)[] | null
): boolean {
  const bare = bareAgentName(agentType);
  if (CHANNEL_ONLY_AGENTS.includes(bare)) return true;
  if (!bare || !projectRoots || (agentType ?? "").includes(":")) return false;
  for (const root of projectRoots) {
    if (typeof root !== "string" || root === "") continue;
    const found = forkTemplateOf(root, bare);
    if (found.kind === "template" && CHANNEL_ONLY_AGENTS.includes(bareAgentName(found.name))) return true;
    if (found.kind === "unreadable" && isProjectAgent(root, bare)) return true;
  }
  return false;
}

function denyMeeting(target: string, meetingDir: string): ChannelWriteVerdict {
  return {
    allow: false,
    reason:
      `Blocked: a team meeting is in progress; as a participant you may write only under ${meetingDir}/, and "${target}" is outside ` +
      `it (or reaches out by ".." or a symlink). Propose changes in your round file; never apply them.`,
  };
}

/**
 * The real path of a meeting directory, or null when it cannot be trusted as one. The caller's
 * `meetingDir` is `<claudeDir>/maestro_sessions/<id>/meeting` for ITS OWN session `<id>`; the real
 * path must be exactly that session directory's real path plus `meeting`, and its `<id>` segment
 * must still be `<id>`. So a `meeting` entry that is a symlink — to another session's meeting
 * directory or anywhere else — and a session directory that is a symlink to another session's are
 * both refused rather than followed; a shape-only check would accept either.
 */
function realMeetingDir(meetingDir: string): string | null {
  const resolved = path.resolve(meetingDir);
  const sessionDir = path.dirname(resolved);
  const sessionId = path.basename(sessionDir);
  if (path.basename(resolved) !== "meeting" || path.basename(path.dirname(sessionDir)) !== "maestro_sessions") {
    return null;
  }
  const realSession = realResolve(sessionDir);
  const real = realResolve(resolved);
  if (!realSession || !real) return null;
  if (real !== path.join(realSession, "meeting")) return null; // `meeting` itself is a symlink
  const parts = real.split(path.sep);
  const n = parts.length;
  if (n < 3 || parts[n - 2] !== sessionId || parts[n - 3] !== "maestro_sessions") return null;
  return real;
}

function deny(target: string, scope: string | null | undefined): ChannelWriteVerdict {
  const where = isChannelScope(scope) ? `.claude/channels/${scope}/` : ".claude/channels/<this session's scope>/";
  return {
    allow: false,
    reason:
      `Blocked: this agent may write only the channel file its routes name, under ${where}; "${target}" is outside ` +
      `it (another scope, the unscoped layout, "..", or a symlink). Report findings in your final message and ` +
      `delegate edits to the responsible agent.`,
  };
}

/**
 * Decide whether a tool call is allowed. Non-restricted agents, and tools that do not write a
 * file, are always allowed — this guard only ever narrows the reviewer and refactor agents (and their
 * recorded project forks, `346`), and
 * (when `meetingDir` is given) a team-meeting participant of any type.
 */
export function checkChannelWrite(input: {
  cwd: string;
  agentType: string | null | undefined;
  toolName: string | null | undefined;
  toolInput: Record<string, unknown> | null | undefined;
  /** Set only when this agent is a participant of the session's active team meeting. */
  meetingDir?: string | null;
  /**
   * This session's channel scope (`144`, `channelScopeOf`). A confined agent may write only under
   * `.claude/channels/<channelScope>/`; missing or not a scope denies every write.
   */
  channelScope?: string | null;
  /**
   * `163`: the main checkout's root when this session runs in a git worktree. Its channel directory
   * is as valid a base as the project's, because injected routes name it by absolute path.
   */
  worktreeMainRoot?: string | null;
  /**
   * `190`: the project root holding the lanes, when `cwd` may be a folder below it. Relative targets
   * still resolve against `cwd`. Absent: `cwd` is the root.
   */
  projectDir?: string | null;
  /**
   * `358`: this agent's injected skills as SKILL.md paths it can read (`skillReadPaths`), called only to
   * word a refused Skill call. Text only: it never changes a verdict, and a throw counts as none.
   */
  injectedSkills?: (() => readonly SkillReadPath[]) | null;
}): ChannelWriteVerdict {
  const {
    cwd,
    agentType,
    toolName,
    toolInput,
    meetingDir,
    channelScope,
    worktreeMainRoot,
    projectDir,
    injectedSkills,
  } = input;
  const channelOnly = isChannelOnlyAgent(agentType, forkRecordRoots(cwd, projectDir, worktreeMainRoot));
  const key = toolName ? WRITE_TOOL_PATH_KEYS[toolName] : undefined;

  // Code Mode's `REPL` runs a JavaScript snippet whose file writes this guard cannot read. Its inner
  // Write/Edit calls reach the hook one by one (so they are judged here), but a snippet can also write
  // through `fs` itself: a confined agent may not use it to write or run a process, and writes with
  // Write instead. A snippet that does neither (logging, reads) passes untouched.
  const code = toolInput?.code;
  if (
    toolName === "REPL" &&
    meetingDir &&
    (typeof code !== "string" || REPL_WRITE_WORDS.test(code) || replCannotBeJudged(code))
  ) {
    return {
      allow: false,
      reason:
        "Blocked: this agent's file writes are confined, and a Code Mode REPL snippet cannot be checked for them. " +
        "Use the Write tool for the one file you may write.",
    };
  }

  // 223: a channel-only agent may run read-only checks and call the Write tool inside a snippet; only a
  // snippet that changes files or starts a process by a route no hook sees, or runs a shell command that
  // is not a read-only check, is refused. A meeting participant stays on the strict word check above.
  if (toolName === "REPL" && !meetingDir && channelOnly) {
    const why = typeof code === "string" ? confinedReplRefusal(code) : "it has no code";
    if (why !== null) {
      return {
        allow: false,
        reason:
          REPL_REFUSAL.replace("<WHY>", () => why) + (isSkillToolRefusal(why) ? skillRefusalNote(injectedSkills) : ""),
      };
    }
  }

  if (meetingDir) {
    if (!key) return { allow: true };
    const raw = toolInput?.[key];
    if (typeof raw !== "string" || raw === "") return denyMeeting(String(raw ?? ""), meetingDir);
    if (raw.split(/[\\/]+/).includes("..")) return denyMeeting(raw, meetingDir);
    const target = realResolve(path.resolve(cwd || meetingDir, raw));
    const root = realMeetingDir(meetingDir);
    if (!target || !root) return denyMeeting(raw, meetingDir);
    return target.startsWith(root + path.sep) ? { allow: true } : denyMeeting(raw, meetingDir);
  }

  if (!channelOnly) return { allow: true };
  if (!key) return { allow: true };

  const raw = toolInput?.[key];
  if (typeof raw !== "string" || raw === "") return deny(String(raw ?? ""), channelScope);
  if (!cwd || !isChannelScope(channelScope)) return deny(raw, channelScope);
  if (raw.split(/[\\/]+/).includes("..")) return deny(raw, channelScope);

  const target = realResolve(path.resolve(cwd, raw));
  if (!target) return deny(raw, channelScope);
  // `163`: in a worktree session the injected route names the ABSOLUTE main-checkout channel path,
  // so the main checkout's own scope directory is an accepted base next to the project's. The scope
  // confinement is identical for both bases.
  const root = projectDir || cwd;
  const bases = [root];
  if (worktreeMainRoot && path.resolve(worktreeMainRoot) !== path.resolve(root)) bases.push(worktreeMainRoot);
  return bases.some((base) => inOwnScope(target, base, channelScope)) ? { allow: true } : deny(raw, channelScope);
}

/** Is the real `target` inside `<base>/.claude/channels/<scope>/`, with no symlink steering it elsewhere? */
function inOwnScope(target: string, base: string, scope: string): boolean {
  const realBase = realResolve(base);
  const lane = realResolve(path.join(base, ".claude", "channels"));
  const scoped = realResolve(path.join(base, ".claude", "channels", scope));
  if (!realBase || !lane || !scoped) return false;
  // A `.claude/channels` that is itself a symlink out of the project is not a lane.
  if (lane !== path.join(realBase, ".claude", "channels") && !lane.startsWith(realBase + path.sep)) return false;
  // The scope directory must be a real directory of that name inside the lane — a symlink to
  // another scope (or anywhere else) is not this session's scope.
  if (scoped !== path.join(lane, scope)) return false;
  return target.startsWith(scoped + path.sep);
}
