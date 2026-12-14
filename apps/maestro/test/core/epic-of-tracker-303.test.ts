// `303`: `maestro-epic.cjs of <task>` tells "no epic" apart from "could not tell". A missing or
// unparseable tracker, and a task the tracker does not list, exit non-zero with one stderr line naming
// the tracker path; only a listed task answers (its slug, or nothing for no epic, exit 0). The lenient
// `epicOfTask` every other caller uses still reads an unreadable tracker as "no epic".

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";
import { epicOfTask } from "../../src/core/epics.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const EPIC_CLI = path.join(findUpPluginRoot(here)!, "scripts", "maestro-epic.cjs");

let root: string;
let tracker: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-303-"));
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  tracker = path.join(root, ".claude", "maestro-tasks", "status.json");
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function of(task: string) {
  const env: NodeJS.ProcessEnv = { ...process.env, CLAUDE_PROJECT_DIR: root, HOME: root };
  delete env.MAESTRO_WORKER_RUNTIME;
  delete env.CLAUDE_CODE_SESSION_ID;
  const r = runScript([EPIC_CLI, "of", task], { cwd: root, env, encoding: "utf8" });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

const stderrLines = (s: string) => s.split("\n").filter((l) => l.trim() !== "");

describe("maestro-epic.cjs of: an unreadable tracker is an error, not 'no epic' (303)", () => {
  it("a missing tracker exits non-zero with one stderr line naming its path, stdout empty", () => {
    const r = of("001-a.md");
    expect(r.code).not.toBe(0);
    expect(r.stdout).toBe("");
    expect(stderrLines(r.stderr)).toHaveLength(1);
    expect(r.stderr).toContain(tracker);
    expect(r.stderr).toContain("does not exist");
  });

  it("a tracker that is not valid JSON exits non-zero, naming its path and that it could not be parsed", () => {
    fs.writeFileSync(tracker, '{ "001-a.md": { "status": ');
    const r = of("001-a.md");
    expect(r.code).not.toBe(0);
    expect(r.stdout).toBe("");
    expect(stderrLines(r.stderr)).toHaveLength(1);
    expect(r.stderr).toContain(tracker);
    expect(r.stderr).toContain("could not be parsed");
  });

  it("a tracker that parses to something other than an object is also unparseable", () => {
    fs.writeFileSync(tracker, "[]\n");
    const r = of("001-a.md");
    expect(r.code).not.toBe(0);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain(tracker);
    expect(r.stderr).toContain("could not be parsed");
  });

  it("a listed task in no epic prints nothing and exits 0; one in an epic prints its slug", () => {
    fs.writeFileSync(
      tracker,
      JSON.stringify({ "001-a.md": { status: "ready" }, "002-b.md": { status: "ready", epic: "e1" } })
    );
    expect(of("001-a.md")).toEqual({ code: 0, stdout: "", stderr: "" });
    expect(of("002-b.md")).toEqual({ code: 0, stdout: "e1\n", stderr: "" });
    // a path to the task file answers like its bare name
    expect(of(".claude/maestro-tasks/002-b.md").stdout).toBe("e1\n");
  });

  it("a task the tracker does not list exits non-zero with one stderr line naming the task and the tracker", () => {
    fs.writeFileSync(tracker, JSON.stringify({ "001-a.md": { status: "ready" } }));
    const r = of("009-unknown.md");
    expect(r.code).not.toBe(0);
    expect(r.stdout).toBe("");
    expect(stderrLines(r.stderr)).toHaveLength(1);
    expect(r.stderr).toContain('"009-unknown.md"');
    expect(r.stderr).toContain(tracker);
    expect(r.stderr).toContain("does not list it");
  });

  it("the lenient epicOfTask other callers use is unchanged: an unreadable tracker still reads as no epic", () => {
    expect(epicOfTask(root, "001-a.md")).toBeNull();
    fs.writeFileSync(tracker, "not json");
    expect(epicOfTask(root, "001-a.md")).toBeNull();
  });
});
