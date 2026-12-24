// Which agents the fork path (`forkAgent`, IPC `agent:fork`) will accept, so nothing offers a fork
// that can only fail. (`351`: `/workflows`' instance picker no longer forks; it adds a named step.)
//
// A non-project agent (user or plugin tier) is always forkable. A project agent is forkable only
// under a NEW name, and only when it has its own fork record in `.claude/agent-forks.json` (`350`):
// the record names the template the copy keeps tracking. `agents.sync()` returns one entry per
// record, so its entries are the recorded names. Anything else the core refuses with a message the
// UI shows as it is.

import type { AgentSyncSummary } from "../../../shared/ipc";

/** The project agents that have a fork record: one `AgentSyncSummary` entry each. */
export function recordedForkNames(summary: AgentSyncSummary | null | undefined): Set<string> {
  return new Set((summary?.entries ?? []).map((e) => e.agentName));
}

/** Whether `forkAgent` accepts this agent as a source at all (a project agent needs a new name too). */
export function canForkAgent(agent: { id: string; source: string }, recorded: Set<string>): boolean {
  return agent.source !== "project" || recorded.has(agent.id);
}

/** The ids of every agent `canForkAgent` accepts, in the order given. */
export function forkableAgentIds(agents: { id: string; source: string }[], recorded: Set<string>): string[] {
  return agents.filter((a) => canForkAgent(a, recorded)).map((a) => a.id);
}
