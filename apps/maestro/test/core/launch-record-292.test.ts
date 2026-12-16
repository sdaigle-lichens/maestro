// `292`: the launch record's `launch_dir` says where a Docker worker's claude started, so `run --resume` keeps the
// layout a conversation began in. The runtime stays first-write-wins; only `launch_dir` may be set by a later write.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { readLaunchRecord, writeLaunchRecord } from "../../src/core/merge-trust.js";
import { gateProjectConfig } from "../../src/core/gate-project.js";
import { gateManagerApproval } from "../../src/core/human-review-gate.js";
import { resolveManagerApproval } from "../../src/core/manager-approval.js";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-292-rec-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("launch_dir in the launch record (292)", () => {
  it("round-trips the layout a fresh launch records", () => {
    writeLaunchRecord(dir, "p", "175-x.md", "docker", "task-worktree");
    expect(readLaunchRecord(dir, "p", "175-x.md")).toMatchObject({ runtime: "docker", launchDir: "task-worktree" });
  });

  it("a record written without it (a worker from before 292) reads with no launchDir", () => {
    writeLaunchRecord(dir, "p", "175-x.md", "docker");
    const read = readLaunchRecord(dir, "p", "175-x.md");
    expect(read).toMatchObject({ runtime: "docker" });
    expect(read).not.toHaveProperty("launchDir");
  });

  it("a later fresh launch sets the layout but never changes the runtime", () => {
    writeLaunchRecord(dir, "p", "175-x.md", "docker");
    writeLaunchRecord(dir, "p", "175-x.md", "host", "task-worktree");
    expect(readLaunchRecord(dir, "p", "175-x.md")).toMatchObject({ runtime: "docker", launchDir: "task-worktree" });
  });

  it("an unreadable record is left alone", () => {
    const file = path.join(dir, "p", "175-x.json");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "not json");
    writeLaunchRecord(dir, "p", "175-x.md", "docker", "task-worktree");
    expect(fs.readFileSync(file, "utf8")).toBe("not json");
  });

  it("a launch_dir that is neither layout is ignored", () => {
    const file = path.join(dir, "p", "175-x.json");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      JSON.stringify({ version: 1, task: "175-x.md", runtime: "docker", launch_dir: "elsewhere" })
    );
    expect(readLaunchRecord(dir, "p", "175-x.md")).not.toHaveProperty("launchDir");
  });
});

// `292` + `289`: a Docker worker now starts in its task worktree, so its worktree's maestro.json is the file the
// worker can edit. The approval gate's decision (`gateManagerApproval`) must not move with that edit: with no
// recorded launch value the live value comes from main's file (`gateProjectConfig`); with one, the recorded value wins.
describe("an edited worktree maestro.json does not change a Docker worker's guard decision (292)", () => {
  const GIT = ["-c", "user.name=t", "-c", "user.email=t@t"];
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", [...GIT, ...args], { cwd, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
  const writeCfg = (dir: string, managerApproval: boolean) => {
    fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, ".claude", "maestro.json"),
      JSON.stringify({ version: 3, manager_approval: managerApproval })
    );
  };
  let tmp: string;
  let main: string;
  let wt: string;

  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-292-guard-")));
    main = path.join(tmp, "repo");
    fs.mkdirSync(main);
    git(main, "init", "-q");
    writeCfg(main, true);
    git(main, "add", ".claude/maestro.json");
    git(main, "commit", "-q", "-m", "config");
    wt = path.join(tmp, "repo-task-001");
    git(main, "worktree", "add", "-q", "-b", "task-001", wt);
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  /** The gate's decision for the worker in `wt`, from the config the gate trusts and the recorded value. */
  const decide = (recorded: boolean | undefined): boolean => {
    const cfg = gateProjectConfig(wt);
    if ("refused" in cfg) throw new Error(`the gate refused: ${cfg.refused}`);
    return gateManagerApproval({ containerWorker: true, recorded, live: resolveManagerApproval(cfg.config as never) });
  };
  const worktreeEdit = (value: boolean) => {
    writeCfg(wt, value);
    // control: the edit is really in the worktree's own file, which the gate does not read
    expect(JSON.parse(fs.readFileSync(path.join(wt, ".claude", "maestro.json"), "utf8")).manager_approval).toBe(value);
  };

  it("with no recorded value, the worker's edit to its worktree's maestro.json cannot turn approval on or off", () => {
    // main says approval is off; the worker edits its worktree to turn it on: still off
    writeCfg(main, false);
    worktreeEdit(true);
    expect(decide(undefined)).toBe(false);
    // main says on; the worker edits its worktree to turn it off: still on
    writeCfg(main, true);
    worktreeEdit(false);
    expect(decide(undefined)).toBe(true);
  });

  it("with a recorded launch value, the recorded value decides, whatever main and the worktree now say", () => {
    // launched with approval off, main flipped on since, and the worker edited its worktree on
    writeCfg(main, true);
    worktreeEdit(true);
    expect(decide(false)).toBe(false);
    // launched with approval on, main flipped off since, and the worker edited its worktree off
    writeCfg(main, false);
    worktreeEdit(false);
    expect(decide(true)).toBe(true);
  });
});
