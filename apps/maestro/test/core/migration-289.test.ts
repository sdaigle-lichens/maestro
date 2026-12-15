// 289: migration of retired relative entries. The sandbox-allow script applied to a task worktree (the worker
// prep path) and to main both replace a retired `node .claude/scripts/...` entry with the absolute one, keep the
// hand-written entries, and `--remove` (the uninstall flow's form) takes back both forms.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";

const SANDBOX = path.join(PLUGIN_ROOT, "scripts", "maestro-sandbox-allow.cjs");
const RETIRED = "node .claude/scripts/maestro-task-status.cjs worker-worktree *";
const HAND = "Bash(npm run lint)";

let tmp: string;
let home: string;

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "mig289-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  recordInstalledPlugin(home);
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function settingsAt(root: string, entries: string[]) {
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  const file = path.join(root, ".claude", "settings.local.json");
  fs.writeFileSync(file, JSON.stringify({ sandbox: { excludedCommands: entries } }));
  return file;
}

function sandbox(root: string, ...flags: string[]) {
  const res = runScript([SANDBOX, root, ...flags], { encoding: "utf8", env: pinnedEnv(home, {}) });
  if (!res.stdout.trim()) throw new Error(`no output (status ${res.status}): ${res.stderr}`);
  return JSON.parse(res.stdout);
}

const excludedOf = (file: string): string[] => JSON.parse(fs.readFileSync(file, "utf8")).sandbox.excludedCommands;

describe("retired entries are migrated (289)", () => {
  it("applying to a task worktree drops its retired entry, writes the absolute one, and keeps the hand-written entry", () => {
    const wt = path.join(tmp, "repo-task-002");
    const file = settingsAt(wt, [RETIRED, HAND]);
    const out = sandbox(wt, "--apply");
    expect(out.staleEntries).toContain(RETIRED);
    const list = excludedOf(file);
    expect(list).not.toContain(RETIRED);
    expect(list).toContain(HAND);
    expect(list.some((e) => e.includes("maestro-task-status.cjs --project ") && e.endsWith(" worker-worktree *"))).toBe(
      true
    );
  });

  it("applying to main replaces main's retired entry with the absolute one", () => {
    const main = path.join(tmp, "repo");
    const file = settingsAt(main, [RETIRED]);
    sandbox(main, "--apply");
    const list = excludedOf(file);
    expect(list).not.toContain(RETIRED);
    expect(list.every((e) => !e.startsWith("node .claude/"))).toBe(true);
  });

  it("--remove on a project holding both forms takes back both and keeps the hand-written entry", () => {
    const p = path.join(tmp, "both");
    const file = settingsAt(p, [RETIRED, HAND]);
    sandbox(p, "--apply");
    fs.writeFileSync(file, JSON.stringify({ sandbox: { excludedCommands: [...excludedOf(file), RETIRED] } }));
    const out = sandbox(p, "--remove");
    expect(out.staleEntries).toEqual([]);
    expect(excludedOf(file)).toEqual([HAND]);
  });
});
