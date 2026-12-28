// The full-run log (299): `scripts/verify-runs.mjs` in-process, and `scripts/with-verify-slot.mjs` through REAL
// processes, real git worktrees, real Turborepo runs and `just`. Nothing is mocked. Every test works in a copy of
// a throwaway repository under the OS temp dir, and the script finds its log from that copy's own checkout, so
// no test can reach this repository's real log or queue. Waits are conditions polled with a bound, never a
// fixed sleep, and MAESTRO_VERIFY_TEST_TIMINGS shortens the stale window as in verify-slot.test.ts.
//
// The Linux sampling (/proc) runs only on Linux: those tests are skipped on a macOS host, which records
// "unknown" for RAM and cores instead. Nothing in this file proves the Linux figures on macOS.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { pinnedEnv } from "../helpers/env.js";
import { fromTemplateSync } from "../helpers/template.js";
import * as runs from "../../../../scripts/verify-runs.mjs";

type Rec = Record<string, any>;

const { appendRun, judge, measure, oneLine, parseRun, summarise, treeRssKb, LOG_LIMIT, LOG_NAME } = runs;

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "../../../..");
const TURBO = path.join(REPO, "node_modules", ".bin", "turbo");
const WAITING = "another full run is using the machine";
const STALE_MS = 3000;
const SLOW = 120_000;
const linux = process.platform === "linux";
// As root, access(2) lets the process write into a folder with mode 555 or 000, so a cache "that cannot be
// written" is not reproduced and the tests that rely on it are skipped as root. A worker container runs as the
// host user's uid (worker-runtime.ts, `USER ${spec.uid}:${spec.gid}`), so it is root only when the host is.
const asRoot = process.getuid?.() === 0;
const hasJust = spawnSync("just", ["--version"]).status === 0;
const hasTurbo = fs.existsSync(TURBO);
const TURBO_ENV = { TURBO_TELEMETRY_DISABLED: "1", DO_NOT_TRACK: "1", TURBO_NO_UPDATE_NOTIFIER: "1" };

// The command every caller runs: `<name> [hold]`. It journals its start and end; with `hold` it runs until the
// test writes `<name>.release`; it exits with RUN_CODE. It also ends when its parent dies, so nothing leaks.
const RUN_SRC = `
import fs from "node:fs";
const [name, hold] = [process.env.RUN_NAME ?? process.argv[2], process.env.RUN_HOLD ?? process.argv[3]];
const at = (f) => process.env.RUN_DIR + "/" + f;
fs.appendFileSync(at("journal"), name + " start\\n");
const parent = process.ppid;
const t = setInterval(() => {
  if (hold && !fs.existsSync(at(name + ".release")) && process.ppid === parent) return;
  clearInterval(t);
  fs.appendFileSync(at("journal"), name + " end\\n");
  process.exit(Number(process.env.RUN_CODE ?? 0));
}, 50);
`;

let tmp = "";
let main = "";
let logs = "";
let queue = "";
const live: ChildProcess[] = [];

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", env: pinnedEnv(tmp) });
}

/** The throwaway repository: the queue scripts, a `run.mjs`, and a tiny npm workspace that Turborepo can run. */
function buildFixture(root: string): void {
  const put = (rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  for (const rel of ["scripts/with-verify-slot.mjs", "scripts/verify-runs.mjs", "justfile", ".gitignore"])
    put(rel, fs.readFileSync(path.join(REPO, rel), "utf8"));
  put("run.mjs", RUN_SRC);
  put(
    "package.json",
    JSON.stringify({ name: "fixture", private: true, packageManager: "npm@10.8.0", workspaces: ["apps/*"] }, null, 2)
  );
  put(
    "package-lock.json",
    JSON.stringify({
      name: "fixture",
      lockfileVersion: 3,
      requires: true,
      packages: { "": { name: "fixture", workspaces: ["apps/*"] }, "apps/maestro": { name: "maestro" } },
    })
  );
  put(
    "turbo.json",
    JSON.stringify({
      $schema: "https://turborepo.dev/schema.json",
      agentGuidance: false,
      tasks: { test: { outputs: [] } },
    })
  );
  put(
    "apps/maestro/package.json",
    JSON.stringify({ name: "maestro", private: true, scripts: { test: "node -e \"console.log('tests ran')\"" } })
  );
  git(root, "init", "-q", "-b", "main");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "fixture");
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "verify-runs-")));
  main = fromTemplateSync("verify-runs", path.join(tmp, "main"), buildFixture);
  logs = path.join(main, ".claude", "logs");
  queue = path.join(logs, "verify-slots");
});

afterEach(async () => {
  for (const child of live.splice(0)) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    child.kill("SIGKILL");
    await exited(child);
  }
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
});

/** A caller's env: its own TMPDIR, short timings, and no queue or turbo setting inherited from the suite's host. */
function callerEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env = pinnedEnv(tmp);
  for (const key of Object.keys(env))
    if (key.startsWith("MAESTRO_VERIFY_") || key === "FULL_OUTPUT" || key === "TURBO_CACHE_DIR") delete env[key];
  const own = fs.mkdtempSync(path.join(tmp, "caller-tmp-"));
  return { ...env, TMPDIR: own, RUN_DIR: tmp, MAESTRO_VERIFY_TEST_TIMINGS: `${STALE_MS},200,100`, ...extra };
}

/** Runs the wrapper of checkout `from` (default: the main one) with `args` to completion. */
function runSync(
  args: string[],
  { cwd = main, env = {}, from = main }: { cwd?: string; env?: NodeJS.ProcessEnv; from?: string } = {}
) {
  const r = spawnSync(process.execPath, [path.join(from, "scripts", "with-verify-slot.mjs"), ...args], {
    cwd,
    env: callerEnv(env),
    encoding: "utf8",
    timeout: 120_000,
  });
  return { status: r.status, signal: r.signal, out: r.stdout, err: r.stderr };
}

/** The node command that sleeps `ms` and exits with `code`. */
const nodeCmd = (script: string) => [process.execPath, "-e", script];

/** Every record written to the checkout's log, parsed. Throws if a line is not JSON, which is what we want. */
function records(logFile = path.join(logs, LOG_NAME)): Rec[] {
  if (!fs.existsSync(logFile)) return [];
  return fs
    .readFileSync(logFile, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as Rec);
}

function start(cmd: string, args: string[], { cwd = main, env }: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
  const proc = spawn(cmd, args, { cwd, env: callerEnv(env), stdio: ["ignore", "pipe", "pipe"] });
  let text = "";
  for (const stream of [proc.stdout, proc.stderr]) stream.on("data", (d: Buffer) => (text += d.toString()));
  live.push(proc);
  return { proc, out: () => text };
}

/** A wrapper-run caller of `run.mjs <name>` from the checkout's own copy of the script. */
function caller(name: string, opts: { cwd?: string; env?: NodeJS.ProcessEnv; hold?: boolean } = {}) {
  const script = path.join(main, "scripts", "with-verify-slot.mjs");
  const args = [script, process.execPath, path.join(main, "run.mjs"), name, ...(opts.hold ? ["hold"] : [])];
  return start(process.execPath, args, opts);
}

const journal = () => {
  const file = path.join(tmp, "journal");
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().split("\n") : [];
};
const letGo = (name: string) => fs.writeFileSync(path.join(tmp, `${name}.release`), "");

async function until(label: string, ok: () => boolean, out: () => string = () => ""): Promise<void> {
  const end = Date.now() + 60_000;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`gave up waiting for ${label}\n${out()}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

function exited(proc: ChildProcess): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  if (proc.exitCode !== null || proc.signalCode !== null)
    return Promise.resolve({ code: proc.exitCode, signal: proc.signalCode });
  return new Promise((resolve) => proc.once("close", (code, signal) => resolve({ code, signal })));
}

/** A caller that holds its turn: returns once its command runs. */
async function holder(name: string, opts: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
  const h = caller(name, { ...opts, hold: true });
  await until(`${name} to run`, () => journal().includes(`${name} start`), h.out);
  return h;
}

/** A complete run record as the wrapper writes it, for the writer and summary tests. */
function sample(over: Rec = {}): Rec {
  return {
    checkout: "/x/main",
    dir: "apps/maestro",
    command: "node a",
    environment: "host",
    platform: process.platform,
    waitMs: 1,
    queuedAlone: true,
    queue: "alone",
    start: "2026-12-15T10:00:00.000Z",
    durationMs: 1000,
    exitCode: 0,
    signal: null,
    peakRamMb: "unknown",
    averageCores: "unknown",
    cache: "not cached",
    atStart: { totalRamMb: 16384, availableRamMb: "unknown", cores: 8, loadAverage: [1, 1, 1] },
    cgroupMemoryPeakMb: "unknown",
    sampleIntervalMs: "unknown",
    overhead: { samples: 0, samplingMs: 0, cacheScanMs: 0, wrapperCpuMs: 4 },
    ...over,
  };
}

// ---- in-process: the pure functions and the log writer -------------------------------------------------------

describe("verify-runs.mjs: judging a run", () => {
  it.each([
    ["a clean run queued alone", { exitCode: 0, signal: null, queuedAlone: true, cache: "not cached" }, true, null],
    ["a turbo run that ran the task", { exitCode: 0, signal: null, queuedAlone: true, cache: "ran" }, true, null],
    ["a replayed turbo run", { exitCode: 0, signal: null, queuedAlone: true, cache: "cached" }, false, "cached"],
    ["cache unknown", { exitCode: 0, signal: null, queuedAlone: true, cache: "cache unknown" }, false, "cache unknown"],
    ["a failed run", { exitCode: 1, signal: null, queuedAlone: true, cache: "ran" }, false, "failed"],
    [
      "a run that was not queued alone",
      { exitCode: 0, signal: null, queuedAlone: false, cache: "not cached" },
      false,
      "possibly overlapping",
    ],
    [
      "an interrupted run",
      { exitCode: "unknown", signal: "SIGINT", queuedAlone: true, cache: "cache unknown" },
      false,
      "interrupted",
    ],
    [
      "a signal beats a zero exit",
      { exitCode: 0, signal: "SIGTERM", queuedAlone: true, cache: "ran" },
      false,
      "interrupted",
    ],
    [
      "an unreadable cache beats an unqueued run",
      { exitCode: 0, signal: null, queuedAlone: false, cache: "cache unknown" },
      false,
      "possibly overlapping",
    ],
  ])("%s", (_label, run, counted, reason) => {
    expect(judge(run)).toEqual({ counted, reason });
  });
});

describe("verify-runs.mjs: the old Docker mark (423)", () => {
  const OLD = "marked cached by the old Docker rule";
  const base = { exitCode: 0, signal: null, queuedAlone: true };
  it.each([
    [
      "a Docker cached line without cacheRule",
      { environment: "docker", cache: "cached" },
      { counted: false, reason: OLD },
    ],
    [
      "a Docker cached line with cacheRule 1",
      { environment: "docker", cache: "cached", cacheRule: 1 },
      { counted: false, reason: OLD },
    ],
    [
      "a Docker cached line with cacheRule as text",
      { environment: "docker", cache: "cached", cacheRule: "2" },
      { counted: false, reason: OLD },
    ],
    [
      "a Docker cached line with cacheRule 2",
      { environment: "docker", cache: "cached", cacheRule: 2 },
      { counted: false, reason: "cached" },
    ],
    [
      "a host cached line without cacheRule",
      { environment: "host", cache: "cached" },
      { counted: false, reason: "cached" },
    ],
    [
      "a failed old Docker line keeps the failure",
      { environment: "docker", cache: "cached", exitCode: 1 },
      { counted: false, reason: "failed" },
    ],
    [
      "an interrupted old Docker line keeps the interruption",
      { environment: "docker", cache: "cached", signal: "SIGINT", exitCode: "unknown" },
      { counted: false, reason: "interrupted" },
    ],
    [
      "an unqueued old Docker line keeps the overlap reason",
      { environment: "docker", cache: "cached", queuedAlone: false },
      { counted: false, reason: "possibly overlapping" },
    ],
    [
      "a Docker run that ran, with no cacheRule, is still counted",
      { environment: "docker", cache: "ran" },
      { counted: true, reason: null },
    ],
  ])("%s", (_label, over, want) => {
    expect(judge({ ...base, ...over })).toEqual(want);
  });
});

describe("verify-runs.mjs: text from a shared file", () => {
  it("replaces control and direction characters with ? and keeps the end of a long text within the limit", () => {
    expect(oneLine("a\u001b[2Jb‮c\nd")).toBe("a?[2Jb?c?d");
    const long = oneLine("x".repeat(500), 20);
    expect(long).toHaveLength(20);
    expect(long.startsWith("...")).toBe(true);
    expect(oneLine("tail-end", 20)).toBe("tail-end");
  });

  it("parses a good line and refuses every untrusted shape", () => {
    const good = parseRun(JSON.stringify(sample({ command: "node a\u001b[2J" })));
    expect(good).toMatchObject({ environment: "host", command: "node a?[2J", counted: true, reason: null });

    const forged = parseRun(JSON.stringify({ ...sample({ exitCode: 1 }), counted: true, reason: null }));
    expect(forged).toMatchObject({ counted: false, reason: "failed" }); // the writer's mark is never trusted

    expect(parseRun("not json")).toBeNull();
    expect(parseRun("[]")).toBeNull();
    expect(parseRun(JSON.stringify({ environment: "vm", command: "x" }))).toBeNull();
    expect(parseRun(JSON.stringify({ environment: "host", command: 5 }))).toBeNull();
    expect(parseRun(JSON.stringify({ environment: "host", command: "y".repeat(5000) }))).toBeNull();
  });

  it("reads a negative or non-finite number as unknown, never as a figure", () => {
    const run = parseRun(JSON.stringify(sample({ durationMs: -5, peakRamMb: "NaN", averageCores: -1 })));
    expect(run).toMatchObject({ durationMs: null, peakRamMb: null, averageCores: null, counted: true });
  });
});

describe("verify-runs.mjs: the log writer", () => {
  it("appends one whole line per run, with the judged mark", () => {
    const dir = path.join(tmp, "plain-logs");
    appendRun(dir, sample({ exitCode: 2 }));
    appendRun(dir, sample({ command: "node b" }));
    const lines = fs.readFileSync(path.join(dir, LOG_NAME), "utf8").split("\n");
    expect(lines).toHaveLength(3); // two lines and the empty string after the last newline
    expect(JSON.parse(lines[0] as string)).toMatchObject({ counted: false, reason: "failed" });
    expect(JSON.parse(lines[1] as string)).toMatchObject({ counted: true, reason: null });
  });

  it("past the size limit the log moves to .old, which holds the old text, and a new log starts with the line", () => {
    const dir = path.join(tmp, "rotating");
    fs.mkdirSync(dir);
    const file = path.join(dir, LOG_NAME);
    const filler = `${"x".repeat(LOG_LIMIT - 40)}\n`; // the next line cannot fit
    fs.writeFileSync(file, filler);
    appendRun(dir, sample({ command: "node after-rotation" }));
    expect(fs.readFileSync(`${file}.old`, "utf8")).toBe(filler);
    const current = fs.readFileSync(file, "utf8").trim().split("\n");
    expect(current).toHaveLength(1);
    expect(JSON.parse(current[0] as string).command).toBe("node after-rotation");
  });

  it("refuses a symbolic link at the log and writes nothing through it", () => {
    const dir = path.join(tmp, "linked-logs");
    const target = path.join(tmp, "elsewhere.jsonl");
    fs.mkdirSync(dir);
    fs.writeFileSync(target, "");
    fs.symlinkSync(target, path.join(dir, LOG_NAME));
    expect(() => appendRun(dir, sample())).toThrow();
    expect(fs.readFileSync(target, "utf8")).toBe("");
  });

  it("refuses a symbolic link at the logs folder", () => {
    const target = path.join(tmp, "elsewhere-dir");
    fs.mkdirSync(target);
    const dir = path.join(tmp, "logs-link");
    fs.symlinkSync(target, dir);
    expect(() => appendRun(dir, sample())).toThrow(/symbolic link/);
    expect(fs.readdirSync(target)).toEqual([]);
  });

  it("refuses a line over the line limit, so one write stays one line", () => {
    const dir = path.join(tmp, "long-logs");
    expect(() => appendRun(dir, sample({ command: "c".repeat(4500) }))).toThrow("the line is too long");
    expect(fs.existsSync(path.join(dir, LOG_NAME))).toBe(false);
  });
});

describe("verify-runs.mjs: the summary", () => {
  it("says so when nothing has been recorded, in a folder that does not exist yet", () => {
    const text = summarise(path.join(tmp, "never-made"));
    expect(text).toContain("No runs recorded yet.");
    expect(text).not.toContain("Left out");
  });

  it("counts only valid runs, groups by environment and command, and lists what was left out with its reason", () => {
    const dir = path.join(tmp, "summary-logs");
    const wr = (over: Rec) => appendRun(dir, sample(over));
    wr({ durationMs: 1000 });
    wr({ durationMs: 3000 });
    wr({ exitCode: 1 }); // failed
    wr({ cache: "cached" }); // replayed
    wr({ cache: "cache unknown" });
    wr({ queuedAlone: false }); // possibly overlapping
    wr({ exitCode: "unknown", signal: "SIGINT", cache: "cache unknown" }); // interrupted
    wr({ environment: "docker", peakRamMb: 2000, averageCores: 3.5, durationMs: 4000 });
    const text = summarise(dir);

    expect(text).toMatch(/^host\s+node a \(in apps\/maestro\)\s+2\s+2s \/ 3s\s+unknown\s+unknown$/m);
    expect(text).toMatch(/^docker\s+node a \(in apps\/maestro\)\s+1\s+4s \/ 4s\s+2000 MB \/ 2000 MB\s+3\.5 \/ 3\.5$/m);
    expect(text).toContain("Left out: 1 failed, 1 cached, 1 cache unknown, 1 possibly overlapping, 1 interrupted.");
  });

  it("names the Docker cached marks written before 423 as unreliable, and keeps the later ones as cached", () => {
    const dir = path.join(tmp, "old-docker-logs");
    fs.mkdirSync(dir);
    const old = { cache: "cached", counted: false, reason: "cached" };
    const lines = [
      sample({ ...old, environment: "docker", averageCores: 5.3, durationMs: 109_000 }),
      sample({ ...old, environment: "docker", cacheRule: 2 }),
      sample({ ...old, environment: "host" }),
    ].map((run) => JSON.stringify(run));
    const text = `${lines.join("\n")}\n`;
    fs.writeFileSync(path.join(dir, LOG_NAME), text);
    const summary = summarise(dir);
    expect(validRunCount(summary, "docker")).toBe("0");
    expect(summary).toContain("Left out: 1 marked cached by the old Docker rule, 2 cached.");
    expect(summary).toContain("The old Docker rule is unreliable");
    expect(fs.readFileSync(path.join(dir, LOG_NAME), "utf8")).toBe(text);
  });

  it("says nothing about the old Docker rule when no old Docker mark is recorded", () => {
    const dir = path.join(tmp, "no-old-docker-logs");
    fs.mkdirSync(dir);
    const lines = [
      sample({ environment: "docker", cache: "ran", cacheRule: 2, durationMs: 109_000, averageCores: 5.3 }),
      sample({ environment: "host", cache: "cached" }),
    ].map((run) => JSON.stringify(run));
    fs.writeFileSync(path.join(dir, LOG_NAME), `${lines.join("\n")}\n`);
    const summary = summarise(dir);
    expect(summary).toContain("Left out: 1 cached.");
    expect(summary).not.toContain("old Docker rule");
    expect(summary).not.toContain("unreliable");
  });

  it("counts an old Docker mark in the rotated .old log as left out and named", () => {
    const dir = path.join(tmp, "old-docker-rotated");
    fs.mkdirSync(dir);
    fs.writeFileSync(
      path.join(dir, `${LOG_NAME}.old`),
      `${JSON.stringify(sample({ environment: "docker", cache: "cached" }))}\n`
    );
    fs.writeFileSync(
      path.join(dir, LOG_NAME),
      `${JSON.stringify(sample({ environment: "docker", cache: "ran", cacheRule: 2 }))}\n`
    );
    const summary = summarise(dir);
    expect(summary).toContain("Left out: 1 marked cached by the old Docker rule.");
    expect(summary).toContain("The old Docker rule is unreliable");
  });

  it("prints an untrusted line's command as one bounded line, never counts a forged mark, and flags unreadable lines", () => {
    const dir = path.join(tmp, "untrusted-logs");
    fs.mkdirSync(dir);
    const lines = [
      JSON.stringify({ ...sample({ command: "node forged", exitCode: 1 }), counted: true, reason: null }),
      "not json",
      "[]",
      JSON.stringify({ environment: "vm", command: "x" }),
      JSON.stringify({ environment: "host", command: 5 }),
      JSON.stringify({ environment: "host", command: `${"y".repeat(5000)}` }),
      JSON.stringify({
        environment: "host",
        command: "node ctl\u001b[2Jx‮",
        durationMs: -5,
        exitCode: 0,
        queuedAlone: true,
        cache: "not cached",
      }),
    ];
    fs.writeFileSync(path.join(dir, LOG_NAME), `${lines.join("\n")}\n`);
    const text = summarise(dir);

    expect(text).toMatch(/^host\s+node forged \(in apps\/maestro\)\s+0\s/m);
    expect(text).toMatch(/^host\s+node ctl\?\[2Jx\?\s+1\s+unknown\s/m);
    expect(text.includes("\u001b") || text.includes("‮")).toBe(false);
    expect(text).toContain("Left out: 1 failed, 5 unreadable lines.");
  });

  it("reads the valid-runs cell, never a later RAM or cores cell holding a lone 3", () => {
    const rows = [
      "host          node a (in apps/maestro)  2           2s / 3s  3 MB  3.0",
      "host          node a (in apps/maestro)  3           2s / 3s  3 MB  3.0",
      "docker        node a (in apps/maestro)  1           4s / 4s  3 MB  3.0",
    ].join("\n");
    expect(validRunCount(rows, "host")).toBe("2");
    expect(validRunCount(rows.split("\n")[1], "host")).toBe("3");
    expect(validRunCount(rows.split("\n")[2], "host")).toBeNull();
  });

  it("refuses a symbolic link at the rotated .old log", () => {
    const dir = path.join(tmp, "old-link-summary");
    fs.mkdirSync(dir);
    const target = path.join(tmp, "elsewhere-old.jsonl");
    fs.writeFileSync(target, `${JSON.stringify(sample())}\n`);
    fs.symlinkSync(target, path.join(dir, `${LOG_NAME}.old`));
    expect(() => summarise(dir)).toThrow();
  });

  it("reads the rotated .old log first, so a rotation loses no run from the summary", () => {
    const dir = path.join(tmp, "rotated-summary");
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, `${LOG_NAME}.old`), `${JSON.stringify(sample({ durationMs: 5000 }))}\n`);
    appendRun(dir, sample({ durationMs: 7000 }));
    expect(summarise(dir)).toMatch(/^host\s+node a \(in apps\/maestro\)\s+2\s+6s \/ 7s/m);
  });
});

describe("verify-runs.mjs: measuring", () => {
  it("records the duration as a number and the RAM and cores as unknown when no process is measured, never 0", () => {
    const finish = measure(undefined, { command: ["node", "x"], cacheDirs: [] });
    const rec = finish({ code: 0, signal: null });
    expect(typeof rec.durationMs).toBe("number");
    expect(rec.peakRamMb).toBe("unknown");
    expect(rec.peakRamMb).not.toBe(0);
    expect(rec.cache).toBe("not cached");
    expect(rec.overhead).toMatchObject({ samples: 0 });
    expect(typeof rec.overhead.samplingMs).toBe("number");
  });

  it("reads the cache result from the turbo cache folder: unknown when it is missing, cached when a replay wrote nothing", () => {
    const cache = path.join(tmp, "cache-empty");
    fs.mkdirSync(cache);
    const missing = path.join(tmp, "cache-missing");
    const turbo = ["/x/node_modules/.bin/turbo", "run", "test"];

    expect(measure(undefined, { command: turbo, cacheDirs: [missing] })({ code: 0, signal: null }).cache).toBe(
      "cache unknown"
    );
    expect(measure(undefined, { command: turbo, cacheDirs: [cache] })({ code: 0, signal: null }).cache).toBe("cached");
    expect(measure(undefined, { command: turbo, cacheDirs: [cache] })({ code: 1, signal: null }).cache).toBe(
      "cache unknown"
    );
    expect(measure(undefined, { command: ["node", "x"], cacheDirs: [missing] })({ code: 0, signal: null }).cache).toBe(
      "not cached"
    );
  });

  // The cache folder Turborepo writes its result into, as a fresh run would leave it: a meta file and its manifest.
  const writeTurboResult = (cache: string, hash = "abcdef12") => {
    fs.mkdirSync(cache, { recursive: true });
    fs.writeFileSync(path.join(cache, `${hash}-meta.json`), "{}");
    fs.writeFileSync(
      path.join(cache, `${hash}-manifest.json`),
      JSON.stringify({ files: { "apps/maestro/.turbo/turbo-test.log": {} } })
    );
  };
  const turboRun = ["/x/node_modules/.bin/turbo", "run", "test"];

  it("a linked worktree with neither cache folder before the run: the result the run writes makes it ran", () => {
    const mainCache = path.join(tmp, "wt-main", ".turbo", "cache"); // absent before, created by the run (turbo's shared cache)
    const linkedCache = path.join(tmp, "wt-linked", ".turbo", "cache"); // absent before and after
    const finish = measure(undefined, { command: turboRun, cacheDirs: [mainCache, linkedCache] });
    writeTurboResult(mainCache);
    expect(finish({ code: 0, signal: null }).cache).toBe("ran");
  });

  it("a linked worktree with neither cache folder before and after a successful run: cache unknown, not ran", () => {
    const mainCache = path.join(tmp, "wt-main-2", ".turbo", "cache");
    const linkedCache = path.join(tmp, "wt-linked-2", ".turbo", "cache");
    const finish = measure(undefined, { command: turboRun, cacheDirs: [mainCache, linkedCache] });
    expect(finish({ code: 0, signal: null }).cache).toBe("cache unknown");
  });

  it("a cache folder that existed before and is gone after a successful run: cache unknown", () => {
    const cache = path.join(tmp, "cache-removed", ".turbo", "cache");
    writeTurboResult(cache, "11112222");
    const finish = measure(undefined, { command: turboRun, cacheDirs: [cache] });
    fs.rmSync(cache, { recursive: true, force: true });
    expect(finish({ code: 0, signal: null }).cache).toBe("cache unknown");
  });

  it("one of the two cache folders missing does not make the snapshot unreadable, in either order", () => {
    const present = path.join(tmp, "half-present", ".turbo", "cache");
    const absent = path.join(tmp, "half-absent", ".turbo", "cache");
    writeTurboResult(present, "33334444");
    expect(
      measure(undefined, { command: turboRun, cacheDirs: [absent, present] })({ code: 0, signal: null }).cache
    ).toBe("cached");
    expect(
      measure(undefined, { command: turboRun, cacheDirs: [present, absent] })({ code: 0, signal: null }).cache
    ).toBe("cached");
  });

  it("a new result that carries no test artifact is a replay: cached, not ran", () => {
    const cache = path.join(tmp, "no-test-artifact", ".turbo", "cache");
    const finish = measure(undefined, { command: turboRun, cacheDirs: [cache] });
    fs.mkdirSync(cache, { recursive: true });
    fs.writeFileSync(path.join(cache, "55556666-meta.json"), "{}");
    fs.writeFileSync(path.join(cache, "55556666-manifest.json"), JSON.stringify({ files: { "other.log": {} } }));
    expect(finish({ code: 0, signal: null }).cache).toBe("cached");
  });

  it("every record carries cacheRule 2, so a later reader can tell it from a line the old Docker rule marked", () => {
    const finish = measure(undefined, { command: ["node", "x"], cacheDirs: [] });
    expect(finish({ code: 0, signal: null }).cacheRule).toBe(2);
  });

  // 423: a cache that cannot be written, as the main checkout's is in a worker container.
  describe.skipIf(asRoot)("into a cache that cannot be written (skipped as root, see asRoot)", () => {
    let checkout = "";
    let cache = "";
    let log = "";
    const put = (text: string) => {
      fs.mkdirSync(path.dirname(log), { recursive: true });
      fs.writeFileSync(log, text);
    };
    const cacheOf = (during: () => void) => {
      fs.chmodSync(cache, 0o555);
      const finish = measure(undefined, { command: turboRun, cacheDirs: [cache], checkout });
      during();
      return finish({ code: 0, signal: null }).cache;
    };
    // Fake timers drive the watcher's sampling, so a write is seen by advancing the clock, never by waiting.
    // `writes` are (text, seconds after the first write) pairs; the test log's date moves with them.
    const timedRun = (code: number, writes: [string, number][], { prepare = () => {} } = {}) => {
      fs.chmodSync(cache, 0o555);
      prepare();
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      try {
        const finish = measure(undefined, { command: turboRun, cacheDirs: [cache], checkout });
        let first = 0;
        writes.forEach(([text, at], i) => {
          put(text);
          if (i === 0) {
            first = Date.now();
            vi.advanceTimersByTime(runs.SAMPLE_MS); // the watcher samples the first write
          }
          const when = new Date(first + at * 1000);
          fs.utimesSync(log, when, when);
        });
        return finish({ code, signal: null }).cache;
      } finally {
        vi.useRealTimers();
      }
    };

    beforeEach(() => {
      checkout = path.join(tmp, "ro");
      cache = path.join(tmp, "ro-main", ".turbo", "cache");
      log = path.join(checkout, "apps", "maestro", ".turbo", "turbo-test.log");
      fs.mkdirSync(cache, { recursive: true });
    });
    afterEach(() => fs.chmodSync(cache, 0o755));

    it("a log left alone is a replay: cached", () => {
      put("old");
      expect(cacheOf(() => {})).toBe("cached");
    });

    it("a log restored in one go from an entry of its size is a replay: cached", () => {
      writeTurboResult(cache);
      fs.writeFileSync(
        path.join(cache, "abcdef12-manifest.json"),
        JSON.stringify({ files: { "apps/maestro/.turbo/turbo-test.log": { size: 8 } } })
      );
      expect(cacheOf(() => put("restored"))).toBe("cached");
    });

    it("a log written in one go that no entry explains, or no log at all, is cache unknown", () => {
      expect(cacheOf(() => {})).toBe("cache unknown");
      expect(cacheOf(() => put("new"))).toBe("cache unknown");
    });

    it("two writes of the log 2 s or more apart are an executed task: ran, even into a cache that cannot be written", () => {
      expect(
        timedRun(0, [
          ["first", 0],
          ["second", 3],
        ])
      ).toBe("ran");
    });

    it("two writes less than 2 s apart into a cache that cannot be written: cache unknown", () => {
      expect(
        timedRun(0, [
          ["first", 0],
          ["second", 1],
        ])
      ).toBe("cache unknown");
    });

    it("a failed run with a long span of writes is cache unknown, never ran", () => {
      expect(
        timedRun(1, [
          ["first", 0],
          ["second", 3],
        ])
      ).toBe("cache unknown");
    });

    it("a test log that is a symbolic link is treated as absent: cache unknown", () => {
      const target = path.join(tmp, "elsewhere.log");
      expect(
        timedRun(0, [], {
          prepare: () => {
            fs.writeFileSync(target, "linked");
            fs.mkdirSync(path.dirname(log), { recursive: true });
            fs.symlinkSync(target, log);
          },
        })
      ).toBe("cache unknown");
    });

    it("a test log that is a folder is treated as absent: cache unknown", () => {
      expect(timedRun(0, [], { prepare: () => fs.mkdirSync(log, { recursive: true }) })).toBe("cache unknown");
    });

    it("a cache folder that cannot even be read, with a log written over 2 s: ran", () => {
      expect(
        timedRun(
          0,
          [
            ["first", 0],
            ["second", 3],
          ],
          { prepare: () => fs.chmodSync(cache, 0o000) }
        )
      ).toBe("ran");
    });

    it("one of two cache folders that cannot be written, with the log left alone: cached", () => {
      const other = path.join(tmp, "ro-other", ".turbo", "cache");
      fs.mkdirSync(other, { recursive: true });
      put("old");
      fs.chmodSync(cache, 0o555);
      const finish = measure(undefined, { command: turboRun, cacheDirs: [other, cache], checkout });
      expect(finish({ code: 0, signal: null }).cache).toBe("cached");
    });

    it("an empty log restored in one go cannot be told from a replay: cache unknown", () => {
      writeTurboResult(cache);
      fs.writeFileSync(
        path.join(cache, "abcdef12-manifest.json"),
        JSON.stringify({ files: { "apps/maestro/.turbo/turbo-test.log": { size: 0 } } })
      );
      expect(cacheOf(() => put(""))).toBe("cache unknown");
    });

    it.each([
      ["has no size", JSON.stringify({ files: { "apps/maestro/.turbo/turbo-test.log": {} } })],
      ["cannot be read", "{ not json"],
    ])("a log restored in one go is cache unknown when the entry's manifest %s", (_label, manifest) => {
      writeTurboResult(cache);
      fs.writeFileSync(path.join(cache, "abcdef12-manifest.json"), manifest);
      expect(cacheOf(() => put("restored"))).toBe("cache unknown");
    });
  });

  it.skipIf(!linux)("the Linux tree sum reads this process's own /proc", () => {
    expect(treeRssKb(process.pid)).toBeGreaterThan(0);
  });
});

// ---- real processes: the wrapper writes its line ---------------------------------------------------------------

describe("with-verify-slot.mjs: one line per run", { timeout: SLOW }, () => {
  const FIELDS = [
    "checkout",
    "dir",
    "command",
    "environment",
    "platform",
    "waitMs",
    "queuedAlone",
    "queue",
    "start",
    "durationMs",
    "exitCode",
    "signal",
    "peakRamMb",
    "averageCores",
    "cache",
    "atStart",
    "cgroupMemoryPeakMb",
    "sampleIntervalMs",
    "overhead",
    "counted",
    "reason",
  ];

  it("a succeeding run writes every field, and the figures it cannot measure are unknown, never 0", () => {
    const r = runSync(nodeCmd("setTimeout(() => {}, 300)"));
    expect(r.status).toBe(0);
    expect(r.out).toBe("");
    expect(r.err).toBe("");

    const [rec] = records();
    expect(rec).toBeDefined();
    for (const field of FIELDS) expect(rec).toHaveProperty(field);
    expect(rec?.checkout).toBe(main);
    expect(rec?.environment).toBe(fs.existsSync("/.dockerenv") ? "docker" : "host");
    expect(rec?.platform).toBe(process.platform);
    expect(rec?.durationMs).toBeGreaterThanOrEqual(250);
    expect(Number.isNaN(Date.parse(rec?.start))).toBe(false);
    expect(rec).toMatchObject({
      exitCode: 0,
      signal: null,
      queuedAlone: true,
      queue: "alone",
      cache: "not cached",
      counted: true,
      reason: null,
    });
    expect(typeof rec?.waitMs).toBe("number");
    for (const key of ["totalRamMb", "cores"]) expect(rec?.atStart[key]).toBeGreaterThan(0);
    expect(rec?.atStart.loadAverage).toHaveLength(3);
  });

  it.skipIf(linux)(
    "on a macOS host RAM and cores are unknown, the sample interval is unknown, and nothing is 0",
    () => {
      runSync(nodeCmd("setTimeout(() => {}, 100)"));
      const [rec] = records();
      expect(rec).toMatchObject({
        peakRamMb: "unknown",
        averageCores: "unknown",
        sampleIntervalMs: "unknown",
        cgroupMemoryPeakMb: "unknown",
      });
      expect(rec?.atStart.availableRamMb).toBe("unknown");
      expect(rec?.overhead.samples).toBe(0);
      expect(rec?.peakRamMb).not.toBe(0);
      expect(rec?.averageCores).not.toBe(0);
      expect(rec?.durationMs).toBeGreaterThan(0);
    }
  );

  it.skipIf(!linux)("on Linux RAM and cores are measured by sampling every 500 ms, with overhead reported", () => {
    runSync(nodeCmd("setTimeout(() => {}, 1200)"));
    const [rec] = records();
    expect(rec?.sampleIntervalMs).toBe(500);
    expect(rec?.peakRamMb).toBeGreaterThan(0);
    expect(typeof rec?.averageCores).toBe("number");
    expect(rec?.overhead.samples).toBeGreaterThanOrEqual(2);
    expect(rec?.cgroupMemoryPeakMb === "unknown" || rec?.cgroupMemoryPeakMb > 0).toBe(true);
  });

  it("the caller's output and exit code are unchanged, and the failing run is recorded as failed and left out", () => {
    const r = runSync(nodeCmd("console.log('hello'); process.exit(3)"));
    expect(r.status).toBe(3);
    expect(r.out).toBe("hello\n");
    expect(r.err).toBe("");
    expect(records()[0]).toMatchObject({ exitCode: 3, counted: false, reason: "failed" });
  });

  it("the waiting time is apart from the duration: a run that waited is measured from the moment its command starts", async () => {
    const first = await holder("first");
    const second = caller("second", { env: {} });
    await until("the second run to wait", () => second.out().includes(WAITING), second.out);
    const began = Date.now();
    await until("a second of waiting", () => Date.now() - began >= 1000);
    letGo("first");
    expect((await exited(first.proc)).code).toBe(0);
    expect((await exited(second.proc)).code).toBe(0);

    const second_ = records().find((rec) => rec.command.includes("second"));
    expect(second_?.waitMs).toBeGreaterThanOrEqual(900);
    expect(second_?.durationMs).toBeLessThan(second_?.waitMs);
    expect(second_?.queuedAlone).toBe(true);
    expect(second_?.queue).toBe("alone");
  });

  it("an interrupted run is recorded with its signal, left out as interrupted, and the caller exits 1", async () => {
    const first = await holder("first");
    first.proc.kill("SIGINT");
    expect((await exited(first.proc)).code).toBe(1);
    expect(records()).toHaveLength(1);
    expect(records()[0]).toMatchObject({
      signal: "SIGINT",
      counted: false,
      reason: "interrupted",
      exitCode: "unknown",
    });
    expect(fs.readdirSync(queue)).toEqual([]);
  });

  it("a log that cannot be written leaves the run's output, exit code and git status as they were", () => {
    const logsDir = path.join(main, ".claude", "logs");
    fs.mkdirSync(logsDir, { recursive: true });
    const target = path.join(tmp, "elsewhere-log.jsonl");
    fs.writeFileSync(target, "");
    fs.symlinkSync(target, path.join(logsDir, LOG_NAME));
    const before = git(main, "status", "--porcelain");
    const r = runSync(nodeCmd("console.log('the command output'); process.exit(3)"));
    expect(r.status).toBe(3);
    expect(r.out).toBe("the command output\n");
    expect(r.err).toContain("this run is not recorded");
    expect(fs.readFileSync(target, "utf8")).toBe("");
    expect(git(main, "status", "--porcelain")).toBe(before);
  });

  it("a run interrupted while still waiting writes no line: its command never started", async () => {
    const first = await holder("first");
    const second = caller("second", { cwd: worktree() });
    await until("the second run to wait", () => second.out().includes(WAITING), second.out);
    second.proc.kill("SIGINT");
    expect((await exited(second.proc)).signal).toBe("SIGINT");
    letGo("first");
    expect((await exited(first.proc)).code).toBe(0);
    expect(records()).toHaveLength(1);
    expect(records()[0]?.command).toContain("first");
  });

  it("a refused duplicate (exit 75) writes no line: its command never ran", async () => {
    const first = await holder("first");
    const refused = runSync(nodeCmd("process.exit(0)"), { env: { MAESTRO_VERIFY_REFUSE_DUPLICATE: "1" } });
    expect(refused.status).toBe(75);
    expect(refused.err).toContain("refused");
    letGo("first");
    expect((await exited(first.proc)).code).toBe(0);
    expect(records()).toHaveLength(1);
    expect(records()[0]?.command).toContain("first");
  });

  it("with MAESTRO_VERIFY_SLOTS=0 the run is recorded as not queued and the queue folder is never created", () => {
    const r = runSync(nodeCmd("process.exit(0)"), { env: { MAESTRO_VERIFY_SLOTS: "0" } });
    expect(r.status).toBe(0);
    expect(fs.existsSync(queue)).toBe(false);
    expect(records()[0]).toMatchObject({
      queue: "off",
      queuedAlone: false,
      counted: false,
      reason: "possibly overlapping",
    });
  });

  it("a queue folder that cannot be used is still recorded, as not queued, and the queue target is untouched", () => {
    const target = path.join(tmp, "elsewhere-queue");
    fs.mkdirSync(target);
    fs.mkdirSync(logs, { recursive: true });
    fs.symlinkSync(target, queue);
    const r = runSync(nodeCmd("process.exit(0)"));
    expect(r.status).toBe(0);
    expect(r.err).toContain("NOT queued");
    expect(fs.readdirSync(target)).toEqual([]);
    expect(records()[0]).toMatchObject({ queue: "not queued", queuedAlone: false, counted: false });
  });

  it("a command that cannot start is recorded with exit code 127 and left out as failed, and the caller exits 127", () => {
    const r = runSync(["/nonexistent/definitely-not-a-command"]);
    expect(r.status).toBe(127);
    expect(records()[0]).toMatchObject({ exitCode: 127, counted: false, reason: "failed", peakRamMb: "unknown" });
  });

  it("a run from a linked worktree lands in the main checkout's log", () => {
    const linked = worktree();
    const r = runSync(nodeCmd("process.exit(0)"), { cwd: linked, from: linked });
    expect(r.status).toBe(0);
    expect(records()[0]?.checkout).toBe(linked);
    expect(fs.existsSync(path.join(linked, ".claude", "logs"))).toBe(false);
  });

  it("a log that cannot be written does not change the run's exit code, and nothing waits for it", () => {
    fs.mkdirSync(logs, { recursive: true });
    fs.chmodSync(logs, 0o555);
    try {
      const r = runSync(nodeCmd("process.exit(4)"), { env: { MAESTRO_VERIFY_SLOTS: "0" } });
      expect(r.status).toBe(4);
      expect(r.err).toContain("verify slot: this run is not recorded:");
    } finally {
      fs.chmodSync(logs, 0o755);
    }
  });

  it("a log that is a symbolic link is refused: the exit code is kept and the target stays empty", () => {
    const target = path.join(tmp, "elsewhere.jsonl");
    fs.mkdirSync(logs, { recursive: true });
    fs.writeFileSync(target, "");
    fs.symlinkSync(target, path.join(logs, LOG_NAME));
    const r = runSync(nodeCmd("process.exit(4)"), { env: { MAESTRO_VERIFY_SLOTS: "0" } });
    expect(r.status).toBe(4);
    expect(r.err).toContain("not recorded");
    expect(fs.readFileSync(target, "utf8")).toBe("");
  });

  it("a writing failure does not delay the next run: the turn is released before the line is written", async () => {
    fs.mkdirSync(queue, { recursive: true }); // the queue exists; only the log folder beside it is locked
    fs.chmodSync(logs, 0o555);
    try {
      const first = await holder("first");
      const second = caller("second");
      await until("the second run to wait", () => second.out().includes(WAITING), second.out);
      letGo("first");
      expect((await exited(first.proc)).code).toBe(0);
      expect((await exited(second.proc)).code).toBe(0);
      expect(journal()).toEqual(["first start", "first end", "second start", "second end"]);
      expect(fs.readdirSync(queue)).toEqual([]);
    } finally {
      fs.chmodSync(logs, 0o755);
    }
  });

  it("two runs finishing at the same moment each write one whole line", async () => {
    const names = ["a", "b", "c", "d", "e", "f"];
    const runsNow = names.map((name) => caller(name, { env: { MAESTRO_VERIFY_SLOTS: "0" }, hold: true }));
    await until("every run to start", () => names.every((name) => journal().includes(`${name} start`)));
    for (const name of names) letGo(name);
    for (const r of runsNow) expect((await exited(r.proc)).code).toBe(0);

    const all = records();
    expect(all).toHaveLength(names.length);
    for (const name of names) expect(all.filter((rec) => String(rec.command).includes(` ${name}`))).toHaveLength(1);
  });

  it.skipIf(!linux)(
    "on Linux, peak RAM counts a grandchild and average cores counts a short-lived child that was reaped",
    () => {
      const grandchild = "const b = Buffer.alloc(200 * 1024 * 1024).fill(1); setTimeout(() => {}, 900)";
      const burn = "const t = Date.now(); while (Date.now() - t < 700);";
      const parent = `
      const { spawn, spawnSync } = require("child_process");
      spawn(process.execPath, ["-e", ${JSON.stringify(grandchild)}]);
      spawnSync(process.execPath, ["-e", ${JSON.stringify(burn)}]);
      setTimeout(() => {}, 1000);`;
      const r = runSync(nodeCmd(parent));
      expect(r.status).toBe(0);
      const [rec] = records();
      expect(rec?.peakRamMb).toBeGreaterThanOrEqual(150);
      expect(rec?.averageCores).toBeGreaterThan(0.2);
    }
  );
});

describe("with-verify-slot.mjs: the cache result of Turborepo", { timeout: SLOW }, () => {
  const turbo = () => runSync([TURBO, "run", "test"], { env: TURBO_ENV });

  it.skipIf(!hasTurbo)("the first full turbo run in a checkout is recorded as ran and counted", () => {
    const r = turbo();
    expect(r.status).toBe(0);
    expect(records()[0]).toMatchObject({ cache: "ran", counted: true, reason: null });
  });

  it.skipIf(!hasTurbo)("a first run into a cache folder that exists but is empty is recorded as ran", () => {
    fs.mkdirSync(path.join(main, ".turbo", "cache"), { recursive: true });
    expect(turbo().status).toBe(0);
    expect(records()[0]).toMatchObject({ cache: "ran", counted: true });
  });

  it.skipIf(!hasTurbo)("a first run into a TURBO_CACHE_DIR that does not exist yet is recorded as ran", () => {
    const dir = path.join(tmp, "turbo-cache-not-yet");
    const r = runSync([TURBO, "run", "test"], { env: { ...TURBO_ENV, TURBO_CACHE_DIR: dir } });
    expect(r.status).toBe(0);
    expect(records()[0]).toMatchObject({ cache: "ran", counted: true });
  });

  it.skipIf(!hasTurbo)(
    "a first run from a linked worktree, with neither cache folder yet, is recorded ran and counted",
    () => {
      const wt = worktree("linked-first");
      expect(fs.existsSync(path.join(main, ".turbo", "cache"))).toBe(false);
      expect(fs.existsSync(path.join(wt, ".turbo", "cache"))).toBe(false);
      const r = runSync([TURBO, "run", "test"], { cwd: wt, from: wt, env: TURBO_ENV });
      expect(r.status).toBe(0);
      // Turbo uses the shared cache of the main checkout ("using shared worktree cache"): the run creates
      // main's folder and never the worktree's, so the wrapper must count main's folder as well.
      expect(fs.existsSync(path.join(main, ".turbo", "cache"))).toBe(true);
      expect(fs.existsSync(path.join(wt, ".turbo", "cache"))).toBe(false);
      expect(records()[0]).toMatchObject({ exitCode: 0, cache: "ran", counted: true, reason: null });
    }
  );

  it.skipIf(!hasTurbo)("a second run of the same task replays the cache: recorded cached and left out", () => {
    turbo();
    const r = turbo();
    expect(r.status).toBe(0);
    expect(r.out).toContain("FULL TURBO");
    expect(records()[1]).toMatchObject({ cache: "cached", counted: false, reason: "cached" });
  });

  // 423: a worker container mounts the main checkout read-only, turbo's shared cache with it. Skipped as root
  // (see asRoot): the read-only cache would be writable for root, and the run would save its result.
  it.skipIf(!hasTurbo || asRoot)(
    "from a worktree whose main cache is read-only, an executed run is ran and counted, and a replay is cached",
    () => {
      fs.writeFileSync(
        path.join(main, "apps", "maestro", "package.json"),
        JSON.stringify({
          name: "maestro",
          private: true,
          scripts: { test: "node -e \"console.log('tests ran'); setTimeout(() => {}, 4000)\"" },
        })
      );
      git(main, "commit", "-q", "-am", "a longer test");
      const wt = worktree("container");
      const cache = path.join(main, ".turbo", "cache");
      fs.mkdirSync(cache, { recursive: true });
      const turboIn = (from: string) =>
        runSync([TURBO, "run", "test"], { cwd: from, from, env: { ...TURBO_ENV, MAESTRO_WORKER_RUNTIME: "docker" } });

      fs.chmodSync(cache, 0o555);
      try {
        const r = turboIn(wt);
        expect(r.status).toBe(0);
        expect(r.out).toContain("cache miss, executing");
        expect(fs.readdirSync(cache)).toEqual([]);
        expect(records()[0]).toMatchObject({ environment: "docker", cache: "ran", counted: true, reason: null });
        expect(git(wt, "status", "--porcelain")).toBe("");

        // A run that can write saves the same result: a container can then replay it.
        fs.chmodSync(cache, 0o755);
        expect(turboIn(wt).out).toContain("cache miss, executing");
        fs.chmodSync(cache, 0o555);
        expect(turboIn(wt).out).toContain("FULL TURBO"); // the log is already there
        expect(turboIn(worktree("container-2")).out).toContain("FULL TURBO"); // the log is restored
        for (const i of [2, 3])
          expect(records()[i]).toMatchObject({
            environment: "docker",
            cache: "cached",
            counted: false,
            reason: "cached",
          });
      } finally {
        fs.chmodSync(cache, 0o755);
      }
    }
  );

  it.skipIf(!hasTurbo)("turbo --force runs the task again: recorded ran and counted", () => {
    turbo();
    const r = runSync([TURBO, "run", "test", "--force"], { env: TURBO_ENV });
    expect(r.status).toBe(0);
    expect(records()[1]).toMatchObject({ cache: "ran", counted: true });
  });

  it.skipIf(!hasTurbo)("a failing turbo task is recorded failed with cache unknown, and left out", () => {
    fs.writeFileSync(
      path.join(main, "apps", "maestro", "package.json"),
      JSON.stringify({ name: "maestro", private: true, scripts: { test: 'node -e "process.exit(1)"' } })
    );
    git(main, "commit", "-q", "-am", "break the test");
    const r = turbo();
    expect(r.status).not.toBe(0);
    expect(records()[0]).toMatchObject({ exitCode: 1, cache: "cache unknown", counted: false, reason: "failed" });
  });

  it.skipIf(!hasTurbo)("reading the cache leaves the command's output and git status as they were", () => {
    turbo(); // warm the cache, so both runs below are replays and print the same lines
    const direct = spawnSync(TURBO, ["run", "test"], {
      cwd: main,
      env: callerEnv(TURBO_ENV),
      encoding: "utf8",
      timeout: 120_000,
    });
    const wrapped = runSync([TURBO, "run", "test"], { env: { ...TURBO_ENV, MAESTRO_VERIFY_SLOTS: "0" } });
    expect(wrapped.status).toBe(direct.status);
    const shape = (text: string) =>
      text.replace(/\b\d+(\.\d+)?\s?(ms|s)\b/g, "N").replace(/\[\d+(\.\d+)?m?s\]/g, "[N]");
    expect(shape(wrapped.out)).toBe(shape(direct.stdout));
    expect(shape(wrapped.err)).toBe(shape(direct.stderr)); // the same turbo notices, and no verify slot line
    expect(wrapped.err).not.toContain("verify slot");
    expect(git(main, "status", "--porcelain")).toBe("");
  });
});

describe.skipIf(!hasJust)("the just recipe and the summary command", { timeout: SLOW }, () => {
  it("just verify-stats says so before any run, then groups the valid runs by environment and command", () => {
    const before = spawnSync("just", ["verify-stats"], { cwd: main, env: callerEnv(), encoding: "utf8" });
    expect(before.status).toBe(0);
    expect(before.stdout).toContain("No runs recorded yet.");

    // No container marker, so the runs without MAESTRO_WORKER_RUNTIME are "host" even when the suite runs in one.
    const host = { MAESTRO_VERIFY_TEST_DOCKERENV: path.join(tmp, "no-dockerenv") };
    runSync(nodeCmd("setTimeout(() => {}, 100)"), { env: host });
    runSync(nodeCmd("setTimeout(() => {}, 100)"), { env: host });
    runSync(nodeCmd("setTimeout(() => {}, 100)"), { env: { ...host, MAESTRO_WORKER_RUNTIME: "docker" } });
    runSync(nodeCmd("process.exit(2)"), { env: host });

    const r = spawnSync("just", ["verify-stats"], { cwd: main, env: callerEnv(), encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(validRunCount(r.stdout, "host")).toBe("2");
    expect(validRunCount(r.stdout, "docker")).toBe("1");
    expect(r.stdout).toContain("Left out: 1 failed.");
  });

  it("the summary command exits 1 with one line when the log is a symbolic link", () => {
    const target = path.join(tmp, "elsewhere.jsonl");
    fs.mkdirSync(logs, { recursive: true });
    fs.writeFileSync(target, "");
    fs.symlinkSync(target, path.join(logs, LOG_NAME));
    const r = spawnSync(process.execPath, [path.join(main, "scripts", "verify-runs.mjs"), "summary"], {
      cwd: main,
      env: callerEnv(),
      encoding: "utf8",
    });
    expect(r.status).toBe(1);
    expect(r.stderr.trim().split("\n")).toHaveLength(1);
    expect(r.stderr).toContain("verify-stats:");
  });
});

/** The valid-runs cell (the third column) of the row for `env`, or null: cells are joined by two spaces. */
function validRunCount(text: string, env: string): string | null {
  const m = text.match(new RegExp(`^${env}\\s+.+?\\s{2,}(\\d+)\\s{2,}`, "m"));
  return m ? m[1] : null;
}

// Keeps the helper names in use for the reader of this file: a worktree of the throwaway repository.
function worktree(name = "linked"): string {
  const dir = path.join(tmp, name);
  git(main, "worktree", "add", "-q", "-b", name, dir);
  return dir;
}
