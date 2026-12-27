// `268`: the manager page the rail links to. One manager's conversation (through the SDK's getSessionMessages,
// the injected `readMessages`), its open marked question, its herdr state and screen, and the two actions
// the page takes in herdr: a reply (`herdr agent prompt`, while the manager waits or works; `414`), a pick of
// the pinned question's option (only while it waits) and "Open in herdr" (`herdr agent focus`). Everything goes through managers.ts (the join, the transcript rules) and the
// injected `HerdrPort` (herdr-client.ts); nothing here spawns, and nothing follows the project open in the app.

import path from "node:path";

import { readConfig, resolveManagerPlainQuestions } from "./config.js";
import type {
  ManagerAnswerResult,
  ManagerPickResult,
  ManagerAvatar,
  ManagerConversationEntry,
  ManagerFocusResult,
  ManagerMenuButton,
  ManagerOpenReviewResult,
  ManagerPage,
  ManagerPageResult,
  ManagerPinnedQuestion,
  ManagerReplyResult,
  ManagerToolCall,
} from "./contracts.js";
import { listEpics, readEpicState } from "./epics.js";
import type { HerdrPane, HerdrPort } from "./herdr-client.js";
import { parseEscalationAnswers } from "./manager-approval.js";
import {
  MENU_BUTTONS,
  keysFor,
  copyReviewFile,
  latestReviewFile,
  pageMenu,
  pendingToolUses,
  recogniseMenu,
  sameScreen,
} from "./manager-menu.js";
import {
  findLiveManager,
  isManagerText,
  isMarkedQuestion,
  isUserReply,
  markedQuestionOptions,
  questionTextWithoutOptions,
  messageId,
  openQuestionIndex,
  parseManagerKey,
  readManagerTranscript,
  stateOf,
  textOf,
  type LiveManager,
  type ManagerMessage,
  type ReadMessages,
} from "./managers.js";

/** The newest rows the page gets; older ones are counted in `omittedEntries`. */
export const MANAGER_PAGE_MAX_ENTRIES = 400;

const DETAIL_MAX = 160;

// ── the reply rule ───────────────────────────────────────────────────────────────────────────────

const NOT_LIVE = { reason: "not-live", message: "This manager is not running in herdr. Nothing was sent." } as const;

const BLOCKED = {
  reason: "blocked",
  message: "The manager is blocked on a prompt in herdr. Nothing was sent: answer this in herdr.",
} as const;

/**
 * Whether a reply may be typed into a manager in `state` (null: not live in herdr). A waiting manager (herdr idle
 * or done) and, since `414`, a working one take it: Claude Code holds a message typed mid-turn and reads it during
 * or after the turn. Blocked and not live are refused with the reason, and nothing is typed.
 */
export function replyRefusal(
  state: ManagerAvatar["state"] | null
): { reason: "blocked" | "not-live"; message: string } | null {
  if (state === "waiting" || state === "working") return null;
  if (state === "blocked") return BLOCKED;
  return NOT_LIVE;
}

/**
 * `414`: whether the pinned question's option may be picked in `state`. Only a waiting manager: a pick is an
 * answer to the question on screen, and a working manager may have moved past it. Working, blocked and not live
 * are refused with the reason, and nothing is typed.
 */
export function pickRefusal(
  state: ManagerAvatar["state"] | null
): { reason: "working" | "blocked" | "not-live"; message: string } | null {
  if (state === "working")
    return {
      reason: "working",
      message: "The manager is working. Nothing was sent: pick an option once it has finished its turn.",
    };
  return replyRefusal(state);
}

// ── the conversation ─────────────────────────────────────────────────────────────────────────────

function oneLine(value: string): string {
  const line = value.trim().split(/\r?\n/)[0]?.trim() ?? "";
  return line.length > DETAIL_MAX ? `${line.slice(0, DETAIL_MAX - 1)}…` : line;
}

const DETAIL_KEYS = ["description", "command", "file_path", "path", "skill", "pattern", "url", "query", "subject"];

function toolCall(block: Record<string, unknown>): ManagerToolCall {
  const name = typeof block.name === "string" && block.name ? block.name : "tool";
  const input = block.input && typeof block.input === "object" ? (block.input as Record<string, unknown>) : {};
  const hint = DETAIL_KEYS.map((k) => input[k]).find((v): v is string => typeof v === "string" && v.trim() !== "");
  return { name, detail: hint ? oneLine(hint) : "" };
}

function toolUses(message: unknown): ManagerToolCall[] {
  if (!message || typeof message !== "object") return [];
  const content = (message as Record<string, unknown>).content;
  if (!Array.isArray(content)) return [];
  return content
    .filter((b): b is Record<string, unknown> => !!b && typeof b === "object" && b.type === "tool_use")
    .map(toolCall);
}

/**
 * The page's rows for a transcript, oldest first: the manager's text (marked questions flagged), the person's
 * replies, other text in the user's turn, and runs of tool calls merged into one collapsed row. Subagents'
 * messages, tool results and system messages are left out.
 */
export function conversationEntries(messages: ManagerMessage[]): ManagerConversationEntry[] {
  const entries: ManagerConversationEntry[] = [];
  messages.forEach((m, i) => {
    if (m.parent_tool_use_id) return;
    const id = messageId(m, i);
    if (m.type === "assistant") {
      if (isManagerText(m))
        entries.push({ kind: "manager", id, text: textOf(m.message).trim(), question: isMarkedQuestion(m) });
      const calls = toolUses(m.message);
      if (calls.length === 0) return;
      const last = entries[entries.length - 1];
      if (last?.kind === "tools") last.calls.push(...calls);
      else entries.push({ kind: "tools", id: `${id}:tools`, calls });
      return;
    }
    if (m.type !== "user") return;
    const text = textOf(m.message).trim();
    if (!text) return; // a tool result: its call is already in a tools row
    if (!isUserReply(m)) {
      entries.push({ kind: "input", id, text });
      return;
    }
    // `414`: when the transcript recorded it, so the page can match the row it showed for a reply it just sent.
    const at = typeof m.timestamp === "string" && m.timestamp ? m.timestamp : null;
    entries.push(at ? { kind: "user", id, text, at } : { kind: "user", id, text });
  });
  return entries;
}

/** `268`/`362`: the pinned question for the open marked question at `index`: its id, text and parsed options. */
function pinnedQuestion(m: ManagerMessage, index: number): ManagerPinnedQuestion {
  const text = textOf(m.message).trim();
  const options = markedQuestionOptions(text);
  return {
    id: messageId(m, index),
    text,
    options,
    displayText: options.length ? questionTextWithoutOptions(text) : text,
  };
}

// ── the page ─────────────────────────────────────────────────────────────────────────────────────

export interface ManagerPageOptions {
  herdr: HerdrPort;
  readMessages: ReadMessages;
}

/**
 * The key's project root and slug when it names an existing epic, else null. Reads only. Exported for
 * `manager-completions.ts` (`270`), which resolves the reply box's project the same way.
 */
export function resolveManagerKey(key: unknown): { projectRoot: string; slug: string } | null {
  if (typeof key !== "string") return null;
  const parsed = parseManagerKey(key);
  if (!parsed || !path.isAbsolute(parsed.projectRoot)) return null;
  return listEpics(parsed.projectRoot).includes(parsed.slug) ? parsed : null;
}

function unknownKey(key: unknown): string {
  return `No epic manager is known by "${String(key)}".`;
}

async function panesOf(herdr: HerdrPort): Promise<HerdrPane[] | null> {
  try {
    return await herdr.listPanes();
  } catch {
    return null;
  }
}

async function liveManager(herdr: HerdrPort, projectRoot: string, slug: string): Promise<LiveManager | null> {
  const panes = await panesOf(herdr);
  return panes ? findLiveManager(panes, projectRoot, slug) : null;
}

function recordedSessionId(projectRoot: string, slug: string): string | null {
  try {
    return readEpicState(projectRoot, slug)?.manager?.session_id ?? null;
  } catch {
    return null;
  }
}

function plainQuestionsOff(projectRoot: string): boolean {
  try {
    return !resolveManagerPlainQuestions(readConfig(projectRoot));
  } catch {
    return true;
  }
}

/**
 * Everything the page draws for `key` (`<main checkout root>#<slug>`), read fresh: herdr's panes, the
 * transcript (the pane's session, else the epic's recorded manager session, when not live), the pinned
 * question, the screen of a blocked manager and the plain-questions hint. Never throws for herdr or a transcript.
 */
export async function loadManagerPage(key: unknown, opts: ManagerPageOptions): Promise<ManagerPageResult> {
  const at = resolveManagerKey(key);
  if (!at) return { ok: false, reason: "unknown", message: unknownKey(key) };
  const { projectRoot, slug } = at;
  const panes = await panesOf(opts.herdr);
  const live = panes ? findLiveManager(panes, projectRoot, slug) : null;
  const state = live ? stateOf(live.pane.agentStatus) : null;
  const sessionId = live?.pane.sessionId ?? recordedSessionId(projectRoot, slug);
  const messages = sessionId
    ? await readManagerTranscript(opts.readMessages, sessionId, [live?.pane.cwd ?? "", projectRoot])
    : [];
  const all = conversationEntries(messages);
  const open = openQuestionIndex(messages);
  let screen: string | null = null;
  if (live && state === "blocked") {
    try {
      screen = await opts.herdr.readPane(live.pane.paneId);
    } catch {
      screen = null;
    }
  }
  const refusal = replyRefusal(state);
  const pickRefused = pickRefusal(state);
  const page: ManagerPage = {
    key: key as string,
    slug,
    projectName: path.basename(projectRoot),
    projectRoot,
    herdr: panes ? "ok" : "unavailable",
    live: live !== null,
    paneId: live?.pane.paneId ?? null,
    state,
    canReply: refusal === null,
    replyBlockedReason: refusal?.message ?? null,
    canPickOption: pickRefused === null,
    pickBlockedReason: pickRefused?.message ?? null,
    entries: all.slice(-MANAGER_PAGE_MAX_ENTRIES),
    omittedEntries: Math.max(0, all.length - MANAGER_PAGE_MAX_ENTRIES),
    pinnedQuestion: open >= 0 ? pinnedQuestion(messages[open], open) : null,
    screen,
    plainQuestionsOff: plainQuestionsOff(projectRoot),
    menu: screen === null ? null : pageMenu(recogniseMenu(screen, messages), projectRoot),
  };
  return { ok: true, page };
}

/**
 * Sends `text` to the manager's pane verbatim (`herdr agent prompt <pane id>`) while it waits or works (`414`).
 * The state is read fresh from herdr at send time, never from a cached snapshot or the page. Blocked, not live or
 * blank text: refused with the reason, nothing typed. herdr's own refusal (it rejects a blocked agent) is `failed`.
 * `ok` carries the state at send time and `sentAt` (taken before the send), which the page uses to match the
 * row it shows at once against the transcript's later `user` row.
 */
export async function replyToManager(
  key: unknown,
  text: unknown,
  herdr: HerdrPort,
  now: () => Date = () => new Date()
): Promise<ManagerReplyResult> {
  const at = resolveManagerKey(key);
  if (!at) return { ok: false, reason: "unknown", message: unknownKey(key) };
  if (typeof text !== "string" || text.trim() === "")
    return { ok: false, reason: "empty", message: "Type a reply first. Nothing was sent." };
  const live = await liveManager(herdr, at.projectRoot, at.slug);
  const state = live ? stateOf(live.pane.agentStatus) : null;
  const refusal = replyRefusal(state);
  if (refusal || !live || (state !== "waiting" && state !== "working")) return { ok: false, ...(refusal ?? NOT_LIVE) };
  const sentAt = now().toISOString();
  const sent = await herdr.promptAgent(live.pane.paneId, text);
  return sent.ok
    ? { ok: true, state, sentAt }
    : { ok: false, reason: "failed", message: `herdr did not send the reply: ${sent.error}` };
}

const QUESTION_CHANGED = {
  ok: false,
  reason: "changed",
  message: "The manager's question changed since the page read it. Nothing was sent: check the new question.",
} as const;

/**
 * `414`: picks option `number` of the pinned question `questionId`: types that option's `reply` verbatim, only
 * while the manager waits. Everything is judged again here, from a fresh pane lookup and a fresh transcript read,
 * and the pane is looked up once more as the last step before typing: working, blocked or not live is refused
 * (`pickRefusal`); `changed` when the open question is no longer `questionId`, has no option `number`, or the
 * pane is no longer the one whose transcript was read. Nothing is typed on any refusal; herdr's own refusal is
 * `failed`.
 */
export async function pickManagerOption(
  key: unknown,
  questionId: unknown,
  number: unknown,
  opts: ManagerPageOptions,
  now: () => Date = () => new Date()
): Promise<ManagerPickResult> {
  const at = resolveManagerKey(key);
  if (!at) return { ok: false, reason: "unknown", message: unknownKey(key) };
  const live = await liveManager(opts.herdr, at.projectRoot, at.slug);
  const refusal = pickRefusal(live ? stateOf(live.pane.agentStatus) : null);
  if (refusal || !live) return { ok: false, ...(refusal ?? NOT_LIVE) };
  const messages = live.pane.sessionId
    ? await readManagerTranscript(opts.readMessages, live.pane.sessionId, [live.pane.cwd, at.projectRoot])
    : [];
  const open = openQuestionIndex(messages);
  const question = open >= 0 ? pinnedQuestion(messages[open], open) : null;
  const option =
    question && typeof questionId === "string" && question.id === questionId
      ? question.options.find((o) => o.number === number)
      : undefined;
  if (!option) return QUESTION_CHANGED;
  // The state is judged again as the last step before typing: the manager may have started working (or been
  // blocked, or left herdr) while the transcript was read, and herdr refuses only a blocked agent. A pane that
  // is no longer the one whose transcript was read is `changed`. The window left is the lookup itself.
  const fresh = await liveManager(opts.herdr, at.projectRoot, at.slug);
  const lastRefusal = pickRefusal(fresh ? stateOf(fresh.pane.agentStatus) : null);
  if (lastRefusal || !fresh) return { ok: false, ...(lastRefusal ?? NOT_LIVE) };
  if (fresh.pane.paneId !== live.pane.paneId || fresh.pane.sessionId !== live.pane.sessionId) return QUESTION_CHANGED;
  const sentAt = now().toISOString();
  const sent = await opts.herdr.promptAgent(fresh.pane.paneId, option.reply);
  return sent.ok
    ? { ok: true, reply: option.reply, sentAt }
    : { ok: false, reason: "failed", message: `herdr did not send the pick: ${sent.error}` };
}

/** "Open in herdr": focuses the manager's pane (`herdr agent focus <pane id>`), found fresh by the join. */
export async function focusManager(key: unknown, herdr: HerdrPort): Promise<ManagerFocusResult> {
  const at = resolveManagerKey(key);
  if (!at) return { ok: false, reason: "unknown", message: unknownKey(key) };
  const live = await liveManager(herdr, at.projectRoot, at.slug);
  if (!live) return { ok: false, reason: "not-live", message: "This manager is not running in herdr." };
  const done = await herdr.focusPane(live.pane.paneId);
  return done.ok ? { ok: true } : { ok: false, reason: "failed", message: `herdr could not open it: ${done.error}` };
}

// ── 269: answering a recognised menu ─────────────────────────────────────────────────────────────

async function readScreen(herdr: HerdrPort, paneId: string): Promise<string | null> {
  try {
    return await herdr.readPane(paneId);
  } catch {
    return null;
  }
}

function isMenuButton(value: unknown): value is ManagerMenuButton {
  return typeof value === "string" && (MENU_BUTTONS as readonly string[]).includes(value);
}

/**
 * Presses one menu button (`approve`, `reject`, `allow`, `deny`) in the manager's pane through herdr. Right
 * before sending, the screen is read again: the send is refused, nothing pressed, when it differs from
 * `seenScreen` (what the page showed), when the manager is no longer blocked, when the menu is no longer
 * recognised, or when the button does not answer that menu. The keys come from the re-read screen
 * (`recogniseMenu`). The app writes no approval record: the human-review-gate hook signs it from the pick.
 */
export async function answerManagerMenu(
  key: unknown,
  button: unknown,
  seenScreen: unknown,
  opts: ManagerPageOptions
): Promise<ManagerAnswerResult> {
  const at = resolveManagerKey(key);
  if (!at) return { ok: false, reason: "unknown", message: unknownKey(key) };
  if (!isMenuButton(button))
    return { ok: false, reason: "unknown", message: `"${String(button)}" is not a menu button. Nothing was sent.` };
  const live = await liveManager(opts.herdr, at.projectRoot, at.slug);
  if (!live) return { ok: false, ...NOT_LIVE };
  if (stateOf(live.pane.agentStatus) !== "blocked")
    return {
      ok: false,
      reason: "not-blocked",
      message: "The manager is no longer waiting on a menu. Nothing was sent.",
    };
  const screen = await readScreen(opts.herdr, live.pane.paneId);
  if (screen === null || typeof seenScreen !== "string" || !sameScreen(screen, seenScreen))
    return {
      ok: false,
      reason: "changed",
      message: "The manager's screen changed since the page read it. Nothing was sent: check the new screen.",
    };
  const messages = live.pane.sessionId
    ? await readManagerTranscript(opts.readMessages, live.pane.sessionId, [live.pane.cwd, at.projectRoot])
    : [];
  const menu = recogniseMenu(screen, messages);
  if (!menu)
    return {
      ok: false,
      reason: "unrecognised",
      message: "The page does not recognise this menu any more. Nothing was sent: answer this in herdr.",
    };
  const keys = keysFor(menu, button);
  if (!keys)
    return {
      ok: false,
      reason: "wrong-button",
      message: `"${button}" does not answer this ${menu.kind} menu. Nothing was sent.`,
    };
  const sent = await opts.herdr.sendKeys(live.pane.paneId, keys);
  return sent.ok
    ? { ok: true, kind: menu.kind, button }
    : { ok: false, reason: "failed", message: `herdr did not press the keys: ${sent.error}` };
}

/**
 * The latest review file of the task the manager's pending approval question names (the task worktree's first),
 * for "Open review file". Re-derived from the key and the transcript: the renderer never passes a path.
 */
export async function managerReviewFile(key: unknown, opts: ManagerPageOptions): Promise<ManagerOpenReviewResult> {
  const at = resolveManagerKey(key);
  if (!at) return { ok: false, reason: "unknown", message: unknownKey(key) };
  const live = await liveManager(opts.herdr, at.projectRoot, at.slug);
  const sessionId = live?.pane.sessionId ?? recordedSessionId(at.projectRoot, at.slug);
  const messages = sessionId
    ? await readManagerTranscript(opts.readMessages, sessionId, [live?.pane.cwd ?? "", at.projectRoot])
    : [];
  const all = pendingToolUses(messages);
  const pending = all.length === 1 ? all[0] : undefined;
  const [marked] = pending?.name === "AskUserQuestion" ? parseEscalationAnswers(pending.input, undefined) : [];
  if (!marked) return { ok: false, reason: "none", message: "The manager is not asking for an approval." };
  const file = latestReviewFile(at.projectRoot, marked.task);
  return file
    ? { ok: true, path: file }
    : { ok: false, reason: "none", message: `No review file of ${marked.task} was found.` };
}

/** How `openManagerReview` opens a file: the folder its copies go in, and the OS opener (Electron's `shell.openPath`). */
export interface ReviewOpener {
  /** A folder no session can write (the app's userData); each open makes a fresh `0700` folder in it. */
  copyRoot: string;
  /** Resolves "" on success, or an error message. */
  openPath: (file: string) => Promise<string>;
}

/**
 * `269` `managers:openReview`: the task's latest review file (`managerReviewFile`), copied through its checked
 * descriptor into an app-owned file (`copyReviewFile`, cold review C2b), and that COPY handed to the opener. The
 * worker-writable path is never passed to the OS. The result's `path` is the review file (for display),
 * `opened` the copy. `none` when the file fails a check at copy time (swapped for a link, too big, gone).
 */
export async function openManagerReview(
  key: unknown,
  opts: ManagerPageOptions,
  opener: ReviewOpener
): Promise<ManagerOpenReviewResult> {
  const found = await managerReviewFile(key, opts);
  if (!found.ok) return found;
  const copy = copyReviewFile(found.path, opener.copyRoot);
  if (!copy)
    return {
      ok: false,
      reason: "none",
      message: `${found.path} is not a plain review file any more, or is too large. Nothing was opened.`,
    };
  const error = await opener.openPath(copy);
  return error
    ? { ok: false, reason: "failed", message: `Could not open ${found.path}: ${error}` }
    : { ok: true, path: found.path, opened: copy };
}
