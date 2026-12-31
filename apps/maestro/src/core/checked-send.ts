// `454`: the one checked send every chat of the manager page and the Other sessions page goes through: the manager's
// reply, a worker's and an other session's. It decides when text is typed into a herdr pane, so it is guarded
// (`guard-design`). Each caller gives the lookup that finds its named target again from a fresh, uncached herdr pane
// list, the state rule, an optional extra check of the pane (a Docker worker's container), and the send itself.
//
// Order, from `414`/`436` for the manager and the same for every chat: the named target is found again (lookup), its
// state is judged, the screen must clearly show no menu, the target is found again (a second fresh lookup), it must be
// the same pane and the same session, the state is judged again, then the text is sent. The extra pane check runs
// after each lookup. A menu can still open between the last lookup and the typing: the window is reduced, not closed.
// Nothing here spawns: herdr comes in through the injected `HerdrPort`.

import type { HerdrAction, HerdrPane, HerdrPort } from "./herdr-client.js";
import { WAITING_STATUSES, screenMenuCheck } from "./manager-menu.js";
import { stateOf } from "./managers.js";

/** A refusal: nothing was typed. `reason` is the result's reason code, `message` the sentence the page shows. */
export interface SendRefusal<R extends string = string> {
  reason: R;
  message: string;
}

/** Whose pane a screen sentence names: "the manager's", "the worker's", "the session's". */
export type PaneOwner = "manager" | "worker" | "session";

/** `436`: the screen refusals, worded for the pane's owner. The manager's words are unchanged since `436`. */
export function screenRefusalFor(owner: PaneOwner, screen: string | null): SendRefusal<"menu"> | null {
  const whose = `the ${owner}'s`;
  const answer = owner === "manager" ? "answer in herdr" : "answer it in herdr";
  if (screen === null)
    return { reason: "menu", message: `The ${owner}'s screen could not be read. Nothing was sent: ${answer}.` };
  const check = screenMenuCheck(screen);
  if (check === "no-menu") return null;
  if (check === "menu")
    return { reason: "menu", message: `A menu is open in ${whose} pane. Nothing was sent: answer it in herdr.` };
  return {
    reason: "menu",
    message: `The page cannot tell whether a menu is open in ${whose} pane. Nothing was sent: ${answer}.`,
  };
}

/** One screen read through the port. Never throws: a failed read is null. */
export async function readScreen(herdr: HerdrPort, paneId: string): Promise<string | null> {
  try {
    return await herdr.readPane(paneId);
  } catch {
    return null;
  }
}

/** One uncached pane list through the port. Never throws: unavailable is null. */
export async function freshPanes(herdr: HerdrPort): Promise<HerdrPane[] | null> {
  try {
    return await herdr.listPanes();
  } catch {
    return null;
  }
}

/** The statuses a worker or an other session takes a message in (`454`): waiting (idle, done) or working. */
export const SEND_STATUSES: readonly string[] = [...WAITING_STATUSES, "working"];

/**
 * `454`: the status rule of a worker's and an other session's chat: only herdr's `idle`, `done` or `working`. A
 * blocked agent is `blocked`; a missing or unknown status is `status-unknown` (the manager's own rule, `replyRefusal`,
 * is unchanged and lets a missing status through to the screen check). `who` names the target in the sentence.
 */
export function statusRefusal(
  who: string,
  agentStatus: string | null
): SendRefusal<"blocked" | "status-unknown"> | null {
  if (agentStatus !== null && SEND_STATUSES.includes(agentStatus)) return null;
  if (agentStatus === "blocked")
    return {
      reason: "blocked",
      message: `${who} is blocked on a prompt. Nothing was sent: answer it in the card above, or in herdr.`,
    };
  return {
    reason: "status-unknown",
    message: `herdr does not say whether ${who.charAt(0).toLowerCase()}${who.slice(1)} is waiting or working. Nothing was sent: answer in herdr.`,
  };
}

/**
 * `454`: the status rule as a phrase for a disabled reply box ("Replies are off: <phrase>."), or null when it allows.
 * `459`: a blocked session's page shows its prompt card above the box, so the phrase points there.
 */
export function statusBlockReason(agentStatus: string | null): string | null {
  if (agentStatus !== null && SEND_STATUSES.includes(agentStatus)) return null;
  return agentStatus === "blocked"
    ? "it is blocked: answer its prompt in the card above, or in herdr"
    : "herdr does not say whether it is waiting or working";
}

/** A lookup's answer: the target's live pane now, or why it cannot be sent to. */
export type SendLookup = { ok: true; pane: HerdrPane } | ({ ok: false } & SendRefusal);

export interface CheckedSend {
  herdr: HerdrPort;
  /** Finds the named target again from a fresh, uncached pane list (`freshPanes`). Called twice. */
  lookup: () => Promise<SendLookup>;
  /** The state rule for the pane's herdr status. */
  stateRefusal: (pane: HerdrPane) => SendRefusal | null;
  /** An extra check of the pane after each lookup (a Docker worker's container). Fails closed. */
  checkPane?: (pane: HerdrPane) => Promise<SendRefusal | null>;
  owner: PaneOwner;
  /** The `changed` sentence: the pane or its session moved between the two lookups. */
  changed: string;
  /** Types the text into the pane that passed every check. */
  send: (pane: HerdrPane) => Promise<HerdrAction>;
  /** The `failed` sentence's start: `<failed>: <herdr's error>`. */
  failed: string;
  now?: () => Date;
}

export type CheckedSendResult =
  { ok: true; state: "waiting" | "working"; sentAt: string } | ({ ok: false } & SendRefusal);

async function judged(spec: CheckedSend, found: SendLookup): Promise<SendRefusal | null> {
  if (!found.ok) return found;
  const state = spec.stateRefusal(found.pane);
  if (state) return state;
  if (!spec.checkPane) return null;
  try {
    return await spec.checkPane(found.pane);
  } catch {
    return { reason: "changed", message: spec.changed };
  }
}

/**
 * `454`: the checked send (the order is in the module header). Every refusal types nothing. `ok` carries the state at
 * send time (`working` or else `waiting`) and `sentAt`, taken before the send. herdr's own refusal is `failed`.
 * `first`: the first lookup, when the caller already made it (to answer an unknown target before judging the text).
 */
export async function checkedSend(spec: CheckedSend, first?: SendLookup): Promise<CheckedSendResult> {
  first ??= await spec.lookup();
  const refused = await judged(spec, first);
  if (refused || !first.ok) return { ok: false, ...(refused ?? { reason: "changed", message: spec.changed }) };
  const live = first.pane;
  const menu = screenRefusalFor(spec.owner, await readScreen(spec.herdr, live.paneId));
  if (menu) return { ok: false, ...menu };
  const again = await spec.lookup();
  if (again.ok && (again.pane.paneId !== live.paneId || again.pane.sessionId !== live.sessionId))
    return { ok: false, reason: "changed", message: spec.changed };
  const last = await judged(spec, again);
  if (last || !again.ok) return { ok: false, ...(last ?? { reason: "changed", message: spec.changed }) };
  const state = stateOf(again.pane.agentStatus);
  const sentAt = (spec.now ?? (() => new Date()))().toISOString();
  let sent: HerdrAction;
  try {
    sent = await spec.send(again.pane);
  } catch (err) {
    sent = { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  return sent.ok
    ? { ok: true, state: state === "working" ? "working" : "waiting", sentAt }
    : { ok: false, reason: "failed", message: `${spec.failed}: ${sent.error}` };
}
