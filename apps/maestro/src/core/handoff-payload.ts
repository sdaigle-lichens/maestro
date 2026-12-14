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
import { channelPathFor, channelRelPath, isGapReport, laneFor, readLane } from "./handoff-channels.js";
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
 * The routes in `routes` (already narrowed to one sender) whose pair resolves a protocol, each
 * with the exact channel file to write in `scope` (the calling session's `channelScopeOf`).
 * `readGlobal` is the caller's global-tier reader (null on a `node` with no `node:sqlite` — the
 * seed tier still answers then).
 */
export function payloadRoutes(
  projectDir: string,
  scope: string,
  routes: HandoffRoute[],
  readGlobal: (handoffId: string) => GlobalHandoffInput | null,
  worktree?: { main_root?: string | null } | null
): PayloadRoute[] {
  const out: PayloadRoute[] = [];
  for (const r of routes) {
    if (!r.receiver) continue;
    const id = handoffId(r.sender, r.receiver);
    let global: GlobalHandoffInput | null = null;
    try {
      global = readGlobal(id);
    } catch {
      global = null;
    }
    const resolved = resolveHandoff(id, readProjectHandoff(projectDir, id), global);
    if (!resolved.content) continue;
    const channelFile = channelRelPath(scope, r.receiver, `${r.sender}.1.md`);
    const presented = channelPathFor(channelFile, worktree);
    out.push({
      label: r.label,
      sender: r.sender,
      receiver: r.receiver,
      scope,
      channelFile,
      ...(presented !== channelFile ? { presentedFile: presented } : {}),
      protocol: resolved.content,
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
    "REQUIRED before your HANDOFF line: write the payload for the route you take to that route's channel file. " +
    "This is a step of the handoff, not a recommendation — the receiving agent starts from that file, and the stop " +
    "hook checks it was written during THIS run. A missing payload is not skipped: the orchestrator resumes you to " +
    "write it before the next agent is dispatched. When nothing applies, still write the file, containing an empty " +
    "JSON object (`{}`). Create the file with the Write tool, which creates the folder too; do not run mkdir in Bash.";
  if (opts.withShapes) {
    const blocks = routes.map(
      (r) => `Route \`HANDOFF: ${r.label}\` → \`${r.receiver}\` — write this to \`${shown(r)}\`:\n\n${r.protocol}`
    );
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
    "REQUIRED with `HANDOFF: success`, whatever agent that route goes to: `@test` runs later in this workflow, so " +
    "write your test hints for it as well. They are hints, not @test's scope: @test plans from the acceptance " +
    "criteria and the code first. Keep the `hintsOnly` line verbatim, do not try to list everything @test should " +
    "cover, and do list in `notHandled` every case you deliberately left open. `howToRun` names the project's own " +
    "test recipe or script, the one that sets up the environment the tests need, never the raw tool under it. Hint " +
    "only at tests the project's EXISTING test setup can hold: never suggest a test framework, runner, config, " +
    "folder structure or kind of test the project does not have yet. When this part of the project has no tests, " +
    "still write the file, with `howToRun` set to `none: no tests for this part yet`. Create it with the Write tool. " +
    "The stop hook checks it was written during THIS run.";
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
 */
export function payloadWrittenSince(projectDir: string, route: PayloadRoute, sinceMs: number | null): boolean {
  const candidates = [laneFor(projectDir, route.scope, route.sender, route.receiver)];
  for (const entry of readLane(projectDir, route.scope, route.receiver)) {
    // `153`: a resumed sender writes its next-numbered file (`test.2.md`) as readily as `test.1.md`.
    if (entry.sender === route.sender && (isGapReport(entry) || /\.\d+\.md$/.test(entry.fileName))) {
      candidates.push(entry.path);
    }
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
