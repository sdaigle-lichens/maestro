// `246`: the epic doorbell channel server (plugins/maestro/scripts/maestro-epic-channel.cjs) spoken to over
// stdio, as design-studio's channel test does, against a real epic whose inbox the plugin's own
// maestro-epic.cjs writes. The server is the plugin's script itself (it runs from the plugin, never from
// a project copy).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expectOnlyJsonRpc, readJsonRpc, type Message } from "../helpers/json-rpc-lines.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.resolve(here, "../../../../plugins/maestro/scripts");
const SERVER = path.join(SCRIPTS, "maestro-epic-channel.cjs");
const SECRET = "SECRET-REPORT-TEXT-246";

/** The test process's env without the worker variables a containerized run would leak into the CLI and server. */
const CLEAN_ENV: NodeJS.ProcessEnv = (() => {
  const e = { ...process.env };
  delete e.MAESTRO_WORKER_RUNTIME;
  delete e.MAESTRO_WORKER_BASE;
  delete e.MAESTRO_WORKER_BRANCH;
  return e;
})();

let tmp: string;
let root: string;
const children: ChildProcessWithoutNullStreams[] = [];

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-246-"));
  root = path.join(tmp, "p");
  fs.mkdirSync(root, { recursive: true });
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root });
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  for (const t of ["001-a.md", "002-b.md"])
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", t), `# ${t}\n\n## Blocked by\n\nNone\n`);
  expect(script("maestro-task-status.cjs", ["sync"]).code).toBe(0);
  expect(script("maestro-epic.cjs", ["create", "e1", "--manager", "boss"]).code).toBe(0);
  expect(script("maestro-epic.cjs", ["link", "e1", "001-a.md", "002-b.md"]).code).toBe(0);
});

afterEach(() => {
  for (const c of children.splice(0)) c.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
  expectOnlyJsonRpc();
});

function script(name: string, args: string[], input = "") {
  const res = runScript([path.join(SCRIPTS, name), ...args], {
    encoding: "utf8",
    env: { ...CLEAN_ENV, CLAUDE_PROJECT_DIR: root, HOME: tmp, CLAUDE_CODE_SESSION_ID: "sess-246" },
    input,
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

/** A report for `task` carrying SECRET in its body; returns the report id. */
function report(task: string): string {
  const res = script(
    "maestro-epic.cjs",
    ["report", "--task", task, "--from", "w1"],
    `Progress on ${task}: ${SECRET}\n`
  );
  expect(res.code, res.stderr).toBe(0);
  const id = /\b(r\d{3})\b/.exec(res.stdout)?.[1];
  expect(id, res.stdout).toBeTruthy();
  return id as string;
}

function start(env: Record<string, string> = {}) {
  const child = spawn("node", [SERVER], {
    cwd: root,
    env: {
      ...CLEAN_ENV,
      CLAUDE_PROJECT_DIR: root,
      MAESTRO_CHANNEL_POLL_MS: "100",
      MAESTRO_CHANNEL_FLAG: "on",
      ...env,
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
  children.push(child);
  const out = readJsonRpc(child.stdout);
  let next = 1;
  const rpc = (m: object) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
  const channel = () => out.filter((m) => m.method === "notifications/claude/channel");
  /** The inbox-entry events; the delivery test events of `247` are `tests()`. */
  const events = () => channel().filter((m) => m.params.meta.kind !== "test");
  const tests = () => channel().filter((m) => m.params.meta.kind === "test");
  const call = async (method: string, params: object = {}) => {
    const id = next++;
    rpc({ id, method, params });
    await until(() => out.some((m) => m.id === id));
    return out.find((m) => m.id === id) as Message;
  };
  const watch = (slug = "e1") => call("tools/call", { name: "watch_epic", arguments: { slug } });
  return { child, out, rpc, events, tests, call, watch };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(fn: () => boolean, ms = 5000) {
  for (let t = 0; t < ms; t += 25) {
    if (fn()) return true;
    await wait(25);
  }
  return false;
}

async function ready(env: Record<string, string> = {}) {
  const s = start(env);
  const init = await s.call("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "t", version: "0" },
  });
  s.rpc({ method: "notifications/initialized" });
  return { ...s, init: init.result };
}

describe("epic doorbell channel server (246)", () => {
  it("declares the channel capability, one tool, and never the permission relay", async () => {
    const s = await ready();
    expect(s.init.capabilities.experimental).toEqual({ "claude/channel": {} });
    expect(JSON.stringify(s.init.capabilities)).not.toContain("permission");
    expect(s.init.serverInfo.name).toBe("epic");
    expect(s.init.instructions).toContain("ids and a file path");
    const list = await s.call("tools/list");
    expect(list.result.tools.map((t: { name: string }) => t.name)).toEqual(["watch_epic"]);
  });

  it("sends one event per unacknowledged entry with ids and the path only, and lists them in the tool result", async () => {
    const r1 = report("001-a.md");
    const s = await ready();
    const res = await s.watch();
    const text = res.result.content[0].text as string;
    expect(res.result.isError).toBeUndefined();
    expect(text).toContain("Channel flag: ON");
    expect(text).toContain(`report ${r1} for 001-a.md is in `);
    await until(() => s.events().length >= 1);
    const [event] = s.events();
    expect(event.params.meta).toMatchObject({ epic: "e1", kind: "report", entry_id: r1, task: "001-a.md" });
    expect(event.params.meta.file).toContain(path.join(".claude", "epics", "e1", "inbox"));
    expect(fs.existsSync(event.params.meta.file)).toBe(true);
    expect(event.params.content).toContain(`report ${r1} for 001-a.md`);
    expect(event.params.content).not.toContain("\n");

    // a new report arrives as its own event, once, however long the server keeps polling
    const r2 = report("002-b.md");
    await until(() => s.events().length >= 2);
    await wait(500);
    expect(s.events().map((e) => e.params.meta.entry_id)).toEqual([r1, r2]);
    expect(JSON.stringify(s.out)).not.toContain(SECRET);
  });

  it("never announces an entry acknowledged before it sees it", async () => {
    const r1 = report("001-a.md");
    const r2 = report("002-b.md");
    expect(script("maestro-epic.cjs", ["ack", "e1", r1]).code).toBe(0);
    const s = await ready();
    const text = (await s.watch()).result.content[0].text as string;
    await wait(500);
    expect(s.events().map((e) => e.params.meta.entry_id)).toEqual([r2]);
    expect(text).not.toContain(`report ${r1}`);
    // acknowledged after announcing: nothing more is sent either
    expect(script("maestro-epic.cjs", ["ack", "e1", r2]).code).toBe(0);
    await wait(400);
    expect(s.events()).toHaveLength(1);
  });

  it("announces each unacknowledged entry once after a restart", async () => {
    const r1 = report("001-a.md");
    const r2 = report("002-b.md");
    const first = await ready();
    await first.watch();
    await until(() => first.events().length >= 2);
    first.child.kill();
    expect(script("maestro-epic.cjs", ["ack", "e1", r1]).code).toBe(0);
    const second = await ready();
    await second.watch();
    await wait(600);
    expect(second.events().map((e) => e.params.meta.entry_id)).toEqual([r2]);
  });

  it("tells the manager, with the launch command, when the session was started without the flag", async () => {
    const s = await ready({ MAESTRO_CHANNEL_FLAG: "off" });
    const text = (await s.watch()).result.content[0].text as string;
    expect(text).toContain("Channel flag: OFF");
    expect(text).toContain("--dangerously-load-development-channels plugin:maestro@");
    expect(text).toContain("watch");
    expect(text).toContain("Nothing is waiting now.");
  });

  it("reports an unknown or invalid epic as a tool error and keeps running", async () => {
    const s = await ready();
    expect((await s.watch("nope")).result.isError).toBe(true);
    expect((await s.watch("../x")).result.isError).toBe(true);
    expect((await s.call("ping")).result).toEqual({});
  });

  it("sends a test event only when the server asks for proof, with the fresh id the result names (247, 413)", async () => {
    const s = await ready({ MAESTRO_CHANNEL_FLAG: "unknown" });
    const ids: string[] = [];
    for (const n of [1, 2]) {
      const text = (await s.watch()).result.content[0].text as string;
      const id = /Test event: (t-[0-9a-f]{8})\b/.exec(text)?.[1];
      expect(id, text).toBeTruthy();
      // `446`: the UNKNOWN branch prints the manager launch command with the compaction flag, flag last.
      if (n === 1)
        expect(text).toContain(
          "claude --resume '<session name>' --autocompact 140k --dangerously-load-development-channels plugin:maestro@"
        );
      ids.push(id as string);
      await until(() => s.tests().length >= n);
    }
    await wait(300); // several polls: the test event is sent by the call, never by the poll
    expect(new Set(ids).size).toBe(2);
    expect(s.tests().map((e) => e.params.meta)).toEqual(ids.map((id) => ({ epic: "e1", kind: "test", entry_id: id })));
    // `422`: the initialize instructions no longer say it; the test event itself does
    for (const e of s.tests()) expect(e.params.content).toContain("Nothing to read or acknowledge.");
    expect(s.events()).toEqual([]);
  });

  it("takes the flag ON with no recorded block as a working doorbell, and sends no test event for an unknown epic (413)", async () => {
    const s = await ready({ MAESTRO_CHANNEL_FLAG: "on" });
    const text = (await s.watch()).result.content[0].text as string;
    expect(text).toContain("the doorbell is taken as working");
    expect(text).not.toContain("Test event:");
    expect((await s.watch("nope")).result.isError).toBe(true);
    await wait(300);
    expect(s.tests()).toHaveLength(0);
  });

  it("writes jsonrpc 2.0 on every kind of message: a reply, an error reply and a channel event (296)", async () => {
    report("001-a.md");
    const s = await ready();
    const unknownMethod = await s.call("no/such/method");
    const unknownTool = await s.call("tools/call", { name: "no_such_tool", arguments: {} });
    const watched = await s.watch();
    await until(() => s.events().length >= 1);
    expect(unknownMethod).toMatchObject({ jsonrpc: "2.0", error: { code: -32601 } });
    expect(unknownTool).toMatchObject({ jsonrpc: "2.0", error: { code: -32602 } });
    expect(watched).toMatchObject({ jsonrpc: "2.0", result: {} });
    expect(s.events()).toHaveLength(1);
    expect(s.events()[0].jsonrpc).toBe("2.0");
  });
});

/** The `Test event: t-...` id a watch_epic result names, or undefined when it asks for no proof. */
const testIdIn = (text: string) => /Test event: (t-[0-9a-f]{8})\b/.exec(text)?.[1];

describe("the server decides the delivery test from the flag and the recorded block (413)", () => {
  /** A recorded block, written by the real `channel-blocked` command into the main checkout (the project root here). */
  const recordBlock = () =>
    expect(script("maestro-epic.cjs", ["channel-blocked", "e1", "--from", "boss"]).code).toBe(0);
  const blockFile = () => path.join(root, ".claude", "maestro_channels_blocked.json");

  it("flag ON, no block, first call: no test event, no timer and no watch, waiting entries still listed and announced", async () => {
    const r1 = report("001-a.md");
    const s = await ready({ MAESTRO_CHANNEL_FLAG: "on" });
    const text = (await s.watch()).result.content[0].text as string;
    expect(text).toContain("Channel flag: ON");
    expect(text).toContain("the doorbell is taken as working");
    expect(text).toContain("Arm no timer and no `watch`; end your turn.");
    expect(testIdIn(text)).toBeUndefined();
    expect(text).not.toContain("--for 30");
    expect(text).toContain(`report ${r1} for 001-a.md is in `);
    expect(text).toContain("never from the event");
    await until(() => s.events().length >= 1);
    const r2 = report("002-b.md");
    await until(() => s.events().length >= 2);
    await wait(400);
    expect(s.events().map((e) => e.params.meta.entry_id)).toEqual([r1, r2]);
    expect(s.tests()).toEqual([]);
  });

  it("flag ON with a recorded block: one test event with the named id, the timed proof and the clear step", async () => {
    recordBlock();
    expect(fs.existsSync(blockFile())).toBe(true);
    const r1 = report("001-a.md");
    const s = await ready({ MAESTRO_CHANNEL_FLAG: "on" });
    const text = (await s.watch()).result.content[0].text as string;
    expect(text).toContain("a manager recorded that the organization blocks channels");
    expect(text).toContain("channel-blocked e1 --clear");
    const id = testIdIn(text);
    expect(id, text).toBeTruthy();
    expect(text).toContain("watch e1 --for 30");
    expect(text).not.toContain("taken as working");
    expect(text).toContain(`report ${r1} for 001-a.md is in `);
    expect(text).toContain("never from the event");
    await until(() => s.tests().length >= 1 && s.events().length >= 1);
    await wait(300);
    expect(s.tests().map((e) => e.params.meta.entry_id)).toEqual([id]);
    expect(s.events().map((e) => e.params.meta.entry_id)).toEqual([r1]);
  });

  it("a missing or malformed record counts as no block", async () => {
    fs.writeFileSync(blockFile(), "{ not json");
    const a = await ready({ MAESTRO_CHANNEL_FLAG: "on" });
    expect((await a.watch()).result.content[0].text).toContain("the doorbell is taken as working");
    fs.writeFileSync(blockFile(), JSON.stringify({ blocked: false, reported_at: "x", epic: "e1" }));
    const b = await ready({ MAESTRO_CHANNEL_FLAG: "on" });
    expect((await b.watch()).result.content[0].text).toContain("the doorbell is taken as working");
    await wait(300);
    expect([...a.tests(), ...b.tests()]).toEqual([]);
  });

  it("flag UNKNOWN: one test event and the timed proof", async () => {
    const s = await ready({ MAESTRO_CHANNEL_FLAG: "unknown" });
    const text = (await s.watch()).result.content[0].text as string;
    expect(text).toContain("Channel flag: UNKNOWN");
    const id = testIdIn(text);
    expect(id, text).toBeTruthy();
    expect(text).toContain("watch e1 --for 30");
    expect(text).toContain("Nothing is waiting now.");
    expect(text).toContain("never from the event");
    await until(() => s.tests().length >= 1);
    expect(s.tests().map((e) => e.params.meta.entry_id)).toEqual([id]);
  });

  it("flag OFF, first and repeated call: no test event, the launch command and the fallback", async () => {
    const r1 = report("001-a.md");
    const s = await ready({ MAESTRO_CHANNEL_FLAG: "off" });
    for (const _ of [1, 2]) {
      const text = (await s.watch()).result.content[0].text as string;
      expect(text).toContain("Channel flag: OFF");
      expect(text).toContain("--dangerously-load-development-channels plugin:maestro@");
      expect(text).toContain("arm `watch` under Monitor now as the fallback");
      expect(testIdIn(text)).toBeUndefined();
      expect(text).toContain(`report ${r1} for 001-a.md is in `);
      expect(text).toContain("never from the event");
    }
    await until(() => s.events().length >= 1);
    await wait(300);
    expect(s.tests()).toEqual([]);
    expect(s.events().map((e) => e.params.meta.entry_id)).toEqual([r1]);
  });

  it("a repeated call for a scope already watched, flag ON or UNKNOWN, sends a test event and asks for the timed proof", async () => {
    for (const flag of ["on", "unknown"]) {
      const r1 = report("001-a.md");
      const s = await ready({ MAESTRO_CHANNEL_FLAG: flag });
      await s.watch();
      await until(() => s.events().length >= 1);
      const before = s.tests().length;
      const text = (await s.watch()).result.content[0].text as string;
      expect(text).toContain('Already watching epic "e1"');
      expect(text).toContain("This repeated call tests delivery");
      const id = testIdIn(text);
      expect(id, text).toBeTruthy();
      expect(text).toContain("watch e1 --for 30");
      expect(text).toContain(`report ${r1} for 001-a.md is in `);
      expect(text).toContain("never from the event");
      await until(() => s.tests().length > before);
      await wait(300);
      expect(s.tests().at(-1)?.params.meta.entry_id).toBe(id);
      // the entry already announced is not announced again by the repeated call
      expect(s.events().map((e) => e.params.meta.entry_id)).toEqual([r1]);
      expect(script("maestro-epic.cjs", ["ack", "e1", r1]).code).toBe(0);
      s.child.kill();
    }
  });

  it("a relaunch's first call is a first call again: flag ON with no block sends no test", async () => {
    const first = await ready({ MAESTRO_CHANNEL_FLAG: "on" });
    await first.watch();
    await first.watch();
    await until(() => first.tests().length >= 1);
    first.child.kill();
    const second = await ready({ MAESTRO_CHANNEL_FLAG: "on" });
    expect((await second.watch()).result.content[0].text).toContain("the doorbell is taken as working");
    await wait(300);
    expect(second.tests()).toEqual([]);
  });
});

describe("a linked worktree and the flag OFF, against the real server (413, test agent round 2)", () => {
  // Independent of the builder's hints: derived from the acceptance criteria ("the block record is found when it sits
  // in the main checkout and the server runs with that checkout as its project root") and from the server's code
  // path (watchEpic reads the record only when the flag is ON; testWanted returns false for flag OFF).
  const mainBlockFile = () => path.join(root, ".claude", "maestro_channels_blocked.json");
  /** A linked worktree of the project root, on an unborn branch (no initial commit needed). */
  const linkedWorktree = () => {
    const wt = path.join(tmp, "wt");
    execFileSync("git", ["worktree", "add", "--orphan", "-b", "task-wt", wt], { cwd: root });
    return wt;
  };

  it("flag OFF with a recorded block sends no test event and still gives the launch command (source: acceptance criterion, flag OFF)", async () => {
    expect(script("maestro-epic.cjs", ["channel-blocked", "e1", "--from", "boss"]).code).toBe(0);
    expect(fs.existsSync(mainBlockFile())).toBe(true);
    const s = await ready({ MAESTRO_CHANNEL_FLAG: "off" });
    const text = (await s.watch()).result.content[0].text as string;
    expect(text).toContain("Channel flag: OFF");
    expect(text).toContain("--dangerously-load-development-channels plugin:maestro@");
    expect(text).toContain("arm `watch` under Monitor now as the fallback");
    expect(testIdIn(text)).toBeUndefined();
    await wait(400);
    expect(s.tests()).toEqual([]);
  });

  it("a server started from a linked worktree finds the record in the main checkout and sends one test event (source: acceptance criterion, linked worktree)", async () => {
    const wt = linkedWorktree();
    expect(script("maestro-epic.cjs", ["channel-blocked", "e1", "--from", "boss"]).code).toBe(0);
    expect(fs.existsSync(mainBlockFile())).toBe(true);
    expect(fs.existsSync(path.join(wt, ".claude", "maestro_channels_blocked.json"))).toBe(false);
    const r1 = report("001-a.md");
    const s = await ready({ MAESTRO_CHANNEL_FLAG: "on", CLAUDE_PROJECT_DIR: wt });
    const text = (await s.watch()).result.content[0].text as string;
    expect(text).toContain("a manager recorded that the organization blocks channels");
    const id = testIdIn(text);
    expect(id, text).toBeTruthy();
    await until(() => s.tests().length >= 1 && s.events().length >= 1);
    await wait(300);
    expect(s.tests().map((e) => e.params.meta.entry_id)).toEqual([id]);
    expect(s.events().map((e) => e.params.meta.entry_id)).toEqual([r1]);
  });

  it("a record only in the linked worktree is not read: the main checkout decides (no test event, flag ON)", async () => {
    const wt = linkedWorktree();
    fs.mkdirSync(path.join(wt, ".claude"), { recursive: true });
    fs.writeFileSync(
      path.join(wt, ".claude", "maestro_channels_blocked.json"),
      JSON.stringify({ blocked: true, reported_at: "x", epic: "e1" })
    );
    const s = await ready({ MAESTRO_CHANNEL_FLAG: "on", CLAUDE_PROJECT_DIR: wt });
    const text = (await s.watch()).result.content[0].text as string;
    expect(text).toContain("the doorbell is taken as working");
    expect(testIdIn(text)).toBeUndefined();
    await wait(300);
    expect(s.tests()).toEqual([]);
  });
});
