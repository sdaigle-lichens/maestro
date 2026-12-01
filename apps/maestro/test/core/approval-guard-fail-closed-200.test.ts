// `200`: when the approval guard cannot load lib/maestro-epic.cjs (a stale or partial copy of the scripts),
// the landing gate cannot run. A `git commit` or `git merge` must then be ASKED about, never allowed; a
// call that is no landing stop stays allowed. Runs a copy of the shipped guard with no lib folder.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { pinnedEnv } from "../helpers/env.js";

const GUARD = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-approval-guard.js");

let tmp: string;
let guard: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-200-guard-")));
  fs.mkdirSync(path.join(tmp, "scripts"));
  guard = path.join(tmp, "scripts", "maestro-approval-guard.js");
  fs.copyFileSync(GUARD, guard); // no scripts/lib beside it: require("./lib/maestro-epic.cjs") fails
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function decide(toolName: string, toolInput: Record<string, unknown>) {
  const res = spawnSync("node", [guard], {
    input: JSON.stringify({ cwd: tmp, session_id: "s200", tool_name: toolName, tool_input: toolInput }),
    encoding: "utf8",
    env: pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals") }),
  });
  expect(res.status).toBe(0);
  if (!res.stdout.trim()) return null;
  return JSON.parse(res.stdout).hookSpecificOutput as { permissionDecision: string; permissionDecisionReason: string };
}

describe("the landing gate when the epic bundle cannot load (200)", () => {
  it.each([
    ["Bash", { command: "git commit -m 'work'" }],
    ["Bash", { command: "git -C /tmp/x merge main" }],
    ["Bash", { command: "cd /tmp/x && git add -A && git commit -am done" }],
    ["Monitor", { command: "git merge --no-ff task-200" }],
    ["REPL", { code: "await sh('git commit -m x')" }],
  ])("%s %j asks instead of allowing", (tool, input) => {
    const out = decide(tool, input);

    expect(out?.permissionDecision).toBe("ask");
    expect(out?.permissionDecisionReason).toContain("landing");
  });

  it.each([
    ["Bash", { command: "git status" }],
    ["Bash", { command: "git log --oneline" }],
    ["Bash", { command: "ls maestro" }],
    ["Bash", { command: "echo commit" }],
  ])("%s %j is still allowed", (tool, input) => {
    expect(decide(tool, input)).toBeNull();
  });
});

describe("a file write that merely mentions git commit (200)", () => {
  it("is not asked about when the bundle cannot load", () => {
    expect(
      decide("Write", { file_path: path.join(tmp, "notes.md"), content: "run git commit then git merge" })
    ).toBeNull();
  });
});
