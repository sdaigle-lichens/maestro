// session-sweep.ts (`068`, `443`): the app-start clean-up deletes a session folder only when it is abandoned for more than
// 7 days. Real fs in temp projects. The caller's own session id is pinned so it cannot change a result.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { sweepStaleSessions, SESSION_SWEEP_IDLE_CAP_MS } from "../../src/core/session-sweep.js";
import { reopenSessionState } from "../../src/core/session-end.js";
import {
  listSessionIds,
  SESSION_ENDED_NAME,
  SESSION_HEARTBEAT_NAME,
  SESSION_HEARTBEAT_PID_NAME,
} from "../../src/core/session-paths.js";

const DAY = 24 * 60 * 60 * 1000;
const OWN = "00000000-0000-4000-8000-00000000000f";
const NOW = Date.parse("2026-12-30T12:00:00Z");

let tmp: string;
let proj: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-443-sweep-"));
  proj = path.join(tmp, "a");
  fs.mkdirSync(path.join(proj, ".claude"), { recursive: true });
  vi.stubEnv("HOME", path.join(tmp, "home"));
  vi.stubEnv("CLAUDE_CODE_SESSION_ID", OWN);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const claudeDir = () => path.join(proj, ".claude");
const dirOf = (id: string) => path.join(claudeDir(), "maestro_sessions", id);
const ids = () => listSessionIds(claudeDir());

/** A session folder whose files and directory were last touched `ageMs` ago, with extra files as given. */
function makeSession(id: string, ageMs: number, extra: Record<string, string> = {}): string {
  const dir = dirOf(id);
  fs.mkdirSync(dir, { recursive: true });
  const when = new Date(NOW - ageMs);
  for (const [name, body] of Object.entries({ "log.jsonl": "{}\n", "session.json": "{}\n", ...extra })) {
    fs.writeFileSync(path.join(dir, name), body);
    fs.utimesSync(path.join(dir, name), when, when);
  }
  fs.utimesSync(dir, when, when);
  return dir;
}

describe("sweepStaleSessions retention (443)", () => {
  it("deletes an ended folder once it is more than 7 days idle", () => {
    makeSession("ended-old", 7 * DAY + 3_600_000, { [SESSION_ENDED_NAME]: "{}\n" });
    const res = sweepStaleSessions([proj], { now: NOW });
    expect(res.removed).toEqual([{ projectRoot: proj, sessionId: "ended-old" }]);
    expect(ids()).toEqual([]);
  });

  it("keeps an ended folder that is 6 days idle, so its log can still be read", () => {
    makeSession("ended-recent", 6 * DAY, { [SESSION_ENDED_NAME]: "{}\n" });
    expect(sweepStaleSessions([proj], { now: NOW }).count).toBe(0);
    expect(ids()).toEqual(["ended-recent"]);
  });

  it("keeps an idle folder with a live heartbeat, however old its log", () => {
    makeSession("resumed", 30 * DAY, { [SESSION_HEARTBEAT_NAME]: "" });
    fs.utimesSync(path.join(dirOf("resumed"), SESSION_HEARTBEAT_NAME), new Date(NOW - 1000), new Date(NOW - 1000));
    expect(sweepStaleSessions([proj], { now: NOW }).count).toBe(0);
    expect(ids()).toEqual(["resumed"]);
  });

  it("keeps an unmarked old folder whose heartbeat watcher is still running", () => {
    makeSession("watched", 30 * DAY, { [SESSION_HEARTBEAT_PID_NAME]: `${process.pid}\n` });
    expect(sweepStaleSessions([proj], { now: NOW }).count).toBe(0);
    expect(ids()).toEqual(["watched"]);
  });

  it("deletes an old unmarked folder with no live watcher, and keeps a recent one", () => {
    makeSession("dead-old", 8 * DAY);
    makeSession("dead-recent", 2 * DAY);
    const res = sweepStaleSessions([proj], { now: NOW });
    expect(res.removed.map((r) => r.sessionId)).toEqual(["dead-old"]);
    expect(ids()).toEqual(["dead-recent"]);
  });

  it("never deletes the calling process's own session, however old", () => {
    makeSession(OWN, 30 * DAY, { [SESSION_ENDED_NAME]: "{}\n" });
    expect(sweepStaleSessions([proj], { now: NOW }).count).toBe(0);
    expect(ids()).toEqual([OWN]);
  });

  it("leaves a resumed folder alone past 7 days: a start reopened it and its heartbeat is fresh", () => {
    const dir = makeSession("resumed-old", 8 * DAY, { [SESSION_ENDED_NAME]: "{}\n" });
    reopenSessionState(claudeDir(), "resumed-old");
    const hb = path.join(dir, SESSION_HEARTBEAT_NAME);
    fs.writeFileSync(hb, "");
    const fresh = new Date(NOW - 1_000);
    fs.utimesSync(hb, fresh, fresh);

    expect(sweepStaleSessions([proj], { now: NOW }).count).toBe(0);
    expect(ids()).toEqual(["resumed-old"]);
    expect(fs.existsSync(path.join(dir, SESSION_ENDED_NAME))).toBe(false);
  });

  it("uses the 7-day cap by default", () => {
    expect(SESSION_SWEEP_IDLE_CAP_MS).toBe(7 * DAY);
  });

  it("does not follow a symbolic link standing for a session folder", () => {
    const target = path.join(tmp, "elsewhere");
    fs.mkdirSync(target);
    fs.writeFileSync(path.join(target, "log.jsonl"), "{}\n");
    const when = new Date(NOW - 30 * DAY);
    fs.utimesSync(target, when, when);
    fs.mkdirSync(path.join(claudeDir(), "maestro_sessions"), { recursive: true });
    fs.symlinkSync(target, dirOf("linked"));
    expect(sweepStaleSessions([proj], { now: NOW }).count).toBe(0);
    expect(fs.existsSync(path.join(target, "log.jsonl"))).toBe(true);
  });
});
