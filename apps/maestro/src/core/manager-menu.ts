// `269`: the manager page answers the two menus it recognises with buttons. This module is the pure half: it
// reads a blocked manager's screen (`herdr agent read`) and its transcript, and says which menu is open and
// which keys pick each answer. The keys come from the precondition recorded in the task (Claude Code v2.1.352,
// herdr 0.9.5): a single digit picks a numbered option at once, no Enter; `esc` denies a tool permission
// prompt. The digits are read from the screen's numbered lines, never fixed: a permission prompt's list length
// varies. Anything this module cannot classify with certainty is unrecognised: no buttons, no keys.
//
// The app never writes an approval record: an Approve here is a real menu pick, and the existing
// human-review-gate hook signs the record from it exactly as when the user picks in herdr.
//
// `445`: an approval menu is looked for under herdr's `blocked`, `idle` or `done` (herdr said `idle` or `done`,
// never `blocked`, in every reading taken while a real approval menu was open) and judged on the CLOSING block of
// the screen only (`approvalMenuBlock`): text above the block, such as the manager's own numbered question, is
// ignored. A permission prompt is looked for under `blocked` only. `450`: when the screen ends with a prompt block of
// the recorded shape (`permissionPromptBlock`, `.claude/maestro-tasks/notes/permission-prompt-screen.md`), that block
// alone is judged; with no recorded footer on the screen, the `269` whole-screen rule (`menuOptions`) still applies.
// Layout recorded on Claude Code 2.1.358 / herdr 0.9.5 (`.claude/maestro-tasks/notes/approval-menu-screen.md`);
// the keys were last checked on Claude Code 2.1.352 / herdr 0.9.5.
//
// `459`: with SEVERAL calls waiting (on every page), only a Bash prompt in the recorded block gets buttons, and only
// when its whole command equals the command of exactly one waiting call (`severalCallsPermission`). A worker's tab and
// an other session's page answer permission prompts too (`recogniseSessionPrompt`, `sessionPromptView`): the
// recorded block only, never the whole-screen rule, never an approval or a question. The closing block alone
// (`promptBlockText`) is compared with what the page showed there and on the manager's page with several calls.

import fs from "node:fs";
import path from "node:path";

import type { ManagerMenu, ManagerMenuButton, SessionPrompt } from "./contracts.js";
import { openCheckedFile } from "./descriptor-check.js";
import { REVIEW_FILE_PATTERN } from "./human-review-gate.js";
import { parseEscalationAnswers } from "./manager-approval.js";
import { isUserReply, type ManagerMessage } from "./managers.js";
import { TASKS_SUBDIR } from "./tasks.js";
import { worktreePathFor } from "./worktree.js";

/** One numbered option line of a menu on the screen. */
export interface MenuOption {
  /** The digit(s) that pick it (`"1"`). */
  digit: string;
  /** The option's text, without the number, the cursor or a box border. */
  label: string;
  /** The line carries the selection cursor (`❯` or `›`; never `>`, which quoted text uses). */
  cursor: boolean;
}

/** A menu this module recognised, with the keys each of its buttons sends. */
export type RecognisedMenu =
  | {
      kind: "approval";
      /** The task file named by the pending question's approval-escalation marker. */
      task: string;
      stop: string;
      /** The marked question as asked. */
      question: string;
      keys: { approve: string[]; reject: string[] };
    }
  | {
      kind: "permission";
      /** The tool the pending call is for (`Bash`, `Edit`, ...). */
      tool: string;
      keys: { allow: string[]; deny: string[] };
    };

export const MENU_BUTTONS: readonly ManagerMenuButton[] = ["approve", "reject", "allow", "deny"];

/**
 * A numbered option line: optional box border and spaces, an optional cursor (`❯` or `›`), the number, a dot,
 * the label, an optional closing border. `│ ❯ 1. Approve` and `   4. No` match; `1) x`, `1.x` do not. A `>`
 * is never a cursor (`269` cold review C1: a quoted line in a description must not pass for the selection).
 */
const OPTION_LINE = /^[\s│┃|]*?(?:([❯›])\s*)?(\d{1,2})\.\s+(\S.*?)\s*[│┃|]?\s*$/;

/**
 * The menu at the bottom of `screen`, failing closed (`269` cold review C1: numbered lines inside an option's
 * description or quoted text must never form or bend the menu). Over EVERY numbered line on the screen:
 *
 * - exactly one line is numbered `1.` (a second `1.` run is refused, wherever it is);
 * - from that line on, the numbered lines go `2.`, `3.`, ... with no gap, repeat or extra number (other
 *   lines, such as a description, may sit between them), and there are at least two;
 * - exactly one numbered line on the whole screen carries the cursor, and it is in the run.
 *
 * Numbered lines above the `1.` line (conversation text numbered from 2 up) are ignored. Null otherwise.
 */
export function menuOptions(screen: string): MenuOption[] | null {
  const numbered: MenuOption[] = [];
  for (const line of screen.split(/\r?\n/)) {
    const m = OPTION_LINE.exec(line);
    if (m) numbered.push({ digit: m[2] as string, label: (m[3] as string).trim(), cursor: m[1] !== undefined });
  }
  const firsts = numbered.filter((o) => Number(o.digit) === 1);
  if (firsts.length !== 1) return null;
  const run = numbered.slice(numbered.indexOf(firsts[0] as MenuOption));
  if (run.length < 2 || run.some((o, i) => Number(o.digit) !== i + 1)) return null;
  if (numbered.filter((o) => o.cursor).length !== 1) return null;
  return run.some((o) => o.cursor) ? run : null;
}

/** `436`: what the menu check before a typed reply or pick found on the screen. */
export type ScreenMenuCheck = "menu" | "no-menu" | "cannot-tell";

/** A horizontal rule line of Claude Code's input box, plain or with a title (`──── maestro-mgr ─`). */
const RULE_LINE = /^\s*─{3,}(?:\s+\S.*?\s+─+)?\s*$/;
/** The input box's prompt line: the prompt mark alone or before draft text. */
const PROMPT_LINE = /^\s*[❯›](?:\s.*)?$/;
/** The most lines below the input box (Claude Code's status lines) that still count as the box being last. */
const STATUS_LINES_MAX = 4;
/** The most draft lines inside the input box. */
const BOX_LINES_MAX = 12;

/**
 * Whether the LAST thing on the screen is Claude Code's input box: a rule, a prompt line, any draft lines, a rule,
 * then at most a few non-empty status lines, none of them numbered. Claude Code draws no input box while a menu
 * (an `AskUserQuestion` or a permission prompt) is open: the menu takes its place.
 */
function inputBoxIsLast(lines: string[]): boolean {
  let end = lines.length - 1;
  let below = 0;
  while (end >= 0 && !RULE_LINE.test(lines[end] as string)) {
    const line = lines[end] as string;
    if (line.trim() !== "") {
      below += 1;
      if (below > STATUS_LINES_MAX || OPTION_LINE.test(line)) return false;
    }
    end -= 1;
  }
  if (end < 2) return false;
  for (let top = end - 1; top >= 0 && end - top <= BOX_LINES_MAX + 1; top -= 1) {
    const line = lines[top] as string;
    if (!RULE_LINE.test(line)) continue;
    if (top + 1 >= end || !PROMPT_LINE.test(lines[top + 1] as string)) return false;
    // A menu drawn between two rules (its cursor option right under the top rule) is not the box: what sits
    // between the rules must not read as a menu. A lone draft such as "❯ 2. No, wait" is no menu (`menuOptions`
    // needs a `1.` run of two or more); a draft typed as a numbered list with the mark on `1.` is refused (fails
    // closed).
    return menuOptions(lines.slice(top + 1, end).join("\n")) === null;
  }
  return false;
}

/**
 * `436` Part B: whether a menu is open on `screen`, judged before the page types a reply or a pick. Three results,
 * failing closed:
 *
 * - `no-menu`: the input box is the last thing on the screen (`inputBoxIsLast`); a numbered pick echoed above it
 *   or a numbered question in the conversation does not matter;
 * - `menu`: otherwise, a menu `menuOptions` reads, or any numbered line with a selection cursor;
 * - `cannot-tell`: anything else. The page types nothing on `menu` or `cannot-tell`.
 *
 * `menuOptions` is shared with the permission buttons (`recogniseMenu`) and stays as it was (`445`: approvals are
 * judged on the closing block instead). A menu can still open between this check and the typing: the window is
 * reduced, not closed.
 */
export function screenMenuCheck(screen: string): ScreenMenuCheck {
  const lines = screen.split(/\r?\n/);
  if (inputBoxIsLast(lines)) return "no-menu";
  if (menuOptions(screen) !== null) return "menu";
  return lines.some((line) => OPTION_LINE.exec(line)?.[1] !== undefined) ? "menu" : "cannot-tell";
}

/** A tool call of the manager itself, from its transcript. */
export interface PendingToolUse {
  id: string;
  name: string;
  input: unknown;
}

function blocks(message: unknown): Record<string, unknown>[] {
  if (!message || typeof message !== "object") return [];
  const content = (message as Record<string, unknown>).content;
  return Array.isArray(content)
    ? content.filter((b): b is Record<string, unknown> => !!b && typeof b === "object")
    : [];
}

/**
 * Every tool call of the manager itself that has no result yet and was made after the person's last typed reply,
 * oldest first. Subagents' calls are left out.
 */
export function pendingToolUses(messages: ManagerMessage[]): PendingToolUse[] {
  const answered = new Set<string>();
  for (const m of messages) {
    if (m.type !== "user") continue;
    for (const b of blocks(m.message))
      if (b.type === "tool_result" && typeof b.tool_use_id === "string") answered.add(b.tool_use_id);
  }
  let pending: PendingToolUse[] = [];
  for (const m of messages) {
    if (isUserReply(m)) pending = [];
    if (m.type !== "assistant" || m.parent_tool_use_id) continue;
    for (const b of blocks(m.message)) {
      if (b.type !== "tool_use" || typeof b.id !== "string" || typeof b.name !== "string") continue;
      if (!answered.has(b.id)) pending.push({ id: b.id, name: b.name, input: b.input });
    }
  }
  return pending;
}

/** `436`: the manager's own `AskUserQuestion` waits for its answer in this read (a menu it asked through). */
export function hasPendingQuestionMenu(messages: ManagerMessage[]): boolean {
  return pendingToolUses(messages).some((p) => p.name === "AskUserQuestion");
}

/**
 * The manager's newest tool call that has no result yet and was made after the person's last typed reply:
 * what a blocked manager is waiting on. Subagents' calls are left out. Null when every call has its result.
 */
export function pendingToolUse(messages: ManagerMessage[]): PendingToolUse | null {
  return pendingToolUses(messages).at(-1) ?? null;
}

/** The one question of an `AskUserQuestion` input, or null when it has none or several. */
function onlyQuestion(input: unknown): Record<string, unknown> | null {
  const questions = (input as { questions?: unknown } | null | undefined)?.questions;
  if (!Array.isArray(questions) || questions.length !== 1) return null;
  const q = questions[0];
  return q && typeof q === "object" ? (q as Record<string, unknown>) : null;
}

/** The option labels of a question as asked, in order, or null when any option has no string label. */
function askedLabels(question: Record<string, unknown>): string[] | null {
  const options = question.options;
  if (!Array.isArray(options) || options.length === 0) return null;
  const labels = options.map((o) =>
    typeof o === "string" ? o : o && typeof o === "object" ? (o as Record<string, unknown>).label : null
  );
  return labels.every((l): l is string => typeof l === "string" && l.trim() !== "")
    ? labels.map((l) => l.trim())
    : null;
}

/** The option Claude Code adds after a question's own options. */
export const TYPE_SOMETHING_ELSE = "Type something else";

/** `445`: the footer under a question's menu (recorded on Claude Code 2.1.358). */
export const APPROVAL_MENU_FOOTER = "↑/↓ to navigate · enter to select · esc to cancel";
/** `445`: the plain rule a question's menu block opens with. */
const BLOCK_TOP_RULE = /^\s*─{3,}\s*$/;
/** `445`: the one closing rule allowed after the footer: a rule with one name in it (`──── maestro-mgr-0000 ─`). */
const CLOSING_RULE = /^\s*─{3,} [^\s─]+ ─+\s*$/;
/** `445`: a line of the question's own text in the block: a bar, then the text. */
const QUESTION_LINE = /^\s*│(?: (.*))?$/;
/** `445`: a line whose first mark (after borders and spaces) is a selection cursor. */
const CURSOR_START = /^[\s│┃|]*[❯›]/;

const isBlank = (line: string | undefined): boolean => line !== undefined && line.trim() === "";
const withoutSpace = (text: string): string => text.replace(/\s+/g, "");

/**
 * `445`: the numbered options of the menu block `question` opens at the END of `screen`, failing closed (null).
 * The screen must end, from the bottom up, with:
 *
 * - only blank lines and at most one closing rule with a name in it (the session's, as recorded);
 * - the footer `APPROVAL_MENU_FOOTER`, then only blank lines above it;
 * - the option lines: a numbered line first, then numbered lines and their description lines (indented, never
 *   numbered, never blank, never a bar or a cursor); the numbered lines go `1.`, `2.`, ... with exactly one cursor;
 * - above them, after any blank lines, the question's own lines (`│ text`), none numbered or with a cursor, whose
 *   text equals `question.question` with all whitespace ignored (wrapping may break a long word);
 * - any blank lines, then `Ask · <header>` (the question's header), right under the block's top rule: the nearest
 *   plain rule above the footer.
 *
 * Text above the top rule is ignored, whatever it holds. Labels and order are checked by `approvalKeys`. An unclear
 * start or end (no footer, no top rule, no `Ask` line, other text after the footer) is null.
 */
export function approvalMenuBlock(screen: string, question: Record<string, unknown>): MenuOption[] | null {
  const asked = typeof question.question === "string" ? question.question : "";
  const header = typeof question.header === "string" ? question.header.trim() : "";
  if (withoutSpace(asked) === "" || header === "") return null;
  const lines = screen.split(/\r?\n/);
  let end = lines.length - 1;
  while (isBlank(lines[end])) end -= 1;
  if (end >= 0 && CLOSING_RULE.test(lines[end] as string)) end -= 1;
  while (isBlank(lines[end])) end -= 1;
  const footer = end;
  if (footer < 0 || (lines[footer] as string).trim() !== APPROVAL_MENU_FOOTER) return null;
  let top = footer - 1;
  while (top >= 0 && !BLOCK_TOP_RULE.test(lines[top] as string)) top -= 1;
  if (top < 0 || (lines[top + 1] ?? "").trim() !== `Ask · ${header}`) return null;
  const block = lines.slice(top + 2, footer);
  let i = 0;
  while (isBlank(block[i])) i += 1;
  const questionText: string[] = [];
  for (; i < block.length; i += 1) {
    const line = block[i] as string;
    const m = QUESTION_LINE.exec(line);
    if (!m) break;
    if (OPTION_LINE.test(line) || CURSOR_START.test(line)) return null;
    questionText.push(m[1] ?? "");
  }
  if (questionText.length === 0 || withoutSpace(questionText.join(" ")) !== withoutSpace(asked)) return null;
  while (isBlank(block[i])) i += 1;
  let last = block.length - 1;
  while (last >= i && isBlank(block[last])) last -= 1;
  const options: MenuOption[] = [];
  for (let j = i; j <= last; j += 1) {
    const line = block[j] as string;
    const m = OPTION_LINE.exec(line);
    if (m) {
      options.push({ digit: m[2] as string, label: (m[3] as string).trim(), cursor: m[1] !== undefined });
      continue;
    }
    // A description line: under a numbered line, indented, not blank, no bar, no cursor.
    if (options.length === 0 || !/^\s+\S/.test(line) || QUESTION_LINE.test(line) || CURSOR_START.test(line))
      return null;
  }
  if (options.length < 2 || options.some((o, n) => Number(o.digit) !== n + 1)) return null;
  if (options.filter((o) => o.cursor).length !== 1) return null;
  // Nothing may follow Claude Code's own last option: it has no description.
  if (!OPTION_LINE.test(block[last] as string)) return null;
  return options;
}

/**
 * The approval keys, from the question as ASKED (`269` cold review C1): Approve is the position of the one
 * option whose label starts with `Approve`, plus 1; Reject the same. Only when the screen's menu lists exactly
 * those labels, in that order, followed by Claude Code's `Type something else` and nothing more. Else null.
 */
function approvalKeys(
  question: Record<string, unknown>,
  options: MenuOption[]
): { approve: string[]; reject: string[] } | null {
  const asked = askedLabels(question);
  if (!asked) return null;
  const onScreen = options.map((o) => o.label);
  const expected = [...asked, TYPE_SOMETHING_ELSE];
  if (onScreen.length !== expected.length || onScreen.some((l, i) => l !== expected[i])) return null;
  const approve = asked.flatMap((l, i) => (/^approve\b/i.test(l) ? [i] : []));
  const reject = asked.flatMap((l, i) => (/^reject\b/i.test(l) ? [i] : []));
  if (approve.length !== 1 || reject.length !== 1) return null;
  return { approve: [String((approve[0] as number) + 1)], reject: [String((reject[0] as number) + 1)] };
}

/**
 * `450`: the footers recorded under a permission prompt (Claude Code 2.1.358, herdr 0.9.5,
 * `.claude/maestro-tasks/notes/permission-prompt-screen.md`): a Bash, Write or Edit prompt, the same with the
 * cursor off option 1, and a subagent's web fetch.
 */
export const PERMISSION_PROMPT_FOOTERS: readonly string[] = [
  "tab to amend · ctrl+x r to report unwanted prompt · esc to cancel",
  "ctrl+x r to report unwanted prompt · esc to cancel",
  "enter to confirm · esc to cancel",
];

const holdsPermissionFooter = (line: string): boolean => PERMISSION_PROMPT_FOOTERS.some((f) => line.includes(f));

/**
 * `450`: the permission prompt block at the END of `screen`, failing closed. Three results:
 *
 * - `"no-block"`: no line of the screen holds a recorded footer (`PERMISSION_PROMPT_FOOTERS`, anywhere in the line):
 *   not a prompt of the recorded shape (an MCP tool, another version). The caller keeps the whole-screen rule.
 * - `null`: a recorded footer is on the screen, but the screen does not end with a clear block. No fallback.
 * - the block's numbered options otherwise.
 *
 * The screen must end, from the bottom up, with: only blank lines and at most one closing rule with a name in it
 * (`CLOSING_RULE`, by analogy with `445`; no permission prompt was recorded in a named session); a line that is
 * exactly a recorded footer; any blank lines; the option lines, where only an option's wrapped lines may sit between
 * them (indented at least to the option's text, never numbered, no cursor; joined into its label); the prompt's
 * question line (not blank, not numbered, no cursor). Above the question, up to the block's top rule (the
 * nearest plain rule above the footer), no line is numbered, starts with a cursor or holds a footer, and the line
 * right under the top rule (the title) is not blank. The title is never compared with the waiting call's tool.
 * Text above the top rule is ignored, whatever it holds (a numbered question, a quoted prompt).
 */
export function permissionPromptBlock(screen: string): MenuOption[] | null | "no-block" {
  const lines = screen.split(/\r?\n/);
  if (!lines.some(holdsPermissionFooter)) return "no-block";
  let end = lines.length - 1;
  while (isBlank(lines[end])) end -= 1;
  if (end >= 0 && CLOSING_RULE.test(lines[end] as string)) end -= 1;
  while (isBlank(lines[end])) end -= 1;
  const footer = end;
  if (footer < 0 || !PERMISSION_PROMPT_FOOTERS.includes((lines[footer] as string).trim())) return null;
  let top = footer - 1;
  while (top >= 0 && !BLOCK_TOP_RULE.test(lines[top] as string)) top -= 1;
  if (top < 0 || top + 1 >= footer || isBlank(lines[top + 1])) return null;
  let i = footer - 1;
  while (i > top && isBlank(lines[i])) i -= 1;
  // From the bottom up: the option lines and any wrapped lines among them (indented, not blank, never numbered, no
  // cursor, no footer). The question's own indented lines are taken too; they are split off below.
  const isWrapShaped = (line: string): boolean =>
    /^\s+\S/.test(line) && !CURSOR_START.test(line) && !holdsPermissionFooter(line);
  let start = i + 1;
  while (start - 1 > top && (OPTION_LINE.test(lines[start - 1] as string) || isWrapShaped(lines[start - 1] as string)))
    start -= 1;
  let first = start;
  while (first <= i && !OPTION_LINE.test(lines[first] as string)) first += 1;
  // The question's last line: right above option 1, below the title, never blank, numbered or with a cursor.
  const question = first - 1;
  if (first > i || question <= top + 1 || isBlank(lines[question]) || CURSOR_START.test(lines[question] as string))
    return null;
  const options: MenuOption[] = [];
  let labelColumn = 0;
  for (let j = first; j <= i; j += 1) {
    const line = lines[j] as string;
    const m = OPTION_LINE.exec(line);
    if (m) {
      const digit = m[2] as string;
      const label = (m[3] as string).trim();
      labelColumn = line.indexOf(label, line.search(/\d/) + digit.length);
      options.push({ digit, label, cursor: m[1] !== undefined });
      continue;
    }
    // A wrapped line of the option above: indented at least to that option's text, joined into its label (so a
    // wrapped one-time `Yes` is no longer exactly `Yes`).
    const last = options.at(-1) as MenuOption;
    if (line.search(/\S/) < labelColumn) return null;
    last.label = `${last.label} ${line.trim()}`;
  }
  for (let j = top + 1; j <= question; j += 1) {
    const line = lines[j] as string;
    if (OPTION_LINE.test(line) || CURSOR_START.test(line) || holdsPermissionFooter(line)) return null;
  }
  if (options.length < 2 || options.some((o, k) => Number(o.digit) !== k + 1)) return null;
  if (options.filter((o) => o.cursor).length !== 1) return null;
  return options;
}

/**
 * `450`: the Allow and Deny keys of a recorded permission prompt block: exactly one option that is exactly `Yes`
 * (the one-time allow) and exactly one starting with `No`. Other options, whatever their text, are never pressed.
 */
function permissionBlockKeys(options: MenuOption[]): { allow: string[]; deny: string[] } | null {
  const yes = options.filter((o) => o.label === "Yes");
  const no = options.filter((o) => /^No\b/.test(o.label));
  if (yes.length !== 1 || no.length !== 1) return null;
  return { allow: [(yes[0] as MenuOption).digit], deny: ["esc"] };
}

// ── 459: the closing block, several waiting calls, the session pages ─────────────────────────────────────────────

/** `459`: a dashed rule of a prompt block (`╌╌╌`), around a Bash prompt's command. */
const DASHED_RULE = /^\s*╌{3,}\s*$/;
/** `459`: the bar the observed Bash prompt draws before each line of the command and of a hook's reason. */
const LEADING_BAR = /^\s*│ ?/;

/**
 * `459`: the bounds of the block that ends `screen`: from the bottom, blank lines and at most one closing rule with a
 * name in it (`CLOSING_RULE`), then the footer (the last other line); the top is the nearest plain rule above it.
 * Null when there is no footer or no top rule. The footer is not judged here.
 */
function closingBlockBounds(lines: string[]): { top: number; footer: number } | null {
  let end = lines.length - 1;
  while (isBlank(lines[end])) end -= 1;
  if (end >= 0 && CLOSING_RULE.test(lines[end] as string)) end -= 1;
  while (isBlank(lines[end])) end -= 1;
  if (end < 0) return null;
  let top = end - 1;
  while (top >= 0 && !BLOCK_TOP_RULE.test(lines[top] as string)) top -= 1;
  return top < 0 ? null : { top, footer: end };
}

/**
 * `459`: the closing permission prompt block of `screen`, from its top rule to its recorded footer, trailing spaces
 * dropped, or null when the screen does not end with a recorded footer (`PERMISSION_PROMPT_FOOTERS`). What the
 * session pages show, and what an answer compares with the screen the page showed (lines above it may move).
 */
export function promptBlockText(screen: string | null): string | null {
  if (typeof screen !== "string") return null;
  const lines = screen.split(/\r?\n/);
  const at = closingBlockBounds(lines);
  if (!at || !PERMISSION_PROMPT_FOOTERS.includes((lines[at.footer] as string).trim())) return null;
  return lines
    .slice(at.top, at.footer + 1)
    .map((l) => l.trimEnd())
    .join("\n");
}

/**
 * `459`: whether the block that ends `screen` is a question or approval menu: its footer is `APPROVAL_MENU_FOOTER`,
 * or the line under its top rule starts with `Ask ·`. Quoted text higher up does not count. Such a screen is never
 * answered from a worker's tab or an other session's page, whatever the transcript says.
 */
export function closingBlockIsQuestion(screen: string): boolean {
  const lines = screen.split(/\r?\n/);
  let end = lines.length - 1;
  while (isBlank(lines[end])) end -= 1;
  if (end >= 0 && CLOSING_RULE.test(lines[end] as string)) end -= 1;
  while (isBlank(lines[end])) end -= 1;
  if (end >= 0 && (lines[end] as string).trim() === APPROVAL_MENU_FOOTER) return true;
  const at = closingBlockBounds(lines);
  return at !== null && /^Ask ·/.test((lines[at.top + 1] ?? "").trim());
}

/**
 * `459`: the command of the Bash prompt that ends `screen`, all whitespace removed, or null. The block's title (the
 * line under its top rule) must be exactly `Bash command`, the block must hold exactly two dashed rules, and the
 * command is every line between them, each with one leading bar (`│`) removed: the observed screen wraps a long
 * command at the pane's width behind a bar, with a hanging indent. Never a prefix match: the caller compares in full.
 */
export function bashPromptCommand(screen: string): string | null {
  const lines = screen.split(/\r?\n/);
  const at = closingBlockBounds(lines);
  if (!at || (lines[at.top + 1] ?? "").trim() !== "Bash command") return null;
  const dashed: number[] = [];
  for (let i = at.top + 1; i < at.footer; i += 1) if (DASHED_RULE.test(lines[i] as string)) dashed.push(i);
  if (dashed.length !== 2) return null;
  const command = withoutSpace(
    lines
      .slice((dashed[0] as number) + 1, dashed[1] as number)
      .map((l) => l.replace(LEADING_BAR, ""))
      .join("")
  );
  return command === "" ? null : command;
}

/** `459`: a waiting call's Bash command with all whitespace removed, or null for another tool or no command. */
function bashCommandOf(call: PendingToolUse): string | null {
  if (call.name !== "Bash") return null;
  const command = (call.input as { command?: unknown } | null | undefined)?.command;
  return typeof command === "string" && withoutSpace(command) !== "" ? withoutSpace(command) : null;
}

/**
 * `459`: a permission prompt while SEVERAL calls wait (every page, the manager's included), failing closed. The screen
 * must end with the recorded block (`permissionPromptBlock`, no whole-screen fallback) and its keys
 * (`permissionBlockKeys`); the block must be a Bash prompt (`bashPromptCommand`) whose whole command, whitespace
 * ignored, equals the command of exactly one waiting call. Every waiting call must be a Bash call with a command: null
 * when no call or only one waits, or when any waiting call is another tool (a question, an `Agent` or `Task`
 * subagent, Write, Edit, WebFetch, an MCP tool: the prompt may be theirs), two waiting Bash commands equal under that rule,
 * no command equal in full (a cut command, a prefix), another tool's prompt, or an unrecorded footer.
 */
export function severalCallsPermission(screen: string, pending: PendingToolUse[]): RecognisedMenu | null {
  if (pending.length < 2) return null;
  const commands = pending.map(bashCommandOf);
  if (commands.some((c) => c === null)) return null;
  const block = permissionPromptBlock(screen);
  if (!Array.isArray(block)) return null;
  const keys = permissionBlockKeys(block);
  const shown = bashPromptCommand(screen);
  if (!keys || shown === null) return null;
  if (new Set(commands).size !== commands.length) return null;
  return commands.filter((c) => c === shown).length === 1 ? { kind: "permission", tool: "Bash", keys } : null;
}

/**
 * `459`: the permission prompt a worker's tab or an other session's page answers, from the re-read screen and the
 * session's transcript; the caller requires herdr's `blocked`. Stricter than the manager's rule: the screen must end
 * with the recorded block (`permissionPromptBlock` returns options; the `269` whole-screen rule is never used), the
 * closing block is no question or approval menu (`closingBlockIsQuestion`), at least one call waits and none is an
 * `AskUserQuestion`. One waiting call: no content match (a subagent's prompt waits on `Agent`). Several:
 * `severalCallsPermission`. Only Allow once (the plain `Yes`) and Deny (`esc`): never an option that allows for longer.
 */
export function recogniseSessionPrompt(screen: string | null, messages: ManagerMessage[]): RecognisedMenu | null {
  if (typeof screen !== "string" || closingBlockIsQuestion(screen)) return null;
  const pending = pendingToolUses(messages);
  if (pending.length === 0 || pending.some((p) => p.name === "AskUserQuestion")) return null;
  if (pending.length > 1) return severalCallsPermission(screen, pending);
  const block = permissionPromptBlock(screen);
  const keys = Array.isArray(block) ? permissionBlockKeys(block) : null;
  return keys ? { kind: "permission", tool: (pending[0] as PendingToolUse).name, keys } : null;
}

/**
 * `459`: whether `herdr pane send-keys` was checked on the host to press one digit and one `esc` in a Docker worker's
 * pane. Passed on 2026-12-31 (herdr 0.9.5, Claude Code 2.1.358), recorded in
 * `.claude/maestro-tasks/notes/permission-prompt-screen.md`. Set it to `false` again to turn a Docker worker's prompt
 * card back to text only, with `sessions:answer` refusing (`docker-unchecked`). The answer still needs herdr's
 * `blocked`: that a real worker's pane says `blocked` at a prompt rests on reading worker-herdr-relay.ts only.
 */
export const DOCKER_PANE_KEYS_CHECKED = true;

/** `459`: the most screen lines an unrecognised prompt's card shows when no closing block can be found. */
export const PROMPT_TEXT_MAX_LINES = 30;

/**
 * `459`: the text a session page's prompt card shows: the closing block (top rule to footer, any footer) when the
 * screen ends with one, else the screen's last `PROMPT_TEXT_MAX_LINES` lines. Display only.
 */
export function promptCardText(screen: string): string {
  const lines = screen.split(/\r?\n/).map((l) => l.trimEnd());
  const at = closingBlockBounds(lines);
  let end = lines.length;
  while (end > 0 && isBlank(lines[end - 1])) end -= 1;
  const shown = at ? lines.slice(at.top, at.footer + 1) : lines.slice(Math.max(0, end - PROMPT_TEXT_MAX_LINES), end);
  return shown.join("\n");
}

/**
 * `459`: a blocked worker's or other session's prompt card, from one screen read (null: unreadable) and the
 * transcript. `dockerKeys` false (a Docker worker before the recorded host check of `herdr pane send-keys`): a
 * recognised prompt is shown as text only. Display only: an answer is judged again in full (`sessions:answer`).
 */
export function sessionPromptView(
  screen: string | null,
  messages: ManagerMessage[],
  dockerKeys: boolean
): SessionPrompt {
  if (typeof screen !== "string")
    return { status: "unreadable", screen: "", text: "", tool: null, buttons: [], note: PROMPT_NOTES.unreadable };
  const text = promptCardText(screen);
  const menu = recogniseSessionPrompt(screen, messages);
  if (menu?.kind === "permission" && dockerKeys)
    return { status: "recognised", screen, text, tool: menu.tool, buttons: ["allow", "deny"], note: null };
  const note = menu ? PROMPT_NOTES.dockerUnchecked : PROMPT_NOTES.unrecognised;
  return { status: "unrecognised", screen, text, tool: null, buttons: [], note };
}

/** `459`: the lines a prompt card shows without buttons. None says a prompt is open: the status alone never proves it. */
export const PROMPT_NOTES = {
  unreadable: "herdr says this session is blocked, but its screen could not be read: answer in herdr.",
  unrecognised: "The page does not recognise a permission prompt it can answer on this screen: answer in herdr.",
  dockerUnchecked:
    "A Docker worker's prompt gets no buttons until a host check of herdr's key press in its pane is recorded: answer in herdr.",
} as const;

/** `445`: the manager's one pending approval question: what an approval menu answers. */
export interface PendingApproval {
  /** The one question of the pending `AskUserQuestion`, as asked. */
  question: Record<string, unknown>;
  task: string;
  stop: string;
  /** The marked question's text. */
  text: string;
}

/**
 * `445`: the pending approval question in `messages`, or null. Exactly ONE pending tool call, an `AskUserQuestion`
 * with ONE question that carries a valid approval-escalation marker (`parseEscalationAnswers`, the hook's own reader).
 * Read from the transcript alone: the rail badge goes by it, and the page reads a screen only when it is there.
 */
export function pendingApproval(messages: ManagerMessage[]): PendingApproval | null {
  const pending = pendingToolUses(messages);
  if (pending.length !== 1) return null;
  const call = pending[0] as PendingToolUse;
  if (call.name !== "AskUserQuestion") return null;
  const question = onlyQuestion(call.input);
  if (!question) return null;
  const [marked] = parseEscalationAnswers(call.input, undefined);
  if (!marked) return null;
  return { question, task: marked.task, stop: marked.stop, text: marked.question ?? "" };
}

/**
 * Which menu a manager shows, from its re-read screen and its transcript, whatever herdr's status (`menuForStatus`
 * applies the status rule). An approval needs exactly ONE pending tool call; a permission prompt with several waiting
 * calls has the stricter `459` rule (a question and a Bash call pending at once is unrecognised):
 *
 * - **approval**: `pendingApproval` finds the marked question, and the screen ENDS with that question's menu block
 *   (`approvalMenuBlock`, `445`) listing its own options in order, then `Type something else`. Text above the
 *   block is ignored. The keys come from the asked order.
 * - **permission**: the pending call is a tool other than `AskUserQuestion` (its name is never compared with the
 *   prompt's title: a subagent's prompt waits on `Agent`). `450`: when a recorded footer is on the screen, the
 *   screen must END with the prompt block (`permissionPromptBlock`), judged alone, text above it ignored, with no
 *   fallback: exactly one option exactly `Yes` and one starting `No`. With no recorded footer anywhere (an MCP
 *   tool, another version), the `269` rule: the menu read over every numbered line (`menuOptions`) has an option
 *   that is exactly `Yes` (case-insensitive) and one starting `No`. Allow once sends the `Yes` digit; Deny sends
 *   `esc` (recorded to deny; a "No" digit was not).
 * - `459`: several pending calls: `severalCallsPermission` (a Bash prompt whose command names one of them).
 * - anything else (no menu on screen, no pending call, an unmarked question, several questions): null.
 */
export function recogniseMenu(screen: string | null, messages: ManagerMessage[]): RecognisedMenu | null {
  if (typeof screen !== "string") return null;
  const pending = pendingToolUses(messages);
  if (pending.length > 1) return severalCallsPermission(screen, pending);
  if (pending.length !== 1) return null;
  const call = pending[0] as PendingToolUse;
  if (call.name === "AskUserQuestion") {
    const approval = pendingApproval(messages);
    if (!approval) return null;
    const options = approvalMenuBlock(screen, approval.question);
    if (!options) return null;
    const keys = approvalKeys(approval.question, options);
    if (!keys) return null;
    return { kind: "approval", task: approval.task, stop: approval.stop, question: approval.text, keys };
  }
  const promptBlock = permissionPromptBlock(screen);
  if (promptBlock !== "no-block") {
    const keys = promptBlock ? permissionBlockKeys(promptBlock) : null;
    return keys ? { kind: "permission", tool: call.name, keys } : null;
  }
  const options = menuOptions(screen);
  if (!options) return null;
  const yes = options.find((o) => /^yes\.?$/i.test(o.label));
  const no = options.find((o) => /^no\b/i.test(o.label));
  if (!yes || !no) return null;
  return { kind: "permission", tool: call.name, keys: { allow: [yes.digit], deny: ["esc"] } };
}

/** `436`: the herdr statuses that say the manager waits for the person (`stateOf` maps them to `waiting`). */
export const WAITING_STATUSES: readonly string[] = ["idle", "done"];

/**
 * `445`: whether the page reads a manager's screen to look for a menu, from herdr's status and the transcript alone:
 * `blocked` always (an approval or a permission prompt); `idle` or `done` only with a `pendingApproval`. A working
 * manager, a missing or unknown status, or no pane (null): never. `menuForStatus` starts with this check.
 */
export function looksForMenu(agentStatus: string | null, messages: ManagerMessage[]): boolean {
  if (agentStatus === "blocked") return true;
  return agentStatus !== null && WAITING_STATUSES.includes(agentStatus) && pendingApproval(messages) !== null;
}

/**
 * `445`: the one rule for which menu the page shows and answers, shared by `loadManagerPage` and
 * `answerManagerMenu` so they cannot disagree. `blocked`: `recogniseMenu` (approval or permission). `idle` or
 * `done` with a pending approval question: an approval menu only (a permission prompt keeps `blocked` only).
 * Anything else, or no screen: null. The status alone never shows a button: the screen must end with the menu block.
 */
export function menuForStatus(
  agentStatus: string | null,
  screen: string | null,
  messages: ManagerMessage[]
): RecognisedMenu | null {
  if (!looksForMenu(agentStatus, messages)) return null;
  const menu = recogniseMenu(screen, messages);
  if (!menu) return null;
  return agentStatus === "blocked" || menu.kind === "approval" ? menu : null;
}

/** The keys `button` sends on `menu`, or null when the button does not answer that menu. */
export function keysFor(menu: RecognisedMenu, button: ManagerMenuButton): string[] | null {
  const keys = menu.keys as Partial<Record<ManagerMenuButton, string[]>>;
  return keys[button] ?? null;
}

/** The round of a review file of `base` (`<base>.review.md` is 1, `<base>.review-N.md` is N), else null. */
function reviewRound(name: string, base: string): number | null {
  if (!REVIEW_FILE_PATTERN.test(name)) return null;
  if (name === `${base}.review.md`) return 1;
  const prefix = `${base}.review-`;
  if (!name.startsWith(prefix)) return null;
  const n = name.slice(prefix.length, -".md".length);
  return /^\d+$/.test(n) ? Number(n) : null;
}

/** The largest review file the app copies to open (`269` cold review C2b); a bigger one is refused. */
export const REVIEW_COPY_MAX_BYTES = 4 * 1024 * 1024;

/**
 * Opens `name` in `<root>/.claude/maestro-tasks/` for reading, failing closed (`269` cold review C2, C2b), and
 * hands the checked descriptor to `use`; the descriptor is closed afterwards. Null when any check fails:
 *
 * - before: `lstat` shows a regular file (not a symlink) with exactly one link;
 * - the open uses `O_NOFOLLOW` where the platform has it, and `fstat` of the descriptor shows a regular,
 *   single-link file with the same inode and device;
 * - after the open: `.claude` and `.claude/maestro-tasks` under the real `root` are real folders (not
 *   links), and the file at that path is still the opened inode. A parent folder swapped for a link during the
 *   open would have led the open elsewhere, to a single-link file that cannot also sit at that path: refused.
 *
 * Whatever `use` reads, it reads through the checked descriptor, never by path again (guard-design row 8).
 */
function withSafeReviewFd<T>(root: string, name: string, use: (fd: number, size: number) => T): T | null {
  if (path.basename(name) !== name || name === "." || name === "..") return null;
  const file = path.join(root, TASKS_SUBDIR, name);
  let fd: number | null = null;
  try {
    const st = fs.lstatSync(file);
    if (!st.isFile() || st.nlink !== 1) return null;
    // The shared descriptor check (`descriptor-check.ts`, `364`): no-follow open, regular file, one link.
    const opened = openCheckedFile(file);
    if (!opened.ok) return null;
    fd = opened.fd;
    const fst = opened.stat;
    if (fst.ino !== st.ino || fst.dev !== st.dev) return null;
    const realRoot = fs.realpathSync(root);
    let dir = realRoot;
    for (const part of TASKS_SUBDIR.split("/")) {
      dir = path.join(dir, part);
      if (!fs.lstatSync(dir).isDirectory()) return null;
    }
    const now = fs.lstatSync(path.join(dir, name));
    if (!now.isFile() || now.ino !== fst.ino || now.dev !== fst.dev) return null;
    if (fs.realpathSync(file) !== path.join(realRoot, TASKS_SUBDIR, name)) return null;
    return use(fd, fst.size);
  } catch {
    return null;
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

/** `269` cold review C2: `name` in `<root>/.claude/maestro-tasks/` passes every check of `withSafeReviewFd`. */
export function isSafeReviewFile(root: string, name: string): boolean {
  return withSafeReviewFd(root, name, () => true) === true;
}

/**
 * `269` cold review C2b: the bytes of the review file at `reviewPath` (`<root>/.claude/maestro-tasks/<name>`),
 * read through the descriptor `withSafeReviewFd` checked, written to a new file the app owns: a fresh `0700`
 * folder made under `copyRoot` (a place no session writes, such as the app's userData), the same `.md` name,
 * created `0600` and exclusively. The OS is handed this copy, never the worker-writable path. Null when the file
 * fails a check, is larger than `REVIEW_COPY_MAX_BYTES`, or cannot be read or written.
 */
export function copyReviewFile(reviewPath: string, copyRoot: string): string | null {
  const name = path.basename(reviewPath);
  const tasksDir = path.dirname(reviewPath);
  if (path.join(path.dirname(path.dirname(tasksDir)), TASKS_SUBDIR) !== tasksDir) return null;
  const root = path.dirname(path.dirname(tasksDir));
  const bytes = withSafeReviewFd(root, name, (fd, size) => {
    if (size > REVIEW_COPY_MAX_BYTES) return null;
    const buf = Buffer.alloc(REVIEW_COPY_MAX_BYTES + 1);
    let read = 0;
    for (;;) {
      const n = fs.readSync(fd, buf, read, buf.length - read, read);
      if (n === 0) break;
      read += n;
      if (read > REVIEW_COPY_MAX_BYTES) return null;
    }
    return buf.subarray(0, read);
  });
  if (!bytes) return null;
  try {
    fs.mkdirSync(copyRoot, { recursive: true, mode: 0o700 });
    const dir = fs.mkdtempSync(path.join(copyRoot, "review-"));
    fs.chmodSync(dir, 0o700);
    const copy = path.join(dir, name);
    fs.writeFileSync(copy, bytes, { flag: "wx", mode: 0o600 });
    return copy;
  } catch {
    return null;
  }
}

/**
 * The task's latest review file (the highest round that passes `isSafeReviewFile`), absolute: looked for in the
 * task's worktree's `.claude/maestro-tasks/` first, then the main checkout's. A symlinked or otherwise unsafe
 * candidate never wins: it is skipped. Null when neither folder holds a safe one. Only the base name of `task`
 * is used, so a marker naming a path cannot point outside those folders.
 */
export function latestReviewFile(projectRoot: string, task: string): string | null {
  const file = path.basename(task);
  if (!/^[^\s/\\]+\.md$/.test(file)) return null;
  const base = file.slice(0, -".md".length);
  const worktree = worktreePathFor(projectRoot, file);
  for (const root of [worktree, projectRoot]) {
    if (!root) continue;
    const dir = path.join(root, TASKS_SUBDIR);
    let names: string[];
    try {
      names = fs.readdirSync(dir);
    } catch {
      continue;
    }
    const rounds = names
      .map((name) => ({ name, round: reviewRound(name, base) }))
      .filter((c): c is { name: string; round: number } => c.round !== null)
      .sort((a, b) => b.round - a.round);
    const best = rounds.find((c) => isSafeReviewFile(root, c.name));
    if (best) return path.join(dir, best.name);
  }
  return null;
}

/** What the page gets for a recognised menu: the kind, its buttons and, for an approval, the review file. */
export function pageMenu(menu: RecognisedMenu | null, projectRoot: string): ManagerMenu | null {
  if (!menu) return null;
  if (menu.kind === "approval")
    return {
      kind: "approval",
      task: menu.task,
      stop: menu.stop,
      question: menu.question,
      reviewFile: latestReviewFile(projectRoot, menu.task),
      buttons: ["approve", "reject"],
    };
  return { kind: "permission", tool: menu.tool, buttons: ["allow", "deny"] };
}

/** Screens compare equal when only trailing spaces or trailing blank lines differ. */
export function sameScreen(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .join("\n")
      .replace(/\n+$/, "");
  return norm(a) === norm(b);
}
