// session-log.ts (`443`): the one-session reader behind the chat view's Log tab. Real fs in temp folders.
// Covers: complete lines only, a symbolic link or hard link on the way refused, the 8 MiB cap, malformed lines
// skipped, and the tail reading only the located log.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  parseLogLines,
  readSessionLog,
  tailSessionLogFile,
  type SessionLogLocation,
} from "../../src/core/session-log.js";

let tmp: string;
let outside: string;
let loc: SessionLogLocation;
let logFile: string;

const line = (origin: string) => JSON.stringify({ ts: "2026-12-30T00:00:00Z", origin, log: "x" });

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-443-log-"));
  outside = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-443-out-"));
  const dir = path.join(tmp, ".claude", "maestro_sessions", "11111111-aaaa-4bbb-8ccc-000000000001");
  fs.mkdirSync(dir, { recursive: true });
  loc = { sessionId: "11111111-aaaa-4bbb-8ccc-000000000001", root: tmp, dir };
  logFile = path.join(dir, "log.jsonl");
});

afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(outside, { recursive: true, force: true });
});

describe("readSessionLog (443)", () => {
  it("reads the complete lines and leaves a trailing partial line for the next read", () => {
    fs.writeFileSync(logFile, line("a") + "\n" + line("b") + "\n" + '{"origin":"c"');
    const r = readSessionLog(loc, null);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(parseLogLines(r.text).map((e) => e.origin)).toEqual(["a", "b"]);
    expect(r.end).toBe(Buffer.byteLength(line("a") + "\n" + line("b") + "\n"));
  });

  it("reports missing when there is no log yet", () => {
    expect(readSessionLog(loc, null)).toEqual({ ok: false, reason: "missing" });
  });

  it("refuses a symbolic link at log.jsonl and never reads its target", () => {
    const target = path.join(outside, "secret.jsonl");
    fs.writeFileSync(target, line("leak") + "\n");
    fs.symlinkSync(target, logFile);
    expect(readSessionLog(loc, null)).toEqual({ ok: false, reason: "refused" });
  });

  it("refuses a hard link at log.jsonl (one file, two names)", () => {
    const other = path.join(outside, "elsewhere.jsonl");
    fs.writeFileSync(other, line("leak") + "\n");
    fs.linkSync(other, logFile);
    expect(readSessionLog(loc, null)).toEqual({ ok: false, reason: "refused" });
  });

  it("refuses a session folder that is a symbolic link to another folder", () => {
    const real = path.join(outside, "real-session");
    fs.mkdirSync(real);
    fs.writeFileSync(path.join(real, "log.jsonl"), line("leak") + "\n");
    fs.rmSync(loc.dir, { recursive: true, force: true });
    fs.symlinkSync(real, loc.dir);
    const r = readSessionLog(loc, null);
    expect(r.ok).toBe(false);
  });

  it("caps an oversized log to its newest part, cut at a line boundary", () => {
    const lines = Array.from({ length: 40 }, (_, i) => line("e" + i));
    fs.writeFileSync(logFile, lines.join("\n") + "\n");
    const r = readSessionLog(loc, null, 200);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.cut).toBe(true);
    const origins = parseLogLines(r.text).map((e) => e.origin);
    expect(origins.length).toBeGreaterThan(0);
    expect(origins.at(-1)).toBe("e39");
    expect(origins[0]).toMatch(/^e\d+$/); // the first, partial line was dropped
    expect(r.text.length).toBeLessThanOrEqual(200);
  });

  it("reads from a known offset on a later call and returns only what was appended", () => {
    fs.writeFileSync(logFile, line("a") + "\n");
    const first = readSessionLog(loc, null);
    if (!first.ok) throw new Error("first read");
    fs.appendFileSync(logFile, line("b") + "\n");
    const next = readSessionLog(loc, first.end);
    expect(next.ok && parseLogLines(next.text).map((e) => e.origin)).toEqual(["b"]);
  });
});

describe("parseLogLines (443)", () => {
  it("skips malformed lines, arrays, nulls and objects without a string origin", () => {
    const raw = [line("ok"), "not json", "[1,2]", "null", '{"origin":3}', '{"ts":"x"}', "", line("also-ok")].join("\n");
    expect(parseLogLines(raw).map((e) => e.origin)).toEqual(["ok", "also-ok"]);
  });
});

describe("tailSessionLogFile (443)", () => {
  it("emits the whole log first, then only appended entries, from the located file only", () => {
    vi.useFakeTimers();
    fs.writeFileSync(logFile, line("a") + "\n");
    const other = path.join(tmp, ".claude", "maestro_sessions", "22222222-aaaa-4bbb-8ccc-000000000002");
    fs.mkdirSync(other, { recursive: true });
    fs.writeFileSync(path.join(other, "log.jsonl"), line("other-session") + "\n");

    const inits: string[][] = [];
    const appended: string[] = [];
    const gone: string[] = [];
    const stop = tailSessionLogFile(
      () => loc,
      {
        init: (es) => inits.push(es.map((e) => e.origin)),
        entries: (es) => appended.push(...es.map((e) => e.origin)),
        gone: (reason) => gone.push(reason),
      },
      { intervalMs: 1000 }
    );
    try {
      expect(inits).toEqual([["a"]]);
      fs.appendFileSync(logFile, line("b") + "\n");
      vi.advanceTimersByTime(1000);
      expect(appended).toEqual(["b"]);
      expect(inits).toHaveLength(1);
      expect(appended).not.toContain("other-session");
    } finally {
      stop();
    }
  });

  it("reports gone while the log is missing and initialises again when it appears", () => {
    vi.useFakeTimers();
    const inits: number[] = [];
    const gone: string[] = [];
    const stop = tailSessionLogFile(
      () => loc,
      { init: (es) => inits.push(es.length), entries: () => {}, gone: (r) => gone.push(r) },
      { intervalMs: 1000 }
    );
    try {
      expect(gone).toEqual(["missing"]);
      fs.writeFileSync(logFile, line("a") + "\n");
      vi.advanceTimersByTime(1000);
      expect(inits).toEqual([1]);
    } finally {
      stop();
    }
  });

  it("reports no-session when nothing is located, and stops polling after stop()", () => {
    vi.useFakeTimers();
    const gone: string[] = [];
    const stop = tailSessionLogFile(
      () => null,
      { init: () => {}, entries: () => {}, gone: (r) => gone.push(r) },
      { intervalMs: 1000 }
    );
    stop();
    vi.advanceTimersByTime(5000);
    expect(gone).toEqual(["no-session"]);
  });
});
