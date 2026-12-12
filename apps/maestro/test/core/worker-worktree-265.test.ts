// `265` through the REAL installed scripts: `worker-worktree` copies the git-ignored paths the main
// checkout's .worktreeinclude lists (a per-user guardrail hook and its rules file) into the new worktree,
// merges settings.local.json (the commit grant on top), skips tracked and missing paths and never
// overwrites. Real git repos under a unique temp folder; every spawn runs with a pinned HOME.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const INSTALLER = path.join(findUpPluginRoot(here)!, "scripts", "maestro-install.js");
const SESSION = "sess-worker-265";
const MGR = "sess-mgr-265";
const TASK = "001-a.md";
const TASK_BODY = "# a\n\n## Acceptance criteria\n\n- it works\n\n## Blocked by\n\nNone\n";
const HOOK = ".claude/hooks/guardrails.mjs";
const RULES = ".claude/rules/guardrails.md";
const SETTINGS = ".claude/settings.local.json";

let tmp: string;
let home: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-265-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function cli(root: string, args: string[], sessionId = SESSION, script = "maestro-task-status.cjs") {
  const r = runScript([path.join(root, ".claude", "scripts", script), ...args], {
    cwd: root,
    encoding: "utf8",
    env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: sessionId }),
  });
  return { code: r.status ?? -1, out: (r.stdout ?? "") + (r.stderr ?? "") };
}

const wtOf = (root: string) => path.join(path.dirname(root), `${path.basename(root)}-task-001`);
const put = (root: string, rel: string, body: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), body);
};

/** Committed-mode repo with a per-user guardrail setup: hook, rules and settings.local.json all git-excluded. */
function repo(include: string): string {
  const root = path.join(tmp, "repo");
  fs.mkdirSync(root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  const inst = runScript([INSTALLER, root], { encoding: "utf8", env: pinnedEnv(home) });
  if (inst.status !== 0) throw new Error(`install failed: ${inst.stdout}\n${inst.stderr}`);
  put(root, "app.txt", "main\n");
  put(root, "tracked.txt", "tracked\n");
  put(root, ".claude/maestro-tasks/" + TASK, TASK_BODY);
  fs.appendFileSync(path.join(root, ".git", "info", "exclude"), `\n${HOOK}\n${RULES}\n${SETTINGS}\n`);
  put(root, HOOK, "export default 'guard';\n");
  put(root, RULES, "# rules\n");
  put(root, SETTINGS, JSON.stringify({ hooks: { PreToolUse: [{ command: "node guardrails.mjs" }] }, own: 1 }));
  put(root, ".worktreeinclude", include);
  git(root, "add", "-A");
  git(root, "reset", "-q", "--", HOOK, RULES, SETTINGS);
  git(root, "commit", "-q", "-m", "init");
  git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  cli(root, ["create", "e1"], MGR, "maestro-epic.cjs");
  cli(root, ["link", "e1", TASK], MGR, "maestro-epic.cjs");
  return root;
}

describe(".worktreeinclude is copied into a worker worktree (265)", () => {
  it("copies the ignored hook and rules, merges settings.local.json with the grant, and names each path", () => {
    const root = repo(`${HOOK}\n${RULES}\n${SETTINGS}\n`);
    const res = cli(root, ["worker-worktree", TASK]);
    expect(res.code, res.out).toBe(0);
    const wt = wtOf(root);

    expect(fs.readFileSync(path.join(wt, HOOK), "utf8")).toBe(fs.readFileSync(path.join(root, HOOK), "utf8"));
    expect(fs.readFileSync(path.join(wt, RULES), "utf8")).toBe("# rules\n");
    const settings = JSON.parse(fs.readFileSync(path.join(wt, SETTINGS), "utf8"));
    expect(settings.own).toBe(1);
    expect(settings.hooks.PreToolUse).toHaveLength(1);
    expect(settings.sandbox.filesystem.allowWrite.length).toBeGreaterThan(0);

    for (const p of [HOOK, RULES, SETTINGS]) expect(res.out).toContain(p);
    expect(res.out).toContain("copied 3 git-ignored path(s) listed in .worktreeinclude");
    // The copies stay ignored: no untracked file in the worktree.
    expect(git(wt, "status", "--porcelain", "-uall")).toBe("");
  });

  it("merges into an existing worktree settings.local.json without replacing its keys", () => {
    const root = repo(`${SETTINGS}\n`);
    expect(cli(root, ["worker-worktree", TASK]).code).toBe(0);
    const wtSettings = path.join(wtOf(root), SETTINGS);
    const edited = JSON.parse(fs.readFileSync(wtSettings, "utf8"));
    edited.own = 2;
    delete edited.hooks;
    fs.writeFileSync(wtSettings, JSON.stringify(edited));
    expect(cli(root, ["worker-worktree", TASK]).code).toBe(0);
    const merged = JSON.parse(fs.readFileSync(wtSettings, "utf8"));
    expect(merged.own).toBe(2);
    expect(merged.hooks.PreToolUse).toHaveLength(1);
  });

  it("skips tracked, missing and not-ignored paths, says so, and never overwrites a worktree file", () => {
    const root = repo(`tracked.txt\nmissing.txt\n${HOOK}\nnot-ignored.txt\n`);
    put(root, "not-ignored.txt", "x\n");
    expect(cli(root, ["worker-worktree", TASK]).code).toBe(0);
    const wt = wtOf(root);
    // Change the worktree's copy, then run again: it is left alone.
    fs.writeFileSync(path.join(wt, HOOK), "changed in the worktree\n");
    const again = cli(root, ["worker-worktree", TASK]);
    expect(again.code, again.out).toBe(0);
    expect(fs.readFileSync(path.join(wt, HOOK), "utf8")).toBe("changed in the worktree\n");
    expect(again.out).toContain(`${HOOK} (already in the worktree, not overwritten)`);
    expect(again.out).toContain("tracked.txt (tracked: git already puts it in the worktree)");
    expect(again.out).toContain("missing.txt (missing in the main checkout)");
    expect(again.out).toContain("not-ignored.txt (listed, but git does not ignore it)");
    expect(fs.existsSync(path.join(wt, "not-ignored.txt"))).toBe(false);
    expect(fs.readFileSync(path.join(wt, "tracked.txt"), "utf8")).toBe("tracked\n");
  });

  it("does nothing, and prints nothing about it, when the project has no .worktreeinclude", () => {
    const root = repo("");
    fs.rmSync(path.join(root, ".worktreeinclude"));
    const res = cli(root, ["worker-worktree", TASK]);
    expect(res.code, res.out).toBe(0);
    expect(res.out).not.toContain(".worktreeinclude");
    expect(fs.existsSync(path.join(wtOf(root), HOOK))).toBe(false);
  });
});
