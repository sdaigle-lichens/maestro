// `457`: the one reading of a hand-back that reached the transcript only after the stop hook returned.
// The log holds it in two lines: the `interim` stop (no label) and, once `handoff-issues` or `next`
// settled it, an `interim_settled` / `late_handback` line. Every reader of a logged hand-back folds the
// second into the first here, so it sees the entry the same report would have left on time, at the
// stop's own place in the log: settling late never makes an older hand-back the newest one.

import fs from "node:fs";
import { reportVerdict } from "./handoff-check.js";
import { landedHandback, lastHandoffLabel } from "./handoff-label.js";
import { refusedHandbackIds } from "./handback-gate.js";
import { INTERIM_SETTLED_KIND } from "./interim-stop.js";
import { handoffStatus } from "./text.js";
import type { MaestroSession } from "./types.js";

type Line = Record<string, unknown>;

const asLine = (line: unknown): Line | null => (line && typeof line === "object" ? (line as Line) : null);

/** The interim stop `stop` as the `handoff` entry its late hand-back would have been on time. */
function foldedStop(stop: Line, label: string | null, verdict: unknown, issue: unknown): Line {
  const folded: Line = {
    ...stop,
    late_handback: true,
    status: handoffStatus(label, issue),
    label,
    verdict: verdict === "SUCCESS" || verdict === "FAIL" ? verdict : null,
    ...(issue && typeof issue === "object" ? { handoff_issue: issue } : {}),
  };
  delete folded.interim;
  delete folded.settles_in_log;
  // The logged output is the interim message, not the report: `verdict` is stated instead.
  delete folded.output;
  return folded;
}

/**
 * `lines` with every late hand-back folded into its interim stop. An interim stop settled as `missing`,
 * or not settled, stays as logged. With the session `state`, a pending stop whose transcript holds the
 * hand-back by now is folded too, though nothing settled it yet: read-only, with no `handoff_issue`
 * (`handoff-issues` and `next` still judge and record it, once). Folding twice changes nothing.
 */
export function withLateHandbacks(
  lines: unknown[],
  state?: Pick<MaestroSession, "pending_interim" | "handback_refusals"> | null
): unknown[] {
  const out = [...(lines ?? [])];
  const lastStop = new Map<string, number>();
  const fold = (agentId: string, label: string | null, verdict: unknown, issue?: unknown): void => {
    const at = lastStop.get(agentId);
    const stop = at === undefined ? null : asLine(out[at]);
    if (at !== undefined && stop?.interim === true) out[at] = foldedStop(stop, label, verdict, issue);
  };
  for (let i = 0; i < out.length; i++) {
    const e = asLine(out[i]);
    if (!e || typeof e.agent_id !== "string") continue;
    if (e.kind === "handoff") lastStop.set(e.agent_id, i);
    else if (e.kind === INTERIM_SETTLED_KIND && e.settled_as === "late_handback") {
      const label = typeof e.label === "string" && e.label ? e.label : null;
      // A line logged before it kept the verdict still has its issue's.
      fold(e.agent_id, label, e.verdict ?? asLine(e.handoff_issue)?.verdict, e.handoff_issue);
    }
  }
  for (const stop of Object.values(state?.pending_interim ?? {})) {
    if (!stop?.transcript_path) continue;
    try {
      const landed = landedHandback(
        fs.readFileSync(stop.transcript_path, "utf8"),
        typeof stop.run_since === "number" ? stop.run_since : null,
        refusedHandbackIds(state?.handback_refusals, stop.agent_id)
      );
      if (landed) fold(stop.agent_id, lastHandoffLabel(landed.message), reportVerdict(landed.message));
    } catch {
      // An unreadable transcript says nothing: the stop stays pending.
    }
  }
  return out;
}
