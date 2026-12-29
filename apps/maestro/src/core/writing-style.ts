// `415`: the one shared agent-style text: how to write text only agents read. The SubagentStart hook
// (maestro-inject-agent-context.js, through the maestro-session bundle) injects it inline on a workflow
// subagent's first run, and the orchestrator template carries the same string once near the top of its
// STEPS region, with `USER_STYLE` beside it. A test fails when the two copies differ.
//
// Pure, no imports: rides in the maestro-session bundle, which every hook loads.

/**
 * `430`: what a subagent's final reply never counts toward its 500 characters. The one wording of the
 * exemption: the reply formats (`report-defaults.ts`) and `AGENT_STYLE` reuse it, and the agent files and
 * the orchestrator template carry it verbatim.
 */
export const REPLY_LIMIT_EXEMPT = "doubts, failures, failed or skipped checks";

/** Agent style, at most 400 characters, naming what is never shortened. */
export const AGENT_STYLE =
  "Agent-only text: facts, required fields. Fragments, no story, recap or repeats, clear without today's context. Keep verbatim: commands, paths, errors, commit ids, anything a script or instruction looks for (HANDOFF line, verdicts, markers, headings). Never omit assumptions, " +
  REPLY_LIMIT_EXEMPT +
  ". Subagent final reply: at most 500 characters plus these. Required formats win.";

/** The orchestrator's one line for talking to the user directly (no manager relays for it). */
export const USER_STYLE =
  "Talking to the user directly: answer first, short plain sentences, only what was asked plus what changes their decision (risk, failure, skipped step).";
