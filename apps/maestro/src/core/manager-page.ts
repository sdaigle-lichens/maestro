// `268`: the manager page the rail links to. One manager's conversation (through the SDK's getSessionMessages,
// the injected `readMessages`), its open marked question, its herdr state and screen, and the two actions
// the page takes in herdr: a reply (`herdr agent prompt`, while the manager waits or works; `414`), a pick of
// the pinned question's option (only while it waits) and "Open in herdr" (`herdr agent focus`). Everything goes through managers.ts (the join, the transcript rules) and the
// injected `HerdrPort` (herdr-client.ts); nothing here spawns, and nothing follows the project open in the app.
// `435`: a key names an epic's manager or a non-epic manager (a session key, `<root>#session:<id>`); every call
// resolves it with `resolveManagerTarget` and finds the live pane again by the epic or the session.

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
  findLiveSessionManager,
  gitRootOf,
  isManagerText,
  joinCheckout,
  loneTaskScopesOf,
  managerKey,
  sessionIdOfSlug,
  sessionManagerName,
  storedNameRecord,
  taskRefs,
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
  type LoneTaskScope,
  type ManagerMessage,
  type ReadMessages,
  type SessionMatch,
} from "./managers.js";
import { mainCheckoutRoot } from "./worktree.js";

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
 * `435`: the manager a key names, as it stands now. `epic`: an epic of that project (an epic key; or a session key
 * whose session now manages one of its epics, then `key` is the epic's key). `session`: a non-epic manager, live
 * (`live`: the rail's join over `panes` finds it) or ended while a lone-task scope still records its session id.
 * `scopes` are its lone tasks, latest first.
 */
export type ManagerTarget =
  | { kind: "epic"; key: string; projectRoot: string; slug: string }
  | {
      kind: "session";
      key: string;
      projectRoot: string;
      slug: string;
      sessionId: string;
      live: SessionMatch | null;
      scopes: LoneTaskScope[];
    };

function safeEpicSessionId(projectRoot: string, slug: string): string | null {
  try {
    return readEpicState(projectRoot, slug)?.manager?.session_id ?? null;
  } catch {
    return null;
  }
}

/**
 * The manager `key` names, or null. Reads only. An epic key needs the epic to exist in that project. `435`: a session
 * key (`<main checkout root>#session:<session id>`) is accepted only when, in that main checkout, the session is
 * a live pane the rail's join makes a manager (an epic's, then answered as that epic; or a non-epic one), else an
 * epic records it as its manager (answered as that epic), else a lone-task scope records it (an ended session
 * manager, not live). Anything else (a worker, a pane no rule matches, an ended session no record names, herdr
 * unavailable for a manager with no task) is null. Strict on purpose: the target decides which pane gets typed text
 * and approval keys, and every action finds that pane again by the session (`livePaneOf`).
 */
export function resolveManagerTarget(key: unknown, panes: HerdrPane[] | null): ManagerTarget | null {
  if (typeof key !== "string") return null;
  const parsed = parseManagerKey(key);
  if (!parsed || !path.isAbsolute(parsed.projectRoot)) return null;
  const { projectRoot, slug } = parsed;
  const epics = listEpics(projectRoot);
  if (epics.includes(slug)) return { kind: "epic", key, projectRoot, slug };
  const sessionId = sessionIdOfSlug(slug);
  if (!sessionId || mainCheckoutRoot(projectRoot) !== projectRoot) return null;
  const epic = (epicSlug: string): ManagerTarget => ({
    kind: "epic",
    key: managerKey(projectRoot, epicSlug),
    projectRoot,
    slug: epicSlug,
  });
  const joined = panes ? joinCheckout(panes, projectRoot) : null;
  const asEpic = joined?.epics.find((m) => m.pane.sessionId === sessionId);
  if (asEpic) return epic(asEpic.slug);
  const live = joined?.sessions.find((s) => s.sessionId === sessionId) ?? null;
  if (live) return { kind: "session", key, projectRoot, slug, sessionId, live, scopes: live.scopes };
  const recordedEpic = epics.find((e) => safeEpicSessionId(projectRoot, e) === sessionId);
  if (recordedEpic) return epic(recordedEpic);
  const scopes = loneTaskScopesOf(projectRoot).filter((s) => s.sessionId === sessionId);
  return scopes.length > 0 ? { kind: "session", key, projectRoot, slug, sessionId, live: null, scopes } : null;
}

function unknownKey(key: unknown): string {
  return `No manager is known by "${String(key)}".`;
}

async function panesOf(herdr: HerdrPort): Promise<HerdrPane[] | null> {
  try {
    return await herdr.listPanes();
  } catch {
    return null;
  }
}

/**
 * The target's live pane in `panes`, found again by the join: an epic's by its slug, a session manager's by its
 * session id (`435`: never by a pane id kept from earlier). Null when not live.
 */
function livePaneOf(target: ManagerTarget, panes: HerdrPane[] | null): HerdrPane | null {
  if (!panes) return null;
  if (target.kind === "epic") return findLiveManager(panes, target.projectRoot, target.slug)?.pane ?? null;
  const live = findLiveSessionManager(panes, target.projectRoot, target.sessionId)?.pane ?? null;
  return live && live.sessionId === target.sessionId ? live : null;
}

/** The key's target and its live pane, from one fresh pane list. */
async function lookUp(
  key: unknown,
  herdr: HerdrPort
): Promise<{ target: ManagerTarget; panes: HerdrPane[] | null; pane: HerdrPane | null } | null> {
  const panes = await panesOf(herdr);
  const target = resolveManagerTarget(key, panes);
  return target ? { target, panes, pane: livePaneOf(target, panes) } : null;
}

/** The target's live pane, from a fresh pane list (the last lookup before a pick types). */
async function livePane(target: ManagerTarget, herdr: HerdrPort): Promise<HerdrPane | null> {
  return livePaneOf(target, await panesOf(herdr));
}

/** The session whose transcript the page reads: the live pane's, else the recorded one (an epic's, or the key's). */
function transcriptSession(target: ManagerTarget, pane: HerdrPane | null): string | null {
  if (pane?.sessionId) return pane.sessionId;
  return target.kind === "session" ? target.sessionId : safeEpicSessionId(target.projectRoot, target.slug);
}

/** `435`: a session manager's name and lone tasks for the page (live or ended); none for an epic manager. */
function identityOf(
  target: ManagerTarget,
  pane: HerdrPane | null
): { sessionName: string | null; tasks: ManagerPage["tasks"] } {
  if (target.kind === "epic") return { sessionName: null, tasks: [] };
  const git = pane ? gitRootOf(pane.cwd) : null;
  const stored = target.live?.stored ?? storedNameRecord([git ?? "", target.projectRoot], target.sessionId);
  return {
    sessionName: sessionManagerName(stored, target.scopes, pane?.title ?? null, target.sessionId),
    tasks: taskRefs(target.projectRoot, target.scopes),
  };
}

function plainQuestionsOff(projectRoot: string): boolean {
  try {
    return !resolveManagerPlainQuestions(readConfig(projectRoot));
  } catch {
    return true;
  }
}

/**
 * Everything the page draws for `key` (an epic key, or `435`'s session key), read fresh: herdr's panes, the
 * transcript (the pane's session, else the epic's recorded manager session or the key's session, when not live), the pinned
 * question, the screen of a blocked manager and the plain-questions hint. Never throws for herdr or a transcript.
 */
export async function loadManagerPage(key: unknown, opts: ManagerPageOptions): Promise<ManagerPageResult> {
  const found = await lookUp(key, opts.herdr);
  if (!found) return { ok: false, reason: "unknown", message: unknownKey(key) };
  const { target, panes, pane: livePane } = found;
  const { projectRoot, slug } = target;
  const live = livePane ? { pane: livePane } : null;
  const state = live ? stateOf(live.pane.agentStatus) : null;
  const sessionId = transcriptSession(target, livePane);
  const messages = sessionId
    ? await readManagerTranscript(opts.readMessages, sessionId, [live?.pane.cwd ?? "", projectRoot])
    : [];
  const who = identityOf(target, livePane);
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
    key: target.key,
    kind: target.kind,
    slug,
    sessionName: who.sessionName,
    tasks: who.tasks,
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
    plainQuestionsUngated: target.kind === "session" && target.scopes.length === 0,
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
  const found = await lookUp(key, herdr);
  if (!found) return { ok: false, reason: "unknown", message: unknownKey(key) };
  if (typeof text !== "string" || text.trim() === "")
    return { ok: false, reason: "empty", message: "Type a reply first. Nothing was sent." };
  const live = found.pane;
  const state = live ? stateOf(live.agentStatus) : null;
  const refusal = replyRefusal(state);
  if (refusal || !live || (state !== "waiting" && state !== "working")) return { ok: false, ...(refusal ?? NOT_LIVE) };
  const sentAt = now().toISOString();
  const sent = await herdr.promptAgent(live.paneId, text);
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
  const found = await lookUp(key, opts.herdr);
  if (!found) return { ok: false, reason: "unknown", message: unknownKey(key) };
  const { target, pane: live } = found;
  const refusal = pickRefusal(live ? stateOf(live.agentStatus) : null);
  if (refusal || !live) return { ok: false, ...(refusal ?? NOT_LIVE) };
  const messages = live.sessionId
    ? await readManagerTranscript(opts.readMessages, live.sessionId, [live.cwd, target.projectRoot])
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
  const fresh = await livePane(target, opts.herdr);
  const lastRefusal = pickRefusal(fresh ? stateOf(fresh.agentStatus) : null);
  if (lastRefusal || !fresh) return { ok: false, ...(lastRefusal ?? NOT_LIVE) };
  if (fresh.paneId !== live.paneId || fresh.sessionId !== live.sessionId) return QUESTION_CHANGED;
  const sentAt = now().toISOString();
  const sent = await opts.herdr.promptAgent(fresh.paneId, option.reply);
  return sent.ok
    ? { ok: true, reply: option.reply, sentAt }
    : { ok: false, reason: "failed", message: `herdr did not send the pick: ${sent.error}` };
}

/** "Open in herdr": focuses the manager's pane (`herdr agent focus <pane id>`), found fresh by the join. */
export async function focusManager(key: unknown, herdr: HerdrPort): Promise<ManagerFocusResult> {
  const found = await lookUp(key, herdr);
  if (!found) return { ok: false, reason: "unknown", message: unknownKey(key) };
  const live = found.pane;
  if (!live) return { ok: false, reason: "not-live", message: "This manager is not running in herdr." };
  const done = await herdr.focusPane(live.paneId);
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
  const found = await lookUp(key, opts.herdr);
  if (!found) return { ok: false, reason: "unknown", message: unknownKey(key) };
  if (!isMenuButton(button))
    return { ok: false, reason: "unknown", message: `"${String(button)}" is not a menu button. Nothing was sent.` };
  const { target, pane: live } = found;
  if (!live) return { ok: false, ...NOT_LIVE };
  if (stateOf(live.agentStatus) !== "blocked")
    return {
      ok: false,
      reason: "not-blocked",
      message: "The manager is no longer waiting on a menu. Nothing was sent.",
    };
  const screen = await readScreen(opts.herdr, live.paneId);
  if (screen === null || typeof seenScreen !== "string" || !sameScreen(screen, seenScreen))
    return {
      ok: false,
      reason: "changed",
      message: "The manager's screen changed since the page read it. Nothing was sent: check the new screen.",
    };
  const messages = live.sessionId
    ? await readManagerTranscript(opts.readMessages, live.sessionId, [live.cwd, target.projectRoot])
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
  const sent = await opts.herdr.sendKeys(live.paneId, keys);
  return sent.ok
    ? { ok: true, kind: menu.kind, button }
    : { ok: false, reason: "failed", message: `herdr did not press the keys: ${sent.error}` };
}

/**
 * The latest review file of the task the manager's pending approval question names (the task worktree's first),
 * for "Open review file". Re-derived from the key and the transcript: the renderer never passes a path.
 */
export async function managerReviewFile(key: unknown, opts: ManagerPageOptions): Promise<ManagerOpenReviewResult> {
  const found = await lookUp(key, opts.herdr);
  if (!found) return { ok: false, reason: "unknown", message: unknownKey(key) };
  const { target: at, pane: live } = found;
  const sessionId = transcriptSession(at, live);
  const messages = sessionId
    ? await readManagerTranscript(opts.readMessages, sessionId, [live?.cwd ?? "", at.projectRoot])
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
