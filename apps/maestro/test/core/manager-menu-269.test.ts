// `269`: the recogniser behind the manager page's menu buttons (core/manager-menu.ts). Screens are the numbered
// menus herdr prints (the precondition's Claude Code v2.1.352 / herdr 0.9.5 record), transcripts are the
// manager's own entries. Pure functions over strings and message arrays, plus the review-file lookup on real
// folders in a tmp dir. Unit only: no herdr, no Electron, no live session.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { ManagerMessage } from "../../src/core/managers.js";
import {
  REVIEW_COPY_MAX_BYTES,
  copyReviewFile,
  keysFor,
  latestReviewFile,
  menuOptions,
  pageMenu,
  pendingToolUse,
  recogniseMenu,
  sameScreen,
  type RecognisedMenu,
} from "../../src/core/manager-menu.js";

// ── recorded screens ────────────────────────────────────────────────────────────────────────────

/** `445`: the approval question menu in Claude Code's layout (recorded): the block ends the screen; header `Approval`. */
const APPROVAL_SCREEN = [
  "────────────────────────────────────────────────────────────",
  "  Ask · Approval",
  "",
  "  │ [approval-escalation:269-the-manager-page.md:human-review] Approve the review",
  "  │ at commit abcdef1?",
  "  ❯ 1. Approve",
  "       Picks at once.",
  "    2. Reject",
  "       Gives a reason.",
  "    3. Type something else",
  "",
  "  ↑/↓ to navigate · enter to select · esc to cancel",
  "──────────────────────────────────────────── maestro-mgr-00000000 ─",
].join("\n");

/** `445`: the same block with Reject listed first, Approve under the cursor (the digits follow the screen). */
const APPROVAL_REORDERED = [
  "────────────────────────────────────────────────────────────",
  "  Ask · Approval",
  "",
  "  │ [approval-escalation:269-the-manager-page.md:human-review] Approve the review",
  "  │ at commit abcdef1?",
  "    1. Reject",
  "       Gives a reason.",
  "  ❯ 2. Approve",
  "       Picks at once.",
  "    3. Type something else",
  "",
  "  ↑/↓ to navigate · enter to select · esc to cancel",
  "──────────────────────────────────────────── maestro-mgr-00000000 ─",
].join("\n");

/** A Bash permission prompt with four options (the precondition's list). */
const PERMISSION_BASH_4 = [
  "Bash command",
  "  rm -rf build",
  "Do you want to proceed?",
  "❯ 1. Yes",
  "  2. Yes, and always allow access to repo from this project",
  "  3. Yes, and switch to auto mode",
  "  4. No",
].join("\n");

/** A permission prompt with two options: No is digit 2. */
const PERMISSION_EDIT_2 = ["Edit file", "Do you want to make this edit?", "❯ 1. Yes", "  2. No"].join("\n");

/** A permission prompt where the Yes digit is 2. */
const PERMISSION_YES_SECOND = ["Do you want to proceed?", "  1. No", "❯ 2. Yes", "  3. Yes, and always allow"].join(
  "\n"
);

const PLAIN_PROSE = ["Working on the review.", "1. Read the diff", "2. Run the tests", "Done."].join("\n");

// ── recorded transcripts ────────────────────────────────────────────────────────────────────────

const MARKED = "[approval-escalation:269-the-manager-page.md:human-review] Approve the review at commit abcdef1?";

const ask = (
  id: string,
  questions: { question: string }[],
  options: { label: string }[] = [{ label: "Approve" }, { label: "Reject" }]
): ManagerMessage => ({
  type: "assistant",
  uuid: "a-" + id,
  message: {
    content: [
      {
        type: "tool_use",
        id,
        name: "AskUserQuestion",
        input: {
          questions: questions.map((q) => ({
            ...q,
            header: "Approval",
            options,
          })),
        },
      },
    ],
  },
});

const toolUse = (id: string, name: string, input: unknown = {}, parent?: string): ManagerMessage => ({
  type: "assistant",
  uuid: "a-" + id,
  parent_tool_use_id: parent,
  message: { content: [{ type: "tool_use", id, name, input }] },
});

const result = (toolUseId: string): ManagerMessage => ({
  type: "user",
  uuid: "r-" + toolUseId,
  message: { content: [{ type: "tool_result", tool_use_id: toolUseId, content: "ok" }] },
});

const typed = (text: string, uuid = "typed-1"): ManagerMessage => ({ type: "user", uuid, message: { content: text } });

const approvalTranscript = (): ManagerMessage[] => [ask("q1", [{ question: MARKED }])];
const permissionTranscript = (): ManagerMessage[] => [toolUse("b1", "Bash", { command: "rm -rf build" })];

// ── menuOptions ─────────────────────────────────────────────────────────────────────────────────

describe("menuOptions (269): the menu at the bottom of the screen", () => {
  it("reads the approval menu's digits, labels and the cursor line", () => {
    expect(menuOptions(APPROVAL_SCREEN)).toEqual([
      { digit: "1", label: "Approve", cursor: true },
      { digit: "2", label: "Reject", cursor: false },
      { digit: "3", label: "Type something else", cursor: false },
    ]);
  });

  it("reads a permission list of any length", () => {
    expect(menuOptions(PERMISSION_BASH_4)?.map((o) => o.digit)).toEqual(["1", "2", "3", "4"]);
    expect(menuOptions(PERMISSION_EDIT_2)?.map((o) => o.digit)).toEqual(["1", "2"]);
  });

  it("accepts a menu whose option carries a description line between options", () => {
    const screen = ["❯ 1. Yes", "     runs the command once", "  2. No"].join("\n");
    expect(menuOptions(screen)?.map((o) => o.label)).toEqual(["Yes", "No"]);
  });

  it("accepts the cursor drawn as a chevron and a box border on either side", () => {
    expect(menuOptions("┃ › 1. Approve ┃\n┃   2. Reject ┃")?.[0]).toMatchObject({ digit: "1", cursor: true });
  });

  it("never takes a > quote line for the cursor (cold review C1)", () => {
    expect(menuOptions("> 1. Yes\n  2. No")).toBeNull();
    expect(menuOptions("> 1. Approve\n❯ 2. Reject")).toBeNull();
  });

  it("refuses a fake 1. run inside an option's description (cold review C1)", () => {
    const screen = [
      "❯ 1. Approve",
      "     1. Reject",
      "     2. Approve",
      "  2. Reject",
      "  3. Type something else",
    ].join("\n");
    expect(menuOptions(screen)).toBeNull();
  });

  it("refuses a numbered line that repeats a digit after the 1. line (cold review C1)", () => {
    expect(menuOptions("❯ 1. Approve\n     2. Reject\n  2. Reject\n  3. Type something else")).toBeNull();
  });

  it.each([
    ["one option only", "❯ 1. Approve"],
    ["a numbering gap (1 then 3)", "❯ 1. Approve\n  3. Reject"],
    ["a run restarting without 1", "❯ 2. Approve\n  3. Reject"],
    ["no cursor line", "  1. Approve\n  2. Reject"],
    ["two cursor lines", "❯ 1. Approve\n❯ 2. Reject"],
    ["a second cursor line above the menu", "❯ 9. earlier\n❯ 1. Approve\n  2. Reject"],
    ["the cursor only above the menu", "❯ 9. earlier\n  1. Approve\n  2. Reject"],
    ["a numbered line after the run breaks it", "❯ 1. Approve\n  2. Reject\n  9. Something"],
    ["1) and 2) are not option lines", "❯ 1) Approve\n  2) Reject"],
    [
      "ANSI colour codes around the option (herdr output is assumed plain; a coloured menu fails closed)",
      "\\x1b[32m❯ 1. Approve\\x1b[0m\\n  2. Reject",
    ],
    ["1.x (no space) is not an option line", "❯ 1.Approve\n  2.Reject"],
    ["plain numbered prose", PLAIN_PROSE],
    ["an empty screen", ""],
  ])("returns null for %s", (_name, screen) => {
    expect(menuOptions(screen)).toBeNull();
  });
});

// ── recogniseMenu ───────────────────────────────────────────────────────────────────────────────

describe("recogniseMenu (269): approval escalation", () => {
  it("recognises a marked question with its Approve / Reject menu and reads the keys from the screen", () => {
    expect(recogniseMenu(APPROVAL_SCREEN, approvalTranscript())).toEqual({
      kind: "approval",
      task: "269-the-manager-page.md",
      stop: "human review",
      question: MARKED,
      keys: { approve: ["1"], reject: ["2"] },
    });
  });

  it("takes the digits from the question's own option order when Reject is asked first", () => {
    const asked = [ask("q1", [{ question: MARKED }], [{ label: "Reject" }, { label: "Approve" }])];
    expect(recogniseMenu(APPROVAL_REORDERED, asked)).toMatchObject({
      kind: "approval",
      keys: { approve: ["2"], reject: ["1"] },
    });
  });

  it("refuses a screen whose labels differ from the asked order (cold review C1)", () => {
    expect(recogniseMenu(APPROVAL_REORDERED, approvalTranscript())).toBeNull();
  });

  it("refuses a screen with an extra option or without Type something else (cold review C1)", () => {
    const extra = ["❯ 1. Approve", "  2. Reject", "  3. Approve anyway", "  4. Type something else"].join("\n");
    expect(recogniseMenu(extra, approvalTranscript())).toBeNull();
    expect(recogniseMenu("❯ 1. Approve\n  2. Reject", approvalTranscript())).toBeNull();
  });

  it("refuses a fake run inside a description even when the real menu matches (cold review C1)", () => {
    const screen = [
      "Approve the review at commit abcdef1?",
      "  1. Reject",
      "  2. Approve",
      "❯ 1. Approve",
      "  2. Reject",
      "  3. Type something else",
    ].join("\n");
    expect(recogniseMenu(screen, approvalTranscript())).toBeNull();
  });

  it("refuses a question whose options hold two Approve labels", () => {
    const asked = [
      ask("q1", [{ question: MARKED }], [{ label: "Approve" }, { label: "Approve now" }, { label: "Reject" }]),
    ];
    const screen = ["❯ 1. Approve", "  2. Approve now", "  3. Reject", "  4. Type something else"].join("\n");
    expect(recogniseMenu(screen, asked)).toBeNull();
  });

  it("refuses when a question and a Bash call are pending at once (cold review warning)", () => {
    const both = [...approvalTranscript(), toolUse("b1", "Bash", { command: "rm -rf build" })];
    expect(recogniseMenu(APPROVAL_SCREEN, both)).toBeNull();
    expect(recogniseMenu(PERMISSION_BASH_4, both)).toBeNull();
  });

  it("reads the stop from the marker (commit)", () => {
    const q = "[approval-escalation:269-the-manager-page.md:commit] Approve the review at commit abcdef1?";
    const screen = APPROVAL_SCREEN.replace(":human-review]", ":commit]");
    expect(recogniseMenu(screen, [ask("q2", [{ question: q }])])).toMatchObject({ stop: "commit" });
  });

  it("is unrecognised when the marker is present but the screen shows no menu", () => {
    expect(recogniseMenu("Approve the review?\nWaiting for your answer.", approvalTranscript())).toBeNull();
  });

  it("is unrecognised when the menu is there but the pending question carries no marker", () => {
    expect(recogniseMenu(APPROVAL_SCREEN, [ask("q1", [{ question: "Ship it?" }])])).toBeNull();
  });

  it("is unrecognised when the marked question has several questions", () => {
    expect(recogniseMenu(APPROVAL_SCREEN, [ask("q1", [{ question: MARKED }, { question: "Another?" }])])).toBeNull();
  });

  it("is unrecognised when the screen has a Yes/No menu, not Approve/Reject", () => {
    expect(recogniseMenu(PERMISSION_EDIT_2, approvalTranscript())).toBeNull();
  });

  it("is unrecognised when the marked question was already answered", () => {
    expect(recogniseMenu(APPROVAL_SCREEN, [ask("q1", [{ question: MARKED }]), result("q1")])).toBeNull();
  });

  it("is unrecognised when the person replied after the marked question", () => {
    expect(recogniseMenu(APPROVAL_SCREEN, [ask("q1", [{ question: MARKED }]), typed("ok")])).toBeNull();
  });
});

describe("recogniseMenu (269): tool permission prompt", () => {
  it("recognises a Bash prompt with Yes and No: allow is the Yes digit, deny is esc", () => {
    expect(recogniseMenu(PERMISSION_BASH_4, permissionTranscript())).toEqual({
      kind: "permission",
      tool: "Bash",
      keys: { allow: ["1"], deny: ["esc"] },
    });
  });

  it("sends the Yes digit read from the screen whatever the list's length", () => {
    expect(recogniseMenu(PERMISSION_EDIT_2, [toolUse("e1", "Edit")])).toMatchObject({
      kind: "permission",
      tool: "Edit",
      keys: { allow: ["1"], deny: ["esc"] },
    });
    expect(recogniseMenu(PERMISSION_YES_SECOND, permissionTranscript())).toMatchObject({
      keys: { allow: ["2"], deny: ["esc"] },
    });
  });

  it("never fixes Deny to a digit: deny is always esc, even when No is digit 4", () => {
    const menu = recogniseMenu(PERMISSION_BASH_4, permissionTranscript());
    expect(menu && menu.kind === "permission" && menu.keys.deny).toEqual(["esc"]);
  });

  it("does not take a longer Yes option (the 'always allow' line) for Yes", () => {
    const screen = ["❯ 1. Yes, and always allow", "  2. No"].join("\n");
    expect(recogniseMenu(screen, permissionTranscript())).toBeNull();
  });

  it("is unrecognised with no Yes option", () => {
    expect(recogniseMenu(["❯ 1. Allow", "  2. No"].join("\n"), permissionTranscript())).toBeNull();
  });

  it("is unrecognised with no No option", () => {
    expect(recogniseMenu(["❯ 1. Yes", "  2. Maybe"].join("\n"), permissionTranscript())).toBeNull();
  });

  it("is unrecognised when the pending call is a subagent's (not the manager's own)", () => {
    expect(recogniseMenu(PERMISSION_BASH_4, [toolUse("b1", "Bash", {}, "parent-1")])).toBeNull();
  });

  it("is unrecognised once the call has its result", () => {
    expect(recogniseMenu(PERMISSION_BASH_4, [toolUse("b1", "Bash"), result("b1")])).toBeNull();
  });
});

describe("recogniseMenu (269): unrecognised screens", () => {
  it.each([
    ["a null screen (not read)", null],
    ["plain numbered prose", PLAIN_PROSE],
    ["a menu with no cursor", "  1. Yes\n  2. No"],
    ["an empty screen", ""],
  ])("is null for %s, even with a pending call", (_name, screen) => {
    expect(recogniseMenu(screen as string | null, permissionTranscript())).toBeNull();
  });

  it("is null when no tool call is pending", () => {
    expect(recogniseMenu(PERMISSION_BASH_4, [])).toBeNull();
  });
});

describe("pendingToolUse (269)", () => {
  it("returns the newest unanswered manager call", () => {
    expect(pendingToolUse([toolUse("a", "Read"), result("a"), toolUse("b", "Bash", { command: "ls" })])).toMatchObject({
      id: "b",
      name: "Bash",
    });
  });

  it("forgets calls before the person's last reply", () => {
    expect(pendingToolUse([toolUse("a", "Bash"), typed("stop"), toolUse("b", "Read")])).toMatchObject({ id: "b" });
    expect(pendingToolUse([toolUse("a", "Bash"), typed("stop")])).toBeNull();
  });

  it("ignores subagent calls", () => {
    expect(pendingToolUse([toolUse("s", "Bash", {}, "parent-1")])).toBeNull();
  });
});

// ── keysFor and pageMenu ────────────────────────────────────────────────────────────────────────

describe("keysFor (269): the keys each button sends", () => {
  const approval = recogniseMenu(APPROVAL_SCREEN, approvalTranscript()) as RecognisedMenu;
  const permission = recogniseMenu(PERMISSION_BASH_4, permissionTranscript()) as RecognisedMenu;

  it("approve and reject send the digits read from the screen", () => {
    expect(keysFor(approval, "approve")).toEqual(["1"]);
    expect(keysFor(approval, "reject")).toEqual(["2"]);
  });

  it("allow sends the Yes digit and deny sends esc", () => {
    expect(keysFor(permission, "allow")).toEqual(["1"]);
    expect(keysFor(permission, "deny")).toEqual(["esc"]);
  });

  it("a button that does not answer this menu sends nothing", () => {
    expect(keysFor(approval, "allow")).toBeNull();
    expect(keysFor(approval, "deny")).toBeNull();
    expect(keysFor(permission, "approve")).toBeNull();
    expect(keysFor(permission, "reject")).toBeNull();
  });
});

describe("pageMenu (269): what the page gets", () => {
  it("is null for no menu", () => {
    expect(pageMenu(null, "/nowhere")).toBeNull();
  });

  it("an approval carries its task, stop, buttons and the review file (null when none)", () => {
    const menu = recogniseMenu(APPROVAL_SCREEN, approvalTranscript());
    expect(pageMenu(menu, "/nowhere-at-all")).toEqual({
      kind: "approval",
      task: "269-the-manager-page.md",
      stop: "human review",
      question: MARKED,
      reviewFile: null,
      buttons: ["approve", "reject"],
    });
  });

  it("a permission prompt carries its tool and the allow and deny buttons only", () => {
    const menu = recogniseMenu(PERMISSION_BASH_4, permissionTranscript());
    expect(pageMenu(menu, "/nowhere-at-all")).toEqual({ kind: "permission", tool: "Bash", buttons: ["allow", "deny"] });
  });
});

// ── latestReviewFile ────────────────────────────────────────────────────────────────────────────

const TASK = "269-the-manager-page.md";

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-269-menu-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A main checkout (tmp/proj) and its task worktree (tmp/proj-task-269), with review files in each. */
function folders(mainFiles: string[], worktreeFiles: string[]) {
  const root = path.join(tmp, "proj");
  const main = path.join(root, ".claude", "maestro-tasks");
  const tree = path.join(tmp, "proj-task-269", ".claude", "maestro-tasks");
  fs.mkdirSync(main, { recursive: true });
  fs.mkdirSync(tree, { recursive: true });
  for (const f of mainFiles) fs.writeFileSync(path.join(main, f), "# review\n");
  for (const f of worktreeFiles) fs.writeFileSync(path.join(tree, f), "# review\n");
  return { root, tree, main };
}

describe("latestReviewFile (269)", () => {
  it("finds the review file in the task worktree", () => {
    const { root, tree } = folders([], ["269-the-manager-page.review.md"]);
    expect(latestReviewFile(root, TASK)).toBe(path.join(tree, "269-the-manager-page.review.md"));
  });

  it("falls back to the main checkout when the worktree has none", () => {
    const { root, main } = folders(["269-the-manager-page.review.md"], []);
    expect(latestReviewFile(root, TASK)).toBe(path.join(main, "269-the-manager-page.review.md"));
  });

  it("the worktree wins even when the main checkout has a higher round", () => {
    const { root, tree } = folders(["269-the-manager-page.review-5.md"], ["269-the-manager-page.review.md"]);
    expect(latestReviewFile(root, TASK)).toBe(path.join(tree, "269-the-manager-page.review.md"));
  });

  it("picks the highest round numerically (review-10 beats review-9 and review.md)", () => {
    const { root, tree } = folders(
      [],
      [
        "269-the-manager-page.review.md",
        "269-the-manager-page.review-2.md",
        "269-the-manager-page.review-10.md",
        "269-the-manager-page.review-9.md",
      ]
    );
    expect(latestReviewFile(root, TASK)).toBe(path.join(tree, "269-the-manager-page.review-10.md"));
  });

  it("ignores another task's review files and non-review files", () => {
    const { root } = folders(
      [],
      [
        "270-other-task.review-9.md",
        "269-the-manager-page.md",
        "269-the-manager-page.review-x.md",
        "269-the-manager-page-extra.review.md",
      ]
    );
    expect(latestReviewFile(root, TASK)).toBeNull();
  });

  it("uses only the base name of a marker that names a path", () => {
    const { root, main } = folders(["269-the-manager-page.review.md"], []);
    expect(latestReviewFile(root, "some/where/" + TASK)).toBe(path.join(main, "269-the-manager-page.review.md"));
  });

  it("is null when neither folder holds a review file", () => {
    const { root } = folders([], []);
    expect(latestReviewFile(root, TASK)).toBeNull();
  });

  it("is null for a name that is not a task file (no path escape)", () => {
    const { root } = folders(["269-the-manager-page.review.md"], []);
    expect(latestReviewFile(root, "../escape.md")).toBeNull();
    expect(latestReviewFile(root, "bad name.md")).toBeNull();
  });

  it("skips a symlinked review-99 and takes the highest plain round (cold review C2)", () => {
    const { root, tree } = folders([], ["269-the-manager-page.review.md"]);
    const outside = path.join(tmp, "secret.txt");
    fs.writeFileSync(outside, "secret\n");
    fs.symlinkSync(outside, path.join(tree, "269-the-manager-page.review-99.md"));
    expect(latestReviewFile(root, TASK)).toBe(path.join(tree, "269-the-manager-page.review.md"));
  });

  it("skips a hard-linked review file (two links) (cold review C2)", () => {
    const { root, tree } = folders([], ["269-the-manager-page.review.md"]);
    const outside = path.join(tmp, "secret.txt");
    fs.writeFileSync(outside, "secret\n");
    fs.linkSync(outside, path.join(tree, "269-the-manager-page.review-99.md"));
    expect(latestReviewFile(root, TASK)).toBe(path.join(tree, "269-the-manager-page.review.md"));
  });

  it("skips a symlink to a directory and refuses a symlinked tasks folder (cold review C2)", () => {
    const { root, tree } = folders([], []);
    fs.mkdirSync(path.join(tmp, "dir"));
    fs.symlinkSync(path.join(tmp, "dir"), path.join(tree, "269-the-manager-page.review-3.md"));
    expect(latestReviewFile(root, TASK)).toBeNull();
    const elsewhere = path.join(tmp, "elsewhere");
    fs.mkdirSync(elsewhere);
    fs.writeFileSync(path.join(elsewhere, "269-the-manager-page.review.md"), "# review\n");
    fs.rmSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    fs.symlinkSync(elsewhere, path.join(root, ".claude", "maestro-tasks"));
    expect(latestReviewFile(root, TASK)).toBeNull();
  });

  it("looks in the main checkout only when the task has no number (no worktree)", () => {
    const root = path.join(tmp, "proj");
    const main = path.join(root, ".claude", "maestro-tasks");
    fs.mkdirSync(main, { recursive: true });
    fs.writeFileSync(path.join(main, "no-number.review.md"), "# review\n");
    expect(latestReviewFile(root, "no-number.md")).toBe(path.join(main, "no-number.review.md"));
  });
});

// ── copyReviewFile: the app-owned copy the OS opens (cold review C2b) ───────────────────────────

describe("copyReviewFile (269): read through the checked descriptor", () => {
  const NAME = "269-the-manager-page.review.md";

  it("copies the checked bytes into a fresh 0700 folder under copyRoot, as a 0600 .md file", () => {
    const { tree } = folders([], []);
    const review = path.join(tree, NAME);
    fs.writeFileSync(review, "# review\nverdict: PASS\n");
    const copyRoot = path.join(tmp, "user-data", "review-copies");
    const copy = copyReviewFile(review, copyRoot);
    expect(copy).not.toBeNull();
    expect(path.dirname(path.dirname(copy as string))).toBe(copyRoot);
    expect(path.basename(copy as string)).toBe(NAME);
    expect(fs.readFileSync(copy as string)).toEqual(fs.readFileSync(review));
    expect(fs.statSync(copy as string).mode & 0o777).toBe(0o600);
    expect(fs.statSync(path.dirname(copy as string)).mode & 0o777).toBe(0o700);
    expect((copy as string).startsWith(tree)).toBe(false);
  });

  it("makes a new folder per copy, so a second open never writes into the first", () => {
    const { tree } = folders([], [NAME]);
    const copyRoot = path.join(tmp, "copies");
    const a = copyReviewFile(path.join(tree, NAME), copyRoot);
    const b = copyReviewFile(path.join(tree, NAME), copyRoot);
    expect(a && b && path.dirname(a) !== path.dirname(b)).toBe(true);
  });

  it("refuses a review file swapped for a symlink after it was picked, and writes no copy", () => {
    const { root, tree } = folders([], [NAME]);
    const review = path.join(tree, NAME);
    expect(latestReviewFile(root, TASK)).toBe(review);
    const outside = path.join(tmp, "secret.txt");
    fs.writeFileSync(outside, "secret\n");
    fs.rmSync(review);
    fs.symlinkSync(outside, review);
    const copyRoot = path.join(tmp, "copies");
    expect(copyReviewFile(review, copyRoot)).toBeNull();
    expect(fs.existsSync(copyRoot) ? fs.readdirSync(copyRoot) : []).toEqual([]);
  });

  it("refuses when the tasks folder was swapped for a symlink to a folder holding the same name", () => {
    const { tree } = folders([], [NAME]);
    const review = path.join(tree, NAME);
    const elsewhere = path.join(tmp, "elsewhere");
    fs.mkdirSync(elsewhere);
    fs.writeFileSync(path.join(elsewhere, NAME), "secret\n");
    fs.rmSync(tree, { recursive: true });
    fs.symlinkSync(elsewhere, tree);
    expect(copyReviewFile(review, path.join(tmp, "copies"))).toBeNull();
  });

  it("refuses a hard-linked review file and one larger than the cap", () => {
    const { tree } = folders([], []);
    const linked = path.join(tree, NAME);
    fs.writeFileSync(path.join(tmp, "secret.txt"), "secret\n");
    fs.linkSync(path.join(tmp, "secret.txt"), linked);
    expect(copyReviewFile(linked, path.join(tmp, "copies"))).toBeNull();
    const big = path.join(tree, "269-the-manager-page.review-2.md");
    fs.writeFileSync(big, Buffer.alloc(REVIEW_COPY_MAX_BYTES + 1, 0x61));
    expect(copyReviewFile(big, path.join(tmp, "copies"))).toBeNull();
  });

  it("refuses a path that is not in a .claude/maestro-tasks folder", () => {
    const other = path.join(tmp, "notes", NAME);
    fs.mkdirSync(path.dirname(other), { recursive: true });
    fs.writeFileSync(other, "# review\n");
    expect(copyReviewFile(other, path.join(tmp, "copies"))).toBeNull();
  });
});

// ── sameScreen ──────────────────────────────────────────────────────────────────────────────────

describe("sameScreen (269): the changed-screen check", () => {
  it("is true for identical screens", () => {
    expect(sameScreen(APPROVAL_SCREEN, APPROVAL_SCREEN)).toBe(true);
  });

  it("ignores trailing spaces on a line and trailing blank lines", () => {
    expect(sameScreen("❯ 1. Yes  \n  2. No\n\n", "❯ 1. Yes\n  2. No")).toBe(true);
    expect(sameScreen("❯ 1. Yes\r\n  2. No", "❯ 1. Yes\n  2. No")).toBe(true);
  });

  it("is false when a menu line changed", () => {
    expect(sameScreen(APPROVAL_SCREEN, APPROVAL_REORDERED)).toBe(false);
    expect(sameScreen(PERMISSION_EDIT_2, PERMISSION_BASH_4)).toBe(false);
  });
});
