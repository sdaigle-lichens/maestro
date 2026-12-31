// `459`: a button pressed on the prompt card of a worker's tab or an other session's page: Allow once or Deny on a
// Claude Code permission prompt, pressed in that session's herdr pane. It decides which pane gets keys, so it is guarded
// (`guard-design`). The renderer names the chat with the reply's typed reference (`SessionReplyRef`), never a pane id;
// the targets and their pane checks are the `454` reply's (session-reply.ts: other session, host worker, Docker worker
// with its own container in front).
//
// Order: find the target (fresh, uncached pane list), read its transcript, find it again (same pane, same session,
// still `blocked`; a Docker worker's container checked after each lookup), read the screen LAST, compare its closing
// prompt block with the one the page showed (lines above it may move), recognise the prompt again
// (`recogniseSessionPrompt`), then press. A prompt can still close or change between the last screen read and the key
// press: the window is reduced, not closed. Approve and reject, and a screen that ends with a question or approval menu,
// are refused here whatever the renderer sends. Only Allow once (the plain `Yes` digit) and Deny (`esc`) are pressed.
// The app writes no approval record: the key counts exactly as the same key typed in herdr. Nothing here spawns.

import type { OtherSession, SessionAnswerResult, SessionPromptButton, SessionReplyRef } from "./contracts.js";
import { readScreen, type SendLookup, type SendRefusal } from "./checked-send.js";
import type { HerdrAction, HerdrPane, HerdrPort } from "./herdr-client.js";
import {
  DOCKER_PANE_KEYS_CHECKED,
  closingBlockIsQuestion,
  keysFor,
  promptBlockText,
  recogniseSessionPrompt,
  sameScreen,
} from "./manager-menu.js";
import { readManagerTranscript, type ManagerMessage, type ReadMessages } from "./managers.js";
import { dockerContainerCheck, lookupOther, lookupWorker, parseSessionReplyRef } from "./session-reply.js";
import { workerPromptMessages, type ReadEntryMessages } from "./worker-conversation.js";

export interface SessionPromptOptions {
  herdr: HerdrPort;
  /** The other sessions now, computed from `panes` (as for `sessions:reply`). */
  otherSessions: (panes: HerdrPane[] | null) => Promise<OtherSession[]> | OtherSession[];
  /** A host worker's or an other session's transcript (`readStoredMessages`). */
  readMessages: ReadMessages;
  /** A Docker worker's kept transcript, chained (`readMessagesFromEntries`). */
  readEntries: ReadEntryMessages;
  home?: string;
  /** Whether a Docker worker's keys may be pressed; `DOCKER_PANE_KEYS_CHECKED` when omitted. Tests only. */
  dockerKeys?: boolean;
}

const PROMPT_BUTTONS: readonly SessionPromptButton[] = ["allow", "deny"];

type Refused = Extract<SessionAnswerResult, { ok: false }>;

const refuse = (reason: Refused["reason"], message: string): Refused => ({ ok: false, reason, message });

const NOT_BLOCKED = refuse(
  "not-blocked",
  "herdr no longer says this session is blocked on a prompt. Nothing was pressed: check the page."
);
const CHANGED = refuse(
  "changed",
  "The session's pane or its prompt changed since the page read it. Nothing was pressed: check the new prompt."
);

/** A lookup's refusal as an answer's: the reply's reasons that an answer shares, else `not-live`. */
function lookupRefusal(found: SendRefusal): Refused {
  const reason = found.reason === "unknown" || found.reason === "finished" ? found.reason : "not-live";
  return refuse(reason, found.message.replace("Nothing was sent", "Nothing was pressed"));
}

/** One target as the answer sees it: how to find it again, read its transcript, check its pane and press. */
interface PromptTarget {
  lookup: () => Promise<{ found: SendLookup; docker: boolean }>;
  messages: (pane: HerdrPane, docker: boolean) => Promise<ManagerMessage[]>;
  checkPane: (pane: HerdrPane, docker: boolean) => Promise<SendRefusal | null>;
}

function workerTarget(ref: Extract<SessionReplyRef, { kind: "worker" }>, opts: SessionPromptOptions): PromptTarget {
  let target: Awaited<ReturnType<typeof lookupWorker>>["target"] = null;
  return {
    lookup: async () => {
      const found = await lookupWorker(ref, opts.herdr);
      target = found.target;
      return { found: found.found, docker: found.docker === true };
    },
    messages: (pane, docker) => (target ? workerPromptMessages(opts, target, pane, docker) : Promise.resolve([])),
    checkPane: (pane, docker) =>
      docker ? dockerContainerCheck(opts.herdr, pane, ref.worker).catch(() => CHANGED) : Promise.resolve(null),
  };
}

function otherTarget(ref: Extract<SessionReplyRef, { kind: "other" }>, opts: SessionPromptOptions): PromptTarget {
  let session: OtherSession | null = null;
  return {
    lookup: async () => {
      const found = await lookupOther(ref, opts);
      session = found.session;
      return { found: found.found, docker: false };
    },
    messages: async (pane) => {
      if (!session) return [];
      try {
        return await readManagerTranscript(opts.readMessages, session.sessionId, [
          pane.cwd,
          session.worktree ?? "",
          session.projectRoot,
        ]);
      } catch {
        return [];
      }
    },
    checkPane: () => Promise.resolve(null),
  };
}

/**
 * `459` `sessions:answer`: presses Allow once or Deny on the permission prompt of a worker's or an other session's pane
 * (the order is in the module header). Every refusal presses nothing.
 */
export async function answerSessionPrompt(
  rawRef: unknown,
  button: unknown,
  seenScreen: unknown,
  opts: SessionPromptOptions
): Promise<SessionAnswerResult> {
  const ref = parseSessionReplyRef(rawRef);
  if (!ref) return refuse("unknown", "That chat is not known. Nothing was pressed.");
  if (button === "approve" || button === "reject")
    return refuse("wrong-button", "Approvals are answered on the manager's page only. Nothing was pressed.");
  if (typeof button !== "string" || !(PROMPT_BUTTONS as readonly string[]).includes(button))
    return refuse("unknown", `"${String(button)}" is not a prompt button. Nothing was pressed.`);
  const pressed = button as SessionPromptButton;
  if (typeof seenScreen !== "string" || closingBlockIsQuestion(seenScreen))
    return refuse(
      "question",
      "The page did not show a permission prompt it answers. Nothing was pressed: answer in herdr."
    );
  const target = ref.kind === "worker" ? workerTarget(ref, opts) : otherTarget(ref, opts);

  // 1. Find the target.
  const first = await target.lookup();
  if (!first.found.ok) return lookupRefusal(first.found);
  const live = first.found.pane;
  if (live.agentStatus !== "blocked") return NOT_BLOCKED;
  if (first.docker && !(opts.dockerKeys ?? DOCKER_PANE_KEYS_CHECKED))
    return refuse(
      "docker-unchecked",
      "A Docker worker's prompt is not answered from the app until a host check of herdr's key press is recorded. Nothing was pressed: answer in herdr."
    );
  const firstPane = await target.checkPane(live, first.docker);
  if (firstPane) return lookupRefusal(firstPane);

  // 2. Read the transcript.
  const messages = await target.messages(live, first.docker);

  // 3. Find it again from an uncached pane list: same pane, same session, still blocked, same runtime.
  const again = await target.lookup();
  if (!again.found.ok) return lookupRefusal(again.found);
  const pane = again.found.pane;
  if (pane.paneId !== live.paneId || pane.sessionId !== live.sessionId || again.docker !== first.docker) return CHANGED;
  if (pane.agentStatus !== "blocked") return NOT_BLOCKED;
  const lastPane = await target.checkPane(pane, again.docker);
  if (lastPane) return lookupRefusal(lastPane);

  // 4. Read the screen last, compare its closing prompt block with the one the page showed, recognise again.
  const screen = await readScreen(opts.herdr, pane.paneId);
  if (screen === null) return CHANGED;
  if (closingBlockIsQuestion(screen))
    return refuse(
      "question",
      "The screen ends with a question or approval menu. Nothing was pressed: answer in herdr."
    );
  const block = promptBlockText(screen);
  const seenBlock = promptBlockText(seenScreen);
  // No recorded block on the fresh screen: the new pages' rule cannot recognise it (unrecognised, below).
  if (block !== null && (seenBlock === null || !sameScreen(block, seenBlock))) return CHANGED;
  const menu = block === null ? null : recogniseSessionPrompt(screen, messages);
  const keys = menu ? keysFor(menu, pressed) : null;
  if (!keys)
    return refuse(
      "unrecognised",
      "The page does not recognise this prompt any more. Nothing was pressed: answer in herdr."
    );

  // 5. Press: a host pane through herdr's agent keys, a Docker worker's pane through `pane send-keys`.
  let sent: HerdrAction;
  try {
    if (!again.docker) sent = await opts.herdr.sendKeys(pane.paneId, keys);
    else if (opts.herdr.paneSendKeys) sent = await opts.herdr.paneSendKeys(pane.paneId, keys);
    else sent = { ok: false, error: "this herdr client cannot press keys in that pane" };
  } catch (err) {
    sent = { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  return sent.ok ? { ok: true, button: pressed } : refuse("failed", `herdr did not press the key: ${sent.error}`);
}
