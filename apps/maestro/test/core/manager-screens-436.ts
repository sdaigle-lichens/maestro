// `436`: herdr screens (`herdr agent read`) for the menu check before a typed reply or pick. Only
// WORKING_ON_AN_ORDINARY_TOOL is real (captured on the host, `.claude/maestro-tasks/notes/436-samples.json`
// `screenWorkingOnAnOrdinaryTool`). The idle screens are ASSUMED: built in the same layout (conversation, rule
// with the session title, the input box's prompt line, rule, status lines), not captured. The menu screens reuse
// the recorded `269` menus (manager-menu-269.test.ts) under an assumed conversation.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { ManagerMessage } from "../../src/core/managers.js";

const here = path.dirname(fileURLToPath(import.meta.url));

/** A captured transcript entry as the file holds it (words aliased, ids replaced; structure real). */
export interface FileEntry {
  type: string;
  uuid: string;
  timestamp?: string;
  isMeta?: boolean;
  message?: unknown;
  [k: string]: unknown;
}

/** The task's captured samples, copied from `.claude/maestro-tasks/notes/436-samples.json`. */
export const SAMPLES = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "436-samples.json"), "utf8")) as {
  menuAnsweredWithFreeText: FileEntry[];
  menuAnsweredByOption: FileEntry[];
  menuAnsweredByOptionNoEpic: FileEntry[];
  menuDismissed: FileEntry[];
  interruption: FileEntry[];
  compactionSummary: FileEntry[];
  channelUserEntry: FileEntry[];
  channelAttachment: FileEntry[];
  screenWorkingOnAnOrdinaryTool: string[];
};

/** A file entry in the shape the SDK's `getSessionMessages` returns (no `toolUseResult`, no `isMeta`). */
export function asRead(e: FileEntry): ManagerMessage {
  return {
    type: e.type,
    uuid: e.uuid,
    message: e.message,
    parent_tool_use_id: null,
    timestamp: e.timestamp,
  } as ManagerMessage;
}

const RULE = "─".repeat(80);
const TITLED_RULE = `${"─".repeat(60)} maestro-mgr-aca736ab ─`;
const STATUS = ["    [Opus 5.6] 💬 2 ✏️ 1k 🔍 88k session:16% / week:3%", "  ⏵⏵ auto mode on (shift+tab to cycle)", ""];

/** The input box at the bottom of an idle or working manager's screen. */
const inputBox = (draft = "") => [TITLED_RULE, draft ? `❯ ${draft}` : "❯", RULE, ...STATUS];

/** Real: a Bash call running, the manager working, its input box below. */
export const WORKING_ON_AN_ORDINARY_TOOL = SAMPLES.screenWorkingOnAnOrdinaryTool.join("\n");

/** Assumed: idle with a marked numbered question on screen (no cursor), input box below. */
export const IDLE_WITH_A_NUMBERED_QUESTION = [
  "⏺ [manager question] Ship 12?",
  "  1. Yes, merge it",
  "  2. No, wait",
  "  Answer with a number.",
  "",
  ...inputBox(),
].join("\n");

/** Assumed: idle just after a numbered pick: the pick is echoed as the person's prompt line, input box below. */
export const IDLE_AFTER_A_NUMBERED_PICK = [
  "⏺ [manager question] Ship 12?",
  "  1. Yes, merge it",
  "  2. No, wait",
  "",
  "❯ 2. No, wait",
  "",
  "⏺ Holding the merge.",
  "",
  ...inputBox(),
].join("\n");

/** Assumed: a numbered question above the recorded `269` approval menu (the menu takes the input box's place). */
export const QUESTION_ABOVE_APPROVAL_MENU = [
  "⏺ [manager question] Ship 12?",
  "  1. Yes, merge it",
  "  2. No, wait",
  "",
  "Approve the review of task 269-the-manager-page.md at commit abcdef1?",
  "╭───────────────────────────────────────────╮",
  "│ ❯ 1. Approve                              │",
  "│   2. Reject                               │",
  "│   3. Type something else                  │",
  "╰───────────────────────────────────────────╯",
  "  Enter to select · Esc to cancel",
].join("\n");

/** Assumed: a numbered question above the recorded `269` four-option Bash permission prompt. */
export const QUESTION_ABOVE_PERMISSION_MENU = [
  "⏺ [manager question] Ship 12?",
  "  1. Yes, merge it",
  "  2. No, wait",
  "",
  "Bash command",
  "  rm -rf build",
  "Do you want to proceed?",
  "❯ 1. Yes",
  "  2. Yes, and always allow access to repo from this project",
  "  3. Yes, and switch to auto mode",
  "  4. No",
].join("\n");

/** Assumed: a screen the check cannot judge: conversation text only, no input box and no cursor line. */
export const CANNOT_TELL = ["⏺ Working on the review.", "1. Read the diff", "2. Run the tests"].join("\n");
