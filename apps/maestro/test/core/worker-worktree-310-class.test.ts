// `310` round 2 (QA probe): the defect class "present link at a copy path reported ready". Every copy path
// prepare writes (maestro.json, the ignored task file and runtime files, .worktreeinclude copies, and the
// nested .claude copies of provisionExcludedDirs) must refuse a link prepare did not place itself, on the
// first run and on a re-run, and must accept a link prepare did place (a re-run is ready). Real git repos
// under os.tmpdir(); the real installed maestro-task-status.cjs runs; nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { fromTemplate } from "../helpers/template.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESSION = "sess-worker-310-class";
const TASK = "001-a.md";

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-310-class-")));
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

async function repo(): Promise<string> {
  return fromTemplate("repo-310-class", path.join(tmp, "repo"), async (root) => {
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "r.sqlite"),
      path.join(path.dirname(root), "p.sqlite"),
      path.join(path.dirname(root), "h.sqlite")
    );
    fs.writeFileSync(path.join(root, "app.txt"), "main\n");
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), "# a\n\n## Blocked by\n\nNone\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    cli(root, ["create", "e1"], "sess-mgr");
    cli(root, ["link", "e1", TASK], "sess-mgr");
  });
}

/** Ignored-mode repo: `.claude/` is git-ignored, and `apps/web/.claude/local/` (a nested .claude) is too. */
function ignoredRepo(): string {
  const root = path.join(tmp, "repo-ign");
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
  fs.appendFileSync(path.join(root, ".gitignore"), "apps/web/.claude/local/\n");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "init");
  git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  cli(root, ["create", "e1"], "sess-mgr");
  cli(root, ["link", "e1", TASK], "sess-mgr");
  return root;
}

describe("a link at a nested .claude copy path (provisionExcludedDirs) (310 class probe)", () => {
  it("first run copies the nested folder; a planted link there is NOT ready on the re-run, target unchanged", () => {
    const root = ignoredRepo();
    expect(prepare(root)).toContain("is ready");
    const copy = path.join(wtOf(root), "apps", "web", ".claude", "local", "note.md");
    expect(fs.readFileSync(copy, "utf8")).toBe("note\n");
    const outside = path.join(tmp, "outside-note.md");
    fs.writeFileSync(outside, "keep\n");
    fs.rmSync(copy, { force: true });
    fs.symlinkSync(outside, copy);
    fs.rmSync(grantFile(root), { force: true });

    const res = prepare(root);
    expect(res).toContain("NOT ready");
    expect(res).toContain(copy);
    expect(fs.existsSync(grantFile(root))).toBe(false);
    expect(fs.readFileSync(outside, "utf8")).toBe("keep\n");
  });
});

describe("a link at the maestro.json copy path when main has no maestro.json (310 class probe)", () => {
  it("a planted link at the worktree's .claude/maestro.json is NOT ready, target unchanged", async () => {
    const root = await repo();
    expect(prepare(root)).toContain("is ready");
    const wtCfg = path.join(wtOf(root), ".claude", "maestro.json");
    const target = path.join(tmp, "outside-cfg.json");
    fs.writeFileSync(target, '{"keep":true}\n');
    fs.rmSync(wtCfg, { force: true });
    fs.symlinkSync(target, wtCfg);
    fs.rmSync(path.join(root, ".claude", "maestro.json"), { force: true });
    fs.rmSync(grantFile(root), { force: true });

    const res = prepare(root);
    expect(fs.readFileSync(target, "utf8")).toBe('{"keep":true}\n');
    expect(res).toContain("NOT ready");
    expect(res).toContain(wtCfg);
  });
});

describe("a link at an ignored copy path, other shapes (310 class probe)", () => {
  it("a dangling planted link at a runtime copy path is NOT ready", () => {
    const root = ignoredRepo();
    expect(prepare(root)).toContain("is ready");
    const copy = path.join(wtOf(root), ".claude", "scripts", "maestro-task-status.cjs");
    fs.rmSync(copy, { force: true });
    fs.symlinkSync(path.join(tmp, "nowhere", "x.cjs"), copy);
    fs.rmSync(grantFile(root), { force: true });

    const res = prepare(root);
    expect(res).toContain("NOT ready");
    expect(res).toContain(copy);
  });

  it("a link main keeps INSIDE the repository is accepted on a re-run (ready)", () => {
    const root = ignoredRepo();
    fs.symlinkSync("../maestro-tasks", path.join(root, ".claude", "scripts", "inrepo-link"));
    expect(prepare(root)).toContain("is ready");
    const again = prepare(root);
    expect(again).toContain("is ready");
    expect(again).not.toContain("NOT ready");
    expect(fs.readlinkSync(path.join(wtOf(root), ".claude", "scripts", "inrepo-link"))).toBe("../maestro-tasks");
  });

  it("a worker link with a different in-repo text at an outside-link copy path is NOT ready", () => {
    const root = ignoredRepo();
    const outside = path.join(tmp, "outside-tool.cjs");
    fs.writeFileSync(outside, "keep\n");
    fs.symlinkSync(outside, path.join(root, ".claude", "scripts", "ext-tool.cjs"));
    expect(prepare(root)).toContain("is ready");
    const copy = path.join(wtOf(root), ".claude", "scripts", "ext-tool.cjs");
    const planted = path.join(tmp, "planted.cjs");
    fs.writeFileSync(planted, "p\n");
    fs.rmSync(copy);
    fs.symlinkSync(planted, copy);
    fs.rmSync(grantFile(root), { force: true });

    const res = prepare(root);
    expect(res).toContain("NOT ready");
    expect(fs.readFileSync(planted, "utf8")).toBe("p\n");
  });
});
