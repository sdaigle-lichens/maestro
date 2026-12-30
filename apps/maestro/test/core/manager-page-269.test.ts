// `269`: the manager page's menu buttons, through the core page module (core/manager-page.ts) with a fake herdr
// (HerdrPort) and a fake transcript reader. Real epic state and review folders in a tmp dir. Covers which menu the
// page shows (loadManagerPage), which keys each button sends and the changed-screen refusal (answerManagerMenu),
// and the review file an approval opens (managerReviewFile). Unit only: no herdr, no Electron, no live session.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createEpic, setManager } from "../../src/core/epics.js";
import { managerKey, type ManagerMessage, type ReadMessages } from "../../src/core/managers.js";
import type { HerdrPane, HerdrPort } from "../../src/core/herdr-client.js";
import {
  answerManagerMenu,
  loadManagerPage,
  managerReviewFile,
  openManagerReview,
  type ManagerPageOptions,
} from "../../src/core/manager-page.js";

const SID_A = "0b5e1d3a-9c2f-4a77-8d10-0123456789ab";
const TASK = "269-the-manager-page.md";

// ── recorded screens and transcripts (as in manager-menu-269.test.ts) ───────────────────────────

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

const PERMISSION_BASH_4 = [
  "Bash command",
  "  rm -rf build",
  "Do you want to proceed?",
  "❯ 1. Yes",
  "  2. Yes, and always allow access to repo from this project",
  "  3. Yes, and switch to auto mode",
  "  4. No",
].join("\n");

const PROSE = "Working on the review.\n1. Read the diff\n2. Run the tests";

const MARKED = "[approval-escalation:269-the-manager-page.md:human-review] Approve the review at commit abcdef1?";
const askMarked: ManagerMessage = {
  type: "assistant",
  uuid: "a-q1",
  message: {
    content: [
      {
        type: "tool_use",
        id: "q1",
        name: "AskUserQuestion",
        input: {
          questions: [{ question: MARKED, header: "Approval", options: [{ label: "Approve" }, { label: "Reject" }] }],
        },
      },
    ],
  },
};
const askPlain: ManagerMessage = {
  type: "assistant",
  uuid: "a-q2",
  message: {
    content: [
      {
        type: "tool_use",
        id: "q2",
        name: "AskUserQuestion",
        input: {
          questions: [{ question: "Ship it?", header: "Ship", options: [{ label: "Approve" }, { label: "Reject" }] }],
        },
      },
    ],
  },
};
const bashPending: ManagerMessage = {
  type: "assistant",
  uuid: "a-b1",
  message: { content: [{ type: "tool_use", id: "b1", name: "Bash", input: { command: "rm -rf build" } }] },
};

// ── fixtures ────────────────────────────────────────────────────────────────────────────────────

let tmp: string;
let paneSeq = 0;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-269-page-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A project folder with a .git folder (the module only checks that it exists) and an epic `billing` managed by SID_A. */
function project(): { root: string; key: string } {
  const root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".git"), { recursive: true });
  createEpic(root, "billing", { goal: "billing goal" });
  setManager(root, "billing", "bill-mgr", SID_A);
  return { root, key: managerKey(root, "billing") };
}

function pane(root: string, over: Partial<HerdrPane> = {}): HerdrPane {
  paneSeq += 1;
  return { paneId: `w1:p${paneSeq}`, cwd: root, agentStatus: "blocked", title: "", sessionId: SID_A, ...over };
}

/** A fake herdr: `screens` are returned by successive readPane calls (the last one repeats); sendKeys is recorded. */
function fakeHerdr(panes: HerdrPane[] | null, screens: (string | null | Error)[] = []) {
  const keys: { paneId: string; keys: string[] }[] = [];
  const reads: string[] = [];
  let i = 0;
  const failing = async () => ({ ok: false as const, error: "fake herdr: not used here" });
  const port: HerdrPort = {
    listPanes: async () => panes,
    readPane: async (paneId) => {
      reads.push(paneId);
      const s = screens[Math.min(i, screens.length - 1)];
      i += 1;
      if (s instanceof Error) throw s;
      return s ?? null;
    },
    promptAgent: failing,
    sendKeys: async (paneId, k) => {
      keys.push({ paneId, keys: k });
      return { ok: true };
    },
    focusPane: failing,
  };
  return { port, keys, reads };
}

/** A transcript reader that answers for SID_A. */
function transcript(messages: ManagerMessage[]): ReadMessages {
  return async (sid) => (sid === SID_A ? messages : []);
}

/** The worktree of the task (tmp/proj-task-269) holding a review file, as a real checkout would. */
function worktreeReview(name = "269-the-manager-page.review.md"): string {
  const dir = path.join(tmp, "proj-task-269", ".claude", "maestro-tasks");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, "# review\n");
  return file;
}

function opts(herdr: HerdrPort, messages: ManagerMessage[]): ManagerPageOptions {
  return { herdr, readMessages: transcript(messages) };
}

// ── loadManagerPage: which menu the page shows ──────────────────────────────────────────────────

describe("loadManagerPage (269): the menu on a blocked manager", () => {
  it("shows the approval menu with Approve / Reject and the task's review file (the worktree's)", async () => {
    const { key, root } = project();
    const review = worktreeReview();
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    const res = await loadManagerPage(key, opts(h.port, [askMarked]));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.page.screen).toBe(APPROVAL_SCREEN);
    expect(res.page.menu).toEqual({
      kind: "approval",
      task: TASK,
      stop: "human review",
      question: MARKED,
      reviewFile: review,
      buttons: ["approve", "reject"],
    });
  });

  it("shows the permission menu with Allow once / Deny for a Bash prompt", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [PERMISSION_BASH_4]);
    const res = await loadManagerPage(key, opts(h.port, [bashPending]));
    expect(res.ok && res.page.menu).toEqual({ kind: "permission", tool: "Bash", buttons: ["allow", "deny"] });
  });

  it("shows no menu for an unrecognised screen, and keeps the read-only screen", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [PROSE]);
    const res = await loadManagerPage(key, opts(h.port, [bashPending]));
    expect(res.ok && res.page.menu).toBeNull();
    expect(res.ok && res.page.screen).toBe(PROSE);
  });

  it("shows no menu for a marked question whose screen has no Approve/Reject options", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [PERMISSION_BASH_4]);
    const res = await loadManagerPage(key, opts(h.port, [askMarked]));
    expect(res.ok && res.page.menu).toBeNull();
  });

  it("shows no menu and reads no screen when the manager is idle with no pending approval (445: the old idle rule)", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root, { agentStatus: "idle" })], [APPROVAL_SCREEN]);
    const res = await loadManagerPage(key, opts(h.port, []));
    expect(res.ok && res.page.menu).toBeNull();
    expect(res.ok && res.page.screen).toBeNull();
    expect(h.reads).toEqual([]);
  });

  it("shows no menu when the screen could not be read", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [new Error("herdr gone")]);
    const res = await loadManagerPage(key, opts(h.port, [askMarked]));
    expect(res.ok && res.page.menu).toBeNull();
    expect(res.ok && res.page.screen).toBeNull();
  });

  it("shows no menu when herdr lists no panes (the manager is not live)", async () => {
    const { key } = project();
    const h = fakeHerdr(null, [APPROVAL_SCREEN]);
    const res = await loadManagerPage(key, opts(h.port, [askMarked]));
    expect(res.ok && res.page.live).toBe(false);
    expect(res.ok && res.page.menu).toBeNull();
  });

  it("shows no menu for an unmarked question, even on an approval-shaped screen", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    const res = await loadManagerPage(key, opts(h.port, [askPlain]));
    expect(res.ok && res.page.menu).toBeNull();
  });
});

// ── answerManagerMenu: which keys each button sends ────────────────────────────────────────────

describe("answerManagerMenu (269): the keys each button sends", () => {
  it("Approve sends the digit of the Approve option on the screen (1)", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    const r = await answerManagerMenu(key, "approve", APPROVAL_SCREEN, opts(h.port, [askMarked]));
    expect(r).toEqual({ ok: true, kind: "approval", button: "approve" });
    expect(h.keys).toEqual([{ paneId: h.keys[0]?.paneId, keys: ["1"] }]);
  });

  it("Reject sends the digit of Reject (2)", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    const r = await answerManagerMenu(key, "reject", APPROVAL_SCREEN, opts(h.port, [askMarked]));
    expect(r).toEqual({ ok: true, kind: "approval", button: "reject" });
    expect(h.keys[0]?.keys).toEqual(["2"]);
  });

  it("when Reject is asked first, Approve sends 2 and Reject sends 1 (the asked order)", async () => {
    const { key, root } = project();
    const askReordered: ManagerMessage = {
      type: "assistant",
      uuid: "a-q3",
      message: {
        content: [
          {
            type: "tool_use",
            id: "q3",
            name: "AskUserQuestion",
            input: {
              questions: [
                { question: MARKED, header: "Approval", options: [{ label: "Reject" }, { label: "Approve" }] },
              ],
            },
          },
        ],
      },
    };
    const h = fakeHerdr([pane(root)], [APPROVAL_REORDERED]);
    await answerManagerMenu(key, "approve", APPROVAL_REORDERED, opts(h.port, [askReordered]));
    await answerManagerMenu(key, "reject", APPROVAL_REORDERED, opts(h.port, [askReordered]));
    expect(h.keys.map((k) => k.keys)).toEqual([["2"], ["1"]]);
  });

  it("sends nothing when the screen lists Reject first but the question asked Approve first (cold review C1)", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [APPROVAL_REORDERED]);
    const r = await answerManagerMenu(key, "approve", APPROVAL_REORDERED, opts(h.port, [askMarked]));
    expect(r).toMatchObject({ ok: false, reason: "unrecognised" });
    expect(h.keys).toEqual([]);
  });

  it("sends nothing when a question and a Bash call are pending at once (cold review warning)", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [PERMISSION_BASH_4]);
    const r = await answerManagerMenu(key, "allow", PERMISSION_BASH_4, opts(h.port, [askMarked, bashPending]));
    expect(r).toMatchObject({ ok: false, reason: "unrecognised" });
    expect(h.keys).toEqual([]);
  });

  it("Allow once sends the Yes digit (1) of a Bash prompt with four options", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [PERMISSION_BASH_4]);
    const r = await answerManagerMenu(key, "allow", PERMISSION_BASH_4, opts(h.port, [bashPending]));
    expect(r).toEqual({ ok: true, kind: "permission", button: "allow" });
    expect(h.keys[0]?.keys).toEqual(["1"]);
  });

  it("Deny sends esc, not a digit, whatever the list's length", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [PERMISSION_BASH_4]);
    const r = await answerManagerMenu(key, "deny", PERMISSION_BASH_4, opts(h.port, [bashPending]));
    expect(r).toEqual({ ok: true, kind: "permission", button: "deny" });
    expect(h.keys[0]?.keys).toEqual(["esc"]);
  });

  it("a button that does not answer the menu is refused with no keys (approve on a permission prompt)", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [PERMISSION_BASH_4]);
    const r = await answerManagerMenu(key, "approve", PERMISSION_BASH_4, opts(h.port, [bashPending]));
    expect(r).toMatchObject({ ok: false, reason: "wrong-button" });
    expect(h.keys).toEqual([]);
  });

  it("allow on an approval menu is refused with no keys", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    const r = await answerManagerMenu(key, "allow", APPROVAL_SCREEN, opts(h.port, [askMarked]));
    expect(r).toMatchObject({ ok: false, reason: "wrong-button" });
    expect(h.keys).toEqual([]);
  });

  it("an unknown button is refused with no keys", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    const r = await answerManagerMenu(key, "bogus", APPROVAL_SCREEN, opts(h.port, [askMarked]));
    expect(r).toMatchObject({ ok: false, reason: "unknown" });
    expect(h.keys).toEqual([]);
  });

  it("an unknown key is refused with no keys", async () => {
    const h = fakeHerdr([], [APPROVAL_SCREEN]);
    const r = await answerManagerMenu("/nowhere#nothing", "approve", APPROVAL_SCREEN, opts(h.port, []));
    expect(r).toMatchObject({ ok: false, reason: "unknown" });
    expect(h.keys).toEqual([]);
  });

  it("a herdr refusal to press the keys is reported as failed", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    h.port.sendKeys = async () => ({ ok: false, error: "agent is busy" });
    const r = await answerManagerMenu(key, "approve", APPROVAL_SCREEN, opts(h.port, [askMarked]));
    expect(r).toEqual({ ok: false, reason: "failed", message: "herdr did not press the keys: agent is busy" });
  });
});

// ── answerManagerMenu: the changed-screen refusal and the other refusals ───────────────────────

describe("answerManagerMenu (269): refusals send no keys", () => {
  it("refuses when the screen changed since the page read it, and sends nothing", async () => {
    const { key, root } = project();
    const moved = APPROVAL_SCREEN.replace("Approve the review", "Approve the other review");
    const h = fakeHerdr([pane(root)], [moved]);
    const r = await answerManagerMenu(key, "approve", APPROVAL_SCREEN, opts(h.port, [askMarked]));
    expect(r).toMatchObject({ ok: false, reason: "changed" });
    expect(h.keys).toEqual([]);
  });

  it("refuses when the menu order changed (Reject moved to 1) since the page read it", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [APPROVAL_REORDERED]);
    const r = await answerManagerMenu(key, "approve", APPROVAL_SCREEN, opts(h.port, [askMarked]));
    expect(r).toMatchObject({ ok: false, reason: "changed" });
    expect(h.keys).toEqual([]);
  });

  it("refuses when the screen cannot be re-read", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [null]);
    const r = await answerManagerMenu(key, "approve", APPROVAL_SCREEN, opts(h.port, [askMarked]));
    expect(r).toMatchObject({ ok: false, reason: "changed" });
    expect(h.keys).toEqual([]);
  });

  it("refuses when the page sent no screen to compare against", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    const r = await answerManagerMenu(key, "approve", undefined, opts(h.port, [askMarked]));
    expect(r).toMatchObject({ ok: false, reason: "changed" });
    expect(h.keys).toEqual([]);
  });

  it("does not count trailing spaces as a change: the send goes through", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN + "   \n\n"]);
    const r = await answerManagerMenu(key, "approve", APPROVAL_SCREEN, opts(h.port, [askMarked]));
    expect(r).toEqual({ ok: true, kind: "approval", button: "approve" });
    expect(h.keys[0]?.keys).toEqual(["1"]);
  });

  it("refuses when the manager is no longer blocked (working), with no screen read", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root, { agentStatus: "working" })], [APPROVAL_SCREEN]);
    const r = await answerManagerMenu(key, "approve", APPROVAL_SCREEN, opts(h.port, [askMarked]));
    expect(r).toMatchObject({ ok: false, reason: "not-blocked" });
    expect(h.keys).toEqual([]);
    expect(h.reads).toEqual([]);
  });

  it("refuses when the manager is not running in herdr", async () => {
    const { key } = project();
    const h = fakeHerdr([], [APPROVAL_SCREEN]);
    const r = await answerManagerMenu(key, "approve", APPROVAL_SCREEN, opts(h.port, [askMarked]));
    expect(r).toMatchObject({ ok: false, reason: "not-live" });
    expect(h.keys).toEqual([]);
  });

  it("refuses with unrecognised when the re-read screen is no longer a menu the page answers", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [PROSE]);
    const r = await answerManagerMenu(key, "approve", PROSE, opts(h.port, [askMarked]));
    expect(r).toMatchObject({ ok: false, reason: "unrecognised" });
    expect(h.keys).toEqual([]);
  });

  it("refuses with unrecognised when the menu is there but the transcript has no marked question", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    const r = await answerManagerMenu(key, "approve", APPROVAL_SCREEN, opts(h.port, [askPlain]));
    expect(r).toMatchObject({ ok: false, reason: "unrecognised" });
    expect(h.keys).toEqual([]);
  });
});

// ── managerReviewFile: the approval card's file ─────────────────────────────────────────────────

describe("managerReviewFile (269): the file an approval opens", () => {
  it("is the task's latest review file in the worktree", async () => {
    const { key, root } = project();
    const review = worktreeReview();
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    expect(await managerReviewFile(key, opts(h.port, [askMarked]))).toEqual({ ok: true, path: review });
  });

  it("skips a symlinked review-99 in the worktree (cold review C2)", async () => {
    const { key, root } = project();
    const review = worktreeReview();
    const outside = path.join(tmp, "secret.txt");
    fs.writeFileSync(outside, "secret\n");
    fs.symlinkSync(outside, path.join(path.dirname(review), "269-the-manager-page.review-99.md"));
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    expect(await managerReviewFile(key, opts(h.port, [askMarked]))).toEqual({ ok: true, path: review });
  });

  it("is none when the only review file is a symlink (cold review C2)", async () => {
    const { key, root } = project();
    const dir = path.dirname(worktreeReview("unrelated.md"));
    const outside = path.join(tmp, "secret.txt");
    fs.writeFileSync(outside, "secret\n");
    fs.symlinkSync(outside, path.join(dir, "269-the-manager-page.review-99.md"));
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    expect(await managerReviewFile(key, opts(h.port, [askMarked]))).toMatchObject({ ok: false, reason: "none" });
  });

  it("is none when a question and a Bash call are pending at once (exactly one pending call)", async () => {
    const { key, root } = project();
    worktreeReview();
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    const r = await managerReviewFile(key, opts(h.port, [askMarked, bashPending]));
    expect(r).toMatchObject({ ok: false, reason: "none" });
  });

  it("is none when the pending question is not marked", async () => {
    const { key, root } = project();
    worktreeReview();
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    const r = await managerReviewFile(key, opts(h.port, [askPlain]));
    expect(r).toMatchObject({ ok: false, reason: "none" });
  });

  it("is none when no tool call is pending", async () => {
    const { key, root } = project();
    worktreeReview();
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    const r = await managerReviewFile(key, opts(h.port, []));
    expect(r).toMatchObject({ ok: false, reason: "none" });
  });

  it("is none, naming the task, when the task has no review file", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [APPROVAL_SCREEN]);
    const r = await managerReviewFile(key, opts(h.port, [askMarked]));
    expect(r).toEqual({ ok: false, reason: "none", message: "No review file of " + TASK + " was found." });
  });

  it("is unknown for a key naming no epic", async () => {
    const h = fakeHerdr([], []);
    expect(await managerReviewFile("/nowhere#nothing", opts(h.port, []))).toMatchObject({
      ok: false,
      reason: "unknown",
    });
  });
});

// ── openManagerReview: the OS gets an app-owned copy (cold review C2b) ──────────────────────────

describe("openManagerReview (269): the opener never gets the worker's path", () => {
  function opener() {
    const opened: string[] = [];
    const copyRoot = path.join(tmp, "user-data", "review-copies");
    return { opened, copyRoot, openPath: async (f: string) => (opened.push(f), "") };
  }

  it("hands the opener a copy outside the worktree's tasks folder, with the review file's bytes", async () => {
    const { key, root } = project();
    const review = worktreeReview();
    fs.writeFileSync(review, "# review\nround 1\n");
    const o = opener();
    const r = await openManagerReview(key, opts(fakeHerdr([pane(root)], [APPROVAL_SCREEN]).port, [askMarked]), o);
    expect(r).toMatchObject({ ok: true, path: review });
    expect(o.opened).toHaveLength(1);
    const handed = o.opened[0] as string;
    expect(r).toMatchObject({ opened: handed });
    expect(handed.startsWith(path.dirname(review) + path.sep)).toBe(false);
    expect(handed.startsWith(path.join(root, ".claude") + path.sep)).toBe(false);
    expect(handed.startsWith(o.copyRoot + path.sep)).toBe(true);
    expect(fs.readFileSync(handed, "utf8")).toBe("# review\nround 1\n");
  });

  it("opens nothing when the only review file is a symlink", async () => {
    const { key, root } = project();
    const dir = path.dirname(worktreeReview("unrelated.md"));
    fs.writeFileSync(path.join(tmp, "secret.txt"), "secret\n");
    fs.symlinkSync(path.join(tmp, "secret.txt"), path.join(dir, "269-the-manager-page.review.md"));
    const o = opener();
    const r = await openManagerReview(key, opts(fakeHerdr([pane(root)], [APPROVAL_SCREEN]).port, [askMarked]), o);
    expect(r).toMatchObject({ ok: false, reason: "none" });
    expect(o.opened).toEqual([]);
  });

  it("reports failed, naming the review file, when the OS cannot open the copy", async () => {
    const { key, root } = project();
    const review = worktreeReview();
    const o = { copyRoot: path.join(tmp, "copies"), openPath: async () => "no app for .md" };
    const r = await openManagerReview(key, opts(fakeHerdr([pane(root)], [APPROVAL_SCREEN]).port, [askMarked]), o);
    expect(r).toEqual({ ok: false, reason: "failed", message: `Could not open ${review}: no app for .md` });
  });

  it("opens nothing without a pending approval question", async () => {
    const { key, root } = project();
    worktreeReview();
    const o = opener();
    const r = await openManagerReview(key, opts(fakeHerdr([pane(root)], [APPROVAL_SCREEN]).port, [bashPending]), o);
    expect(r).toMatchObject({ ok: false, reason: "none" });
    expect(o.opened).toEqual([]);
  });
});
