// Which of an agent's routes REQUIRE a channel payload, and did it write one this run? (`087`)
//
// A route "expects a payload" exactly when its `(sender, receiver)` pair resolves a handoff
// protocol across the three tiers (project file, global store, seed) — the same resolution the
// SubagentStart injector uses to tell the agent what to write, so the injector and the
// SubagentStop check can never disagree about which routes need one. Both hooks call this module:
//
//   - maestro-inject-agent-context.js — `payloadRequirement()` is the REQUIRED-step block, injected
//     on a first run, a cold re-run AND a resumed run (`040` skips the static blocks on a resume,
//     which used to drop the channel instruction with them — task 086's second @reviewer pass never
//     wrote its scribe-lane `reviewer.1.md`).
//
// The channel file named here is the exact SCOPED path (`144`), `channelRelPath(scope, …)` —
// `.claude/channels/<scope>/<receiver>/<sender>.1.md`. The agent writes what it is told; it never
// works out its scope itself.
//   - maestro-subagent-log.js — `payloadWrittenSince()` + `runStartedAt()` back `checkPayload()`
//     (handoff-check.ts), the third handoff-issue kind.
//
// `fs`/`path` only: rides in the maestro-session bundle, which must stay free of `node:sqlite`. The
// global tier is passed IN by the caller, which owns the try/catch around the sqlite bundle.

import fs from "node:fs";
import path from "node:path";
import {
  channelPathFor,
  channelRelPath,
  isGapReport,
  laneFor,
  readLane,
  roundFileName,
  roundFileOf,
} from "./handoff-channels.js";
import { resolveHandoff, type GlobalHandoffInput } from "./handoff-resolution.js";
import { handoffId, splitHandoffId } from "./handoff-seeds.js";
import type { HandoffRoute } from "./handoff-routes.js";

export interface PayloadRoute {
  /** `"success"` or the condition label — what the agent's `HANDOFF:` line names. */
  label: string;
  /** Bare sender agent type. */
  sender: string;
  /** Bare receiver agent type. */
  receiver: string;
  /** The channel scope (`144`) the file lives in — the writing session's own. */
  scope: string;
  /** Project-relative channel file, `.claude/channels/<scope>/<receiver>/<sender>.1.md`. */
  channelFile: string;
  /**
   * `163`: set only in a worktree session: the absolute main-checkout path the agent is TOLD to
   * write. `channelFile` stays the relative identity that stored state and checks key on.
   */
  presentedFile?: string;
  /** The resolved protocol body (the shape to write). */
  protocol: string;
}

/** `.claude/handoffs/<sender>/<receiver>.md`, trimmed, or null when absent or empty. */
export function readProjectHandoff(projectDir: string, id: string): string | null {
  try {
    const { sender, receiver } = splitHandoffId(id);
    const body = fs.readFileSync(path.join(projectDir, ".claude", "handoffs", sender, `${receiver}.md`), "utf8").trim();
    return body || null;
  } catch {
    return null;
  }
}

/**
 * The handoff ids a `(sender, receiver)` pair is resolved through, in order (`350`): the pair itself,
 * then, when either end is a renamed fork, the pair with that end's template name (sender side
 * first), then both. Each id is tried in all three tiers before the next, so a project file for the
 * fork's OWN pair wins over everything its template's pair offers.
 */
export function handoffCandidates(sender: string, receiver: string, roleOf?: (agent: string) => string): string[] {
  const ids = [handoffId(sender, receiver)];
  if (!roleOf) return ids;
  const sRole = roleOf(sender) || sender;
  const rRole = roleOf(receiver) || receiver;
  for (const [s, r] of [
    [sRole, receiver],
    [sender, rRole],
    [sRole, rRole],
  ]) {
    const id = handoffId(s, r);
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** The first candidate pair (`handoffCandidates`) that resolves a protocol in any tier, or null. */
export function resolvePairProtocol(
  projectDir: string,
  sender: string,
  receiver: string,
  readGlobal: (handoffId: string) => GlobalHandoffInput | null,
  roleOf?: (agent: string) => string
): string | null {
  for (const id of handoffCandidates(sender, receiver, roleOf)) {
    let global: GlobalHandoffInput | null = null;
    try {
      global = readGlobal(id);
    } catch {
      global = null;
    }
    const resolved = resolveHandoff(id, readProjectHandoff(projectDir, id), global);
    if (resolved.content) return resolved.content;
  }
  return null;
}

/**
 * The routes in `routes` (already narrowed to one sender) whose pair resolves a protocol, each
 * with the exact channel file to write in `scope` (the calling session's `channelScopeOf`).
 * `readGlobal` is the caller's global-tier reader (null on a `node` with no `node:sqlite` — the
 * seed tier still answers then). `roleOf` (`350`, a `roleResolver`) lets a renamed fork's pair
 * fall back to its template's (`handoffCandidates`); the channel file keeps the fork's own names.
 * `round` (`361`, `channelRound`): the file is `<sender>.<round>.md`; absent, round 1 (`.1.md`). The
 * scribe lane is `.1.md` in every round (F3).
 */
/**
 * `351`: the whole body of an overlay pair file that means "this sender hands this receiver no
 * payload" (a named step whose payload is `"none"`). `payloadRoutes` drops a route that resolves to
 * it, so no lane is written and the sender is told nothing for that receiver.
 */
export const NO_PAYLOAD_MARKER = "<!-- maestro:no-payload -->";

export function payloadRoutes(
  projectDir: string,
  scope: string,
  routes: HandoffRoute[],
  readGlobal: (handoffId: string) => GlobalHandoffInput | null,
  worktree?: { main_root?: string | null } | null,
  roleOf?: (agent: string) => string,
  round?: number | null
): PayloadRoute[] {
  const out: PayloadRoute[] = [];
  for (const r of routes) {
    if (!r.receiver) continue;
    const protocol = resolvePairProtocol(projectDir, r.sender, r.receiver, readGlobal, roleOf);
    if (!protocol || protocol.trim() === NO_PAYLOAD_MARKER) continue;
    const channelFile = channelRelPath(scope, r.receiver, roundFileName(r.sender, r.receiver, round));
    const presented = channelPathFor(channelFile, worktree);
    out.push({
      label: r.label,
      sender: r.sender,
      receiver: r.receiver,
      scope,
      channelFile,
      ...(presented !== channelFile ? { presentedFile: presented } : {}),
      protocol,
    });
  }
  return out;
}

/** The path an agent is shown for a route: absolute in a worktree session (`163`), else relative. */
function shown(r: PayloadRoute): string {
  return r.presentedFile ?? r.channelFile;
}

/**
 * The required-payload instruction for `routes`, or null when none needs a payload. `withShapes`
 * inlines each route's protocol (a first run, or a cold re-run); a resumed run gets the same
 * requirement and file names without re-sending the shapes already in its history. `tail` replaces
 * the closing line of that file-names-only form (`300`: a first run whose shapes moved to a file).
 */
export function payloadRequirement(
  routes: PayloadRoute[],
  opts: { withShapes: boolean; tail?: string }
): string | null {
  if (routes.length === 0) return null;
  const head =
    "REQUIRED before your HANDOFF line: write the payload for the route you take to its channel file, with the Write " +
    "tool (it creates the folder; no mkdir). The next agent starts from that file and the stop hook checks it was " +
    "written during THIS run; if it is missing you are resumed to write it. Nothing to say: the file holds `{}`. " +
    // `415`: what a payload holds, and the one case the final message carries it (kept beside the rule, on a resume too).
    "Only facts the next agent can't get from the diff or task file. Don't repeat them in your final message, unless this write is denied: then put the full payload before your HANDOFF line.";
  if (opts.withShapes) {
    // `336`: routes with the same shape (`success` and `PARTIAL` to one receiver) share one copy of it.
    const groups: { heads: string[]; protocol: string }[] = [];
    for (const r of routes) {
      const line = `Route \`HANDOFF: ${r.label}\` → \`${r.receiver}\` — write this to \`${shown(r)}\`:`;
      const same = groups.find((g) => g.protocol === r.protocol);
      if (same) same.heads.push(line);
      else groups.push({ heads: [line], protocol: r.protocol });
    }
    const blocks = groups.map((g) => `${g.heads.join("\n")}\n\n${g.protocol}`);
    return `${head}\n\n${blocks.join("\n\n")}`;
  }
  const lines = routes.map((r) => `- \`HANDOFF: ${r.label}\` → write \`${shown(r)}\` (for \`${r.receiver}\`)`);
  return `${head}\n${lines.join("\n")}\n${opts.tail ?? "The shape for each route is the one from your first run."}`;
}

/**
 * The test-hints instruction (`155`) for `routes` (resolved from `testHintRoutes()`), or null when
 * there are none. Separate from `payloadRequirement` because the file is not the payload of the
 * route the agent takes: it is written on `HANDOFF: success` whatever that route's receiver is, for
 * an `@test` that runs later. The SubagentStop check holds it to the same rule (missing_payload).
 */
export function testHintRequirement(
  routes: PayloadRoute[],
  opts: { withShapes: boolean; tail?: string }
): string | null {
  if (routes.length === 0) return null;
  const head =
    "REQUIRED with `HANDOFF: success`, whatever agent that route goes to: `@test` runs later, so also write it " +
    "test hints (Write tool; the stop hook checks this run wrote them). Keep `hintsOnly` verbatim, list every case " +
    "you left open in `notHandled`, and name the project's own test recipe in `howToRun`, never the raw tool. Hint " +
    "only at tests the EXISTING setup can hold, no new framework, runner or kind of test. No tests for this part: " +
    "still write the file, `howToRun` set to `none: no tests for this part yet`.";
  if (opts.withShapes) {
    const blocks = routes.map(
      (r) => `Test hints for \`${r.receiver}\` — write this to \`${shown(r)}\`:\n\n${r.protocol}`
    );
    return `${head}\n\n${blocks.join("\n\n")}`;
  }
  const lines = routes.map(
    (r) => `- with \`HANDOFF: success\` → also write \`${shown(r)}\` (test hints for \`${r.receiver}\`)`
  );
  return `${head}\n${lines.join("\n")}\n${opts.tail ?? "The shape is the one from your first run."}`;
}

/**
 * `457`: the instruction for `routes` (resolved from `brokenTestsRefreshRoutes()`), or null when there
 * are none: a builder whose cold review fix is done writes its test payload again in that run. File
 * names only, the shape is the one its `success` payload already has.
 */
export function brokenTestsRefreshRequirement(routes: PayloadRoute[]): string | null {
  if (routes.length === 0) return null;
  const lines = routes.map(
    (r) => `- with \`HANDOFF: ${r.label}\` → also write \`${shown(r)}\` (for \`${r.receiver}\`)`
  );
  return (
    "REQUIRED when you hand a cold review fix back: the fix can change which tests are broken, so also write your whole test " +
    "payload again, with `brokenTests` and your test run (command, result, tree) as they are now, even when they " +
    "did not change. The stop hook names the file when this run did not write it. Nothing of it goes in the cold " +
    `reviewer's payload.\n${lines.join("\n")}`
  );
}

/**
 * When this run of `agentId` started: the timestamp of the LAST `kind:"dispatch"` log entry for
 * it (a resume logs a fresh dispatch, so a resumed pass is measured from its own start). Null when
 * the log has none.
 */
export function runStartedAt(lines: unknown[], agentId: string): number | null {
  if (!agentId) return null;
  let at: number | null = null;
  for (const line of lines ?? []) {
    if (!line || typeof line !== "object") continue;
    const e = line as Record<string, unknown>;
    if (e.kind !== "dispatch" || e.agent_id !== agentId || typeof e.ts !== "string") continue;
    const t = Date.parse(e.ts);
    if (!Number.isNaN(t)) at = t;
  }
  return at;
}

/**
 * When the WHOLE run of `agentId` started (`160`): the timestamp of its FIRST `kind:"dispatch"` log
 * entry. A resume reuses the agent id and logs a fresh dispatch, so `runStartedAt` measures the latest
 * stretch; the payload check wants the whole run, because an agent may write its payload in an earlier
 * stretch (before an interim stop) and hand back `success` after a later resume. A file from an
 * earlier RUN of the same agent type has a different agent id, so it still predates this start.
 */
export function agentRunStartedAt(lines: unknown[], agentId: string): number | null {
  if (!agentId) return null;
  for (const line of lines ?? []) {
    if (!line || typeof line !== "object") continue;
    const e = line as Record<string, unknown>;
    if (e.kind !== "dispatch" || e.agent_id !== agentId || typeof e.ts !== "string") continue;
    const t = Date.parse(e.ts);
    if (!Number.isNaN(t)) return t;
  }
  return null;
}

/** Filesystem mtime granularity and clock slack between the hook's `ts` and the write. */
const MTIME_SLACK_MS = 1000;

/**
 * Did `route.sender` write `route.receiver`'s channel file at or after `sinceMs`? With no known
 * start (`null`), the file merely existing counts — the conservative direction, never a false flag.
 *
 * `112`: the sender's stamp moves a scribe-lane gap report off the `<sender>.1.md` write slot to
 * `<sender>.<n>.md`, so a resumed sender stopping again would find its slot empty. Its own gap
 * reports in the receiver's lane count too, under the same mtime rule — the stamp's rewrite sets
 * that mtime, so one stamped by an earlier run still fails it.
 *
 * Only `route.scope`'s lane is looked at (`144`): a concurrent session's write to the same pair
 * never satisfies this run's requirement.
 *
 * `361` (F2, F9): any `<sender>.<n>.md` of the sender counts, never one exact computed name. With
 * `minRound` (the round this stretch was given, recorded in `payload_rounds`), only a file whose round
 * is at least that counts, so a resumed sender's older round file still in the lane never stands in
 * for its new round's. Null keeps today's rule. The scribe lane ignores it (F3).
 */
export function payloadWrittenSince(
  projectDir: string,
  route: PayloadRoute,
  sinceMs: number | null,
  minRound?: number | null
): boolean {
  const min = route.receiver === "scribe" || typeof minRound !== "number" ? null : minRound;
  const candidates = min === null || min <= 1 ? [laneFor(projectDir, route.scope, route.sender, route.receiver)] : [];
  for (const entry of readLane(projectDir, route.scope, route.receiver)) {
    if (entry.sender !== route.sender) continue;
    // `153`: a resumed sender writes its next-numbered file (`test.2.md`) as readily as `test.1.md`.
    const r = roundFileOf(entry.fileName);
    if ((min === null && isGapReport(entry)) || (r && (min === null || r.round >= min))) candidates.push(entry.path);
  }
  return candidates.some((filePath) => writtenSince(filePath, sinceMs));
}

function writtenSince(filePath: string, sinceMs: number | null): boolean {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;
  if (sinceMs === null) return true;
  return stat.mtimeMs >= sinceMs - MTIME_SLACK_MS;
}
