// `268`: pure helpers behind the manager page (routes/manager.$key.tsx). No React, no IPC.

import type {
  ManagerAnswerResult,
  ManagerMenu,
  ManagerMenuButton,
  ManagerOpenReviewResult,
  ManagerPage,
  ManagerPageResult,
  ManagerPickResult,
  ManagerPinnedQuestion,
  ManagerQuestionOption,
  ManagerReplyResult,
  ManagerToolCall,
} from "../../../shared/ipc";
import { pendingMatchFor, rowMatchesPending, type PendingMatch } from "../../../core/reply-pending.js";
import { managerTaskLines, managerTitle } from "./managers";

/** The heading a collapsed tool-activity row shows: the count, then the distinct tool names in first-use order. */
export function toolActivitySummary(calls: ManagerToolCall[]): string {
  const names = [...new Set(calls.map((c) => c.name))];
  const count = calls.length === 1 ? "1 tool call" : `${calls.length} tool calls`;
  return names.length ? `${count}: ${names.join(", ")}` : count;
}

/** The one-word state the page header shows. */
export function managerStateLabel(page: ManagerPage): string {
  if (page.herdr === "unavailable") return "herdr isn't running";
  if (!page.live || page.state === null) return "Not running in herdr";
  if (page.state === "working") return "Working";
  if (page.state === "blocked") return "Blocked";
  // `445`: an approval menu recognised under herdr's `idle` or `done` (`needsPerson`): not "Waiting for you".
  return page.needsPerson ? APPROVAL_STATE_LABEL : "Waiting for you";
}

/** `445`: the header's state while an approval menu is recognised under herdr's `idle` or `done`. */
export const APPROVAL_STATE_LABEL = "Needs you: approve or reject";

/**
 * `445`: the disabled reply box's hint while an approval menu is recognised under herdr's `idle` or `done`: it
 * points at the buttons (main's `APPROVAL_MENU_OPEN` refusal, read as a hint).
 */
export const APPROVAL_MENU_HINT = "The manager is waiting on an approval menu: use Approve or Reject above.";

/** `445`: the line above a waiting manager's approval screen and buttons. */
export const APPROVAL_SECTION_TEXT = "The manager needs you: approve or reject below, or answer in herdr.";

/** `445`: the page shows a waiting manager's recognised approval menu (`needsPerson` under herdr `idle` or `done`). */
export function approvalWaiting(page: ManagerPage): boolean {
  return page.live && page.state === "waiting" && page.needsPerson;
}

/**
 * `435`: the hint for a session manager with no task: the plugin's plain-question gate does not cover it, so a
 * question may open a menu this page cannot answer.
 */
export const PLAIN_QUESTIONS_UNGATED_HINT =
  "This manager has no task yet, so its questions may open menus this page cannot answer. Answer those in herdr.";

/** `435`: the plain-questions hint the page shows, or null: the no-task case first, then the project setting. */
export function plainQuestionsHint(page: ManagerPage): string | null {
  if (page.plainQuestionsUngated) return PLAIN_QUESTIONS_UNGATED_HINT;
  return page.plainQuestionsOff ? PLAIN_QUESTIONS_OFF_HINT : null;
}

/**
 * `435`: the page header's words. Epic: "Epic manager" over the slug. Session: "Manager" over the session name,
 * then its tasks (the latest's number and title, the others' numbers).
 */
export function managerPageHeading(page: ManagerPage): { label: string; title: string; taskLines: string[] } {
  if (page.kind === "epic") return { label: "Epic manager", title: page.slug, taskLines: [] };
  return { label: "Manager", title: managerTitle(page), taskLines: managerTaskLines(page.tasks) };
}

/** `435`: the reply box's accessible label. */
export function replyBoxLabel(page: ManagerPage): string {
  return page.kind === "epic" ? `Reply to the manager of ${page.slug}` : `Reply to ${managerTitle(page)}`;
}

/**
 * `435`: the page shown when main no longer knows the key (an ended session recorded nowhere any more) while a page
 * is already on screen: its last conversation stays, it reads as not running, and nothing can be sent.
 */
export function notRunningPage(page: ManagerPage): ManagerPage {
  return {
    ...page,
    live: false,
    paneId: null,
    state: null,
    needsPerson: false,
    canReply: false,
    replyBlockedReason: "This manager is not running in herdr.",
    canPickOption: false,
    pickBlockedReason: "This manager is not running in herdr.",
    screen: null,
    menu: null,
  };
}

export type ManagerPageLoad =
  { status: "loading" } | { status: "error"; message: string } | { status: "ready"; page: ManagerPage; gone?: boolean };

/**
 * `435`: the page's next load state after a `managers:page` answer. A failed call keeps a page already on screen.
 * `unknown` with a page on screen keeps that page as not running (`gone`); with none, it is the error.
 */
export function nextPageLoad(
  prev: ManagerPageLoad,
  result: ManagerPageResult | { ok: false; error: string }
): ManagerPageLoad {
  if (result.ok) return { status: "ready", page: result.page };
  if ("error" in result) return prev.status === "ready" ? prev : { status: "error", message: result.error };
  if (prev.status === "ready")
    return prev.gone ? prev : { status: "ready", page: notRunningPage(prev.page), gone: true };
  return { status: "error", message: result.message };
}

/** The plain-questions-off hint, one line. */
export const PLAIN_QUESTIONS_OFF_HINT =
  "This project's manager_plain_questions is off: this manager's questions may open menus this page cannot answer. Answer those in herdr.";

/**
 * `414`: a message the page itself sent and herdr typed, shown as a waiting row until the transcript holds it.
 * Kept by the route in memory for its manager only while the page is open; main never stores it.
 */
export interface PendingReply {
  id: string;
  text: string;
  /** main's ISO time taken just before herdr typed it. */
  sentAt: string;
  /** The manager's state at send time: `working` means Claude Code holds the message until it reads it. */
  state: "waiting" | "working";
  /**
   * `454`: what the transcript row that replaces it must hold (`pendingFor`): a custom command's recorded form, or the
   * text itself. Absent: the text itself.
   */
  match?: PendingMatch;
  /**
   * `455`: a pick main has not answered yet: shown at once as "Sending…" (`SENDING_PICK_LABEL`) with the option's own
   * `reply`. It has no send time from main yet (`sentAt` is ""), so `unmatchedPendingReplies` never matches or drops
   * it; main's answer turns it into an ordinary waiting row (`confirmedPick`), a refusal or failure removes it.
   */
  sending?: boolean;
  /** `455`: the question a sending pick answers (`visiblePendingRows` reads it). */
  questionId?: string;
  /** `455`: when a sending pick started, this machine's ISO time (`visiblePendingRows` reads it). */
  pickedAt?: string;
}

/**
 * What the reply box says after a send. `ok`: the text was typed into the pane (the draft is cleared), with the
 * state and time main sent it at, for the waiting row. A refusal or a failed call keeps the draft and shows main's
 * ready-made sentence: only here does "Nothing was sent" appear.
 */
export function replyOutcome(
  result: ManagerReplyResult | { ok: false; error: string }
): { sent: true; state: "waiting" | "working"; sentAt: string } | { sent: false; message: string } {
  if (result.ok) return { sent: true, state: result.state, sentAt: result.sentAt };
  if ("error" in result) return { sent: false, message: `Nothing was sent: ${result.error}` };
  return { sent: false, message: result.message };
}

/**
 * `414`: what the pick list says after a pick. `ok`: main typed the option's `reply`. A refusal or a failed call
 * shows main's sentence (`changed`: the question moved on; the page reloads either way).
 */
export function pickOutcome(
  result: ManagerPickResult | { ok: false; error: string }
): { sent: true; reply: string; sentAt: string } | { sent: false; message: string } {
  if (result.ok) return { sent: true, reply: result.reply, sentAt: result.sentAt };
  if ("error" in result) return { sent: false, message: `Nothing was sent: ${result.error}` };
  return { sent: false, message: result.message };
}

/**
 * The reply box's state line, or null when there is nothing to say (the manager waits or works: `440`, a working
 * manager is shown by the conversation's "Working…" row instead). Otherwise it says why the box is disabled. Never
 * `page.replyBlockedReason`: those are the words of a refused send ("Nothing was sent"), which read as a failure
 * when nothing was tried. "Nothing was sent" appears only after a send that failed or was refused (`replyOutcome`).
 */
export function replyHint(page: ManagerPage): string | null {
  if (page.canReply) return null;
  if (page.state === "blocked") return "The manager is blocked on a prompt: answer it in herdr.";
  if (approvalWaiting(page)) return APPROVAL_MENU_HINT;
  if (!page.live || page.state === null) return "This manager is not running in herdr.";
  return "The manager can't take a reply right now.";
}

/**
 * `414`: why the pinned question's options can't be picked right now, or null when they can. Like `replyHint`,
 * never `page.pickBlockedReason` (a refused pick's words).
 */
export function pickHint(page: ManagerPage): string | null {
  if (page.canPickOption) return null;
  if (page.live && page.state === "working")
    return "The manager is working: pick an option once it has finished its turn.";
  if (page.state === "blocked") return "The manager is blocked on a prompt: answer it in herdr.";
  if (!page.live || page.state === null) return "This manager is not running in herdr.";
  // `436`: a waiting manager whose options main still disables (herdr names no waiting status, or a menu waits in
  // the transcript): main's reason, without the "Nothing was sent" of a refused send.
  return (
    (page.pickBlockedReason && hintFromRefusal(page.pickBlockedReason)) || "The options can't be picked right now."
  );
}

/**
 * `436`: a refusal sentence read as a hint: "Nothing was sent" (and its colon or full stop) is dropped and the word
 * after it capitalised, so "herdr does not say whether the manager is waiting. Nothing was sent: answer in herdr."
 * reads "herdr does not say whether the manager is waiting. Answer in herdr." (the first word keeps its case: herdr
 * is lower case). Empty when nothing else is left.
 */
export function hintFromRefusal(message: string): string {
  return message
    .replace(/\s*Nothing was sent[:.]?\s*/g, " ")
    .trim()
    .replace(/([.!?]\s+)([a-z])/g, (_m, lead: string, c: string) => lead + c.toUpperCase());
}

/**
 * `436`: the options the pick list shows: only the pinned question's own. A newer marked question with no options
 * shows none, never an earlier question's (the list is also keyed by the question id). Empty with no pinned question.
 */
export function pinnedOptions(page: Pick<ManagerPage, "pinnedQuestion">): ManagerQuestionOption[] {
  return page.pinnedQuestion?.options ?? [];
}

/**
 * `414`: the waiting rows still to show. Each pending reply is matched, oldest send first and one to one, with the
 * first transcript `user` row not yet matched whose trimmed text equals its trimmed text and whose `at` is not
 * before its `sentAt`; a matched reply is shown by that row and dropped here, so a message never shows twice.
 * A row with no `at` matches nothing: it could be an older identical message.
 * `441`: a message the manager absorbed mid-turn is now such a `user` row too (main reads the transcript's
 * `queued_command` entry; its `at` is a Claude Code time for that entry, taken after main's `sentAt`), so the same
 * match replaces its waiting row. Two identical sends need two rows, so each shows until its own row comes. A
 * message still queued when the turn ends is recorded as an ordinary prompt instead and main shows no absorbed row
 * for it, so its one row replaces the waiting row. Rows are display only: this match never answers a question.
 * `454`: a reply's `match` (`pendingFor`) decides the row: a custom command waits for its recorded form in any
 * user-side row; plain text waits for a row of `textKinds` (the manager's `user` rows; a worker's or other session's
 * mid-turn rows too, `SESSION_TEXT_ROW_KINDS`). Every other rule above is unchanged.
 */
export function unmatchedPendingReplies(
  entries: readonly PendingRowSource[],
  pending: PendingReply[],
  textKinds: readonly string[] = MANAGER_TEXT_ROW_KINDS
): PendingReply[] {
  const { matched } = matchPendingRows(entries, pending, textKinds);
  return pending.filter((p) => !matched.has(p.id));
}

/** The one-to-one match behind `unmatchedPendingReplies`: the matched replies' ids and the entry indexes they used. */
function matchPendingRows(
  entries: readonly PendingRowSource[],
  pending: PendingReply[],
  textKinds: readonly string[]
): { matched: Set<string>; used: Set<number> } {
  const used = new Set<number>();
  // `455`: a pick still sending has no `sentAt`: it is never matched here, so it stays until main answers.
  const order = pending.filter((p) => !p.sending).sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt));
  const matched = new Set<string>();
  for (const p of order) {
    const sent = Date.parse(p.sentAt);
    const match: PendingMatch = p.match ?? { kind: "text", text: p.text.trim() };
    const kinds = match.kind === "text" ? textKinds : COMMAND_ROW_KINDS;
    const at = entries.findIndex(
      (e, i) =>
        !used.has(i) &&
        kinds.includes(e.kind) &&
        typeof e.text === "string" &&
        e.at !== undefined &&
        Date.parse(e.at) >= sent &&
        rowMatchesPending(e.text, match)
    );
    if (at >= 0) {
      used.add(at);
      matched.add(p.id);
    }
  }
  return { matched, used };
}

/** `454`: a conversation row as the waiting-row match reads it (a manager's or a worker's or other session's entry). */
export interface PendingRowSource {
  kind: string;
  text?: string;
  at?: string;
}

/** `414`: the manager's rows a plain sent text can turn into: the person's own (`user`). */
export const MANAGER_TEXT_ROW_KINDS: readonly string[] = ["user"];

/**
 * `454`: a worker's tab and an other session's page: a plain sent text also turns into a mid-turn row whose author is
 * not proven (`input`, `unattributed`), since the app cannot prove who typed it either.
 */
export const SESSION_TEXT_ROW_KINDS: readonly string[] = ["user", "input", "unattributed"];

/** `454`: the rows a custom command's recorded form can be (a harness-tagged turn is never a `user` row's text). */
const COMMAND_ROW_KINDS: readonly string[] = ["user", "input", "unattributed"];

/** `414`: what a reply box or pick list hands the route after main typed it: the route adds the waiting row. */
export type SentText = Omit<PendingReply, "id" | "match">;

/**
 * `454`: the waiting row of a sent text, or null when it gets none. `customNames`: the custom commands' and skills'
 * names the box's `/` list offers. A slash text naming one waits for its recorded command (same name and arguments);
 * any other slash text (a built-in such as `/clear`) gets no row once main typed it; other text waits for itself.
 */
export function pendingFor(
  sent: SentText,
  customNames: readonly string[]
): (SentText & { match: PendingMatch }) | null {
  const match = pendingMatchFor(sent.text, customNames);
  return match ? { ...sent, match } : null;
}

/** `454`: the custom names a reply box's completions offer after `/` (none while they load or failed). */
export function customSlashNames(completions: { slash: readonly { name: string }[] } | null | undefined): string[] {
  return completions ? completions.slash.map((e) => e.name) : [];
}

/**
 * `414`: the label under a waiting row: only what is known. `440`: one short label whatever the state at send time:
 * the message was sent, and nothing has confirmed it was read yet. It never says the manager read it, and never that
 * it is still unread: a message absorbed mid-turn shows as read only once its row reaches the page (`441`), at the
 * next rail refresh, and one with no readable text (an image) never gets a row.
 */
export function pendingReplyLabel(p: PendingReply): string {
  return p.sending ? SENDING_PICK_LABEL : PENDING_REPLY_LABEL;
}

/** `455`: a pick's row while main has not answered it yet. */
export const SENDING_PICK_LABEL = "Sending…";

/**
 * `455`: the waiting rows the manager's chat shows: `unmatchedPendingReplies`, less a sending pick whose answer the
 * transcript already shows, so the text shows once even when the transcript row arrives before main's answer. That
 * row is a `user` row with the same trimmed text, not already taken by a waiting row, that comes after the picked
 * question's own entry; with that entry not among `entries` (cut out of the newest, or a read older than the
 * question), one whose `at` is not before the pick started (`pickedAt`, this machine's clock). Assumes one clock:
 * the manager runs in the local herdr on the app's own machine, so main's `sentAt` and the transcript's time follow
 * that clock (the epic covers only such managers; a manager on another clock could show the text twice or hide it
 * early). Display only: the row stays in the route's state until main answers.
 */
export function visiblePendingRows(
  entries: readonly (PendingRowSource & { id: string })[],
  pending: PendingReply[]
): PendingReply[] {
  const { matched, used } = matchPendingRows(entries, pending, MANAGER_TEXT_ROW_KINDS);
  return pending.filter((p) => {
    if (matched.has(p.id)) return false;
    if (!p.sending) return true;
    const asked = p.questionId === undefined ? -1 : entries.findIndex((e) => e.id === p.questionId);
    const picked = p.pickedAt === undefined ? NaN : Date.parse(p.pickedAt);
    const text = p.text.trim();
    const answered = entries.findIndex(
      (e, i) =>
        !used.has(i) &&
        MANAGER_TEXT_ROW_KINDS.includes(e.kind) &&
        typeof e.text === "string" &&
        e.text.trim() === text &&
        (asked >= 0 ? i > asked : e.at !== undefined && Date.parse(e.at) >= picked)
    );
    if (answered < 0) return true;
    used.add(answered);
    return false;
  });
}

/**
 * `455`: a sending pick's row once main typed it: the waiting row of the text and time main returned (`pendingFor`),
 * same id, so the conversation reads it as the same row. Null when that text gets no waiting row.
 */
export function confirmedPick(row: PendingReply, sent: SentText, customNames: readonly string[]): PendingReply | null {
  const next = pendingFor(sent, customNames);
  return next ? { ...next, id: row.id } : null;
}

/** `440`: the waiting row's label. */
export const PENDING_REPLY_LABEL = "Sent · not confirmed as read";

/** Whether the send button is usable: the manager can take a reply and there is something to send. */
export function canSendReply(page: ManagerPage | null, text: string, sending: boolean): boolean {
  return !!page && page.canReply && !sending && text.trim() !== "";
}

/**
 * `434`: the one info style the open question's conversation message and its pick list share, from the theme's
 * primary tokens (readable in light and dark themes). Never amber or a warning colour: a question is not a warning.
 */
export const QUESTION_INFO_CLASSES = "border-maestro-primary bg-maestro-primary-subtle";

/**
 * `434`: the highlighted option row in the pick list. A stronger tint than `QUESTION_INFO_CLASSES`'s background
 * (both tokens are opaque), so the Up/Down highlight stays visible on the section around it in both themes.
 */
export const QUESTION_OPTION_SELECTED_CLASS = "bg-maestro-primary-subtle-hover";

/**
 * `434`: the text a conversation entry shows. The pinned question's own entry (same id) leaves out its numbered
 * options while they are shown as the pick list above the reply box (`displayText`, invitation line kept). Every
 * other entry, a pinned question with no parsed options, and a question no longer pinned (answered) show their
 * full text, so the history keeps what each number meant.
 */
export function conversationEntryText(
  entry: { id: string; text: string },
  pinned: ManagerPinnedQuestion | null,
  optionsShown = true
): string {
  // `455`: while a pick hid the list (`optionsShown` false), the message shows its options again.
  if (!optionsShown || !pinned || entry.id !== pinned.id || pinned.options.length === 0) return entry.text;
  return pinned.displayText;
}

/** `434`: whether a conversation entry is the pinned question's message (it takes `QUESTION_INFO_CLASSES`). */
export function isPinnedQuestionEntry(entry: { id: string }, pinned: ManagerPinnedQuestion | null): boolean {
  return !!pinned && entry.id === pinned.id;
}

/**
 * `434`: the question text shown above the reply box, or null when none is. Null while the question's message is
 * among the page's entries: the conversation shows it, and only the pick list sits above the box. When the page
 * cut it out of the newest entries, its text shows above the pick list (`displayText`), or its full text when it
 * has no options, so the user never answers a question they cannot see.
 */
export function pinnedQuestionTextAboveBox(page: Pick<ManagerPage, "entries" | "pinnedQuestion">): string | null {
  const q = page.pinnedQuestion;
  if (!q || page.entries.some((e) => e.id === q.id)) return null;
  return q.options.length > 0 ? q.displayText : q.text;
}

/** `269`: the label each menu button shows. */
export const MENU_BUTTON_LABELS: Record<ManagerMenuButton, string> = {
  approve: "Approve",
  reject: "Reject",
  allow: "Allow once",
  deny: "Deny",
};

/** `269`: the card's heading for a recognised menu. */
export function menuHeading(menu: ManagerMenu): string {
  return menu.kind === "approval"
    ? `Approval asked for task ${menu.task}${menu.stop ? ` (${menu.stop})` : ""}`
    : `Permission asked to use ${menu.tool}`;
}

/**
 * `269`: the menu card the page shows, or null when it shows none (then only the read-only screen and "answer
 * this in herdr"). Buttons need a blocked manager (`445`: or a waiting one with a recognised approval menu), a
 * recognised menu and the screen it was read from, since that screen is what an answer is checked against.
 */
export function menuCard(page: ManagerPage): { menu: ManagerMenu; screen: string } | null {
  // `445`: also a waiting manager's approval menu (`needsPerson`); main sets a permission menu only when blocked.
  if (!page.menu || page.screen === null) return null;
  if (page.state !== "blocked" && !(approvalWaiting(page) && page.menu.kind === "approval")) return null;
  return { menu: page.menu, screen: page.screen };
}

/** `269`: whether a menu button is usable: a card is shown and no answer is in flight. */
export function canAnswerMenu(page: ManagerPage | null, sending: boolean): boolean {
  return !!page && !sending && menuCard(page) !== null;
}

/**
 * `269`: what the page says after a menu button. Every outcome reloads the page (the menu is gone, or the
 * screen moved on); nothing is ever retried. `ok` names the pressed button; a refusal or a failed call shows
 * main's sentence (`changed`: the screen differs from the one shown).
 */
export function answerOutcome(
  result: ManagerAnswerResult | { ok: false; error: string }
): { pressed: true; message: string } | { pressed: false; message: string } {
  if (result.ok) return { pressed: true, message: `${MENU_BUTTON_LABELS[result.button]} was pressed in herdr.` };
  if ("error" in result) return { pressed: false, message: `Nothing was sent: ${result.error}` };
  return { pressed: false, message: result.message };
}

/** `269`: the line shown after "Open review file": null when it opened, else why not. */
export function openReviewOutcome(result: ManagerOpenReviewResult | { ok: false; error: string }): string | null {
  if (result.ok) return null;
  if ("error" in result) return `Could not open the review file: ${result.error}`;
  return result.message;
}

/**
 * `362`: the option the pinned question's list highlights. The highlight is kept as an option number, since the
 * page reloads on every rail push with fresh option objects; a number the options no longer hold falls back to
 * the first option. Null when there are no options.
 */
export function highlightedOption(
  options: ManagerQuestionOption[],
  highlight: number | null
): ManagerQuestionOption | null {
  return options.find((o) => o.number === highlight) ?? options[0] ?? null;
}

/**
 * `362`: the option number the highlight moves to on Up or Down in the list: one step, stopping at the ends (no
 * wrap, as a Claude Code menu). Any other key leaves it where it is. Null when there are no options.
 */
export function moveOptionHighlight(
  options: ManagerQuestionOption[],
  highlight: number | null,
  key: string
): number | null {
  const current = highlightedOption(options, highlight);
  if (!current) return null;
  const at = options.indexOf(current);
  const step = key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0;
  return options[Math.min(options.length - 1, Math.max(0, at + step))].number;
}

/**
 * `362`: whether an option pick may be sent. `414`: its own rule, `page.canPickOption` (live and waiting only), not
 * the reply box's, so a click never answers a question that may be outdated while the manager works. Main judges
 * it again at send time.
 */
export function canPickOption(page: ManagerPage | null, sending: boolean): boolean {
  return !!page && page.canPickOption && !sending;
}
