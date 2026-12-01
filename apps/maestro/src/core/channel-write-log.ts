// The channel write guard's attempt log (`202`).
//
// Auto-mode sometimes denied a channel payload write in a worktree run, and nothing recorded which
// path was attempted, who decided, or why. The guard now appends one JSON line per attempted channel
// path to `<main checkout>/.claude/logs/channel-write-guard.jsonl`: a
// project-level, gitignored file that outlives the session, so the next denial can be diagnosed. It
// only records; the guard's verdict is never changed by it, and a failure to write is swallowed.
//
// `fs`/`path` only, so it rides the `maestro-session` bundle.

import fs from "node:fs";
import path from "node:path";

import { mainCheckoutRoot } from "./worktree.js";

export const CHANNEL_WRITE_LOG_DIR = "logs";
export const CHANNEL_WRITE_LOG_NAME = "channel-write-guard.jsonl";

/** `<main checkout>/.claude/logs/channel-write-guard.jsonl` for any folder of a checkout or worktree. */
export function channelWriteLogPath(projectDir: string): string {
  return path.join(mainCheckoutRoot(projectDir), ".claude", CHANNEL_WRITE_LOG_DIR, CHANNEL_WRITE_LOG_NAME);
}

export interface ChannelWriteAttempt {
  /** The project folder the guard resolved (may be a worktree or a subfolder's root). */
  projectDir: string;
  /** The payload's own `cwd`, so a relative target can be read back. */
  cwd: string;
  toolName: string | null | undefined;
  /** The path the tool call named, exactly as given. */
  path: string;
  agentType: string | null | undefined;
  sessionId: string | null | undefined;
  allow: boolean;
  reason?: string;
}

const CHANNEL_SEGMENTS = [".claude", "channels"];

/** Does this path run through a `.claude/channels` folder? */
export function isChannelPath(target: string, cwd: string): boolean {
  const parts = path.resolve(cwd || "/", target).split(path.sep);
  return parts.some((part, i) => part === CHANNEL_SEGMENTS[0] && parts[i + 1] === CHANNEL_SEGMENTS[1]);
}

/** Should this attempt be recorded: only a write into a channel path, allowed or denied. */
export function worthLogging(attempt: Pick<ChannelWriteAttempt, "path" | "cwd">): boolean {
  return !!attempt.path && isChannelPath(attempt.path, attempt.cwd);
}

/** Append one line for `attempt`; never throws. Returns whether a line was written. */
export function logChannelWriteAttempt(attempt: ChannelWriteAttempt, now: Date = new Date()): boolean {
  try {
    if (!attempt.projectDir || !worthLogging(attempt)) return false;
    const file = channelWriteLogPath(attempt.projectDir);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const line = {
      ts: now.toISOString(),
      path: attempt.path,
      cwd: attempt.cwd,
      decision: attempt.allow ? "allow" : "deny",
      ...(attempt.reason ? { reason: attempt.reason } : {}),
      tool: attempt.toolName ?? null,
      agent: attempt.agentType ?? null,
      session: attempt.sessionId ?? null,
    };
    fs.appendFileSync(file, JSON.stringify(line) + "\n");
    return true;
  } catch {
    return false;
  }
}
