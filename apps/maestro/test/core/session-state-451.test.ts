// `451`: the one locked session.json update (`session-state.ts`) and the shared folder lock (`dir-lock.ts`). In-process,
// real files under a temp folder.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { acquireDirLock, isDirLockBusy } from "../../src/core/dir-lock.js";
import {
  isSessionStateUnreadable,
  readSessionStrict,
  SESSION_STATE_LOCK_NAME,
  unreadableSessionMessage,
  updateSessionState,
  writeSessionChange,
} from "../../src/core/session-state.js";
import { ensureSessionRunId, writeSession } from "../../src/core/session-runtime.js";

let tmp: string;
let dir: string;
let file: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "session-state-451-"));
  dir = path.join(tmp, ".claude", "maestro_sessions", "11111111-2222-3333-4444-555555555555");
  fs.mkdirSync(dir, { recursive: true });
  file = path.join(dir, "session.json");
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const read = () => JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;

describe("updateSessionState", () => {
  it("applies the change to a fresh read and leaves no temp file or lock behind", () => {
    fs.writeFileSync(file, JSON.stringify({ a: 1 }));
    const r = updateSessionState(file, (s) => ({ ...s, b: 2 }));
    expect(r.written).toBe(true);
    expect(read()).toEqual({ a: 1, b: 2 });
    expect(fs.readdirSync(dir).sort()).toEqual(["session.json"]);
  });

  it("passes {} for a missing file and writes nothing for a null change", () => {
    let seen: unknown = null;
    const r = updateSessionState(file, (s, existed) => {
      seen = { s, existed };
      return null;
    });
    expect(seen).toEqual({ s: {}, existed: false });
    expect(r.written).toBe(false);
    expect(fs.existsSync(file)).toBe(false);
  });

  it("never recreates a deleted session folder", () => {
    fs.rmSync(dir, { recursive: true });
    expect(() => updateSessionState(file, () => ({ a: 1 }))).toThrow();
    expect(fs.existsSync(dir)).toBe(false);
  });

  it("refuses a file that does not parse and leaves it byte-identical", () => {
    for (const text of ["{not json", "[1,2]", "null", ""]) {
      fs.writeFileSync(file, text);
      let err: unknown = null;
      try {
        updateSessionState(file, () => ({ a: 1 }));
      } catch (e) {
        err = e;
      }
      expect(isSessionStateUnreadable(err)).toBe(true);
      expect((err as Error).message).toContain(file);
      expect(fs.readFileSync(file, "utf8")).toBe(text);
    }
  });

  it("waits on a held lock, then reports it busy without writing", () => {
    fs.writeFileSync(file, "{}");
    const held = acquireDirLock(dir, path.join(dir, SESSION_STATE_LOCK_NAME), {
      waitMs: 100,
      staleMs: 60_000,
      what: "test",
    });
    try {
      expect(() =>
        acquireDirLock(dir, path.join(dir, SESSION_STATE_LOCK_NAME), { waitMs: 100, staleMs: 60_000, what: "test" })
      ).toThrow(expect.objectContaining({ name: "DirLockBusyError" }));
    } finally {
      held.release();
    }
    expect(fs.existsSync(path.join(dir, SESSION_STATE_LOCK_NAME))).toBe(false);
  });

  it("breaks a dead writer's lock once it is stale", () => {
    fs.writeFileSync(file, "{}");
    const lock = path.join(dir, SESSION_STATE_LOCK_NAME);
    fs.mkdirSync(lock);
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(lock, old, old);
    updateSessionState(file, (s) => ({ ...s, a: 1 }));
    expect(read()).toEqual({ a: 1 });
    expect(fs.existsSync(lock)).toBe(false);
  });
});

describe("writeSessionChange", () => {
  it("writes only what changed, keeping another writer's change made meanwhile", () => {
    const before = { workflow: "w", plan: { steps: [{ label: "@a", status: "pending" }] } };
    fs.writeFileSync(file, JSON.stringify({ ...before, active_task: "001-x.md" }));
    const after = { workflow: "w", plan: { steps: [{ label: "@a", status: "done" }] } };
    writeSessionChange(file, before, after);
    expect(read()).toEqual({ ...after, active_task: "001-x.md" });
  });

  it("removes only the handoff issues it read", () => {
    const a = { kind: "missing", agent_id: "a" };
    const b = { kind: "missing", agent_id: "b" };
    fs.writeFileSync(file, JSON.stringify({ handoff_issues: [a, b] }));
    writeSessionChange(file, { handoff_issues: [a] }, {});
    expect(read()).toEqual({ handoff_issues: [b] });
  });

  it("writes nothing when nothing changed", () => {
    fs.writeFileSync(file, "{not json");
    expect(writeSessionChange(file, { a: 1 }, { a: 1 }).written).toBe(false);
  });
});

describe("session-runtime writers", () => {
  it("writeSession never replaces an unreadable file", () => {
    fs.writeFileSync(file, "{oops");
    expect(() => writeSession(file, { workflow: null, generated_instances: [], run_id: null })).toThrow();
    expect(fs.readFileSync(file, "utf8")).toBe("{oops");
  });

  it("ensureSessionRunId keeps a recorded id and fails open on an unreadable file", () => {
    fs.writeFileSync(file, JSON.stringify({ run_id: "r1" }));
    expect(ensureSessionRunId(file)).toBe("r1");
    fs.writeFileSync(file, "{oops");
    const minted = ensureSessionRunId(file);
    expect(typeof minted).toBe("string");
    expect(fs.readFileSync(file, "utf8")).toBe("{oops");
  });
});

describe("readSessionStrict / unreadableSessionMessage", () => {
  it("is null for a missing file and throws for an unreadable one", () => {
    expect(readSessionStrict(file)).toBeNull();
    fs.writeFileSync(file, "{oops");
    expect(() => readSessionStrict(file)).toThrow(unreadableSessionMessage(file));
  });

  it("never says no active task, not recorded or none recorded", () => {
    const text = unreadableSessionMessage(file).toLowerCase();
    for (const phrase of ["no active task", "not recorded", "none recorded"]) expect(text).not.toContain(phrase);
    expect(text).toContain("unreadable");
  });
});

it("isDirLockBusy is a name check", () => {
  expect(isDirLockBusy(Object.assign(new Error("x"), { name: "DirLockBusyError" }))).toBe(true);
  expect(isDirLockBusy(new Error("x"))).toBe(false);
});

// `451` round 2: only a DEAD holder's lock is broken, and a held lock always means a wait, never a refusal.
describe("the lock's break rule", () => {
  const LIB = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../../plugins/maestro/scripts/lib/maestro-session.cjs"
  );
  const lock = () => path.join(dir, SESSION_STATE_LOCK_NAME);
  const opts = { waitMs: 300, staleMs: 3000, what: "test" };
  const age = (p: string, ms: number) => {
    const t = new Date(Date.now() - ms);
    fs.lutimesSync(p, t, t);
  };
  const run = (args: string[]) =>
    new Promise<{ code: number | null; out: string }>((resolve) => {
      const child = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"] });
      let out = "";
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (out += d));
      child.on("close", (code) => resolve({ code, out }));
    });
  const childScript = (body: string) => {
    const f = path.join(tmp, `child-${Math.random().toString(16).slice(2)}.cjs`);
    fs.writeFileSync(f, `const fs = require("node:fs");\nconst lib = require(${JSON.stringify(LIB)});\n${body}\n`);
    return f;
  };

  it("a live holder keeps its lock however old it is: a waiter times out busy and takes nothing", () => {
    fs.writeFileSync(file, "{}");
    const held = acquireDirLock(dir, lock(), opts);
    try {
      age(lock(), 60_000);
      const owner = fs.readFileSync(path.join(lock(), "owner"), "utf8");
      expect(() => acquireDirLock(dir, lock(), opts)).toThrow(expect.objectContaining({ name: "DirLockBusyError" }));
      expect(fs.readFileSync(path.join(lock(), "owner"), "utf8")).toBe(owner);
    } finally {
      held.release();
    }
    expect(fs.existsSync(lock())).toBe(false);
  });

  it("a dead holder's lock is broken at once, however young", async () => {
    fs.writeFileSync(file, "{}");
    const gone = spawn(process.execPath, ["-e", ""]);
    const pid = gone.pid as number;
    await new Promise((r) => gone.on("close", r));
    let pidns = "";
    try {
      pidns = fs.readlinkSync("/proc/self/ns/pid");
    } catch {
      // macOS
    }
    fs.mkdirSync(lock());
    fs.writeFileSync(
      path.join(lock(), "owner"),
      JSON.stringify({ token: "dead", pid, host: os.hostname(), pidns, start: "" })
    );
    updateSessionState(file, (s) => ({ ...s, a: 1 }));
    expect(read()).toEqual({ a: 1 });
    expect(fs.existsSync(lock())).toBe(false);
    expect(fs.readdirSync(dir)).toEqual(["session.json"]);
  });

  it("a holder on another host is alive until the unjudged age, then broken", () => {
    fs.writeFileSync(file, "{}");
    fs.mkdirSync(lock());
    const other = { token: "far", pid: 1, host: `not-${os.hostname()}`, pidns: "", start: "" };
    fs.writeFileSync(path.join(lock(), "owner"), JSON.stringify(other));
    age(lock(), 60_000);
    expect(() => acquireDirLock(dir, lock(), opts)).toThrow(expect.objectContaining({ name: "DirLockBusyError" }));
    expect(() => acquireDirLock(dir, lock(), { ...opts, unjudgedMs: 30_000 }).release()).not.toThrow();
    expect(fs.existsSync(lock())).toBe(false);
  });

  it("a live holder in another process holding past 3 s (a slow state copy) keeps the lock, and no write is lost", async () => {
    fs.writeFileSync(file, JSON.stringify({ first: 1 }));
    const ready = path.join(tmp, "ready");
    const script = childScript(
      `const [dir, file, ready] = process.argv.slice(2);
lib.withSessionStateLock(dir, dir, () => {
  fs.writeFileSync(ready, "1");
  const until = Date.now() + 3600;
  while (Date.now() < until) {}
  const s = JSON.parse(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, JSON.stringify({ ...s, child: true }));
});`
    );
    const done = run([script, dir, file, ready]);
    while (!fs.existsSync(ready)) await new Promise((r) => setTimeout(r, 20));
    const t0 = Date.now();
    updateSessionState(file, (s) => ({ ...s, parent: true }));
    expect(Date.now() - t0).toBeGreaterThan(3000);
    const r = await done;
    expect(r.code, r.out).toBe(0);
    expect(read()).toEqual({ first: 1, child: true, parent: true });
    expect(fs.readdirSync(dir).sort()).toEqual(["session.json"]);
  }, 30_000);

  it("many writers in separate processes at once: every write succeeds and none is lost", async () => {
    fs.writeFileSync(file, JSON.stringify({ n: 0 }));
    const script = childScript(
      `const [file] = process.argv.slice(2);
for (let i = 0; i < 25; i++) lib.updateSessionState(file, (s) => ({ ...s, n: s.n + 1 }));`
    );
    const results = await Promise.all(Array.from({ length: 6 }, () => run([script, file])));
    for (const r of results) expect(r.code, r.out).toBe(0);
    expect(read()).toEqual({ n: 150 });
    expect(fs.readdirSync(dir)).toEqual(["session.json"]);
  }, 60_000);

  it("a link planted as the lock is never followed: a fresh one makes the write wait and fail busy, a stale one is unlinked", () => {
    fs.writeFileSync(file, "{}");
    const outside = path.join(tmp, "outside");
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, "owner"), "keep");
    fs.symlinkSync(outside, lock());
    expect(() => acquireDirLock(dir, lock(), opts)).toThrow(expect.objectContaining({ name: "DirLockBusyError" }));
    expect(fs.lstatSync(lock()).isSymbolicLink()).toBe(true);
    age(lock(), 60_000);
    updateSessionState(file, (s) => ({ ...s, a: 1 }));
    expect(fs.existsSync(lock())).toBe(false);
    expect(fs.readFileSync(path.join(outside, "owner"), "utf8")).toBe("keep");
    expect(read()).toEqual({ a: 1 });
  });
});
