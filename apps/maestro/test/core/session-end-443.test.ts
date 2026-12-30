// session-end.ts (`443`): a final SessionEnd keeps the folder, marks it ended, releases nothing it should not, and
// writes nothing through a link. A resumable end only logs. Real fs in temp projects.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { endSessionState, reopenSessionState } from "../../src/core/session-end.js";
import { isSessionLive } from "../../src/core/claims.js";
import { heartbeatVerdict } from "../../src/core/session-heartbeat.js";
import { isSessionEnded, SESSION_ENDED_NAME, SESSION_HEARTBEAT_NAME } from "../../src/core/session-paths.js";

const SID = "11111111-aaaa-4bbb-8ccc-0000000000aa";
const NOW = Date.parse("2026-12-30T12:00:00Z");

let tmp: string;
let outside: string;
let claudeDir: string;
let dir: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-443-end-"));
  outside = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-443-end-out-"));
  claudeDir = path.join(tmp, ".claude");
  dir = path.join(claudeDir, "maestro_sessions", SID);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "log.jsonl"), "{}\n");
  fs.writeFileSync(path.join(dir, SESSION_HEARTBEAT_NAME), "");
  fs.utimesSync(path.join(dir, SESSION_HEARTBEAT_NAME), new Date(NOW), new Date(NOW));
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(outside, { recursive: true, force: true });
});

describe("endSessionState final end (443)", () => {
  it("keeps the folder, writes the ended marker and stamps the heartbeat dead", () => {
    endSessionState(claudeDir, SID, "clear", new Date(NOW));
    expect(fs.existsSync(dir)).toBe(true);
    expect(isSessionEnded(dir)).toBe(true);
    expect(JSON.parse(fs.readFileSync(path.join(dir, SESSION_ENDED_NAME), "utf8")).reason).toBe("clear");
    expect(heartbeatVerdict(dir, NOW)).toBe(false);
  });

  it("makes the kept folder not live", () => {
    endSessionState(claudeDir, SID, "clear", new Date(NOW));
    expect(isSessionLive(claudeDir, SID, NOW)).toBe(false);
  });

  it("a resumable end keeps the session live and writes no marker", () => {
    endSessionState(claudeDir, SID, "prompt_input_exit", new Date(NOW));
    expect(isSessionEnded(dir)).toBe(false);
    expect(heartbeatVerdict(dir, NOW)).toBe(true);
  });

  it("a resumed session (reopen) removes the marker and is live again", () => {
    endSessionState(claudeDir, SID, "clear", new Date(NOW));
    expect(reopenSessionState(claudeDir, SID)).toEqual([path.join(dir, SESSION_ENDED_NAME)]);
    fs.utimesSync(path.join(dir, SESSION_HEARTBEAT_NAME), new Date(NOW), new Date(NOW));
    expect(isSessionEnded(dir)).toBe(false);
    expect(isSessionLive(claudeDir, SID, NOW)).toBe(true);
  });

  it("does not write the marker through a planted symbolic link: the target is untouched", () => {
    const target = path.join(outside, "victim.json");
    fs.writeFileSync(target, "original\n");
    fs.symlinkSync(target, path.join(dir, SESSION_ENDED_NAME));
    endSessionState(claudeDir, SID, "clear", new Date(NOW));
    expect(fs.readFileSync(target, "utf8")).toBe("original\n");
    expect(fs.lstatSync(path.join(dir, SESSION_ENDED_NAME)).isFile()).toBe(true);
  });

  it("does not stamp a heartbeat that is a hard link to a file outside the folder", () => {
    const outsideFile = path.join(outside, "outside-heartbeat");
    fs.writeFileSync(outsideFile, "");
    const old = new Date(NOW - 99 * 86_400_000);
    fs.utimesSync(outsideFile, old, old);
    const heartbeat = path.join(dir, SESSION_HEARTBEAT_NAME);
    fs.rmSync(heartbeat);
    fs.linkSync(outsideFile, heartbeat);
    endSessionState(claudeDir, SID, "clear", new Date(NOW));
    expect(fs.statSync(outsideFile).mtimeMs).toBe(old.getTime());
  });

  it("does not append the end line through a log.jsonl that is a symbolic link", () => {
    const target = path.join(outside, "victim.jsonl");
    fs.writeFileSync(target, "original\n");
    fs.rmSync(path.join(dir, "log.jsonl"));
    fs.symlinkSync(target, path.join(dir, "log.jsonl"));
    endSessionState(claudeDir, SID, "prompt_input_exit", new Date(NOW));
    expect(fs.readFileSync(target, "utf8")).toBe("original\n");
  });
});

describe("a hard link planted at the end-path files is never written through (443)", () => {
  let base: string;
  let folder: string;
  let claude: string;

  beforeEach(() => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-443-hardlink-"));
    claude = path.join(base, "proj", ".claude");
    folder = path.join(claude, "maestro_sessions", SID);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, "log.jsonl"), "{}\n");
    fs.writeFileSync(path.join(folder, SESSION_HEARTBEAT_NAME), "");
  });

  afterEach(() => {
    fs.rmSync(base, { recursive: true, force: true });
  });

  it("a final end replaces a hard link at ended.json by rename: the file it links to keeps its bytes", () => {
    const victim = path.join(base, "victim-ended.json");
    fs.writeFileSync(victim, "original\n");
    fs.linkSync(victim, path.join(folder, SESSION_ENDED_NAME));

    endSessionState(claude, SID, "clear", new Date(NOW));

    expect(fs.readFileSync(victim, "utf8")).toBe("original\n");
    const marker = path.join(folder, SESSION_ENDED_NAME);
    expect(fs.lstatSync(marker).isFile()).toBe(true);
    expect(fs.lstatSync(marker).nlink).toBe(1);
    expect(isSessionEnded(folder)).toBe(true);
  });

  it("a final end does not append its end line through a hard-linked log.jsonl", () => {
    const victim = path.join(base, "victim-log.jsonl");
    fs.writeFileSync(victim, "original\n");
    fs.rmSync(path.join(folder, "log.jsonl"));
    fs.linkSync(victim, path.join(folder, "log.jsonl"));

    endSessionState(claude, SID, "clear", new Date(NOW));

    expect(fs.readFileSync(victim, "utf8")).toBe("original\n");
  });

  it("a resumable end does not append its end line through a hard-linked log.jsonl", () => {
    const victim = path.join(base, "victim-log-resume.jsonl");
    fs.writeFileSync(victim, "original\n");
    fs.rmSync(path.join(folder, "log.jsonl"));
    fs.linkSync(victim, path.join(folder, "log.jsonl"));

    endSessionState(claude, SID, "other", new Date(NOW));

    expect(fs.readFileSync(victim, "utf8")).toBe("original\n");
  });
});

describe("a final end drops run_id from session.json and leaves every other key (443, round 3)", () => {
  const STATE = {
    workflow: "default",
    active_task: "077-x.md",
    worktree: "/wt/a",
    generated_instances: [],
    run_id: "run-1",
  };
  let stateFile: string;

  beforeEach(() => {
    stateFile = path.join(dir, "session.json");
    fs.writeFileSync(stateFile, JSON.stringify(STATE));
  });

  it("a final end removes run_id and keeps the worktree pointer, active task and workflow", () => {
    endSessionState(claudeDir, SID, "clear", new Date(NOW));
    const after = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    expect(after).not.toHaveProperty("run_id");
    const { run_id: _dropped, ...rest } = STATE;
    expect(after).toEqual(rest);
  });

  it("a resumable end keeps run_id exactly as written", () => {
    endSessionState(claudeDir, SID, "prompt_input_exit", new Date(NOW));
    expect(JSON.parse(fs.readFileSync(stateFile, "utf8"))).toEqual(STATE);
  });

  it("a session.json that is a symbolic link is left alone: its target keeps run_id", () => {
    const victim = path.join(outside, "victim-state.json");
    fs.writeFileSync(victim, JSON.stringify(STATE));
    fs.rmSync(stateFile);
    fs.symlinkSync(victim, stateFile);

    endSessionState(claudeDir, SID, "clear", new Date(NOW));

    expect(JSON.parse(fs.readFileSync(victim, "utf8"))).toEqual(STATE);
    expect(fs.lstatSync(stateFile).isSymbolicLink()).toBe(true);
  });

  it("a session.json that is a hard link is never written through: its other name keeps run_id", () => {
    const victim = path.join(outside, "victim-hard-state.json");
    fs.writeFileSync(victim, JSON.stringify(STATE));
    fs.rmSync(stateFile);
    fs.linkSync(victim, stateFile);

    endSessionState(claudeDir, SID, "clear", new Date(NOW));

    expect(JSON.parse(fs.readFileSync(victim, "utf8"))).toEqual(STATE);
  });

  it("a malformed session.json is left as it is, and the rest of the final end still runs", () => {
    fs.writeFileSync(stateFile, "{not json");

    expect(() => endSessionState(claudeDir, SID, "clear", new Date(NOW))).not.toThrow();

    expect(fs.readFileSync(stateFile, "utf8")).toBe("{not json");
    expect(isSessionEnded(dir)).toBe(true);
    expect(isSessionLive(claudeDir, SID, NOW)).toBe(false);
  });

  it("a SessionStart after a final end clears ended, and the folder is live again without run_id", () => {
    endSessionState(claudeDir, SID, "clear", new Date(NOW));
    reopenSessionState(claudeDir, SID);
    const hb = path.join(dir, SESSION_HEARTBEAT_NAME);
    fs.utimesSync(hb, new Date(NOW), new Date(NOW));

    expect(isSessionEnded(dir)).toBe(false);
    expect(isSessionLive(claudeDir, SID, NOW)).toBe(true);
    expect(JSON.parse(fs.readFileSync(stateFile, "utf8"))).not.toHaveProperty("run_id");
  });
});

describe("releaseSessionClaims through a final SessionEnd (443)", () => {
  const OTHER_SID = "11111111-aaaa-4bbb-8ccc-0000000000ab";
  let tasks: string;
  let claimsDir: string;

  beforeEach(() => {
    tasks = path.join(claudeDir, "maestro-tasks");
    claimsDir = path.join(tasks, "claims");
    fs.mkdirSync(claimsDir, { recursive: true });
    const claim = (sid: string) =>
      JSON.stringify({ session_id: sid, claimed_at: new Date(NOW).toISOString(), project_root: tmp });
    fs.writeFileSync(path.join(claimsDir, "077-a.md.json"), claim(SID));
    fs.writeFileSync(path.join(claimsDir, "078-b.md.json"), claim(OTHER_SID));
  });

  it("a final end deletes the ending session's claim file and leaves another session's claim untouched", () => {
    endSessionState(claudeDir, SID, "clear", new Date(NOW));
    expect(fs.existsSync(path.join(claimsDir, "077-a.md.json"))).toBe(false);
    expect(fs.existsSync(path.join(claimsDir, "078-b.md.json"))).toBe(true);
    expect(JSON.parse(fs.readFileSync(path.join(claimsDir, "078-b.md.json"), "utf8")).session_id).toBe(OTHER_SID);
    expect(isSessionEnded(dir)).toBe(true);
  });

  it("a resumable end keeps the ending session's claim file", () => {
    endSessionState(claudeDir, SID, "prompt_input_exit", new Date(NOW));
    expect(fs.existsSync(path.join(claimsDir, "077-a.md.json"))).toBe(true);
    expect(fs.existsSync(path.join(claimsDir, "078-b.md.json"))).toBe(true);
  });
});

describe("the ended marker read as a link or missing (443)", () => {
  it("a symlinked ended.json is not a marker: the session is not ended, and its heartbeat still decides liveness", () => {
    const target = path.join(outside, "ended.json");
    fs.writeFileSync(target, "{}");
    fs.symlinkSync(target, path.join(dir, SESSION_ENDED_NAME));
    expect(isSessionEnded(dir)).toBe(false);
    expect(isSessionLive(claudeDir, SID, NOW)).toBe(true);
  });

  it("a missing ended.json is not a marker", () => {
    expect(fs.existsSync(path.join(dir, SESSION_ENDED_NAME))).toBe(false);
    expect(isSessionEnded(dir)).toBe(false);
  });
});
