// `267`: herdr-client's tolerant JSON parse, its argv rules and its unavailable answers. The port is
// built over a fake `exec` (herdrOver) so no herdr runs; one test runs the real nodeHerdr against a tiny
// fake `herdr` shell script in a tmp PATH, and one runs it with no binary at all. Unit only.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  HERDR_PANE_ID,
  isHerdrPaneId,
  herdrOver,
  nodeHerdr,
  parsePaneList,
  type HerdrExec,
} from "../../src/core/herdr-client.js";

const SID = "0b5e1d3a-9c2f-4a77-8d10-0123456789ab";

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-267-herdr-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const row = (over: Record<string, unknown> = {}) => ({
  pane_id: "w1:p2",
  cwd: "/repo",
  agent_status: "working",
  terminal_title_stripped: "  bill-mgr  ",
  agent_session: { value: SID },
  ...over,
});

describe("parsePaneList: herdr's JSON, tolerantly (267)", () => {
  it.each([
    ["a bare array", JSON.stringify([row()])],
    ["a {panes} object", JSON.stringify({ panes: [row()] })],
    ["a {result: {panes}} object", JSON.stringify({ result: { panes: [row()] } })],
    ["a {result: []} object", JSON.stringify({ result: [row()] })],
    ["a notice line before the document", "herdr 0.9.5 ready\n" + JSON.stringify([row()])],
  ])("reads %s", (_label, text) => {
    expect(parsePaneList(text)).toEqual([
      { paneId: "w1:p2", cwd: "/repo", agentStatus: "working", title: "bill-mgr", sessionId: SID },
    ]);
  });

  it("ignores unknown fields and reads missing ones as null or empty", () => {
    const text = JSON.stringify([{ pane_id: "w3:p4", future_field: { deep: true }, extra: [1, 2] }]);
    expect(parsePaneList(text)).toEqual([{ paneId: "w3:p4", cwd: "", agentStatus: null, title: "", sessionId: null }]);
  });

  it("accepts the older id, title and string session field names", () => {
    const text = JSON.stringify([{ id: "w5:p6", title: " old ", agent_session: SID }]);
    expect(parsePaneList(text)).toEqual([
      { paneId: "w5:p6", cwd: "", agentStatus: null, title: "old", sessionId: SID },
    ]);
  });

  it("drops a pane with no explicit valid id and never returns a focused or current pane", () => {
    const text = JSON.stringify([
      { pane_id: "focused", cwd: "/a" },
      { pane_id: "current" },
      { pane_id: "1" },
      { cwd: "/no-id" },
      null,
      "junk",
      row(),
    ]);
    expect(parsePaneList(text).map((p) => p.paneId)).toEqual(["w1:p2"]);
  });

  it("refuses a session id that is not a session id", () => {
    const text = JSON.stringify([row({ agent_session: { value: "not a session; rm -rf" } })]);
    expect(parsePaneList(text)[0].sessionId).toBeNull();
  });

  it.each([
    ["garbage", "not json at all"],
    ["empty output", ""],
    ["herdr's error JSON", JSON.stringify({ error: { message: "no server" } })],
    ["a scalar", "42"],
    ["null", "null"],
    ["an object with no pane list", JSON.stringify({ result: { other: 1 } })],
  ])("answers null for %s, which reads as unavailable", (_label, text) => {
    expect(parsePaneList(text)).toBeNull();
  });

  it("an empty pane list is an empty list, not null", () => {
    expect(parsePaneList("[]")).toEqual([]);
    expect(parsePaneList('{"panes":[]}')).toEqual([]);
  });
});

describe("pane ids (267)", () => {
  it.each(["w1:p2", "w9:p47", "wR:p3M"])("accepts the explicit form %s", (id) => {
    expect(isHerdrPaneId(id)).toBe(true);
    expect(HERDR_PANE_ID.test(id)).toBe(true);
  });

  it.each(["focused", "current", "1", "w1", "p1", "w1:p1:x", "w1:", "", "w1:p1 ; ls", undefined])(
    "refuses %j, which herdr might resolve to another pane",
    (id) => {
      expect(isHerdrPaneId(id)).toBe(false);
    }
  );
});

/** A recording fake exec: every argv it was asked to run, and the answer it gives. */
function fakeExec(answer: { ok: boolean; stdout?: string; stderr?: string } | Error) {
  const calls: string[][] = [];
  const exec: HerdrExec = async (args) => {
    calls.push(args);
    if (answer instanceof Error) throw answer;
    return { ok: answer.ok, stdout: answer.stdout ?? "", stderr: answer.stderr ?? "" };
  };
  return { exec, calls };
}

describe("herdrOver: the argv each call sends (267)", () => {
  it("lists panes with 'pane list' and reads one pane's screen by its explicit id", async () => {
    const { exec, calls } = fakeExec({ ok: true, stdout: "screen text" });
    const port = herdrOver(exec);
    expect(await port.readPane("w1:p2")).toBe("screen text");
    expect(calls).toEqual([["agent", "read", "w1:p2"]]);
    const listed = fakeExec({ ok: true, stdout: "[]" });
    expect(await herdrOver(listed.exec).listPanes()).toEqual([]);
    expect(listed.calls).toEqual([["pane", "list"]]);
  });

  it("passes the prompt text as one argv word, never through a shell", async () => {
    const { exec, calls } = fakeExec({ ok: true });
    const text = "ship it; $(rm -rf ~) 'quoted' \"double\"";
    expect(await herdrOver(exec).promptAgent("w1:p2", text)).toEqual({ ok: true });
    expect(calls).toEqual([["agent", "prompt", "w1:p2", text]]);
  });

  it("sends each key as its own argv word", async () => {
    const { exec, calls } = fakeExec({ ok: true });
    await herdrOver(exec).sendKeys("w1:p2", ["Down", "Enter"]);
    expect(calls).toEqual([["agent", "send-keys", "w1:p2", "Down", "Enter"]]);
  });

  it("refuses to send no keys, without running herdr", async () => {
    const { exec, calls } = fakeExec({ ok: true });
    const r = await herdrOver(exec).sendKeys("w1:p2", []);
    expect(r).toMatchObject({ ok: false });
    expect(calls).toEqual([]);
  });

  it("focuses by explicit pane id", async () => {
    const { exec, calls } = fakeExec({ ok: true });
    expect(await herdrOver(exec).focusPane("w1:p2")).toEqual({ ok: true });
    expect(calls).toEqual([["agent", "focus", "w1:p2"]]);
  });

  it.each(["focused", "current", "1", "w1:p1:x"])(
    "refuses an action on the non-explicit pane %j without running herdr",
    async (id) => {
      const { exec, calls } = fakeExec({ ok: true });
      const port = herdrOver(exec);
      expect(await port.readPane(id)).toBeNull();
      expect(await port.promptAgent(id, "hi")).toMatchObject({ ok: false });
      expect(await port.sendKeys(id, ["Enter"])).toMatchObject({ ok: false });
      expect(await port.focusPane(id)).toMatchObject({ ok: false });
      expect(calls).toEqual([]);
    }
  );

  it("reads herdr's error JSON on stdout as a refusal, even at exit 0", async () => {
    const { exec } = fakeExec({ ok: true, stdout: JSON.stringify({ error: "agent is blocked" }) });
    expect(await herdrOver(exec).promptAgent("w1:p2", "hi")).toEqual({ ok: false, error: "agent is blocked" });
  });

  it("reads a non-zero exit as a failure, with herdr's stderr as the reason", async () => {
    const { exec } = fakeExec({ ok: false, stderr: "pane closed\n" });
    expect(await herdrOver(exec).focusPane("w1:p2")).toEqual({ ok: false, error: "pane closed" });
  });

  it("answers unavailable, never throws, when exec throws", async () => {
    const port = herdrOver(fakeExec(new Error("spawn ENOENT")).exec);
    expect(await port.listPanes()).toBeNull();
    expect(await port.readPane("w1:p2")).toBeNull();
    expect(await port.focusPane("w1:p2")).toEqual({ ok: false, error: "spawn ENOENT" });
  });

  it("a failed pane list is unavailable, and so is a pane list that is error JSON", async () => {
    expect(await herdrOver(fakeExec({ ok: false, stderr: "no server" }).exec).listPanes()).toBeNull();
    expect(await herdrOver(fakeExec({ ok: true, stdout: JSON.stringify({ error: "x" }) }).exec).listPanes()).toBeNull();
  });
});

describe("nodeHerdr: the real binary lookup (267)", () => {
  it("answers unavailable with no throw when herdr is not installed", async () => {
    const port = nodeHerdr({ home: tmp, env: { PATH: "" }, systemDirs: [], platform: "linux" });
    expect(await port.listPanes()).toBeNull();
    expect(await port.promptAgent("w1:p2", "hi")).toMatchObject({ ok: false });
  });

  it("runs the herdr found on PATH and parses its tolerant output end to end", async () => {
    const bin = path.join(tmp, "bin");
    fs.mkdirSync(bin);
    const script = path.join(bin, "herdr");
    const doc = JSON.stringify({
      panes: [{ pane_id: "w7:p8", cwd: "/r", agent_status: "idle", terminal_title_stripped: "t", extra: 1 }],
      unknown: true,
    });
    fs.writeFileSync(
      script,
      `#!/bin/sh\nif [ "$1 $2" = "pane list" ]; then echo "herdr 0.9.5 ready"; echo '${doc}'; exit 0; fi\necho '{"error":"nope"}'\nexit 1\n`,
      { mode: 0o755 }
    );
    const port = nodeHerdr({ home: tmp, env: { PATH: bin }, systemDirs: [], platform: "linux" });
    expect(await port.listPanes()).toEqual([
      { paneId: "w7:p8", cwd: "/r", agentStatus: "idle", title: "t", sessionId: null },
    ]);
    expect(await port.sendKeys("w7:p8", ["Enter"])).toEqual({ ok: false, error: "nope" });
  });
});
