import { titleFromName, stripNamespace } from "./text";
import { contextWindowFor, handoffStatus } from "../../../core/text.js";
import type { SessionLogEntry, SessionLogHandoffIssue, ChannelDelivery } from "./maestro-session-log";

export type { ChannelDelivery };

/**
 * The skills a run loaded: the ids, `"unknown"` when the stop hook could not read the run's
 * transcript, or null when nothing says (a helper agent, or an old log with no JSON report).
 */
export type LoadedSkills = string[] | "unknown" | null;

export interface Instance {
  id: number;
  origin: string;
  displayName: string;
  /** Index of the first entry in the flat entries array that belongs to this segment. */
  startIndex: number;
  entries: SessionLogEntry[];
  /**
   * null for the main_session — status only applies to subagent instances.
   * "transition" marks a non-workflow SubagentStop (e.g. the /ai-tools listen
   * loop pausing for the user), shown as a neutral boundary rather than an error.
   */
  status: "success" | "condition" | "unknown" | "transition" | null;
  /** The HANDOFF label (e.g. "tests_failed"), null when status is success or no handoff. */
  label: string | null;
  /** Full spawning message sent by the main session (from the matching dispatch entry). */
  input: string | null;
  /** Full final message the agent sent back (from the handoff entry of this segment). */
  output: string | null;
  /**
   * Skills the run loaded: the latest handoff entry's `loaded_skills` (`425`), else, for a log written
   * before it, the `loaded` list of the old JSON report's `skillsTriage`. See `LoadedSkills`.
   */
  loadedSkills: LoadedSkills;
  /** Skills the SubagentStart hook offered (from the dispatch entry), null when absent. */
  offeredSkills: { loaded: string[]; referenced: string[] } | null;
  /**
   * `kind: "channel_delivery"` entries logged at THIS instance's own SubagentStart (`036`/`037`) —
   * matched by `agent_id`, same as `input`. Empty, never omitted, so a template need not special-case
   * "no deliveries" from "not yet computed".
   */
  delivered: ChannelDelivery[];
}

/**
 * Segment the flat log entries into ordered instance runs.
 * A new segment starts whenever `origin` changes — so the same agent appearing
 * a second time yields a second card, matching the design.
 * dispatch/handoff entries are included in the segment they belong to, but are
 * also used to populate the input/output/status fields.
 */
export function buildInstances(entries: SessionLogEntry[]): Instance[] {
  const instances: Instance[] = [];
  // Index (in `entries`) of each instance's own handoff entry, by instance.id. `null` until a
  // handoff for that segment is seen; a still-open segment (in-flight/killed agent) keeps it null.
  const handoffIndexByInstance: (number | null)[] = [];
  // The instance holding each agent_id's last handoff entry, for a hand-back that landed after it.
  const lastStopByAgentId = new Map<string, Instance>();
  let current: Instance | null = null;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];

    // A `channel_delivery` never opens a segment of its own: its origin is always "main_session"
    // whoever received it, and since `088` a resumed run's delivery is logged at its SubagentStop,
    // between the run's own tool calls and its handoff — letting it segment would split that card
    // into a status-less half and a lone handoff card. It attaches by agent_id in the second pass.
    if (!current || (entry.origin !== current.origin && entry.kind !== "channel_delivery")) {
      current = {
        id: instances.length,
        origin: entry.origin,
        displayName: entry.origin === "main_session" ? "Main Session" : titleFromName(stripNamespace(entry.origin)),
        startIndex: i,
        entries: [],
        status: null,
        label: null,
        input: null,
        output: null,
        loadedSkills: null,
        offeredSkills: null,
        delivered: [],
      };
      instances.push(current);
      handoffIndexByInstance.push(null);
    }

    current.entries.push(entry);

    // Populate status/label/output from handoff entries within this segment.
    if (entry.kind === "handoff" && current.origin === entry.origin) {
      current.status = entry.status ?? "unknown";
      current.label = entry.label ?? null;
      current.output = entry.output ?? null;
      // The last handoff wins: a resumed run's entry already covers its earlier runs. Old-log
      // fallback (`skillsTriage` in the output) is applied once the segment is complete, below.
      current.loadedSkills = loadedSkillsField(entry.loaded_skills);
      handoffIndexByInstance[current.id] = i;
      if (entry.agent_id) lastStopByAgentId.set(entry.agent_id, current);
    } else if (entry.kind === "interim_settled" && entry.settled_as === "late_handback" && entry.agent_id) {
      // `457`: the hand-back landed after the interim stop, so the run's card gets its label and status, as
      // on time. Only while that stop is still the last one its card shows.
      const run = lastStopByAgentId.get(entry.agent_id);
      const stop = run && entries[handoffIndexByInstance[run.id] ?? -1];
      if (run && stop?.interim === true && stop.agent_id === entry.agent_id) {
        run.status = handoffStatus(entry.label, entry.handoff_issue);
        run.label = entry.label ?? null;
      }
    } else if (entry.kind === "transition") {
      // A non-workflow boundary — keep its message for the detail panel but
      // mark it neutral so it doesn't render as a failed/unknown handoff.
      current.status = "transition";
      current.output = entry.output ?? null;
    }
  }

  // Second pass, one forward sweep: index dispatch/handoff/channel_delivery entries by agent_id,
  // each list in log order. `agent_id` alone stopped being a unique key once `039` let a
  // condition-edge loop-back RESUME an agent instead of spawning it cold — a resumed run keeps its
  // agent_id, so `SubagentStart`/`SubagentStop` append a second dispatch/handoff pair under the same
  // id. The lists below are still grouped by agent_id, but every lookup against them is bounded by
  // POSITION (see the per-instance loop) — the log is append-only, so the run boundary is already
  // there in file order, one run's entries sit strictly between the previous run's handoff and its
  // own.
  const dispatchesByAgentId = new Map<string, { index: number; entry: SessionLogEntry }[]>();
  const handoffIndicesByAgentId = new Map<string, number[]>();
  const deliveriesByAgentId = new Map<string, { index: number; delivery: ChannelDelivery }[]>();

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.kind === "dispatch" && entry.agent_id) {
      const list = dispatchesByAgentId.get(entry.agent_id) ?? [];
      list.push({ index: i, entry });
      dispatchesByAgentId.set(entry.agent_id, list);
    } else if (entry.kind === "handoff" && entry.agent_id) {
      const list = handoffIndicesByAgentId.get(entry.agent_id) ?? [];
      list.push(i);
      handoffIndicesByAgentId.set(entry.agent_id, list);
    } else if (entry.kind === "channel_delivery" && entry.agent_id) {
      const list = deliveriesByAgentId.get(entry.agent_id) ?? [];
      list.push({
        index: i,
        delivery: {
          sender: entry.sender ?? "",
          receiver: entry.receiver ?? "",
          agent_id: entry.agent_id,
          content: entry.content ?? "",
          ...(entry.via === "resume" || entry.via === "ack" ? { via: entry.via } : {}),
        },
      });
      deliveriesByAgentId.set(entry.agent_id, list);
    }
  }

  // Bound for the name-based fallback when a segment has no agent_id to key off (no handoff yet,
  // or a handoff missing agent_id): the end of the previous segment sharing this origin, so a
  // fallback search can't reach into a later run of the same agent type.
  const lastEndByOrigin = new Map<string, number>();

  // For each subagent segment, correlate its dispatch/deliveries bounded by its own run's window
  // in the log rather than by agent_id alone.
  for (const inst of instances) {
    if (inst.origin === "main_session") continue;

    const handoff = inst.entries.find((e) => e.kind === "handoff" && e.agent_id);
    const ownHandoffIndex = handoffIndexByInstance[inst.id];
    // No handoff (still running, or killed before SubagentStop): fall back to the END OF THIS
    // SEGMENT, which for a genuinely in-flight agent IS the end of the log — a card for one should
    // still show its spawning message. Not `entries.length` unconditionally: a segment is a
    // contiguous run of entries, so when a killed agent is followed by a re-dispatch of the same
    // type, an open-ended window would reach past this segment and hand it the LATER run's
    // dispatch — the very misattribution this bounding exists to prevent.
    const h = ownHandoffIndex ?? inst.startIndex + inst.entries.length;
    const agentId = handoff?.agent_id;

    let p: number;
    if (agentId) {
      // The nearest earlier run of the same agent_id. Searched by comparison rather than by
      // locating `h` in the list, so a segment whose last handoff is not the one carrying the
      // agent_id still gets a real lower bound instead of silently falling back to -1.
      p = -1;
      for (const idx of handoffIndicesByAgentId.get(agentId) ?? []) {
        if (idx < h && idx > p) p = idx;
      }
    } else {
      p = lastEndByOrigin.get(inst.origin) ?? -1;
    }

    // The latest dispatch with this agent_id whose index is < h — not the last one in the file.
    let dispatch: SessionLogEntry | undefined;
    if (agentId) {
      const runs = dispatchesByAgentId.get(agentId) ?? [];
      for (let k = runs.length - 1; k >= 0; k--) {
        if (runs[k].index > p && runs[k].index < h) {
          dispatch = runs[k].entry;
          break;
        }
      }
    }
    if (!dispatch) {
      // Name-based fallback, bounded by the same (p, h) window: the latest dispatch for this
      // origin with an input, in range.
      for (let i = entries.length - 1; i >= 0; i--) {
        const e = entries[i];
        if (e.kind === "dispatch" && e.agent === inst.origin && e.input && i > p && i < h) {
          dispatch = e;
          break;
        }
      }
    }

    if (dispatch) {
      inst.input = dispatch.input ?? null;
      inst.offeredSkills = dispatch.offered_skills ?? null;
    }

    // Deliveries logged at this instance's own SubagentStart — same key as input/offeredSkills
    // above, windowed to (p, h) so a delivery between two runs lands on the later one only.
    const deliveryKey = agentId ?? dispatch?.agent_id;
    inst.delivered = deliveryKey
      ? (deliveriesByAgentId.get(deliveryKey) ?? []).filter((d) => d.index > p && d.index < h).map((d) => d.delivery)
      : [];

    // An old log has no `loaded_skills`: fall back to the JSON report's `skillsTriage`.
    if (inst.loadedSkills === null) inst.loadedSkills = parseSkillsTriage(inst.output);

    lastEndByOrigin.set(inst.origin, h);
  }

  return instances;
}

/**
 * How many payloads this instance actually RECEIVED — `delivered` minus `via:"ack"` entries (`112`),
 * which record a scribe retiring a gap report it was already handed, not a second delivery. The
 * badges count this; the detail panel still lists the acknowledgements, labelled.
 */
export function receivedCount(inst: Instance): number {
  return inst.delivered.filter((d) => d.via !== "ack").length;
}

/** A handoff entry's `loaded_skills`, checked: anything but `"unknown"` or a string list reads as absent. */
function loadedSkillsField(value: unknown): LoadedSkills {
  if (value === "unknown") return "unknown";
  if (Array.isArray(value)) return value.filter((x): x is string => typeof x === "string");
  return null;
}

/**
 * Skills the SubagentStart hook offered the agent that the run did not load, in offered order.
 * Empty unless both the offered list (dispatch entry) and a known loaded list are present: with
 * `"unknown"` or no record, nothing can be called missing. A loaded skill that was never offered is
 * not an omission and is not listed here.
 */
export function notLoadedSkills(inst: Instance): string[] {
  if (!inst.offeredSkills || !Array.isArray(inst.loadedSkills)) return [];
  const loaded = new Set(inst.loadedSkills);
  const offered = [...new Set([...inst.offeredSkills.loaded, ...inst.offeredSkills.referenced])];
  return offered.filter((id) => !loaded.has(id));
}

/**
 * The loaded skills of an old log: the `loaded` list of the `skillsTriage` field in an agent's final
 * JSON report, a fenced ```json block (the last one wins, since the report concludes the message).
 * Its `skipped` reasons are no longer read. Tolerant: any parse or shape failure, or a triage naming no
 * skill at all, yields null so the UI omits the section.
 */
export function parseSkillsTriage(output: string | null): string[] | null {
  if (!output) return null;

  const blocks: string[] = [];
  const fence = /```(?:json)?\s*([\s\S]*?)```/gi;
  let m: RegExpExecArray | null;
  while ((m = fence.exec(output)) !== null) blocks.push(m[1]);

  // Walk candidates last-first — the report block is normally the final fence.
  for (let i = blocks.length - 1; i >= 0; i--) {
    const triage = extractTriage(blocks[i]);
    if (triage) return triage;
  }
  return null;
}

function extractTriage(raw: string): string[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const t = (parsed as Record<string, unknown>).skillsTriage;
  if (!t || typeof t !== "object") return null;
  const obj = t as Record<string, unknown>;

  const loaded = Array.isArray(obj.loaded) ? obj.loaded.filter((x): x is string => typeof x === "string") : [];
  // A triage that loaded nothing but skipped some still says the run loaded nothing.
  const skipped = Array.isArray(obj.skipped) ? obj.skipped.length : 0;
  if (loaded.length === 0 && skipped === 0) return null;
  return loaded;
}

/**
 * Produce a human-readable one-liner for a log entry.
 * Returns null for entries that are covered by a richer dispatch/handoff line
 * (the bare PreToolUse "Agent" tool-call lines), which the view should filter out.
 */
/** Strip the cwd prefix from an absolute path so files under the project show relative. */
function relPath(p: string, cwd: string): string {
  if (!cwd) return p;
  if (p === cwd) return ".";
  const prefix = cwd.endsWith("/") ? cwd : cwd + "/";
  return p.startsWith(prefix) ? p.slice(prefix.length) : p;
}

export function humanizeLog(entry: SessionLogEntry, cwd = ""): string | null {
  const settled = interimSettledRow(entry);
  if (settled) {
    const outcome =
      settled.settledAs === "missing"
        ? "missing hand-off"
        : `late hand-back — ${settled.label ?? "none"}${settled.issue ? ` [${settled.issue.kind}]` : ""}`;
    return `interim stop settled — \`${settled.agent}\` ${outcome}`;
  }
  if (entry.kind === "dispatch") {
    return `calling \`${entry.agent}\` agent`;
  }
  if (entry.kind === "handoff") {
    const label = entry.label ?? "none";
    const status = entry.status ?? "unknown";
    return `handed off — ${label} (${status})`;
  }
  if (entry.kind === "transition") {
    const msg = (entry.output ?? "").trim();
    if (!msg) return "transition";
    return `transition — ${msg.length > 80 ? `${msg.slice(0, 80)}…` : msg}`;
  }

  const log = entry.log ?? "";

  // Suppress the bare "Agent" / "Task(...)" PreToolUse entries; the richer
  // dispatch entry from maestro-subagent-log.js covers the same event.
  if (log === "Agent" || log === "Task" || /^Task\(/.test(log)) {
    return null;
  }

  // Parse "ToolName(arg)" format.
  const m = log.match(/^(\w+)\((.*)?\)$/s);
  if (m) {
    const [, tool, arg] = m;
    const a = (arg ?? "").trim();
    switch (tool) {
      case "Read":
        return `read file \`${relPath(a, cwd)}\``;
      case "Write":
        return `wrote file \`${relPath(a, cwd)}\``;
      case "Edit":
      case "NotebookEdit":
        return `edited file \`${relPath(a, cwd)}\``;
      case "Glob":
        return `searched files \`${relPath(a, cwd)}\``;
      case "Grep":
        return `searched for \`${a}\``;
      case "Bash":
        return `ran \`${a}\``;
      case "Skill":
        return `used skill \`${a}\``;
      case "TaskCreate":
        return `created task \`${a}\``;
      default:
        return log;
    }
  }

  return log || null;
}

/**
 * What an `interim_settled` row shows (`169`/`174`): the record `handoff-issues` appends when it
 * settles an agent run's earlier interim stop. Every field is read off that one entry — nothing is
 * correlated from other entries.
 */
export interface InterimSettledRow {
  agent: string;
  /** The settled run's agent_id. */
  agentId: string;
  /** When the agent stopped. */
  stopTs: string;
  /** When the stop was settled (the entry's own `ts`). */
  settledTs: string;
  settledAs: "missing" | "late_handback";
  /** The late hand-back's HANDOFF label; null when `missing` or when the hand-back carried none. */
  label: string | null;
  /** The judged problem with a late hand-back, when it had one. */
  issue: SessionLogHandoffIssue | null;
}

/**
 * The row model for an `interim_settled` entry, or null for any other entry — and for one whose
 * `settled_as` is not a value this view knows, which then renders as a plain line from its `log`.
 */
export function interimSettledRow(entry: SessionLogEntry): InterimSettledRow | null {
  if (entry.kind !== "interim_settled") return null;
  if (entry.settled_as !== "missing" && entry.settled_as !== "late_handback") return null;
  const issue = entry.handoff_issue;
  return {
    agent: entry.agent ?? "",
    agentId: entry.agent_id ?? "",
    stopTs: entry.stop_ts ?? "",
    settledTs: entry.ts,
    settledAs: entry.settled_as,
    label: entry.label ?? null,
    issue: issue && typeof issue === "object" && typeof issue.message === "string" ? issue : null,
  };
}

/**
 * The displayable rows of a run of entries, in order: an `interim_settled` entry becomes its
 * structured row, every other entry its `humanizeLog` line (entries it suppresses are dropped). With
 * no `interim_settled` entry this is exactly the list of `humanizeLog` lines.
 */
export function logRows(entries: SessionLogEntry[], cwd = ""): (string | InterimSettledRow)[] {
  const rows: (string | InterimSettledRow)[] = [];
  for (const e of entries) {
    const settled = interimSettledRow(e);
    if (settled) {
      rows.push(settled);
      continue;
    }
    const line = humanizeLog(e, cwd);
    if (line !== null) rows.push(line);
  }
  return rows;
}

/** An agent's most recent known context-window usage — an estimate (see core/session-usage.ts). */
export interface ContextUsage {
  /** Percentage of the model's window, as stamped by the hooks. */
  pct: number;
  model: string;
  /** The model's context window in tokens. */
  windowTokens: number;
}

/**
 * The latest context usage among `entries`, or `null` when none carries one. Entries without a
 * finite `ctx_pct` (step-gate entries, older logs) are skipped — never read as 0%. Pass `origin`
 * (bare or namespaced agent name) to restrict to that agent's entries.
 */
export function latestContextUsage(entries: SessionLogEntry[], origin?: string): ContextUsage | null {
  const want = origin == null ? null : stripNamespace(origin);
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (typeof e.ctx_pct !== "number" || !Number.isFinite(e.ctx_pct) || !e.ctx_model) continue;
    if (want != null && stripNamespace(e.origin) !== want) continue;
    return { pct: e.ctx_pct, model: e.ctx_model, windowTokens: contextWindowFor(e.ctx_model) };
  }
  return null;
}

/** "200k" / "1M" style label for a token count. */
export function formatTokenWindow(tokens: number): string {
  return tokens >= 1_000_000 ? `${tokens / 1_000_000}M` : `${Math.round(tokens / 1000)}k`;
}
