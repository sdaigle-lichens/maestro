// `454`: a reply from a worker's tab on the manager page or from an other session's page, typed verbatim into that
// session's herdr pane. It decides which pane gets the text, so it is guarded (`guard-design`). The renderer names the
// chat with a typed reference (`SessionReplyRef`), never a pane id; every lookup here finds the target again from a
// fresh, uncached herdr pane list, and the send goes through the one checked send (checked-send.ts).
//
// - Worker: ongoing, its pane passes every check its tab uses (`workerReplyPane`). A host worker gets `herdr agent
//   prompt`. A Docker worker (herdr refuses `agent prompt` for it: `docker` is the pane's front program) gets `herdr
//   pane run`, only when, after each lookup, herdr's process information for its pane shows `docker` in front running
//   the container the launcher names for this worker (`containerNameFor`); anything else or an unreadable answer
//   refuses, and that answer is never logged, shown or returned. Its text is folded to one line.
// - Other session: its id is in the list computed at that moment, with a live pane carrying its session id
//   (`otherReplyPane`); `herdr agent prompt`.
// - Both: only while herdr's status is idle, done or working; a text opening with `[manager message]` is refused. The
//   app writes no approval record, and picks and approval buttons stay the manager's. `459`: a blocked session's
//   permission prompt is answered through `session-prompt.ts`, which shares these lookups.

import type { OtherSession, SessionReplyRef, SessionReplyResult } from "./contracts.js";
import { checkedSend, freshPanes, statusRefusal, type SendLookup, type SendRefusal } from "./checked-send.js";
import type { HerdrPane, HerdrPort } from "./herdr-client.js";
import { isDockerWorkerSession, otherReplyPane } from "./live-sessions.js";
import {
  opensAsManagerMessage,
  resolveWorkerTarget,
  workerReplyPane,
  type WorkerTarget,
} from "./worker-conversation.js";
import { containerNameFor } from "./worker-runtime.js";

export interface SessionReplyOptions {
  herdr: HerdrPort;
  /** The other sessions now, computed from `panes` (`listOtherSessions` with the rail's managers). */
  otherSessions: (panes: HerdrPane[] | null) => Promise<OtherSession[]> | OtherSession[];
  home?: string;
  now?: () => Date;
}

/** Reads a renderer-sent reply ref: a worker's (`key`, `worker`) or an other session's (`id`). Anything else is null. */
export function parseSessionReplyRef(raw: unknown): SessionReplyRef | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.kind === "worker" && typeof r.key === "string" && typeof r.worker === "string")
    return { kind: "worker", key: r.key, worker: r.worker };
  if (r.kind === "other" && typeof r.id === "string") return { kind: "other", id: r.id };
  return null;
}

/** A Docker worker's text as `herdr pane run` types it: one line, blanks folded (the manager's messages' rule). */
export function foldToOneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function notLive(why: string): { ok: false } & SendRefusal {
  return { ok: false, reason: "not-live", message: `Nothing was sent: ${why}.` };
}

const CONTAINER_UNREAD = "herdr's process information for its pane could not be read";
const NOT_ITS_CONTAINER = "the program in its herdr pane is not this worker's container";

/**
 * `454`: the Docker check after each lookup: herdr's process information for the pane must show `docker` in front,
 * running the container named `containerNameFor(worker)`. A port with no process call, an unreadable answer, another
 * program or another container refuses. Only the verdict leaves this function.
 */
export async function dockerContainerCheck(
  herdr: HerdrPort,
  pane: HerdrPane,
  worker: string
): Promise<SendRefusal | null> {
  if (!herdr.paneProcess) return notLive(CONTAINER_UNREAD);
  let proc: Awaited<ReturnType<NonNullable<HerdrPort["paneProcess"]>>>;
  try {
    proc = await herdr.paneProcess(pane.paneId);
  } catch {
    proc = null;
  }
  if (!proc) return notLive(CONTAINER_UNREAD);
  if (proc.program !== "docker" || proc.containerName !== containerNameFor(worker)) return notLive(NOT_ITS_CONTAINER);
  return null;
}

const EMPTY = { ok: false, reason: "empty", message: "Type a message first. Nothing was sent." } as const;
const MANAGER_MARKER = {
  ok: false,
  reason: "manager-message",
  message: "A message here cannot start with [manager message]: that marks the manager's own lines. Nothing was sent.",
} as const;

/** The text checks every reply from these chats makes, after the target was found. */
function textRefusal(text: unknown): SessionReplyResult | null {
  if (typeof text !== "string" || text.trim() === "") return EMPTY;
  if (opensAsManagerMessage(text)) return MANAGER_MARKER;
  return null;
}

/**
 * `454` `sessions:reply`: sends `text` to a worker's or an other session's herdr pane after the checked send's every
 * check (checked-send.ts). Refusals type nothing; `ok` carries `sentText`, the text as typed (a Docker worker's
 * folded), which the page's waiting row shows and matches.
 */
export async function replyToSession(
  rawRef: unknown,
  text: unknown,
  opts: SessionReplyOptions
): Promise<SessionReplyResult> {
  const ref = parseSessionReplyRef(rawRef);
  if (!ref) return { ok: false, reason: "unknown", message: "That chat is not known. Nothing was sent." };
  return ref.kind === "worker" ? replyToWorker(ref, text, opts) : replyToOther(ref, text, opts);
}

/** One worker lookup: its target and reply pane from a fresh pane list, and whether it runs in Docker. */
export interface WorkerLookup {
  found: SendLookup;
  docker: boolean | null;
  target: WorkerTarget | null;
}

/**
 * `454`: finds a worker again from a fresh, uncached pane list (`freshPanes`): ongoing, its pane passes every check its
 * tab uses (`workerReplyPane`). `459`: shared with the prompt answer (`session-prompt.ts`).
 */
export async function lookupWorker(
  ref: Extract<SessionReplyRef, { kind: "worker" }>,
  herdr: HerdrPort
): Promise<WorkerLookup> {
  const panes = await freshPanes(herdr);
  const target = resolveWorkerTarget(ref.key, ref.worker, panes);
  if (!target.ok)
    return { found: { ok: false, reason: target.reason, message: target.message }, docker: null, target: null };
  const replyPane = workerReplyPane(target.target, panes);
  if (!replyPane.ok) return { found: notLive(replyPane.why), docker: null, target: target.target };
  return { found: { ok: true, pane: replyPane.pane }, docker: replyPane.docker, target: target.target };
}

/**
 * `454`: finds an other session again: its id in the list computed now from a fresh, uncached pane list, with a live
 * pane carrying its session id (`otherReplyPane`). `459`: shared with the prompt answer.
 */
export async function lookupOther(
  ref: Extract<SessionReplyRef, { kind: "other" }>,
  opts: Pick<SessionReplyOptions, "herdr" | "otherSessions" | "home">
): Promise<{ found: SendLookup; session: OtherSession | null }> {
  const panes = await freshPanes(opts.herdr);
  let sessions: OtherSession[] = [];
  try {
    sessions = await opts.otherSessions(panes);
  } catch {
    sessions = [];
  }
  const session = sessions.find((s) => s.id === ref.id);
  if (!session)
    return {
      found: { ok: false, reason: "unknown", message: "That session is not live any more. Nothing was sent." },
      session: null,
    };
  const replyPane = otherReplyPane(session, panes, () =>
    isDockerWorkerSession(session.projectRoot, session.sessionId, opts.home)
  );
  return { found: replyPane.ok ? { ok: true, pane: replyPane.pane } : notLive(replyPane.why), session };
}

async function replyToWorker(
  ref: Extract<SessionReplyRef, { kind: "worker" }>,
  text: unknown,
  opts: SessionReplyOptions
): Promise<SessionReplyResult> {
  const { herdr } = opts;
  const lookupWith = () => lookupWorker(ref, herdr);
  const first = await lookupWith();
  if (!first.found.ok && (first.found.reason === "unknown" || first.found.reason === "finished"))
    return first.found as SessionReplyResult;
  const refused = textRefusal(text);
  if (refused) return refused;
  const typed = text as string;
  // The runtime is the worker's record; read again at each lookup, a change between the two is `changed`.
  const docker = first.docker;
  const changed =
    "The worker's pane changed while the message was checked. Nothing was sent: check the tab and send again.";
  const sentText = docker ? foldToOneLine(typed) : typed;
  const sent = await checkedSend(
    {
      herdr,
      lookup: async () => {
        const again = await lookupWith();
        if (again.found.ok && again.docker !== docker) return { ok: false, reason: "changed", message: changed };
        return again.found;
      },
      stateRefusal: (pane) => statusRefusal("The worker", pane.agentStatus),
      checkPane: docker ? (pane) => dockerContainerCheck(herdr, pane, ref.worker) : undefined,
      owner: "worker",
      changed,
      send: async (pane) => {
        if (!docker) return herdr.promptAgent(pane.paneId, sentText);
        if (!herdr.runInPane) return { ok: false, error: "this herdr client cannot type into a pane" };
        return herdr.runInPane(pane.paneId, sentText);
      },
      failed: "herdr did not send the message",
      now: opts.now,
    },
    first.found
  );
  return sent.ok ? { ...sent, sentText } : (sent as SessionReplyResult);
}

async function replyToOther(
  ref: Extract<SessionReplyRef, { kind: "other" }>,
  text: unknown,
  opts: SessionReplyOptions
): Promise<SessionReplyResult> {
  const { herdr } = opts;
  const lookup = async (): Promise<SendLookup> => (await lookupOther(ref, opts)).found;
  const first = await lookup();
  if (!first.ok && first.reason === "unknown") return first as SessionReplyResult;
  const refused = textRefusal(text);
  if (refused) return refused;
  const typed = text as string;
  const sent = await checkedSend(
    {
      herdr,
      lookup,
      stateRefusal: (pane) => statusRefusal("The session", pane.agentStatus),
      owner: "session",
      changed:
        "The session's pane changed while the message was checked. Nothing was sent: check the page and send again.",
      send: (pane) => herdr.promptAgent(pane.paneId, typed),
      failed: "herdr did not send the message",
      now: opts.now,
    },
    first
  );
  return sent.ok ? { ...sent, sentText: typed } : (sent as SessionReplyResult);
}
