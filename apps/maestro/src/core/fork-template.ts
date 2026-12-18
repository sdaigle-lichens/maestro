// Which template a project fork was copied from, read from its provenance record (`346`).
//
// A renamed fork (`reviewer-cold`, a project copy of `reviewer`) is keyed in `.claude/agent-forks.json`
// by its OWN name; the template's name survives only in the template body the record carries. Roles
// that the runtime gives by agent name (the channel write guard's channel-only agents, the drift
// report's core agents) look a fork up here, so a renamed fork keeps its template's role.
//
// fs/path only, no sqlite and no `@repo/claude-fs`: the `maestro-session` bundle (the channel write
// guard's hook) pulls this in, and `agent-sync.ts` shares `templateNameOf` from here.
//
// The record decides, never the fork's own file: a project agent file is session-writable and its
// frontmatter can claim anything. The record is session-writable too, so it can only ADD a role to a
// fork; a name the guard already confines stays confined whatever the record says.

import fs from "node:fs";
import path from "node:path";

/** The template body and the fork's own name: all `templateNameOf` reads from a record. */
export interface ForkTemplateSource {
  agentName: string;
  templateBody: string;
}

/**
 * The name the TEMPLATE goes by, which is not always the fork's own: a renamed fork rewrote its
 * `name:` line, and the sidecar keys on the fork's name. Recovered from the template body the fork
 * recorded — the reason `AgentForkRecord` carries those bytes at all.
 */
export function templateNameOf(record: ForkTemplateSource): string {
  const match = record.templateBody.match(/^---\s*\n([\s\S]*?)\n---/);
  const line = match?.[1].split("\n").find((l) => /^name\s*:/.test(l));
  const value = line
    ?.slice(line.indexOf(":") + 1)
    .trim()
    .replace(/^["']|["']$/g, "");
  return value || record.agentName;
}

/**
 * What the project's fork records say about one agent:
 * - `none`: no record file, or no record under that name (the agent is judged by its own name);
 * - `template`: a usable record, and the template's name;
 * - `unreadable`: the record file exists but cannot be read or parsed, or the agent's record is
 *   malformed. A caller deciding a confinement treats this as "may be a fork of anything".
 */
export type ForkTemplateLookup = { kind: "none" } | { kind: "template"; name: string } | { kind: "unreadable" };

export function forkTemplateOf(projectRoot: string, agentName: string): ForkTemplateLookup {
  if (!projectRoot || !agentName) return { kind: "none" };
  let text: string;
  try {
    text = fs.readFileSync(path.join(projectRoot, ".claude", "agent-forks.json"), "utf8");
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === "ENOENT" ? { kind: "none" } : { kind: "unreadable" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { kind: "unreadable" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { kind: "unreadable" };
  if (!Object.prototype.hasOwnProperty.call(parsed, agentName)) return { kind: "none" };
  const record = (parsed as Record<string, unknown>)[agentName] as Record<string, unknown> | null;
  if (!record || typeof record !== "object" || typeof record.templateBody !== "string") return { kind: "unreadable" };
  const name = templateNameOf({
    agentName: typeof record.agentName === "string" ? record.agentName : agentName,
    templateBody: record.templateBody,
  });
  return { kind: "template", name };
}

/** Does `<projectRoot>/.claude/agents/<agentName>.md` exist (a project agent, so possibly a fork)? */
export function isProjectAgent(projectRoot: string, agentName: string): boolean {
  if (!projectRoot || !agentName || /[\\/]/.test(agentName) || agentName.startsWith(".")) return false;
  try {
    return fs.existsSync(path.join(projectRoot, ".claude", "agents", `${agentName}.md`));
  } catch {
    return true;
  }
}
