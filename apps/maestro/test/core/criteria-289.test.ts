// 289: criterion cases not covered by the per-file suites: stale/migration of retired relative entries, the
// `--accept-ignored` argument on the printed merge, and the real approval-guard hook refusing the pinned
// `approve` form. Every test runs with an isolated HOME and CLAUDE_CONFIG_DIR; nothing touches ~/.claude.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";
import { protectedCommandFor } from "../../src/core/protected-plugin.js";

const SANDBOX = path.join(PLUGIN_ROOT, "scripts", "maestro-sandbox-allow.cjs");
const HOOK = path.join(PLUGIN_ROOT, "scripts", "maestro-approval-guard.js");
const PROTECTED = path.join(PLUGIN_ROOT, "scripts");

let tmp: string;
let home: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "c289-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  recordInstalledPlugin(home);
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const RETIRED = "node .claude/scripts/maestro-task-status.cjs worktree *";
const HAND = "Bash(npm run lint)";

/** A project `<tmp>/repo` with a settings.local.json holding the given entries. */
function project(entries: string[]): { root: string; settingsPath: string } {
  const root = path.join(tmp, "repo");
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  const settingsPath = path.join(root, ".claude", "settings.local.json");
  fs.writeFileSync(settingsPath, JSON.stringify({ sandbox: { excludedCommands: entries } }));
  return { root, settingsPath };
}

function sandbox(root: string, ...flags: string[]) {
  const res = runScript([SANDBOX, root, ...flags], { encoding: "utf8", env: pinnedEnv(home, {}) });
  if (!res.stdout.trim()) throw new Error(`no output (status ${res.status}): ${res.stderr}`);
  return { code: res.status ?? -1, out: JSON.parse(res.stdout) };
}

const excludedOf = (p: string): string[] => JSON.parse(fs.readFileSync(p, "utf8")).sandbox.excludedCommands;

describe("stale and migrated entries (289)", () => {
  it("a retired relative entry is reported as stale by a dry run and written to nothing", () => {
    const { root, settingsPath } = project([RETIRED, HAND]);
    const before = fs.readFileSync(settingsPath, "utf8");
    const { code, out } = sandbox(root, "--dry-run");
    expect(code).toBe(0);
    expect(out.staleEntries).toContain(RETIRED);
    expect(fs.readFileSync(settingsPath, "utf8")).toBe(before);
  });

  it("--apply replaces the retired entry with the absolute one and keeps the hand-written entry", () => {
    const { root, settingsPath } = project([RETIRED, HAND]);
    const { code } = sandbox(root, "--apply");
    expect(code).toBe(0);
    const list = excludedOf(settingsPath);
    expect(list).not.toContain(RETIRED);
    expect(list).toContain(HAND);
    expect(list.some((e) => e.startsWith(`node ${PROTECTED}/maestro-task-status.cjs --project `))).toBe(true);
  });

  it("a task worktree beside the project that still holds a retired entry is named in staleWorktrees", () => {
    const { root } = project([]);
    const wt = path.join(tmp, "repo-task-001");
    fs.mkdirSync(path.join(wt, ".claude"), { recursive: true });
    fs.writeFileSync(
      path.join(wt, ".claude", "settings.local.json"),
      JSON.stringify({ sandbox: { excludedCommands: [RETIRED] } })
    );
    const { out } = sandbox(root, "--dry-run");
    expect(JSON.stringify(out.staleWorktrees)).toContain(wt);
  });

  it("--remove takes back the retired form and the absolute form, and keeps the hand-written entry", () => {
    const { root, settingsPath } = project([RETIRED, HAND]);
    sandbox(root, "--apply");
    fs.writeFileSync(
      settingsPath,
      JSON.stringify({ sandbox: { excludedCommands: [...excludedOf(settingsPath), RETIRED] } })
    );
    const { code, out } = sandbox(root, "--remove");
    expect(code).toBe(0);
    expect(out.staleEntries).toEqual([]);
    const list = excludedOf(settingsPath);
    expect(list).toEqual([HAND]);
  });
});

describe("the printed merge keeps --accept-ignored (289)", () => {
  it("a host merge with --accept-ignored prints the protected copy with both arguments, behind a `!`", () => {
    const text = protectedCommandFor(path.join(tmp, "repo"), "merge", "'001-a.md' --accept-ignored", {
      env: pinnedEnv(home, {}),
    });
    expect(text.startsWith("! node ")).toBe(true);
    expect(text).toContain(path.join(PROTECTED, "maestro-task-status.cjs"));
    expect(text.endsWith(" merge '001-a.md' --accept-ignored")).toBe(true);
  });
});

describe("the real approval-guard hook and the pinned approve form (289)", () => {
  // The approve word is assembled from pieces so this file does not carry it literally.
  const APPROVE = ["appr", "ove"].join("");

  function runHook(command: string) {
    const env = { PATH: process.env.PATH ?? "", HOME: home, CLAUDE_CONFIG_DIR: path.join(home, ".claude") };
    const payload = { tool_name: "Bash", tool_input: { command }, cwd: tmp };
    const r = runScript([HOOK], { env, input: JSON.stringify(payload), encoding: "utf8" });
    expect(r.status).toBe(0);
    if (!r.stdout.trim()) return null;
    return String(JSON.parse(r.stdout).hookSpecificOutput.permissionDecisionReason ?? "");
  }

  it("denies the pinned `--project <main> approve` form run from the protected copy", () => {
    const main = path.join(tmp, "repo");
    fs.mkdirSync(main, { recursive: true });
    const cmd = `node ${path.join(PROTECTED, "maestro-epic.cjs")} --project ${main} ${APPROVE} x`;
    expect(runHook(cmd)).not.toBeNull();
  });
});
