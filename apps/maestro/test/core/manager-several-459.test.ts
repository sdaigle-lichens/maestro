// 459: the manager page's menu answer with several calls waiting (core manager-page.ts answerManagerMenu, which shares
// recogniseMenu -> severalCallsPermission with the session pages). A fake herdr records every key; nothing is typed when
// a refusal applies. Real epic state in a temp checkout. Unit only.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createEpic, setManager } from "../../src/core/epics.js";
import { answerManagerMenu, type ManagerPageOptions } from "../../src/core/manager-page.js";
import { managerKey, type ManagerMessage } from "../../src/core/managers.js";
import type { HerdrPane, HerdrPort } from "../../src/core/herdr-client.js";
import { PROMPT_BASH, PROMPT_EDIT } from "./manager-permission-screens-450.js";

const SID = "5a1f0c2e-7b3d-4e8a-9c61-0d2e4f6a8b10";
const MANAGER_PANE = "w1:p1";
const CURL = "curl -sI https://example.com";

let tmp = "";
let root = "";
let key = "";
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-459-mgr-"));
  root = path.join(tmp, "alpha");
  fs.mkdirSync(path.join(root, ".git"), { recursive: true });
  root = fs.realpathSync(root);
  createEpic(root, "billing", { goal: "g" });
  setManager(root, "billing", "bill-mgr", SID);
  key = managerKey(root, "billing");
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const call = (name: string, input: Record<string, unknown> = {}, id = "t-" + name + Math.random()): ManagerMessage => ({
  type: "assistant",
  uuid: "a-" + id,
  message: { content: [{ type: "tool_use", id, name, input }] },
});
const bash = (command: string) => call("Bash", { command });

const pane = (status: string): HerdrPane => ({
  paneId: MANAGER_PANE,
  cwd: root,
  agentStatus: status,
  title: "",
  sessionId: SID,
});

function fake(screen: string, msgs: ManagerMessage[], status = "blocked") {
  const typed: [string, string[]][] = [];
  const port: HerdrPort = {
    listPanes: async () => [pane(status)],
    readPane: async () => screen,
    promptAgent: async () => ({ ok: false, error: "not used" }),
    sendKeys: async (id, keys) => {
      typed.push([id, keys]);
      return { ok: true };
    },
    focusPane: async () => ({ ok: true }),
  };
  const opts = { herdr: port, readMessages: async () => msgs } as unknown as ManagerPageOptions;
  return { typed, answer: (button: "allow" | "deny", seen: string) => answerManagerMenu(key, button, seen, opts) };
}

describe("459 manager page, several calls waiting", () => {
  it("two Bash calls, the shown command matches one in full: Allow once presses 1", async () => {
    const h = fake(PROMPT_BASH.replace(" curl -sI https://example.com\n", " " + CURL + "\n"), [
      bash(CURL),
      bash("git status"),
    ]);
    expect(await h.answer("allow", PROMPT_BASH)).toMatchObject({ ok: true });
    expect(h.typed).toEqual([[MANAGER_PANE, ["1"]]]);
  });
  it("two Bash calls, Deny presses esc", async () => {
    const h = fake(PROMPT_BASH.replace(" curl -sI https://example.com\n", " " + CURL + "\n"), [
      bash(CURL),
      bash("git status"),
    ]);
    expect(await h.answer("deny", PROMPT_BASH)).toMatchObject({ ok: true });
    expect(h.typed).toEqual([[MANAGER_PANE, ["esc"]]]);
  });
  it("a Write waiting beside the Bash call: refused, nothing typed", async () => {
    const h = fake(PROMPT_BASH, [bash(CURL), call("Write", { file_path: "/x" })]);
    expect((await h.answer("allow", PROMPT_BASH)).ok).toBe(false);
    expect(h.typed).toEqual([]);
  });
  it("an Agent waiting beside the Bash call: refused, nothing typed", async () => {
    const h = fake(PROMPT_BASH, [bash(CURL), call("Agent")]);
    expect((await h.answer("allow", PROMPT_BASH)).ok).toBe(false);
    expect(h.typed).toEqual([]);
  });
  it("identical Bash calls: refused, nothing typed", async () => {
    const h = fake(PROMPT_BASH, [bash(CURL), bash(CURL)]);
    expect((await h.answer("allow", PROMPT_BASH)).ok).toBe(false);
    expect(h.typed).toEqual([]);
  });
  it("lines above the block change with several calls: still pressed", async () => {
    const live = "⏺ 2 of 5 checks done\n\n" + PROMPT_BASH.replace(" curl -sI https://example.com\n", " " + CURL + "\n");
    const h = fake(live, [bash(CURL), bash("git status")]);
    expect(
      await h.answer("allow", PROMPT_BASH.replace(" curl -sI https://example.com\n", " " + CURL + "\n"))
    ).toMatchObject({ ok: true });
    expect(h.typed).toEqual([[MANAGER_PANE, ["1"]]]);
  });
  it("the next prompt replaces the first before the press: nothing typed", async () => {
    const h = fake(PROMPT_EDIT, [call("Edit")]);
    expect((await h.answer("allow", PROMPT_BASH)).ok).toBe(false);
    expect(h.typed).toEqual([]);
  });
  it("one waiting Bash call on the recorded prompt: Allow still presses 1 (unchanged)", async () => {
    const h = fake(PROMPT_BASH, [bash(CURL)]);
    expect(await h.answer("allow", PROMPT_BASH)).toMatchObject({ ok: true });
    expect(h.typed).toEqual([[MANAGER_PANE, ["1"]]]);
  });
});
