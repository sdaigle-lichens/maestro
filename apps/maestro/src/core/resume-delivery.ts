// Delivering a channel payload to a RESUMED loop-back target (`088`).
//
// A cold `Task` gets its lane through SubagentStart's `additionalContext` (`036`). A resume does
// not: Claude Code fires SubagentStart for a `SendMessage` resume and runs the hook, but never
// attaches that run's `additionalContext` to the agent (task 085's transcript has the hook's stdout
// with the reviewer's payload inlined, and no `hook_additional_context` entry after it). Before
// `088` the hook still retired the file it had "delivered", so the resumed agent found its lane
// empty and worked from the orchestrator's summary alone.
//
// So a resume's payload travels in the orchestrator's own `SendMessage`, as a file path, never as
// content (the orchestrator still never reads a payload):
//
//   1. `maestro-resume-target.cjs` prints `deliver: <file>` for every current-run file in the
//      target's lane and records them under `session.json`'s `resume_deliveries[<agent_id>]`.
//   2. SubagentStart on a resume leaves the lane alone (no inline, no retire).
//   3. The resumed agent's own SubagentStop retires exactly the recorded files, logs each as a
//      `channel_delivery` (`via: "resume"`), and drops the record. Retired only once the run that
//      was handed the path has ended.
//
// The same CLI also checks the loop-back's EXPECTED payload (`expectedLoopbackPayloads`): the
// route the latest workflow handoff took toward this target resolves a protocol, and no current-run
// file from that sender is in the lane. That is recorded as a `missing_payload` handoff issue and
// printed as `missing: <file>`, whether the target is then resumed or dispatched cold.
//
// `159`: a payload delivered to a run that was then cut off by a restart (the session resumed under
// the same id, its `.consumed/` kept by a resumable SessionEnd) is put back into the lane first
// (`restoreInterruptedDeliveries`), by this CLI and by a cold SubagentStart alike, so the re-run
// receives it and it is never reported missing.
//
// `fs`/`path` only: rides in the maestro-session bundle, which must stay free of `node:sqlite`.

import fs from "node:fs";
import { roleResolver, roleRoots } from "./fork-template.js";
import {
  channelAbsPath,
  channelPathFor,
  channelRelPath,
  channelRootRef,
  isGapReport,
  matchesRoundFile,
  newestRounds,
  readConsumed,
  readLane,
  retire,
  roundNameMatches,
  unretire,
  writeStamp,
  type ChannelEntry,
} from "./handoff-channels.js";
import { payloadRoutes, type PayloadRoute } from "./handoff-payload.js";
import type { GlobalHandoffInput } from "./handoff-resolution.js";
import { reportVerdict } from "./handoff-check.js";
import { resolvedEdgeLabel, type RouteRef } from "./handoff-route.js";
import { handoffRoutes, routesFrom, testHintRoutes } from "./handoff-routes.js";
import { withLateHandbacks } from "./late-handback.js";
import { meetingLeftovers, ownerRunLeftovers } from "./meeting-mode.js";
import { channelRound, planOf } from "./plan.js";
import { SESSION_END_LOG_KIND } from "./session-paths.js";
import { bareAgentName, resolveSearchList } from "./success-path.js";
import type { HandoffIssueRecord, MaestroConfigV3, MaestroSession, ResumeDelivery } from "./types.js";

/**
 * The files in `receiver`'s lane IN `scope` (`144`, the resuming session's own) stamped with this
 * session's `runId` — what a resumed `receiver` must be handed. None without a `runId`: an
 * unattributable file is never presented as this run's. Another scope's lane is never read.
 */
export function pendingResumeDeliveries(
  projectDir: string,
  scope: string,
  receiver: string,
  runId: string | null | undefined
): ResumeDelivery[] {
  if (!runId) return [];
  const bare = bareAgentName(receiver);
  return readLane(projectDir, scope, bare)
    .filter((e) => e.runId === runId)
    .map((e) => ({ file: channelRelPath(scope, bare, e.fileName), sender: e.sender, run_id: runId }));
}

/** The newest entry's time in ms among `lines` that `match`, or null (no match, or no parseable `ts`). */
function latestAt(lines: unknown[], match: (e: Record<string, unknown>) => boolean): number | null {
  let latest: number | null = null;
  for (const line of lines ?? []) {
    if (!line || typeof line !== "object") continue;
    const e = line as Record<string, unknown>;
    if (typeof e.ts !== "string" || !match(e)) continue;
    const at = Date.parse(e.ts);
    if (Number.isFinite(at) && (latest === null || at > latest)) latest = at;
  }
  return latest;
}

/** When this session last ended resumably (`159`, the `session_end` log line), in ms, or null. */
export function lastResumableEndAt(lines: unknown[]): number | null {
  return latestAt(lines, (e) => e.kind === SESSION_END_LOG_KIND);
}

/**
 * When `receiver` (bare type) last finished a run this session: the newest `kind:"handoff"` entry
 * for it that carries a `HANDOFF:` label (meeting turns skipped), in ms; a late hand-back counts at
 * its stop (`457`, {@link withLateHandbacks}). A run cut off by a restart
 * ends with no `HANDOFF:` line, so a stop the hook logged for it does not count as finished. Null
 * when it never finished one or no timestamp parses.
 */
export function lastFinishedRunAt(lines: unknown[], receiver: string): number | null {
  const bare = bareAgentName(receiver);
  return latestAt(
    withLateHandbacks(lines),
    (e) =>
      e.kind === "handoff" &&
      e.meeting !== true &&
      typeof e.label === "string" &&
      e.label !== "" &&
      typeof e.origin === "string" &&
      bareAgentName(e.origin) === bare
  );
}

/**
 * `159`: put back into `receiver`'s lane IN `scope` (the session's own, `144`) every payload this
 * run delivered to a run of `receiver` that a restart cut off — the session ended resumably and came
 * back under the same id, keeping `.consumed/`. Such a payload is otherwise lost to the re-run: the
 * cold inline and a resume's `deliver:` both read the live lane only, and the resume path reports it
 * `missing:`, sending the sender to rewrite it (task 075).
 *
 * Nothing is put back unless the session has ended resumably ({@link lastResumableEndAt}), so
 * deliver-once is untouched in an uninterrupted session. A consumed file is then put back only when:
 * it carries this session's `runId`; it is not a scribe gap report (`112`: an acknowledged one stays
 * acknowledged); no file of its name is in the lane already; it was written before that end; no run
 * of `receiver` finished after it was written ({@link lastFinishedRunAt}, so a payload an earlier
 * round acted on never comes back as this round's); and no delivery from its sender to `receiver`
 * is logged since that end (it was already handed to the re-run). Returns the entries put back.
 */
export function restoreInterruptedDeliveries(
  projectDir: string,
  scope: string,
  receiver: string,
  runId: string | null | undefined,
  lines: unknown[],
  now: number = Date.now()
): ChannelEntry[] {
  if (!runId) return [];
  const endAt = lastResumableEndAt(lines);
  if (endAt === null) return [];
  const bare = bareAgentName(receiver);
  const finishedAt = lastFinishedRunAt(lines, bare);
  const restored: ChannelEntry[] = [];
  for (const e of readConsumed(projectDir, scope, bare, now)) {
    if (e.runId !== runId || isGapReport(e)) continue;
    const writtenAt = now - e.ageMs;
    if (writtenAt > endAt) continue;
    if (finishedAt !== null && writtenAt <= finishedAt) continue;
    const redelivered = latestAt(
      lines,
      (l) => l.kind === "channel_delivery" && l.sender === e.sender && l.receiver === bare
    );
    if (redelivered !== null && redelivered > endAt) continue;
    try {
      if (unretire(projectDir, scope, bare, e)) restored.push(e);
    } catch {
      // Left consumed: still aged out like any other, never worth failing a hook over.
    }
  }
  return restored;
}

/**
 * Which record a by-path delivery lives in: `resume_deliveries` (`088`, a resumed agent, recorded by
 * `maestro-resume-target.cjs`) or `path_deliveries` (`300`, a cold start whose same-run hand-off did
 * not fit its starting context, recorded by SubagentStart). Both are retired by the agent's own
 * SubagentStop, logged `via: "resume"` and `via: "path"` respectively.
 */
export type DeliveryRecord = "resume_deliveries" | "path_deliveries";

/** `session` with `deliveries` recorded for `agentId` (replacing any earlier record for it). */
export function recordResumeDeliveries(
  session: MaestroSession,
  agentId: string,
  deliveries: ResumeDelivery[],
  field: DeliveryRecord = "resume_deliveries"
): MaestroSession {
  const all = { ...(session[field] ?? {}) };
  if (deliveries.length > 0) all[agentId] = deliveries;
  else delete all[agentId];
  const next: MaestroSession = { ...session, [field]: all };
  if (Object.keys(all).length === 0) delete next[field];
  return next;
}

/**
 * `300`: `session` with `deliveries` recorded under `path_deliveries[agentId]`, and every OTHER
 * agent's `path_deliveries` entry for one of the same files dropped. Such an entry belongs to an
 * earlier run cut off before its SubagentStop (a restart): this run now owns the file, and a late
 * stop of the cut-off run must not retire it from under this one.
 */
export function recordPathDeliveries(
  session: MaestroSession,
  agentId: string,
  deliveries: ResumeDelivery[]
): MaestroSession {
  const others = dropPathDeliveries(
    session,
    deliveries.map((d) => d.file)
  );
  return recordResumeDeliveries(others, agentId, deliveries, "path_deliveries");
}

/**
 * `300`: `session` without any `path_deliveries` entry naming one of `files` (project-relative). A
 * cold start that inlines or re-records a file calls this, so a cut-off run's record of it is gone.
 */
export function dropPathDeliveries(session: MaestroSession, files: readonly string[]): MaestroSession {
  if (!session.path_deliveries || files.length === 0) return session;
  const drop = new Set(files);
  const all: Record<string, ResumeDelivery[]> = {};
  for (const [id, list] of Object.entries(session.path_deliveries)) {
    const kept = (list ?? []).filter((d) => !drop.has(d.file));
    if (kept.length > 0) all[id] = kept;
  }
  const next: MaestroSession = { ...session, path_deliveries: all };
  if (Object.keys(all).length === 0) delete next.path_deliveries;
  return next;
}

/**
 * Retire the files recorded for `agentId` that are still in `receiver`'s lane in `scope` with the
 * recorded stamp (a file the sender rewrote since carries the same run's stamp and is the fresher
 * payload, so it is retired too; a file now gone is skipped). A recorded file is matched by its
 * full scoped path, so a record made in another scope never retires anything here. Returns the
 * session without the record and the entries retired, for the caller to log.
 */
export function retireResumeDeliveries(
  projectDir: string,
  scope: string,
  session: MaestroSession,
  agentId: string,
  receiver: string,
  field: DeliveryRecord = "resume_deliveries"
): { session: MaestroSession; retired: ChannelEntry[] } {
  const recorded = session[field]?.[agentId];
  if (!agentId || !recorded || recorded.length === 0) return { session, retired: [] };
  const bare = bareAgentName(receiver);
  const want = new Map(recorded.map((d) => [d.file, d.run_id]));
  const retired: ChannelEntry[] = [];
  for (const e of readLane(projectDir, scope, bare)) {
    const runId = want.get(channelRelPath(scope, bare, e.fileName));
    if (runId === undefined || e.runId !== runId) continue;
    // `112`: a scribe-lane gap report is retired only by the scribe's own `SKILL_GAPS_HANDLED:`
    // line (`acknowledgeGaps`), never by having been handed over.
    if (isGapReport(e)) continue;
    try {
      retire(projectDir, scope, bare, e);
      retired.push(e);
    } catch {
      // Left in the lane: a later cold start still delivers it.
    }
  }
  return { session: recordResumeDeliveries(session, agentId, [], field), retired };
}

/**
 * `361` (F9): the round `agentId`'s current stretch was given (`payload_rounds`), or null when none was
 * recorded (the checkers then keep the older rule: any round).
 */
export function givenRound(
  session: Partial<MaestroSession> | null | undefined,
  agentId: string | null | undefined
): number | null {
  const n = agentId && session && session.payload_rounds ? session.payload_rounds[agentId] : undefined;
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 1 ? n : null;
}

/** `361` (F9): `session` with `round` recorded as the round `agentId`'s stretch was given. */
export function recordGivenRound(session: MaestroSession, agentId: string, round: number): MaestroSession {
  if (!agentId || !(round >= 1)) return session;
  if (session.payload_rounds?.[agentId] === round) return session;
  return { ...session, payload_rounds: { ...(session.payload_rounds ?? {}), [agentId]: round } };
}

/** The bare file name of a channel path. */
function fileNameOf(file: string): string {
  return file.slice(file.lastIndexOf("/") + 1);
}

/** What a resumed agent is handed in the orchestrator's `SendMessage` (`361`, F1 and F4). */
export interface ResumeHandover {
  /** The newest round of each sender's current-run files, as shown (`deliver:`). */
  deliver: string[];
  /** Each older round of a sender, as shown, with the round that superseded it (by path only). */
  superseded: { file: string; by: number }[];
  /** The files this agent writes its payloads and test hints to in the round it is given (`write:`). */
  write: string[];
  /** The round given (recorded in `payload_rounds`). */
  round: number;
  /** `state` with the deliveries, the superseded files and the given round recorded. */
  state: MaestroSession;
}

export interface ResumeHandoverInput {
  projectDir: string;
  scope: string;
  cfg: MaestroConfigV3 | null;
  state: MaestroSession;
  /** The resumed agent's type (bare or not) and id. */
  agentType: string;
  agentId: string;
  runId: string | null | undefined;
  /** Global-tier handoff reader; absent, no `write:` files are resolved and no round is recorded. */
  readGlobal?: ((handoffId: string) => GlobalHandoffInput | null) | null;
  roleOf?: (agent: string) => string;
}

/**
 * `361`: the one hand-over of a resume, shared by next-action's `NEXT: SendMessage` line and
 * `maestro-resume-target.cjs`. The target's current-run lane files are split per sender (F4): the
 * newest round goes in `deliver:` (recorded in `resume_deliveries`), each older round by path only,
 * recorded in `path_deliveries` so the agent's own stop retires it as a path delivery. The target's own
 * payload and test-hint files at the current round (`channelRound`) are its `write:` files (F1), and
 * that round is recorded as the one this stretch was given (F9).
 */
export function resumeHandover(i: ResumeHandoverInput): ResumeHandover {
  const type = bareAgentName(i.agentType);
  const root = channelRootRef(i.projectDir, (i.state as { worktree?: { main_root?: string | null } | null }).worktree);
  const ds = pendingResumeDeliveries(i.projectDir, i.scope, type, i.runId);
  const { newest, superseded } = newestRounds(ds, (d) => fileNameOf(d.file), type);
  let state = recordResumeDeliveries(i.state, i.agentId, newest);
  if (superseded.length > 0)
    state = recordPathDeliveries(
      state,
      i.agentId,
      superseded.map((s) => s.item)
    );
  const round = channelRound(state);
  const write: string[] = [];
  // No plan: no round to name (every file stays `.1.md`, as the agent's first run was told), so the
  // resume line is unchanged from before `361`.
  if (i.readGlobal && i.cfg && i.cfg.version === 3 && planOf(state)) {
    try {
      const instances = i.cfg.workflow_instances || [];
      const { searchList } = resolveSearchList(i.cfg, state);
      const roleOf =
        i.roleOf ??
        roleResolver(roleRoots(i.projectDir, (state as { worktree?: { main_root?: unknown } | null }).worktree));
      const routes = [
        ...routesFrom(handoffRoutes(searchList, instances), type),
        ...routesFrom(testHintRoutes(searchList, instances, roleOf), type),
      ];
      for (const r of payloadRoutes(i.projectDir, i.scope, routes, i.readGlobal, root, roleOf, round)) {
        const shown = r.presentedFile ?? r.channelFile;
        if (!write.includes(shown)) write.push(shown);
      }
      state = recordGivenRound(state, i.agentId, round);
    } catch {
      // Best-effort: no `write:` part, no record; the checkers keep the older rule for this stretch.
    }
  }
  return {
    deliver: newest.map((d) => channelPathFor(d.file, root)),
    superseded: superseded.map((s) => ({ file: channelPathFor(s.item.file, root), by: s.by })),
    write,
    round,
    state,
  };
}

/** The handoff a loop-back answers: the most recent workflow `kind:"handoff"` entry with a label. */
export interface LatestHandoff {
  agentType: string;
  agentId: string;
  label: string;
  /** `457`: the verdict of the logged report, so its label resolves as it did at the hand-back. */
  verdict?: "SUCCESS" | "FAIL" | null;
  /** `457`: it landed after its stop, and that agent was not dispatched again since. */
  late?: true;
}

/**
 * The latest workflow handoff in this session's log (meeting turns and owner runs skipped), or null. A
 * late hand-back counts at its stop (`457`, {@link withLateHandbacks}).
 */
export function latestWorkflowHandoff(lines: unknown[]): LatestHandoff | null {
  let latest: LatestHandoff | null = null;
  for (const line of withLateHandbacks(lines)) {
    if (!line || typeof line !== "object") continue;
    const e = line as Record<string, unknown>;
    if (e.kind === "dispatch" && latest?.late && e.agent_id === latest.agentId) delete latest.late;
    if (e.kind !== "handoff" || e.meeting === true || e.owner_run === true) continue;
    if (typeof e.origin !== "string" || !e.origin || typeof e.label !== "string" || !e.label) continue;
    latest = {
      agentType: e.origin,
      agentId: typeof e.agent_id === "string" ? e.agent_id : "",
      label: e.label,
      verdict: e.late_handback === true ? (e.verdict as LatestHandoff["verdict"]) : reportVerdict(e.output),
      ...(e.late_handback === true ? { late: true as const } : {}),
    };
  }
  return latest;
}

/**
 * `457`: stamp the channel files of a late hand-back's run. Its stop was interim and stamped none (`160`),
 * so the payload it wrote would read as missing where the same report on time delivers it. Nothing is
 * stamped for an on-time hand-back, an agent dispatched again since, or a payload already reported missing.
 */
export function stampLateHandback(
  projectDir: string,
  scope: string,
  runId: string | null | undefined,
  latest: LatestHandoff | null,
  state: MaestroSession
): void {
  if (!runId || !latest?.late) return;
  const reported = (state.handoff_issues ?? []).some(
    (i) => i.kind === "missing_payload" && i.agent_id === latest.agentId
  );
  if (reported) return;
  writeStamp(projectDir, scope, bareAgentName(latest.agentType), runId, {
    skip: [...meetingLeftovers(state), ...ownerRunLeftovers(state)],
  });
}

/**
 * The payload routes the latest handoff took toward `target`: same label (case-insensitive), the
 * target's bare type as receiver. `senderRoutes` are that sender's payload routes, resolved by the
 * caller with the same three tiers the injector uses (`payloadRoutes`).
 */
export function expectedLoopbackPayloads(
  latest: LatestHandoff | null,
  senderRoutes: PayloadRoute[],
  target: string,
  allRoutes?: RouteRef[]
): PayloadRoute[] {
  if (!latest) return [];
  // `198`: a label that fits exactly one edge is judged as that edge's label; `allRoutes` are the
  // sender's routes in the active workflow (not only the payload ones). `457`: with the report's verdict,
  // as the stop judgement and the plan read it.
  const want = (
    (allRoutes && resolvedEdgeLabel(latest.label, allRoutes, latest.verdict)) ||
    latest.label
  ).toLowerCase();
  const receiver = bareAgentName(target);
  return senderRoutes.filter((r) => r.label.toLowerCase() === want && r.receiver === receiver);
}

/**
 * The expected routes whose payload is NOT in the target's lane as a current-run file, as a
 * `missing_payload` issue to append to `session.json`'s `handoff_issues` — or null when every one
 * is there. `361` (F2, F9): a delivery stands for an expected file when it is the same sender's
 * `<sender>.<n>.md` in the same lane with `n` at least `minRound` (the sender's given round; null: any).
 */
export function missingLoopbackPayload(
  latest: LatestHandoff,
  expected: PayloadRoute[],
  deliveries: ResumeDelivery[],
  now: Date = new Date(),
  minRound?: number | null
): HandoffIssueRecord | null {
  const missing = expected.filter((r) => !deliveries.some((d) => matchesRoundFile(r.channelFile, d.file, minRound)));
  if (missing.length === 0) return null;
  const files = missing.map((r) => r.channelFile);
  const receivers = [...new Set(missing.map((r) => r.receiver))];
  return {
    ts: now.toISOString(),
    agent: latest.agentType,
    agent_id: latest.agentId,
    kind: "missing_payload",
    verdict: null,
    label: latest.label,
    files,
    message:
      `The loop-back to ${receivers.join(", ")} expects ${files.join(", ")} from this run, and it is not in the channel. ` +
      `Do not dispatch or resume ${receivers.join(", ")} without it: resume this agent (SendMessage to its agent_id) and ask it to write that file, then route.`,
  };
}

/** Slack on the warning's timestamp, as the stop hook's own payload check allows (`MTIME_SLACK_MS`). */
const RESOLVED_SLACK_MS = 1000;

/** The mtime in ms of a channel file named by its relative form (`294`: read in the main checkout), or null. */
export function channelFileMtime(projectDir: string, file: string): number | null {
  try {
    return fs.statSync(channelAbsPath(projectDir, file)).mtimeMs;
  } catch {
    return null;
  }
}

/**
 * `issues` without each pending `missing_payload` whose files are all now in the lane as current-run
 * files (`present`). The sender wrote them after the warning, so reporting it would send the
 * orchestrator to fix a payload that is already there. Other issues are kept as they are.
 *
 * `156`: `present` is keyed on the session run id, which an earlier run of the SAME agent shares, so
 * a payload written before the warning proves nothing about it (a resumed run that skipped its
 * payload looked fulfilled by its first run's `test.1.md`). With `writtenAt`, a file resolves an
 * issue only when it was written at or after the issue's own timestamp (less the hook's 1 s slack);
 * a file whose time is unknown, or an issue without a parseable timestamp, never resolves it.
 *
 * `361` (F8): a recorded file is matched by lane, sender and any `<sender>.<n>.md`, never by the exact
 * name stored in the issue (the loop-back count moves between the warning and the write). `minRoundOf`
 * gives the sender's recorded round (`givenRound` of the issue's `agent_id`, F9): a file below it
 * never resolves the issue.
 */
export function dropResolvedMissingPayloads(
  issues: HandoffIssueRecord[] | undefined,
  present: ResumeDelivery[],
  writtenAt?: (file: string) => number | null,
  minRoundOf?: (agentId: string) => number | null
): HandoffIssueRecord[] {
  const list = Array.isArray(issues) ? issues : [];
  const fresh = (file: string, ts: string): boolean => {
    if (!writtenAt) return true;
    const warned = Date.parse(ts);
    const at = writtenAt(file);
    return Number.isFinite(warned) && at !== null && at >= warned - RESOLVED_SLACK_MS;
  };
  return list.filter(
    (i) =>
      i.kind !== "missing_payload" ||
      !i.files ||
      i.files.length === 0 ||
      !i.files.every((f) => {
        const min = minRoundOf && i.agent_id ? minRoundOf(i.agent_id) : null;
        return present.some((d) => matchesRoundFile(f, d.file, min) && fresh(d.file, i.ts));
      })
  );
}

/**
 * 223: unstamped files in `receiver`'s lane IN `scope`. A payload the orchestrator wrote itself after the
 * sender's SubagentStop (the 104 fallback, which a Docker worker always needs when the agent's write was
 * denied) carries no run stamp, so `pendingResumeDeliveries` never lists it. Passed beside those as
 * `present` to `dropResolvedMissingPayloads`, whose mtime check still decides whether the file is newer
 * than the warning.
 */
export function fallbackDeliveries(projectDir: string, scope: string, receiver: string): ResumeDelivery[] {
  const bare = bareAgentName(receiver);
  return readLane(projectDir, scope, bare)
    .filter((e) => e.runId === null)
    .map((e) => ({ file: channelRelPath(scope, bare, e.fileName), sender: e.sender, run_id: "" }));
}

/**
 * 223: were ALL of these project-relative channel files written at or after `sinceIso`, whether they are
 * still in the lane or already moved to `.consumed/`? The post-mortem uses it so a payload the fallback
 * delivered is not judged missing. False for an unparseable time, no files, or any file not found.
 * `361` (F8): a file is found as the same sender's `<sender>.<n>.md` in its lane or `.consumed/`, any
 * round, never only the exact name the issue recorded.
 */
export function payloadDeliveredAfter(projectDir: string, files: string[], sinceIso: string | undefined): boolean {
  const since = Date.parse(sinceIso ?? "");
  if (!Number.isFinite(since) || files.length === 0) return false;
  const now = Date.now();
  return files.every((f) => {
    const m = /^\.claude\/channels\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(f);
    if (!m) return false;
    const scope = m[1] as string;
    const receiver = m[2] as string;
    const entries = [...readLane(projectDir, scope, receiver, now), ...readConsumed(projectDir, scope, receiver, now)];
    return entries.some(
      (e) => roundNameMatches(m[3] as string, e.fileName) && now - e.ageMs >= since - RESOLVED_SLACK_MS
    );
  });
}

/** `issues` plus `issue`, unless an equal one (same kind, agent_id, files) is already pending. */
export function appendHandoffIssue(
  issues: HandoffIssueRecord[] | undefined,
  issue: HandoffIssueRecord
): HandoffIssueRecord[] {
  const list = Array.isArray(issues) ? issues : [];
  const key = (i: HandoffIssueRecord) => `${i.kind}|${i.agent_id}|${(i.files ?? []).join(",")}`;
  return list.some((i) => key(i) === key(issue)) ? list : [...list, issue];
}
