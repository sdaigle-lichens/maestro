// `310` round 3 (QA probe): the defect class "present link at a copy path reported ready", further shapes.
// Each case plants a link where prepare placed a copy (or would), re-runs `worker-worktree`, and expects
// NOT ready naming the link with the target untouched. Real git repos under os.tmpdir(); nothing mocked.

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
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESSION = "sess-worker-310-round3";
const TASK = "001-a.md";

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-310-r3-")));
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

function cli(root: string, args: string[], sessionId = SESSION): string {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CLAUDE_PROJECT_DIR: root,
    HOME: tmp,
    CLAUDE_CODE_SESSION_ID: sessionId,
  };
  delete env.MAESTRO_WORKER_RUNTIME;
  const script = args[0] === "create" || args[0] === "link" ? "maestro-epic.cjs" : "maestro-task-status.cjs";
  const res = runScript([path.join(root, ".claude", "scripts", script), ...args], { cwd: root, encoding: "utf8", env });
  return `${res.stdout ?? ""}${res.stderr ?? ""}`;
}

const prepare = (root: string) => cli(root, ["worker-worktree", TASK]);
const wtOf = (root: string) => path.join(path.dirname(root), `${path.basename(root)}-task-001`);
const grantFile = (root: string) => path.join(wtOf(root), ".claude", "settings.local.json");

/** Ignored-mode repo with a nested apps/web/.claude/local/ (ignored) and a root `cache/` folder (ignored). */
function ignoredRepo(extra?: (root: string) => void): string {
  const root = path.join(tmp, "repo-r3");
  fs.mkdirSync(root);
  git(root, "init", "-q", "-b", "main");
  const r = runScript([path.join(PLUGIN_ROOT, "scripts", "maestro-install.js"), root, "--ignore-mode", "ignored"], {
    encoding: "utf8",
    env: pinnedEnv(tmp),
  });
  if (r.status !== 0) throw new Error(`install failed: ${r.stdout}\n${r.stderr}`);
  fs.writeFileSync(path.join(root, "app.txt"), "main\n");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), "# a\n\n## Blocked by\n\nNone\n");
  fs.mkdirSync(path.join(root, "apps", "web", ".claude", "local"), { recursive: true });
  fs.writeFileSync(path.join(root, "apps", "web", ".claude", "local", "note.md"), "note\n");
  fs.mkdirSync(path.join(root, "cache"), { recursive: true });
  fs.writeFileSync(path.join(root, "cache", "a.txt"), "cache\n");
  fs.appendFileSync(path.join(root, ".gitignore"), "apps/web/.claude/local/\ncache/\n");
  fs.writeFileSync(path.join(root, ".worktreeinclude"), "cache/\n");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "init");
  git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  cli(root, ["create", "e1"], "sess-mgr");
  cli(root, ["link", "e1", TASK], "sess-mgr");
  extra?.(root);
  return root;
}

describe("a link at a folder ABOVE a nested .claude copy path (310 round 3 probe)", () => {
  it("worktree apps/web/.claude replaced by a link to an outside folder that has local/ is NOT ready", () => {
    const root = ignoredRepo();
    expect(prepare(root)).toContain("is ready");
    const wtClaude = path.join(wtOf(root), "apps", "web", ".claude");
    const outside = path.join(tmp, "outside-claude");
    fs.mkdirSync(path.join(outside, "local"), { recursive: true });
    fs.writeFileSync(path.join(outside, "local", "note.md"), "keep\n");
    fs.rmSync(wtClaude, { recursive: true, force: true });
    fs.symlinkSync(outside, wtClaude);
    fs.rmSync(grantFile(root), { force: true });

    const res = prepare(root);
    expect(res).toContain("NOT ready");
    expect(res).toContain(wtClaude);
    expect(fs.existsSync(grantFile(root))).toBe(false);
    expect(fs.readFileSync(path.join(outside, "local", "note.md"), "utf8")).toBe("keep\n");
  });
});

describe("a link planted inside a .worktreeinclude folder entry (310 round 3 probe)", () => {
  it("a file inside the copied cache/ folder replaced by a link is NOT ready on the re-run", () => {
    const root = ignoredRepo();
    expect(prepare(root)).toContain("is ready");
    const copy = path.join(wtOf(root), "cache", "a.txt");
    expect(fs.readFileSync(copy, "utf8")).toBe("cache\n");
    const outside = path.join(tmp, "outside-cache.txt");
    fs.writeFileSync(outside, "keep\n");
    fs.rmSync(copy, { force: true });
    fs.symlinkSync(outside, copy);
    fs.rmSync(grantFile(root), { force: true });

    const res = prepare(root);
    expect(res).toContain("NOT ready");
    expect(res).toContain(copy);
    expect(fs.readFileSync(outside, "utf8")).toBe("keep\n");
  });
});

describe("an extra link with no counterpart in main, deep in a nested copy (310 round 3 probe)", () => {
  it("a new link at local/deep/extra inside the worktree copy is NOT ready", () => {
    const root = ignoredRepo();
    expect(prepare(root)).toContain("is ready");
    const wtLocal = path.join(wtOf(root), "apps", "web", ".claude", "local");
    fs.mkdirSync(path.join(wtLocal, "deep"), { recursive: true });
    const outside = path.join(tmp, "outside-extra.md");
    fs.writeFileSync(outside, "keep\n");
    const extra = path.join(wtLocal, "deep", "extra.md");
    fs.symlinkSync(outside, extra);
    fs.rmSync(grantFile(root), { force: true });

    const res = prepare(root);
    expect(res).toContain("NOT ready");
    expect(res).toContain(extra);
    expect(fs.readFileSync(outside, "utf8")).toBe("keep\n");
  });
});

describe("a link at a folder ABOVE a .worktreeinclude or runtime copy path (310 round 3 probe)", () => {
  it("worktree cache/ replaced by a link to an outside folder holding a.txt is NOT ready on the re-run", () => {
    const root = ignoredRepo();
    expect(prepare(root)).toContain("is ready");
    const wtCache = path.join(wtOf(root), "cache");
    const outside = path.join(tmp, "outside-cache-dir");
    fs.mkdirSync(outside, { recursive: true });
    fs.writeFileSync(path.join(outside, "a.txt"), "keep\n");
    fs.rmSync(wtCache, { recursive: true, force: true });
    fs.symlinkSync(outside, wtCache);
    fs.rmSync(grantFile(root), { force: true });

    const res = prepare(root);
    expect(res).toContain("NOT ready");
    expect(res).toContain(wtCache);
    expect(fs.readFileSync(path.join(outside, "a.txt"), "utf8")).toBe("keep\n");
  });

  it("worktree .claude/scripts replaced by a link to an outside folder is NOT ready on the re-run", () => {
    const root = ignoredRepo();
    expect(prepare(root)).toContain("is ready");
    const wtScripts = path.join(wtOf(root), ".claude", "scripts");
    const outside = path.join(tmp, "outside-scripts");
    fs.mkdirSync(outside, { recursive: true });
    fs.writeFileSync(path.join(outside, "maestro-task-status.cjs"), "keep\n");
    fs.rmSync(wtScripts, { recursive: true, force: true });
    fs.symlinkSync(outside, wtScripts);
    fs.rmSync(grantFile(root), { force: true });

    const res = prepare(root);
    expect(res).toContain("NOT ready");
    expect(fs.readFileSync(path.join(outside, "maestro-task-status.cjs"), "utf8")).toBe("keep\n");
  });
});
