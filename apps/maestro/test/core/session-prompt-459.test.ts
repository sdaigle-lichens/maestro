// 459: `sessions:answer` (core/session-prompt.ts) on an other session's page, through a fake herdr that records every key
// sent. Recognition cases (core/manager-menu.ts recogniseSessionPrompt) are pure. Real transcripts are fakes at the
// boundary only (readMessages). Unit only: no herdr, no Electron.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { ManagerMessage } from "../../src/core/managers.js";
import type { HerdrPane, HerdrPort, HerdrAction } from "../../src/core/herdr-client.js";
import type { OtherSession } from "../../src/core/contracts.js";
import { answerSessionPrompt } from "../../src/core/session-prompt.js";
import { APPROVAL_MENU_FOOTER, recogniseSessionPrompt } from "../../src/core/manager-menu.js";
import {
  PROMPT_BASH,
  PROMPT_BASH_CURSOR_3,
  PROMPT_BASH_LIST_BLOCK,
  PROMPT_EDIT,
  PROMPT_WEBFETCH,
  PROMPT_WRITE,
} from "./manager-permission-screens-450.js";

const S_ID = "0b5e1d3a-9c2f-4a77-8d10-0123456789ab";
const PANE = "w1:p7";
const OTHER_PANE = "w1:p9";
const FOOTER = "tab to amend · ctrl+x r to report unwanted prompt · esc to cancel";
const REF = { kind: "other", id: "o-1" };

let tmp = "";
let root = "";
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-459-answer-"));
  root = fs.realpathSync(tmp);
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const call = (name: string, input: Record<string, unknown> = {}, id = "t-" + name + Math.random()): ManagerMessage => ({
  type: "assistant",
  uuid: "a-" + id,
  message: { content: [{ type: "tool_use", id, name, input }] },
});
const bash = (command: string): ManagerMessage => call("Bash", { command });

/** A Bash prompt screen with another command in its block (the recorded Bash block, command swapped). */
const bashScreen = (command: string): string =>
  PROMPT_BASH.replace(" curl -sI https://example.com\n", " " + command + "\n");
/** The recorded Bash block with its footer changed (an unrecorded footer). */
const unrecordedFooter = (screen: string): string => screen.replace(FOOTER, "tab to amend · something else");

const blockedPane = (sid = S_ID, paneId = PANE, status: string | null = "blocked"): HerdrPane => ({
  paneId,
  cwd: root,
  agentStatus: status,
  title: "",
  sessionId: sid,
});

interface World {
  /** pane list per call: a lookup calls listPanes once; the last list repeats */
  panes: (HerdrPane[] | null)[];
  /** screen per readPane call; the last repeats. null = unreadable */
  screens: (string | null)[];
  messages?: ManagerMessage[];
  sendFail?: string;
}

function world(w: World) {
  const sent: [string, string[]][] = [];
  let listN = 0;
  let readN = 0;
  const pick = <T>(xs: T[], n: number): T => xs[Math.min(n, xs.length - 1)] as T;
  const port: HerdrPort = {
    listPanes: async () => pick(w.panes, listN++),
    readPane: async () => pick(w.screens, readN++),
    promptAgent: async () => ({ ok: false, error: "not used" }),
    sendKeys: async (id, keys): Promise<HerdrAction> => {
      sent.push([id, keys]);
      return w.sendFail ? { ok: false, error: w.sendFail } : { ok: true };
    },
    focusPane: async () => ({ ok: true }),
    paneSendKeys: async (id, keys): Promise<HerdrAction> => {
      sent.push(["pane:" + id, keys]);
      return w.sendFail ? { ok: false, error: w.sendFail } : { ok: true };
    },
  };
  const opts = {
    herdr: port,
    otherSessions: (panes: HerdrPane[] | null): OtherSession[] =>
      (panes ?? [])
        .filter((p) => p.sessionId === S_ID)
        .map((p) => ({
          id: "o-1",
          sessionId: S_ID,
          name: "s",
          projectRoot: root,
          projectName: "alpha",
          worktree: null,
          paneId: p.paneId,
          state: "blocked" as const,
          color: "#336699",
        })),
    readMessages: async () => w.messages ?? [],
    readEntries: async () => [],
    home: path.join(tmp, "home"),
  };
  const answer = (button: unknown, seen: unknown) => answerSessionPrompt(REF, button, seen, opts);
  return { sent, answer };
}

/** The usual world: one blocked pane of the session, the screen as read, the transcript as given. */
const simple = (screen: string, messages: ManagerMessage[] = [bash("curl -sI https://example.com")]) =>
  world({ panes: [[blockedPane()]], screens: [screen], messages });

// 1. the recorded prompts, Allow once and Deny on an other session's page

const RECORDED: { name: string; screen: string; waiting: string }[] = [
  { name: "1 Bash", screen: PROMPT_BASH, waiting: "Bash" },
  { name: "2 Write", screen: PROMPT_WRITE, waiting: "Write" },
  { name: "3 Edit", screen: PROMPT_EDIT, waiting: "Edit" },
  { name: "4 WebFetch in a subagent (waiting Agent)", screen: PROMPT_WEBFETCH, waiting: "Agent" },
  { name: "5 Bash, cursor on option 1", screen: PROMPT_BASH_LIST_BLOCK, waiting: "Bash" },
  { name: "5 Bash, cursor on option 3", screen: PROMPT_BASH_CURSOR_3, waiting: "Bash" },
];

describe("459 other session page: the recorded prompts", () => {
  for (const p of RECORDED) {
    it(p.name + ": Allow once presses the plain Yes digit, nothing else", async () => {
      const w = world({ panes: [[blockedPane()]], screens: [p.screen], messages: [call(p.waiting)] });
      expect(await w.answer("allow", p.screen)).toEqual({ ok: true, button: "allow" });
      expect(w.sent).toEqual([[PANE, ["1"]]]);
    });
    it(p.name + ": Deny presses esc", async () => {
      const w = world({ panes: [[blockedPane()]], screens: [p.screen], messages: [call(p.waiting)] });
      expect(await w.answer("deny", p.screen)).toEqual({ ok: true, button: "deny" });
      expect(w.sent).toEqual([[PANE, ["esc"]]]);
    });
  }
});

// 2. refusals: nothing is pressed

describe("459 other session page: refusals press nothing", () => {
  it("approve and reject are refused on this page", async () => {
    for (const b of ["approve", "reject"]) {
      const w = simple(PROMPT_BASH);
      expect((await w.answer(b, PROMPT_BASH)).ok).toBe(false);
      expect(w.sent).toEqual([]);
    }
  });
  it("an unknown button, and never an always-allow button, is refused", async () => {
    for (const b of ["always", "allow-always", 2, undefined]) {
      const w = simple(PROMPT_BASH);
      expect((await w.answer(b, PROMPT_BASH)).ok).toBe(false);
      expect(w.sent).toEqual([]);
    }
  });
  it("an unknown chat ref is refused", async () => {
    const w = simple(PROMPT_BASH);
    const r = await answerSessionPrompt({ kind: "other", id: "" }, "allow", PROMPT_BASH, {
      herdr: { listPanes: async () => [], readPane: async () => null } as unknown as HerdrPort,
      otherSessions: () => [],
      readMessages: async () => [],
      readEntries: async () => [],
    });
    expect(r.ok).toBe(false);
    expect(w.sent).toEqual([]);
  });
  it("the seen screen ends with an approval menu: refused (question)", async () => {
    const seen = PROMPT_BASH.replace(FOOTER, APPROVAL_MENU_FOOTER);
    const w = simple(PROMPT_BASH);
    expect(await w.answer("allow", seen)).toMatchObject({ ok: false, reason: "question" });
    expect(w.sent).toEqual([]);
  });
  it("the live screen ends with an approval menu: refused (question)", async () => {
    const live = PROMPT_BASH.replace(FOOTER, APPROVAL_MENU_FOOTER);
    const w = simple(live);
    expect(await w.answer("allow", PROMPT_BASH)).toMatchObject({ ok: false, reason: "question" });
    expect(w.sent).toEqual([]);
  });
  it("herdr says idle on the first lookup: not-blocked", async () => {
    const w = world({
      panes: [[blockedPane(S_ID, PANE, "idle")]],
      screens: [PROMPT_BASH],
      messages: [bash("curl -sI https://example.com")],
    });
    expect(await w.answer("allow", PROMPT_BASH)).toMatchObject({ ok: false, reason: "not-blocked" });
    expect(w.sent).toEqual([]);
  });
  it("blocked on the first lookup, idle on the second: not-blocked", async () => {
    const w = world({
      panes: [[blockedPane()], [blockedPane(S_ID, PANE, "idle")]],
      screens: [PROMPT_BASH],
      messages: [bash("curl -sI https://example.com")],
    });
    expect(await w.answer("allow", PROMPT_BASH)).toMatchObject({ ok: false, reason: "not-blocked" });
    expect(w.sent).toEqual([]);
  });
  it("the pane changed between the two lookups: changed", async () => {
    const w = world({
      panes: [[blockedPane(S_ID, PANE)], [blockedPane(S_ID, OTHER_PANE)]],
      screens: [PROMPT_BASH],
      messages: [bash("curl -sI https://example.com")],
    });
    expect(await w.answer("allow", PROMPT_BASH)).toMatchObject({ ok: false, reason: "changed" });
    expect(w.sent).toEqual([]);
  });
  it("the session's pane no longer carries the session: refused, nothing pressed", async () => {
    const w = world({
      panes: [[blockedPane()], [blockedPane("other-session-id")]],
      screens: [PROMPT_BASH],
      messages: [bash("curl -sI https://example.com")],
    });
    expect((await w.answer("allow", PROMPT_BASH)).ok).toBe(false);
    expect(w.sent).toEqual([]);
  });
  it("the prompt block changed since the page read it: changed", async () => {
    const w = simple(PROMPT_WRITE);
    expect(await w.answer("allow", PROMPT_BASH)).toMatchObject({ ok: false, reason: "changed" });
    expect(w.sent).toEqual([]);
  });
  it("the next prompt replaces the first before the press: nothing sent", async () => {
    const w = world({ panes: [[blockedPane()]], screens: [PROMPT_EDIT], messages: [call("Edit")] });
    expect((await w.answer("deny", PROMPT_BASH)).ok).toBe(false);
    expect(w.sent).toEqual([]);
  });
  it("the screen cannot be read last: changed, nothing sent", async () => {
    const w = world({ panes: [[blockedPane()]], screens: [null], messages: [bash("curl -sI https://example.com")] });
    expect(await w.answer("allow", PROMPT_BASH)).toMatchObject({ ok: false, reason: "changed" });
    expect(w.sent).toEqual([]);
  });
  it("a fresh screen without a recorded block is refused as unrecognised", async () => {
    const w = simple(unrecordedFooter(PROMPT_BASH));
    expect((await w.answer("allow", PROMPT_BASH)).ok).toBe(false);
    expect(w.sent).toEqual([]);
  });
  it("herdr refuses the key press: failed, with herdr's words", async () => {
    const w = world({
      panes: [[blockedPane()]],
      screens: [PROMPT_BASH],
      messages: [bash("curl -sI https://example.com")],
      sendFail: "boom",
    });
    const r = await w.answer("allow", PROMPT_BASH);
    expect(r).toMatchObject({ ok: false, reason: "failed" });
    expect((r as { message: string }).message).toContain("boom");
    expect(w.sent).toEqual([[PANE, ["1"]]]);
  });
});

// 3. lines above the block may move; the block itself must not

describe("459 other session page: lines above the closing block", () => {
  it("new lines above the block: still allowed", async () => {
    const live = "⏺ Working on it\n  ⎿  step 3 of 9\n\n" + PROMPT_BASH;
    const w = simple(live);
    expect(await w.answer("allow", PROMPT_BASH)).toEqual({ ok: true, button: "allow" });
    expect(w.sent).toEqual([[PANE, ["1"]]]);
  });
  it("a numbered question above the block (the transcript's): still allowed", async () => {
    const live = "Pick one:\n  1. Apple\n  2. Mango\n\n" + PROMPT_BASH;
    const w = simple(live);
    expect((await w.answer("deny", PROMPT_BASH)).ok).toBe(true);
    expect(w.sent).toEqual([[PANE, ["esc"]]]);
  });
});

// 4. the transcript's waiting calls decide what the card may press

describe("459 other session page: several waiting calls", () => {
  const cmd = "curl -sI https://example.com";
  it("one waiting call that matches the shown command in full: allowed", async () => {
    const w = simple(bashScreen(cmd), [bash(cmd), bash("git status")]);
    expect(await w.answer("allow", bashScreen(cmd))).toMatchObject({ ok: true });
    expect(w.sent).toEqual([[PANE, ["1"]]]);
  });
  it("no waiting call equals the shown command (a prefix only): unrecognised", async () => {
    const w = simple(bashScreen(cmd), [bash(cmd + " --head"), bash("git status")]);
    expect((await w.answer("allow", bashScreen(cmd))).ok).toBe(false);
    expect(w.sent).toEqual([]);
  });
  it("identical waiting calls: unrecognised", async () => {
    const w = simple(bashScreen(cmd), [bash(cmd), bash(cmd)]);
    expect((await w.answer("allow", bashScreen(cmd))).ok).toBe(false);
    expect(w.sent).toEqual([]);
  });
  it("waiting calls equal only after spacing is removed: unrecognised", async () => {
    const w = simple(bashScreen(cmd), [bash("curl  -sI   https://example.com"), bash(cmd)]);
    expect((await w.answer("allow", bashScreen(cmd))).ok).toBe(false);
    expect(w.sent).toEqual([]);
  });
  it("a subagent's prompt among the waiting calls (Agent): unrecognised", async () => {
    const w = simple(bashScreen(cmd), [bash(cmd), call("Agent")]);
    expect((await w.answer("allow", bashScreen(cmd))).ok).toBe(false);
    expect(w.sent).toEqual([]);
  });
  it("a question among the waiting calls (AskUserQuestion): unrecognised", async () => {
    const w = simple(bashScreen(cmd), [bash(cmd), call("AskUserQuestion")]);
    expect((await w.answer("allow", bashScreen(cmd))).ok).toBe(false);
    expect(w.sent).toEqual([]);
  });
  it("another tool waiting beside the Bash call (Write): no buttons", async () => {
    const w = simple(bashScreen(cmd), [bash(cmd), call("Write", { file_path: "/x" })]);
    expect((await w.answer("allow", bashScreen(cmd))).ok).toBe(false);
    expect(w.sent).toEqual([]);
  });
  it("an unrecorded footer with several calls waiting: unrecognised", async () => {
    const screen = unrecordedFooter(bashScreen(cmd));
    const w = simple(screen, [bash(cmd), bash("git status")]);
    expect((await w.answer("allow", screen)).ok).toBe(false);
    expect(w.sent).toEqual([]);
  });
});

// 5. recogniser, pure: forged or missing transcript, new pages

describe("459 recogniseSessionPrompt: transcript and screen", () => {
  it("a forged transcript with one waiting call and no recorded footer: no buttons", () => {
    expect(recogniseSessionPrompt(unrecordedFooter(PROMPT_BASH), [bash("curl -sI https://example.com")])).toBeNull();
  });
  it("a Yes/No question left out of the transcript (no waiting call): no buttons", () => {
    expect(recogniseSessionPrompt(PROMPT_BASH, [])).toBeNull();
  });
  it("one waiting call, recorded prompt: Allow 1 and Deny esc", () => {
    expect(recogniseSessionPrompt(PROMPT_BASH, [bash("curl -sI https://example.com")])).toEqual({
      kind: "permission",
      tool: "Bash",
      keys: { allow: ["1"], deny: ["esc"] },
    });
  });
  it("never offers the always-allow option (2 or 3) as a key", () => {
    for (const s of [PROMPT_BASH, PROMPT_WRITE, PROMPT_EDIT, PROMPT_WEBFETCH, PROMPT_BASH_CURSOR_3]) {
      const m = recogniseSessionPrompt(s, [call("Bash")]);
      expect(m?.keys?.allow).toEqual(["1"]);
    }
  });
});

// The 459 two-Bash-calls fixture (notes/permission-prompt-screen.md): the shown command is the second call's.
describe("459 two Bash calls waiting (redacted fixture)", () => {
  const SHOWN = "git -C /work/repo log --oneline --decorate --graph --all --max-count=20 -- apps/maestro/src";
  const fixture = [
    "────────────────────────────────────────────────────────────",
    " Bash command",
    " Check the repository from outside the worktree",
    "",
    "╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌",
    " " + SHOWN,
    "╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌",
    "",
    " Do you want to proceed?",
    " ❯ 1. Yes",
    "   2. No",
    "",
    " " + FOOTER,
  ].join("\n");
  it("the shown command is the second waiting call's, whole: Allow once (1)", async () => {
    const w = simple(fixture, [bash("node scripts/check.mjs --all"), bash(SHOWN)]);
    expect(await w.answer("allow", fixture)).toMatchObject({ ok: true });
    expect(w.sent).toEqual([[PANE, ["1"]]]);
  });
  it("Deny (esc) on the same fixture", async () => {
    const w = simple(fixture, [bash("node scripts/check.mjs --all"), bash(SHOWN)]);
    expect(await w.answer("deny", fixture)).toMatchObject({ ok: true });
    expect(w.sent).toEqual([[PANE, ["esc"]]]);
  });
});

describe("459 other session page: other tools beside a Bash prompt (same class as Write)", () => {
  const cmd = "curl -sI https://example.com";
  it.each(["Edit", "WebFetch", "mcp__plugin_x__tool"])(
    "a waiting %s call beside the Bash call: no buttons",
    async (other) => {
      const w = simple(bashScreen(cmd), [bash(cmd), call(other, {})]);
      expect((await w.answer("allow", bashScreen(cmd))).ok).toBe(false);
      expect(w.sent).toEqual([]);
    }
  );
});
