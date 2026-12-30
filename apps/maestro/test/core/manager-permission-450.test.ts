// 450: the permission prompt block (core/manager-menu.ts, permissionPromptBlock). The five prompts of
// .claude/maestro-tasks/notes/permission-prompt-screen.md are replayed verbatim (manager-permission-screens-450.ts), on
// their own, under a numbered list, under an intro line and under a quoted prompt. Pure recogniser checks, plus the
// page (loadManagerPage, answerManagerMenu) through a fake herdr. Unit only: no herdr, no Electron, no live session.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createEpic, setManager } from "../../src/core/epics.js";
import { managerKey, type ManagerMessage, type ReadMessages } from "../../src/core/managers.js";
import type { HerdrPane, HerdrPort } from "../../src/core/herdr-client.js";
import { answerManagerMenu, loadManagerPage, type ManagerPageOptions } from "../../src/core/manager-page.js";
import { menuForStatus, recogniseMenu } from "../../src/core/manager-menu.js";
import {
  LIST_ABOVE,
  PROMPT_BASH,
  PROMPT_BASH_CURSOR_3,
  PROMPT_BASH_LIST_BLOCK,
  PROMPT_EDIT,
  PROMPT_WEBFETCH,
  PROMPT_WRITE,
} from "./manager-permission-screens-450.js";

const SID_A = "0b5e1d3a-9c2f-4a77-8d10-0123456789ab";
const RULE = "─".repeat(60);
const CLOSE = "─".repeat(44) + " maestro-mgr-00000000 ─";
const INPUT_BOX = [RULE, "❯ ", RULE].join("\n");
const INTRO = "Pick one fruit for the report:\n  1. Apple\n  2. Mango\n  3. Blueberry\n\n";
const RUNNING = "⏺ Bash(curl -sI https://example.org)\n  ⎿  Running…\n\n" + INPUT_BOX;

// transcripts: one waiting tool call of the manager (a tool_use with no answer)
const call = (name: string, id: string = "t-" + name): ManagerMessage => ({
  type: "assistant",
  uuid: "a-" + id,
  message: { content: [{ type: "tool_use", id, name, input: {} }] },
});

// screen edits: each anchor must be there exactly once, or the test is wrong
function edit(screen: string, from: string, to: string): string {
  const n = screen.split(from).length - 1;
  if (n !== 1) throw new Error("anchor found " + n + " times: " + JSON.stringify(from));
  return screen.replace(from, () => to);
}

// quotes each line of a block with a bar, as a reply quoting a prompt would
const quote = (screen: string): string =>
  screen
    .split("\n")
    .map((l) => "│ " + l)
    .join("\n");

// the recorded prompts: name, the screen, and the one waiting call's tool
const PROMPTS: { name: string; screen: string; waiting: string }[] = [
  { name: "1 Bash", screen: PROMPT_BASH, waiting: "Bash" },
  { name: "2 Write", screen: PROMPT_WRITE, waiting: "Write" },
  { name: "3 Edit", screen: PROMPT_EDIT, waiting: "Edit" },
  { name: "4 WebFetch in a subagent (waiting call Agent)", screen: PROMPT_WEBFETCH, waiting: "Agent" },
  { name: "5 Bash, cursor on option 1", screen: PROMPT_BASH_LIST_BLOCK, waiting: "Bash" },
  { name: "5 Bash, cursor on option 3 (second reading)", screen: PROMPT_BASH_CURSOR_3, waiting: "Bash" },
];

const ALLOW_DENY = { kind: "permission", keys: { allow: ["1"], deny: ["esc"] } };

// 1. the five recorded prompts

describe("450: the recorded prompts give Allow (1) and Deny (esc) under blocked", () => {
  for (const p of PROMPTS) {
    it("prompt " + p.name + ": judged alone, one waiting " + p.waiting + " call", () => {
      expect(recogniseMenu(p.screen, [call(p.waiting)])).toEqual({ ...ALLOW_DENY, tool: p.waiting });
    });
    it("prompt " + p.name + ": under blocked the status rule shows the menu", () => {
      expect(menuForStatus("blocked", p.screen, [call(p.waiting)])).toMatchObject({ kind: "permission" });
    });
  }

  it("the cursor on another option (prompt 5, second reading): Allow is still 1, not the cursor's 3", () => {
    expect(recogniseMenu(PROMPT_BASH_CURSOR_3, [call("Bash")])?.keys).toEqual({ allow: ["1"], deny: ["esc"] });
  });

  it("the subagent's prompt keeps its buttons although the waiting call is Agent, not the title's Fetch", () => {
    expect(PROMPT_WEBFETCH).toContain("Fetch · from the web-fetch agent");
    expect(recogniseMenu(PROMPT_WEBFETCH, [call("Agent")])).toEqual({ ...ALLOW_DENY, tool: "Agent" });
  });
});

// 2. a numbered list, an intro line and a quoted prompt above the block

const ABOVE: { name: string; wrap: (screen: string) => string }[] = [
  { name: "with the recorded list above", wrap: (s) => LIST_ABOVE + "\n\n" + s },
  { name: "under an intro line (an edited copy)", wrap: (s) => INTRO + s },
  { name: "with a quoted prompt above (the Bash one, footer included)", wrap: (s) => quote(PROMPT_BASH) + "\n\n" + s },
  { name: "with a quoted numbered list above", wrap: (s) => "> 1. Apple\n> 2. Mango\n\n" + s },
];

describe("450: the same buttons with text above the block", () => {
  for (const p of PROMPTS) {
    for (const a of ABOVE) {
      it("prompt " + p.name + ", " + a.name + ": Allow 1, Deny esc", () => {
        expect(recogniseMenu(a.wrap(p.screen), [call(p.waiting)])).toEqual({ ...ALLOW_DENY, tool: p.waiting });
      });
    }
  }
});

// 3. wrapped options, before and after the wrap

// the recorded Edit option 2 (one line; below about 120 columns it wraps). Its label starts at column 6.
const EDIT_OPT2 =
  "   2. Yes, and switch to accept edits (auto-approve file edits and common file commands) for this session (shift+tab)";
const EDIT_OPT2_WRAPPED =
  "   2. Yes, and switch to accept edits (auto-approve\n      file edits and common file commands) for this session (shift+tab)";

describe("450: a wrapped option other than the plain one-time Yes keeps Allow and Deny", () => {
  it("the recorded Edit prompt, option 2 on one line (before the wrap): Allow and Deny", () => {
    expect(PROMPT_EDIT).toContain(EDIT_OPT2);
    expect(recogniseMenu(PROMPT_EDIT, [call("Edit")])).toEqual({ ...ALLOW_DENY, tool: "Edit" });
  });

  it("the same option wrapped at its label column (after the wrap): Allow and Deny", () => {
    const wrapped = edit(PROMPT_EDIT, EDIT_OPT2, EDIT_OPT2_WRAPPED);
    expect(recogniseMenu(wrapped, [call("Edit")])).toEqual({ ...ALLOW_DENY, tool: "Edit" });
  });

  it("the wrapped option under an intro line: Allow and Deny", () => {
    const wrapped = edit(PROMPT_EDIT, EDIT_OPT2, EDIT_OPT2_WRAPPED);
    expect(recogniseMenu(INTRO + wrapped, [call("Edit")])).toEqual({ ...ALLOW_DENY, tool: "Edit" });
  });

  it("a wrap indented shallower than the option's label column gives no buttons (the wrap indent was not recorded)", () => {
    const shallow = edit(PROMPT_EDIT, EDIT_OPT2, EDIT_OPT2_WRAPPED.replace("      file", "    file"));
    expect(recogniseMenu(shallow, [call("Edit")])).toBeNull();
  });

  it("the Bash option 3 wrapped at its label column on prompt 5: Allow and Deny", () => {
    const opt3 = "   3. Yes, and switch to auto mode · auto mode handles these prompts for you";
    const wrapped = edit(
      PROMPT_BASH_LIST_BLOCK,
      opt3,
      "   3. Yes, and switch to auto mode ·\n      auto mode handles these prompts for you"
    );
    expect(recogniseMenu(wrapped, [call("Bash")])).toEqual({ ...ALLOW_DENY, tool: "Bash" });
  });

  it("a wrapped one-time Yes is no longer exactly Yes: no buttons", () => {
    const wrapped = edit(PROMPT_BASH, "❯ 1. Yes\n", "❯ 1. Yes\n      (once)\n");
    expect(recogniseMenu(wrapped, [call("Bash")])).toBeNull();
  });

  it("a wrapped line that holds a number inside an option is numbered: no buttons", () => {
    const numbered = edit(PROMPT_EDIT, EDIT_OPT2, EDIT_OPT2.replace("common", "\n      3. common"));
    expect(recogniseMenu(numbered, [call("Edit")])).toBeNull();
  });
});

// 4. no buttons

describe("450: no buttons when the block is unclear", () => {
  const none = (screen: string, messages: ManagerMessage[] = [call("Bash")]) => {
    expect(recogniseMenu(screen, messages)).toBeNull();
  };

  it("a running tool with no prompt on the screen", () => {
    none(RUNNING);
  });

  it("a quoted prompt with no real one below it", () => {
    none(quote(PROMPT_BASH) + "\n\n" + INPUT_BOX);
  });

  it("a prompt below a quoted recorded footer, its own footer not recorded: no buttons (named in the done report)", () => {
    const own = PROMPT_BASH.split("\n").slice(0, -1).join("\n") + "\n Esc to cancel";
    none(quote(PROMPT_BASH) + "\n\n" + own);
  });

  it("two waiting calls", () => {
    none(PROMPT_BASH, [call("Bash", "t1"), call("Write", "t2")]);
  });

  it("no plain Yes (the option reads Sure)", () => {
    none(edit(PROMPT_BASH, "❯ 1. Yes", "❯ 1. Sure"));
  });

  it("two plain Yes", () => {
    none(edit(PROMPT_BASH, "2. Yes, and don’t ask again for: curl *", "2. Yes"));
  });

  it("no option starting with No", () => {
    none(edit(PROMPT_BASH, "4. No\n", "4. Cancel\n"));
  });

  it("two options starting with No", () => {
    none(edit(PROMPT_BASH, "3. Yes, and switch to auto mode", "3. No, and switch to auto mode"));
  });

  it("a gap in the numbers (1, 2, 4, 4)", () => {
    none(edit(PROMPT_BASH, "3. Yes, and switch", "4. Yes, and switch"));
  });

  it("a repeated number (1, 1, 3, 4)", () => {
    none(edit(PROMPT_BASH, "2. Yes, and don’t", "1. Yes, and don’t"));
  });

  it("no cursor", () => {
    none(edit(PROMPT_BASH, "❯ 1. Yes", "  1. Yes"));
  });

  it("two cursors", () => {
    none(edit(PROMPT_BASH, "   2. Yes, and don’t", " ❯ 2. Yes, and don’t"));
  });

  it("a numbered line in the block's own content (Write: the file's line 1)", () => {
    none(edit(PROMPT_WRITE, "  1 hello", "  1. hello"), [call("Write")]);
  });

  it("a numbered line in the block's own content (Bash: a second command line)", () => {
    none(edit(PROMPT_BASH, " curl -sI https://example.com", " curl -sI https://example.com\n  2. echo done"));
  });

  it("the question line numbered: no buttons", () => {
    none(edit(PROMPT_WRITE, "Do you want to create notes.txt?", "2. Do you want to create notes.txt?"), [
      call("Write"),
    ]);
  });

  it("other text after the footer of the block", () => {
    none(PROMPT_BASH + "\nthanks");
  });

  it("a plain rule after the footer (no name in it)", () => {
    none(PROMPT_BASH + "\n" + RULE);
  });

  it("a closing rule with a name after the footer is allowed (as 445 recorded for approval menus)", () => {
    expect(recogniseMenu(PROMPT_BASH + "\n" + CLOSE, [call("Bash")])).toEqual({ ...ALLOW_DENY, tool: "Bash" });
  });
});

// 5b. no recorded footer anywhere: the 269 whole-screen rule is unchanged

describe("450: a prompt with no recorded footer keeps the 269 whole-screen rule", () => {
  it("an MCP-like prompt with no footer on the screen: Allow 1 and Deny esc, as before 450", () => {
    const mcp = ["Do you want to proceed?", "❯ 1. Yes", "  2. No"].join("\n");
    expect(recogniseMenu(mcp, [call("mcp__x__y")])).toEqual({
      kind: "permission",
      tool: "mcp__x__y",
      keys: { allow: ["1"], deny: ["esc"] },
    });
  });
});

// 5. other statuses

describe("450: only blocked shows Allow and Deny", () => {
  for (const p of PROMPTS) {
    for (const status of ["idle", "done", "working", "unknown", null]) {
      it("prompt " + p.name + " under " + String(status) + ": no Allow or Deny", () => {
        expect(menuForStatus(status, p.screen, [call(p.waiting)])).toBeNull();
      });
    }
  }
});

// 6. the key press on the page

let tmp: string;
let paneSeq = 0;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-450-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function project(): { root: string; key: string } {
  const root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".git"), { recursive: true });
  createEpic(root, "billing", { goal: "billing goal" });
  setManager(root, "billing", "bill-mgr", SID_A);
  return { root, key: managerKey(root, "billing") };
}

function pane(root: string): HerdrPane {
  paneSeq += 1;
  return { paneId: "w1:p" + paneSeq, cwd: root, agentStatus: "blocked", title: "", sessionId: SID_A } as HerdrPane;
}

// a fake herdr: screens answer successive readPane calls (the last repeats); every key press is recorded
function fakeHerdr(panes: HerdrPane[] | null, screens: (string | null)[] = []) {
  const keys: { paneId: string; keys: string[] }[] = [];
  let i = 0;
  const port: HerdrPort = {
    listPanes: async () => panes,
    readPane: async () => {
      const s = screens[Math.min(i, screens.length - 1)];
      i += 1;
      return s ?? null;
    },
    promptAgent: async () => ({ ok: true }),
    sendKeys: async (paneId, k) => {
      keys.push({ paneId, keys: k });
      return { ok: true };
    },
    focusPane: async () => ({ ok: false as const, error: "not used here" }),
  } as HerdrPort;
  return { port, keys };
}

const transcript =
  (messages: ManagerMessage[]): ReadMessages =>
  async (sid) =>
    sid === SID_A ? messages : [];
const opts = (herdr: HerdrPort, messages: ManagerMessage[]): ManagerPageOptions => ({
  herdr,
  readMessages: transcript(messages),
});

describe("450: the page and the key press", () => {
  for (const p of PROMPTS) {
    it("prompt " + p.name + ": the page shows Allow and Deny; Allow sends 1, Deny sends esc", async () => {
      const { key, root } = project();
      const h = fakeHerdr([pane(root)], [p.screen]);
      const res = await loadManagerPage(key, opts(h.port, [call(p.waiting)]));
      expect(res.ok && res.page.menu).toMatchObject({ kind: "permission", buttons: ["allow", "deny"] });
      const a = fakeHerdr([pane(root)], [p.screen]);
      expect(await answerManagerMenu(key, "allow", p.screen, opts(a.port, [call(p.waiting)]))).toEqual({
        ok: true,
        kind: "permission",
        button: "allow",
      });
      expect(a.keys.map((k) => k.keys)).toEqual([["1"]]);
      const d = fakeHerdr([pane(root)], [p.screen]);
      expect(await answerManagerMenu(key, "deny", p.screen, opts(d.port, [call(p.waiting)]))).toEqual({
        ok: true,
        kind: "permission",
        button: "deny",
      });
      expect(d.keys.map((k) => k.keys)).toEqual([["esc"]]);
    });
  }

  it("the screen changed since the page drew it (the cursor moved): nothing is sent", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [PROMPT_BASH_LIST_BLOCK]);
    expect((await loadManagerPage(key, opts(h.port, [call("Bash")]))).ok).toBe(true);
    const a = fakeHerdr([pane(root)], [PROMPT_BASH_CURSOR_3]);
    const res = await answerManagerMenu(key, "allow", PROMPT_BASH_LIST_BLOCK, opts(a.port, [call("Bash")]));
    expect(res).toMatchObject({ ok: false, reason: "changed" });
    expect(a.keys).toEqual([]);
  });

  it("a running tool with no prompt: the page shows no menu", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root)], [RUNNING]);
    const res = await loadManagerPage(key, opts(h.port, [call("Bash")]));
    expect(res.ok && res.page.menu).toBeNull();
  });
});
