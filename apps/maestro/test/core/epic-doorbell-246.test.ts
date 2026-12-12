// `246`: the epic doorbell channel server (plugins/maestro/scripts/maestro-epic-channel.cjs) spoken to over
// stdio, as design-studio's channel test does, against a real epic whose inbox the plugin's own
// maestro-epic.cjs writes. The server is the plugin's script itself (it runs from the plugin, never from
// a project copy).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expectOnlyJsonRpc, readJsonRpc, type Message } from "../helpers/json-rpc-lines.js";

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
  const res = spawnSync("node", [path.join(SCRIPTS, name), ...args], {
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
  const events = () => out.filter((m) => m.method === "notifications/claude/channel");
  const call = async (method: string, params: object = {}) => {
    const id = next++;
    rpc({ id, method, params });
    await until(() => out.some((m) => m.id === id));
    return out.find((m) => m.id === id) as Message;
  };
  const watch = (slug = "e1") => call("tools/call", { name: "watch_epic", arguments: { slug } });
  return { child, out, rpc, events, call, watch };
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
    expect(text).toContain("Channel: ON");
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
    expect(text).toContain("Channel: OFF");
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
