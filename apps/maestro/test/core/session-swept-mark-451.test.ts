// session-paths.ts + session-sweep.ts (`451`): the sweep's mark fails closed. Anything planted at a mark's name keeps
// a late hook from making the swept folder again, a planted marks folder never stops the sweep, and a hook that
// checked before the sweep marked still does not bring the folder back. Real fs in a temp project.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { sweepStaleSessions } from "../../src/core/session-sweep.js";
import {
  ensureSessionPaths,
  isSessionSwept,
  markSessionSwept,
  setBeforeSessionFolderMakeForTests,
  SESSION_SWEPT_DIR_NAME,
} from "../../src/core/session-paths.js";

const SID = "sess-451-mark";
const OTHER = "sess-451-other";

let tmp: string;
let claudeDir: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-451-mark-"));
  claudeDir = path.join(tmp, "proj", ".claude");
  fs.mkdirSync(path.join(claudeDir, "maestro_sessions"), { recursive: true });
});

afterEach(() => {
  setBeforeSessionFolderMakeForTests(null);
  fs.rmSync(tmp, { recursive: true, force: true });
});

const root = () => path.join(claudeDir, "maestro_sessions");
const dirOf = (id: string) => path.join(root(), id);
const marks = () => path.join(root(), SESSION_SWEPT_DIR_NAME);
const markOf = (id: string) => path.join(marks(), id);
const ensure = (id: string, revive = false) => ensureSessionPaths(claudeDir, { session_id: id }, {}, { revive });
/** A session folder idle enough for the sweep (idle cap 0, a clock a minute ahead, no live heartbeat). */
const staleSession = (id: string) => {
  fs.mkdirSync(dirOf(id), { recursive: true });
  fs.writeFileSync(path.join(dirOf(id), "log.jsonl"), "{}\n");
};
const sweep = () => sweepStaleSessions([path.dirname(claudeDir)], { now: Date.now() + 60_000, idleCapMs: 0, env: {} });

describe("a planted entry at the mark's name counts as swept", () => {
  it.each([
    ["a link to a missing target", () => fs.symlinkSync(path.join(tmp, "nowhere"), markOf(SID))],
    [
      "a link to a folder",
      () => {
        fs.mkdirSync(path.join(tmp, "elsewhere"));
        fs.symlinkSync(path.join(tmp, "elsewhere"), markOf(SID));
      },
    ],
    ["a folder", () => fs.mkdirSync(markOf(SID))],
  ])("%s: a late hook makes nothing", (_label, plant) => {
    fs.mkdirSync(marks());
    plant();
    expect(isSessionSwept(claudeDir, SID)).toBe(true);
    expect(ensure(SID)).toBeNull();
    expect(fs.existsSync(dirOf(SID))).toBe(false);
  });

  it("a revive clears a planted folder or link mark, without following it, and makes the folder", () => {
    fs.mkdirSync(marks());
    fs.mkdirSync(path.join(tmp, "elsewhere"));
    fs.writeFileSync(path.join(tmp, "elsewhere", "keep"), "x");
    fs.symlinkSync(path.join(tmp, "elsewhere"), markOf(SID));
    fs.mkdirSync(markOf(OTHER));
    expect(ensure(SID, true)?.dir).toBe(dirOf(SID));
    expect(ensure(OTHER, true)?.dir).toBe(dirOf(OTHER));
    expect(fs.existsSync(path.join(tmp, "elsewhere", "keep"))).toBe(true);
    expect(isSessionSwept(claudeDir, SID)).toBe(false);
    expect(isSessionSwept(claudeDir, OTHER)).toBe(false);
  });

  it("the sweep keeps an entry already at the mark's name as the mark", () => {
    staleSession(SID);
    fs.mkdirSync(markOf(SID), { recursive: true });
    expect(sweep().removed.map((r) => r.sessionId)).toEqual([SID]);
    expect(fs.lstatSync(markOf(SID)).isDirectory()).toBe(true);
    expect(ensure(SID)).toBeNull();
  });
});

describe("a planted marks folder fails closed and never stops the sweep", () => {
  it.each([
    ["a file", () => fs.writeFileSync(marks(), "planted")],
    ["a link to a folder outside", () => fs.symlinkSync(path.join(tmp, "outside"), marks())],
    ["a dangling link", () => fs.symlinkSync(path.join(tmp, "nowhere"), marks())],
  ])("%s: hooks count every session as swept, and the sweep still deletes and marks", (_label, plant) => {
    fs.mkdirSync(path.join(tmp, "outside"));
    plant();
    expect(isSessionSwept(claudeDir, SID)).toBe(true);
    expect(ensure(SID)).toBeNull();
    expect(fs.existsSync(dirOf(SID))).toBe(false);

    staleSession(SID);
    staleSession(OTHER);
    expect(
      sweep()
        .removed.map((r) => r.sessionId)
        .sort()
    ).toEqual([OTHER, SID].sort());
    expect(fs.lstatSync(marks()).isDirectory()).toBe(true);
    expect(fs.lstatSync(markOf(SID)).isFile()).toBe(true);
    expect(fs.lstatSync(markOf(OTHER)).isFile()).toBe(true);
    expect(fs.readdirSync(path.join(tmp, "outside"))).toEqual([]);
    expect(ensure(SID)).toBeNull();
    expect(fs.existsSync(dirOf(SID))).toBe(false);
  });

  it("markSessionSwept replaces a planted file at the marks folder's name with a real folder", () => {
    fs.writeFileSync(marks(), "planted");
    markSessionSwept(claudeDir, SID);
    expect(fs.lstatSync(markOf(SID)).isFile()).toBe(true);
  });
});

describe("a hook that checked for the mark before the sweep wrote it", () => {
  it("the sweep marks and deletes between the check and the mkdir: the folder does not come back", () => {
    staleSession(SID);
    let swept: string[] = [];
    setBeforeSessionFolderMakeForTests(() => {
      setBeforeSessionFolderMakeForTests(null);
      swept = sweep().removed.map((r) => r.sessionId);
    });
    expect(ensure(SID)).toBeNull();
    expect(swept).toEqual([SID]);
    expect(fs.existsSync(dirOf(SID))).toBe(false);
  });

  it("the sweep marks before the hook's mkdir and deletes after it: the re-check returns null", () => {
    staleSession(SID);
    setBeforeSessionFolderMakeForTests(() => markSessionSwept(claudeDir, SID));
    expect(ensure(SID)).toBeNull();
    setBeforeSessionFolderMakeForTests(null);
    fs.rmSync(dirOf(SID), { recursive: true, force: true });
    expect(ensure(SID)).toBeNull();
    expect(fs.existsSync(dirOf(SID))).toBe(false);
  });

  it("a folder the hook made just as the mark appeared is removed again", () => {
    setBeforeSessionFolderMakeForTests(() => markSessionSwept(claudeDir, SID));
    expect(ensure(SID)).toBeNull();
    expect(fs.existsSync(dirOf(SID))).toBe(false);
  });

  it("a session never swept still gets its folder on its first write", () => {
    expect(ensure(SID)?.dir).toBe(dirOf(SID));
    expect(fs.lstatSync(dirOf(SID)).isDirectory()).toBe(true);
  });
});
