// `scripts/with-verify-slot.mjs` through REAL processes: the wrapper runs a real node child, the slot
// is a real directory under a per-test TMPDIR (os.tmpdir() reads TMPDIR on macOS and Linux), nothing is
// mocked. Every wait is a condition the test polls for (the holder started, the second caller printed
// its waiting line, a process exited), never a fixed sleep. The one limit the script does not let a
// test shorten, its 30 s stale window, is exercised by backdating the slot's mtime instead of waiting.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "../../../..");
const SCRIPT = path.join(REPO, "scripts", "with-verify-slot.mjs");
const WAITING = "another full run is using the machine";

// A child that holds the slot until the test writes `release`. It writes `up` as soon as it runs (so
// the test knows the wrapper has taken the slot and spawned it), writes `done` when it lets go, and
// exits on its own if its wrapper dies (its parent pid changes), so a SIGKILL test leaks no process.
const HOLDER_SRC = [
  'const fs = require("fs");',
  "const [release, done, up] = process.argv.slice(1);",
  'fs.writeFileSync(up, "up");',
  "const parent = process.ppid;",
  "const t = setInterval(() => {",
  "  if (fs.existsSync(release) || process.ppid !== parent) {",
  "    clearInterval(t);",
  '    fs.writeFileSync(done, "holder-done");',
  "    process.exit(0);",
  "  }",
  "}, 50);",
].join("\n");

// A queued caller's child: records whether the holder had finished when it ran, then exits 7.
const WAITER_SRC = [
  'const fs = require("fs");',
  'fs.writeFileSync(process.argv[2], fs.existsSync(process.argv[1]) ? "after-holder" : "concurrent");',
  "process.exit(7);",
].join("\n");

let tmp = "";
const live: ChildProcess[] = [];

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "verify-slot-")));
});

afterEach(() => {
  for (const child of live.splice(0)) {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  }
  fs.rmSync(tmp, { recursive: true, force: true });
});

const slot0 = (dir = tmp) => path.join(dir, "maestro-verify-slots", "slot-0");

/** A caller's env: its own TMPDIR (the queue lives under os.tmpdir()), the slot count pinned or unset. */
function callerEnv(opts: { tmpdir?: string; slots?: string } = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, TMPDIR: opts.tmpdir ?? tmp };
  delete env.MAESTRO_VERIFY_SLOTS;
  if (opts.slots !== undefined) env.MAESTRO_VERIFY_SLOTS = opts.slots;
  return env;
}

function track(proc: ChildProcess) {
  let stderr = "";
  proc.stderr?.on("data", (d: Buffer) => (stderr += d.toString()));
  live.push(proc);
  return { proc, err: () => stderr };
}

/** A caller started and awaited by the test: `childArgs` is the command the wrapper runs. */
function spawnCaller(childArgs: string[], opts?: { tmpdir?: string; slots?: string }) {
  return track(
    spawn(process.execPath, [SCRIPT, process.execPath, ...childArgs], {
      env: callerEnv(opts),
      stdio: ["ignore", "pipe", "pipe"],
    })
  );
}

/** A caller run to completion, with a bound that turns a wrong wait into a failed status, not a hang. */
function runCaller(childArgs: string[], opts?: { tmpdir?: string; slots?: string }) {
  return spawnSync(process.execPath, [SCRIPT, process.execPath, ...childArgs], {
    encoding: "utf8",
    env: callerEnv(opts),
    timeout: 10_000,
  });
}

/** A holder that has taken the slot: returns once the child is running under it. */
async function startHolder(opts?: { tmpdir?: string; slots?: string }) {
  const release = path.join(tmp, "release");
  const done = path.join(tmp, "holder-done");
  const up = path.join(tmp, "holder-up");
  const holder = spawnCaller(["-e", HOLDER_SRC, release, done, up], opts);
  await until("the holder to take the slot and start its child", () => fs.existsSync(up));
  return { ...holder, release, done };
}

/** Polls a condition with a bound, so a broken script fails with its label instead of a bare timeout. */
async function until(label: string, ok: () => boolean): Promise<void> {
  const end = Date.now() + 15_000;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`gave up waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

function exited(proc: ChildProcess): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  if (proc.exitCode !== null || proc.signalCode !== null) {
    return Promise.resolve({ code: proc.exitCode, signal: proc.signalCode });
  }
  return new Promise((resolve) => proc.once("exit", (code, signal) => resolve({ code, signal })));
}

describe("with-verify-slot.mjs: the machine-wide verify slot, through real processes", () => {
  it("a second caller waits while the slot is held, runs after the release, and exits with the child's code", async () => {
    const holder = await startHolder();
    const out = path.join(tmp, "second-out");
    const second = spawnCaller(["-e", WAITER_SRC, holder.done, out]);
    await until("the second caller to report that it is waiting", () => second.err().includes(WAITING));
    expect(second.proc.exitCode).toBeNull();
    expect(fs.existsSync(out)).toBe(false);

    fs.writeFileSync(holder.release, "");
    const [h, s] = await Promise.all([exited(holder.proc), exited(second.proc)]);
    expect(h.code).toBe(0);
    expect(s.code).toBe(7);
    expect(fs.readFileSync(out, "utf8")).toBe("after-holder");
    expect(fs.existsSync(slot0())).toBe(false);
  });

  it("a caller that finds the slot free runs at once with no waiting line, and releases the slot after its child exits", () => {
    const r = runCaller(["-e", "process.exit(0)"]);
    expect(r.status).toBe(0);
    expect(r.stderr).not.toContain(WAITING);
    expect(fs.existsSync(slot0())).toBe(false);
  });

  it("the caller exits with the child's non-zero code and still releases the slot", () => {
    const r = runCaller(["-e", "process.exit(3)"]);
    expect(r.status).toBe(3);
    expect(fs.existsSync(slot0())).toBe(false);
  });

  it("a child killed by a signal makes the caller exit 1 and still releases the slot", () => {
    const r = runCaller(["-e", "process.kill(process.pid, 'SIGTERM')"]);
    expect(r.status).toBe(1);
    expect(fs.existsSync(slot0())).toBe(false);
  });

  it("a slot nobody has touched for longer than the stale window is taken over at once", async () => {
    const holder = await startHolder();
    holder.proc.kill("SIGKILL");
    await exited(holder.proc);
    // The killed wrapper never released, so the slot is left behind, as a crashed run leaves it.
    expect(fs.existsSync(slot0())).toBe(true);
    const old = new Date(Date.now() - 10 * 60_000);
    fs.utimesSync(slot0(), old, old);

    const r = runCaller(["-e", "process.exit(0)"]);
    expect(r.status).toBe(0);
    expect(r.stderr).not.toContain(WAITING);
    expect(fs.existsSync(slot0())).toBe(false);
  });

  it("a slot touched recently still blocks, even when the holder that took it was killed", async () => {
    const holder = await startHolder();
    holder.proc.kill("SIGKILL");
    await exited(holder.proc);
    const second = spawnCaller(["-e", "process.exit(0)"]);
    await until("the second caller to report that it is waiting", () => second.err().includes(WAITING));
    expect(second.proc.exitCode).toBeNull();
    second.proc.kill("SIGKILL");
    await exited(second.proc);
  });

  it("MAESTRO_VERIFY_SLOTS=0 turns the queue off: a caller runs at once while a slot is held, and never touches it", async () => {
    const holder = await startHolder();
    const r = runCaller(["-e", "process.exit(0)"], { slots: "0" });
    expect(r.status).toBe(0);
    expect(r.stderr).not.toContain(WAITING);
    expect(fs.existsSync(slot0())).toBe(true);

    fs.writeFileSync(holder.release, "");
    expect((await exited(holder.proc)).code).toBe(0);
  });

  it("MAESTRO_VERIFY_SLOTS=2 lets a second run go while one slot is held, and releases only its own", async () => {
    const holder = await startHolder();
    const r = runCaller(["-e", "process.exit(0)"], { slots: "2" });
    expect(r.status).toBe(0);
    expect(r.stderr).not.toContain(WAITING);
    expect(fs.existsSync(slot0())).toBe(true);
    expect(fs.existsSync(path.join(tmp, "maestro-verify-slots", "slot-1"))).toBe(false);

    fs.writeFileSync(holder.release, "");
    expect((await exited(holder.proc)).code).toBe(0);
  });

  it("a temp dir that cannot hold a slot runs the command unqueued, and says so", () => {
    const notADir = path.join(tmp, "not-a-dir");
    fs.writeFileSync(notADir, "");
    const r = runCaller(["-e", "process.exit(0)"], { tmpdir: notADir });
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("not queuing");
    expect(r.stderr).not.toContain(WAITING);
  });

  it("SIGINT to a waiting caller ends it and leaves the holder's slot alone", async () => {
    const holder = await startHolder();
    const second = spawnCaller(["-e", "process.exit(0)"]);
    await until("the second caller to report that it is waiting", () => second.err().includes(WAITING));
    second.proc.kill("SIGINT");
    const s = await exited(second.proc);
    expect(s.signal).toBe("SIGINT");
    expect(fs.existsSync(slot0())).toBe(true);
    expect(holder.proc.exitCode).toBeNull();

    fs.writeFileSync(holder.release, "");
    expect((await exited(holder.proc)).code).toBe(0);
  });

  it("SIGINT to a running caller reaches its child; the caller exits 1 and releases the slot", async () => {
    const holder = await startHolder();
    holder.proc.kill("SIGINT");
    expect((await exited(holder.proc)).code).toBe(1);
    expect(fs.existsSync(slot0())).toBe(false);
  });

  it("the root test and verify scripts run through the slot", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts.test).toContain("with-verify-slot.mjs");
    expect(pkg.scripts.verify).toMatch(/with-verify-slot\.mjs turbo run .*\btest\b/);
  });

  it("a caller with another TMPDIR is not queued: the slot is per os.tmpdir(), not per machine (known limit)", async () => {
    const holder = await startHolder();
    const other = path.join(tmp, "other-tmp");
    fs.mkdirSync(other);
    const r = runCaller(["-e", "process.exit(0)"], { tmpdir: other });
    expect(r.status).toBe(0);
    expect(r.stderr).not.toContain(WAITING);

    fs.writeFileSync(holder.release, "");
    expect((await exited(holder.proc)).code).toBe(0);
  });
});
