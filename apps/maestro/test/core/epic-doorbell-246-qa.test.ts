// `246` QA probes: the epic doorbell channel server (plugins/maestro/scripts/maestro-epic-channel.cjs)
// over stdio, for the event kinds the first test file does not cover (note and review request), and for
// the channel flag read from a REAL parent process's command line (no MAESTRO_CHANNEL_FLAG override).
// The server and the epic CLI are the plugin's own scripts, run against a throwaway project.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expectOnlyJsonRpc, readJsonRpc, type Message } from "../helpers/json-rpc-lines.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.resolve(here, "../../../../plugins/maestro/scripts");
const SERVER = path.join(SCRIPTS, "maestro-epic-channel.cjs");

/** The test process's env without the worker variables a containerized run would leak into the CLI and server. */
const CLEAN_ENV: NodeJS.ProcessEnv = (() => {
  const e = { ...process.env };
  delete e.MAESTRO_WORKER_RUNTIME;
  delete e.MAESTRO_WORKER_BASE;
  delete e.MAESTRO_WORKER_BRANCH;
  return e;
})();
const SECRET = "SECRET-BODY-246-QA";

/**
 * Whether this process's own launch command can be read the way the channel server reads its parent's
 * (`/proc/<pid>/cmdline`, else one `ps` call). Inside the macOS sandbox neither works: there is no /proc, and
 * `ps` is refused (EPERM), so the server reports the channel flag as UNKNOWN whatever the real launch was.
 */
const launchCommandReadable: boolean = (() => {
  try {
    if (fs.readFileSync(`/proc/${process.pid}/cmdline`, "utf8").trim()) return true;
  } catch {
    // no /proc here: ask ps
  }
  const r = spawnSync("ps", ["-o", "command=", "-p", String(process.pid)], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  return r.status === 0 && r.stdout.trim() !== "";
})();
const SANDBOX_LAUNCH_NOTE =
  "inside the macOS sandbox the launch command of a process cannot be read (ps is refused and there is no /proc), so the " +
  "server reports the channel flag as UNKNOWN; outside the sandbox this test reads the real parent's command line";

let tmp: string;
let root: string;
const children: ChildProcessWithoutNullStreams[] = [];

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-246-qa-"));
  root = path.join(tmp, "p");
  fs.mkdirSync(root, { recursive: true });
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root });
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "001-a.md"), "# 001-a\n\n## Blocked by\n\nNone\n");
  expect(script("maestro-task-status.cjs", ["sync"]).code).toBe(0);
  expect(script("maestro-epic.cjs", ["create", "e1", "--manager", "boss"]).code).toBe(0);
  expect(script("maestro-epic.cjs", ["create", "e0", "--manager", "other"]).code).toBe(0);
  expect(script("maestro-epic.cjs", ["link", "e1", "001-a.md"]).code).toBe(0);
});

afterEach(() => {
  for (const c of children.splice(0)) c.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
  expectOnlyJsonRpc();
});

function script(name: string, args: string[], input = "") {
  const res = runScript([path.join(SCRIPTS, name), ...args], {
    encoding: "utf8",
    env: { ...CLEAN_ENV, CLAUDE_PROJECT_DIR: root, HOME: tmp, CLAUDE_CODE_SESSION_ID: "sess-246-qa" },
    input,
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

/**
 * This sandbox has no `ps` binary, and the server's flag probe runs `ps -o command= -p <ppid>`. Where
 * `ps` is missing, a shim that reads `/proc/<pid>/cmdline` stands in for it, so the real-parent probes
 * still exercise the parent process's real command line. On a host with `ps` the real one is used.
 */
function psAvailable(): boolean {
  return spawnSync("sh", ["-c", "command -v ps"], { encoding: "utf8" }).status === 0;
}
function psShimPath(): string | null {
  if (psAvailable()) return null;
  const bin = path.join(tmp, "bin");
  fs.mkdirSync(bin, { recursive: true });
  const shim = path.join(bin, "ps");
  fs.writeFileSync(
    shim,
    '#!/bin/sh\npid=""\nwhile [ $# -gt 0 ]; do case "$1" in -p) pid="$2"; shift;; esac; shift; done\ntr "\\0" " " < "/proc/$pid/cmdline"; echo\n'
  );
  fs.chmodSync(shim, 0o755);
  return bin;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(fn: () => boolean, ms = 5000) {
  for (let t = 0; t < ms; t += 25) {
    if (fn()) return true;
    await wait(25);
  }
  return false;
}

/**
 * Starts `argv` (node + args) with a clean environment (no MAESTRO_CHANNEL_FLAG), speaks MCP over its
 * stdio, and returns helpers. `argv` is either the server itself or a wrapper that spawns it.
 */
async function session(argv: string[], env: Record<string, string> = {}) {
  const base = { ...CLEAN_ENV, CLAUDE_PROJECT_DIR: root, MAESTRO_CHANNEL_POLL_MS: "100" } as Record<string, string>;
  delete base.MAESTRO_CHANNEL_FLAG;
  const shimBin = env.PATH === undefined ? psShimPath() : null;
  if (shimBin) base.PATH = shimBin + path.delimiter + (process.env.PATH ?? "");
  const child = spawn(process.execPath, argv, { cwd: root, env: { ...base, ...env }, stdio: ["pipe", "pipe", "pipe"] });
  children.push(child);
  const out = readJsonRpc(child.stdout);
  let next = 1;
  const rpc = (m: object) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
  const call = async (method: string, params: object = {}) => {
    const id = next++;
    rpc({ id, method, params });
    await until(() => out.some((m) => m.id === id));
    return out.find((m) => m.id === id) as Message;
  };
  /** The inbox-entry events, without the delivery test event every `watch_epic` call sends (`247`). */
  const events = () => out.filter((m) => m.method === "notifications/claude/channel" && m.params.meta.kind !== "test");
  await call("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "t", version: "0" },
  });
  rpc({ method: "notifications/initialized" });
  const watch = (slug = "e1") => call("tools/call", { name: "watch_epic", arguments: { slug } });
  return { child, out, events, watch };
}

/** A wrapper process whose own command line carries `flags`, and which runs the server as its child. */
function wrapperWith(flags: string[]): string[] {
  const wrapper = path.join(tmp, "wrapper.cjs");
  fs.writeFileSync(
    wrapper,
    [
      'const { spawn } = require("child_process");',
      `const c = spawn(process.execPath, [${JSON.stringify(SERVER)}], { stdio: "inherit", env: process.env });`,
      'c.on("exit", (code) => process.exit(code ?? 0));',
    ].join("\n")
  );
  return [wrapper, ...flags];
}

describe("epic doorbell channel server (246) - QA probes", () => {
  it("sends a note event over stdio with ids and the path only, and the note body never leaves the file", async () => {
    const res = script(
      "maestro-epic.cjs",
      ["note", "e1", "--from-epic", "e0", "--subject", "hi", "--file", "-"],
      `body ${SECRET}\n`
    );
    expect(res.code, res.stderr).toBe(0);
    const id = /\b(n\d{3})\b/.exec(res.stdout)?.[1];
    expect(id, res.stdout).toBeTruthy();

    const s = await session([SERVER]);
    const text = (await s.watch()).result.content[0].text as string;
    expect(text).toContain(`note ${id} from epic e0`);
    await until(() => s.events().length >= 1);
    await wait(300);
    const events = s.events();
    expect(events).toHaveLength(1);
    const [event] = events;
    expect(event.params.meta).toMatchObject({ epic: "e1", kind: "note", entry_id: id, from_epic: "e0" });
    expect(event.params.meta).not.toHaveProperty("task");
    expect(fs.existsSync(event.params.meta.file)).toBe(true);
    expect(event.params.content).toContain(`note ${id}`);
    expect(event.params.content).not.toContain("\n");
    expect(JSON.stringify(s.out)).not.toContain(SECRET);
  });

  it("sends a manager review request event over stdio with the task and the entry id, never the brief", async () => {
    const review = path.join(root, ".claude", "maestro-tasks", "001-a.review.md");
    fs.writeFileSync(
      review,
      `# Review\n\n## Goal\n\n${SECRET}\n\n## Deviations\n\nNone\n\n## Decisions\n\nNone\n\n## Touches\n\nNone\n\n## Sibling impact\n\nNone\n\n## Questions\n\nNone\n`
    );
    const res = script("maestro-epic.cjs", ["review-request", "--task", "001-a.md", "--file", review]);
    expect(res.code, res.stderr + res.stdout).toBe(0);
    const id = /\b(m\d{3})\b/.exec(res.stdout)?.[1];
    expect(id, res.stdout).toBeTruthy();

    const s = await session([SERVER]);
    const text = (await s.watch()).result.content[0].text as string;
    expect(text).toContain(`${id}`);
    await until(() => s.events().length >= 1);
    await wait(300);
    const events = s.events();
    expect(events).toHaveLength(1);
    expect(events[0].params.meta).toMatchObject({ epic: "e1", kind: "review", entry_id: id, task: "001-a.md" });
    expect(fs.existsSync(events[0].params.meta.file)).toBe(true);
    expect(JSON.stringify(s.out)).not.toContain(SECRET);
  });

  it("reads the channel flag from a real parent process's command line: flag present gives ON", async (ctx) => {
    if (!launchCommandReadable) ctx.skip(SANDBOX_LAUNCH_NOTE);
    const s = await session(wrapperWith(["--dangerously-load-development-channels", "plugin:maestro@testmkt"]));
    const text = (await s.watch()).result.content[0].text as string;
    expect(text).toContain("Channel flag: ON");
  });

  it("reads the channel flag from a real parent process's command line: no flag gives OFF with the launch command", async (ctx) => {
    if (!launchCommandReadable) ctx.skip(SANDBOX_LAUNCH_NOTE);
    const s = await session(wrapperWith(["--model", "sonnet"]));
    const text = (await s.watch()).result.content[0].text as string;
    expect(text).toContain("Channel flag: OFF");
    expect(text).toContain("--dangerously-load-development-channels plugin:maestro@");
    // `446`: the printed manager command compacts at 140k, and the channel flag stays last; `452`: it resumes by name.
    expect(text).toContain(
      "claude --resume '<session name>' --autocompact 140k --dangerously-load-development-channels plugin:maestro@"
    );
  });

  it("reads ON when two flag entries (maestro and design-studio) share the command line", async (ctx) => {
    if (!launchCommandReadable) ctx.skip(SANDBOX_LAUNCH_NOTE);
    const s = await session(
      wrapperWith(["--dangerously-load-development-channels", "plugin:design-studio@testmkt", "plugin:maestro@testmkt"])
    );
    const text = (await s.watch()).result.content[0].text as string;
    expect(text).toContain("Channel flag: ON");
  });

  // The flag probe runs `ps`. On Linux hosts without procps (minimal images, this sandbox) the server cannot
  // read the parent's command line and reports UNKNOWN even when the flag is on; `/proc/<ppid>/cmdline` is the
  // Linux source that needs no binary. Linux only: macOS has no /proc, and the probe there uses ps.
  it.skipIf(process.platform !== "linux")(
    "reads ON from the parent's command line on Linux even when ps is not installed",
    async () => {
      const empty = path.join(tmp, "no-ps-bin");
      fs.mkdirSync(empty, { recursive: true });
      const s = await session(wrapperWith(["--dangerously-load-development-channels", "plugin:maestro@testmkt"]), {
        PATH: empty,
      });
      const text = (await s.watch()).result.content[0].text as string;
      expect(text).toContain("Channel flag: ON");
    }
  );
});
