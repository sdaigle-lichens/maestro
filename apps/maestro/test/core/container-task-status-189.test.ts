// `189`: maestro-task-status.cjs in a containerized worker, run for real against a real git repository.
// The container's view of the main checkout can be stale, so in a container `merge` and `switch-back`
// refuse before any git command, the worktree starts from MAESTRO_WORKER_BASE, and `done` names the
// host merge instead of the host-only `mark-merged` hint. The same commands on the host are checked
// alongside so each container assertion has a host contrast. Nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESSION_A = "sess-aaa-189";
const SESSION_B = "sess-bbb-189";
const CONTAINER = { MAESTRO_WORKER_RUNTIME: "docker" };

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-189-ts-")));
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

/**
 * The task-status CLI. `extra` decides the container: `CONTAINER` for a worker, `{}` for the host. Any
 * MAESTRO_WORKER_BASE not in `extra` is removed, so nothing from the developer's shell leaks in.
 */
function cli(root: string, args: string[], sessionId: string, extra: Record<string, string> = {}) {
  const env = pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: sessionId, ...extra });
  if (!("MAESTRO_WORKER_BASE" in extra)) delete env.MAESTRO_WORKER_BASE;
  const res = runScript([path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), ...args], {
    encoding: "utf8",
    env,
  });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

const sessionDir = (root: string, id: string) => path.join(root, ".claude", "maestro_sessions", id);

/** A repo on `main` with two tasks, origin/HEAD set, claimed by session A (001) and B (002). */
async function repo(): Promise<{ root: string; c0: string }> {
  const root = await fromTemplate("repo", path.join(tmp, "repo"), async (root) => {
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
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    for (const [f, t] of [
      ["001-a.md", "A"],
      ["002-b.md", "B"],
    ]) {
      fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", f), `# ${t}\n\n## Blocked by\n\nNone\n`);
    }
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
  // Copied files have new inodes, so the first `git status` rewrites the index: do it before a test hashes it.
  git(root, "status", "--porcelain");
  for (const id of [SESSION_A, SESSION_B]) {
    fs.mkdirSync(sessionDir(root, id), { recursive: true });
    fs.writeFileSync(path.join(sessionDir(root, id), "log.jsonl"), '{"kind":"tool_call"}\n');
  }
  expect(cli(root, ["claim", "001-a.md"], SESSION_A).out).toContain("claimed");
  expect(cli(root, ["claim", "002-b.md"], SESSION_B).out).toContain("claimed");
  return { root, c0: git(root, "rev-parse", "HEAD") };
}

/** The main checkout's `.git/index` bytes and HEAD, the two files a stale container could rewrite. */
function gitState(root: string) {
  const index = fs.readFileSync(path.join(root, ".git", "index"));
  return {
    index: crypto.createHash("sha256").update(index).digest("hex"),
    head: fs.readFileSync(path.join(root, ".git", "HEAD"), "utf8"),
    main: git(root, "rev-parse", "refs/heads/main"),
    status: git(root, "status", "--porcelain"),
  };
}

// ── merge and switch-back refuse in a container, before any git command ─────

describe("merge and switch-back in a containerized worker (189)", () => {
  it("merge refuses, changes nothing in the main checkout, and prints the exact host command", async () => {
    const { root } = await repo();
    const before = gitState(root);

    const r = cli(root, ["merge", "002-b.md"], SESSION_B, CONTAINER);

    expect(r.code).toBe(1);
    expect(r.out).toContain("merge REFUSED — this is a containerized worker");
    expect(r.out).toContain("Nothing was run or changed.");
    // 289: the host command is the `excluded` form, which runs on the host and prints the exact `!` line itself.
    expect(r.out).toContain(`node .claude/scripts/maestro-task-status.cjs excluded merge '002-b.md'`);
    expect(r.out).toContain(`(run in the host's main checkout '${root}'`);
    expect(gitState(root)).toEqual(before);
  });

  it("merge with no argument still refuses before anything else, with the bare host command", async () => {
    const { root } = await repo();
    const before = gitState(root);

    const r = cli(root, ["merge"], SESSION_B, CONTAINER);

    expect(r.code).toBe(1);
    expect(r.out).toContain("merge REFUSED");
    expect(r.out).toContain("node .claude/scripts/maestro-task-status.cjs excluded merge`");
    expect(gitState(root)).toEqual(before);
  });

  it("merge of a freeform-<id> argument refuses too, and names that argument in the host command", async () => {
    const { root } = await repo();
    const r = cli(root, ["merge", "freeform-abc123"], SESSION_B, CONTAINER);
    expect(r.code).toBe(1);
    expect(r.out).toContain("merge REFUSED");
    expect(r.out).toContain("merge 'freeform-abc123'");
  });

  it("shell-quotes an argument with spaces and an apostrophe in the printed host command", async () => {
    const { root } = await repo();
    const r = cli(root, ["merge", "it's a task.md"], SESSION_B, CONTAINER);
    expect(r.code).toBe(1);
    expect(r.out).toContain(`merge 'it'\\''s a task.md'`);
  });

  it("keeps --accept-ignored in the printed host command, when the worker was given it", async () => {
    const { root } = await repo();
    const r = cli(root, ["merge", "002-b.md", "--accept-ignored"], SESSION_B, CONTAINER);
    expect(r.code).toBe(1);
    expect(r.out).toContain("merge '002-b.md' --accept-ignored");
  });

  it("when the installed copy is absent, the plugin's copy refuses the same way and names the same host command", async () => {
    const { root } = await repo();
    fs.rmSync(path.join(root, ".claude", "scripts", "maestro-task-status.cjs"));
    const pluginScript = path.join(PLUGIN_ROOT, "scripts", "maestro-task-status.cjs");

    const env = pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, ...CONTAINER });
    const res = runScript([pluginScript, "merge", "002-b.md"], { encoding: "utf8", env });

    expect(res.status).toBe(1);
    expect(res.stdout).toContain("merge REFUSED");
    expect(res.stdout).toContain(`node .claude/scripts/maestro-task-status.cjs excluded merge '002-b.md'`);
  });

  it("switch-back refuses in a container and prints the host command for switch-back", async () => {
    const { root } = await repo();
    const before = gitState(root);

    const r = cli(root, ["switch-back"], SESSION_B, CONTAINER);

    expect(r.code).toBe(1);
    expect(r.out).toContain("switch-back REFUSED");
    expect(r.out).toContain("node .claude/scripts/maestro-task-status.cjs excluded switch-back");
    expect(gitState(root)).toEqual(before);
  });

  it("host contrast: the same merge with no argument on the host is not a container refusal", async () => {
    const { root } = await repo();
    const r = cli(root, ["merge"], SESSION_B, {});
    expect(r.out).not.toContain("REFUSED");
    expect(r.out).not.toContain("containerized worker");
    expect(r.code).toBe(1);
  });
});

// ── worktree start point and the container's MAESTRO_WORKER_BASE ───────────

/** A host commit C1 on branch `advance` that the container's local main (still at C0) does not have. */
function hostAdvanced(root: string): string {
  git(root, "switch", "-q", "-c", "advance");
  fs.writeFileSync(path.join(root, "host-new.txt"), "landed on the host after launch\n");
  git(root, "add", "host-new.txt");
  git(root, "commit", "-q", "-m", "host work");
  const c1 = git(root, "rev-parse", "HEAD");
  git(root, "switch", "-q", "main");
  return c1;
}

describe("a containerized worktree starts from MAESTRO_WORKER_BASE (189)", () => {
  it("starts the task branch at the launcher's commit, not the stale local main, and keeps the host's new file", async () => {
    const { root } = await repo();
    const c1 = hostAdvanced(root);
    const local = git(root, "rev-parse", "refs/heads/main");
    expect(local).not.toBe(c1);

    const r = cli(root, ["worktree", "002-b.md"], SESSION_B, { ...CONTAINER, MAESTRO_WORKER_BASE: c1 });

    expect(r.out).toContain(`started from ${c1.slice(0, 12)}, main on the host when this worker was launched`);
    const wt = path.join(path.dirname(root), `${path.basename(root)}-task-002`);
    expect(git(wt, "rev-parse", "HEAD")).toBe(c1);
    expect(fs.existsSync(path.join(wt, "host-new.txt"))).toBe(true);
    expect(git(root, "rev-parse", "refs/heads/main")).toBe(local);
  });

  it("refuses and creates nothing when the launcher's commit cannot be read in the container", async () => {
    const { root } = await repo();
    const unknown = "0123456789abcdef0123456789abcdef01234567";

    const r = cli(root, ["worktree", "002-b.md"], SESSION_B, { ...CONTAINER, MAESTRO_WORKER_BASE: unknown });

    expect(r.out).toContain(`REFUSED — the launcher's base commit ${unknown}`);
    expect(r.out).toContain("cannot be read in this container. Nothing was created.");
    const wt = path.join(path.dirname(root), `${path.basename(root)}-task-002`);
    expect(fs.existsSync(wt)).toBe(false);
    expect(git(root, "branch", "--list", "task-002")).toBe("");
  });

  it("warns, and starts from main, when the container got no base commit at all", async () => {
    const { root, c0 } = await repo();

    const r = cli(root, ["worktree", "002-b.md"], SESSION_B, CONTAINER);

    expect(r.out).toContain("the launcher passed no base commit");
    expect(r.out).toContain("may be stale");
    const wt = path.join(path.dirname(root), `${path.basename(root)}-task-002`);
    expect(git(wt, "rev-parse", "HEAD")).toBe(c0);
  });

  it("a host run ignores MAESTRO_WORKER_BASE and starts from the host's own main", async () => {
    const { root, c0 } = await repo();
    const c1 = hostAdvanced(root);

    const r = cli(root, ["worktree", "002-b.md"], SESSION_B, { MAESTRO_WORKER_BASE: c1 });

    expect(r.out).not.toContain("launcher's base commit");
    expect(r.out).not.toContain(c1.slice(0, 12));
    const wt = path.join(path.dirname(root), `${path.basename(root)}-task-002`);
    expect(git(wt, "rev-parse", "HEAD")).toBe(c0);
    expect(fs.existsSync(path.join(wt, "host-new.txt"))).toBe(false);
  });
});

// ── done in a container names the host merge, and never the host-only hints ─

describe("done in a containerized worker (189)", () => {
  it("prints the host merge command for a worktree task, and not the host's mark-merged hint", async () => {
    const { root, c0 } = await repo();
    expect(cli(root, ["worktree", "002-b.md"], SESSION_B, { ...CONTAINER, MAESTRO_WORKER_BASE: c0 }).code).toBe(0);
    const wt = path.join(path.dirname(root), `${path.basename(root)}-task-002`);
    fs.writeFileSync(path.join(wt, "feature.txt"), "work\n");
    git(wt, "add", "feature.txt");
    git(wt, "commit", "-q", "-m", "task 002 work");

    const r = cli(root, ["done", "002-b.md"], SESSION_B, CONTAINER);

    expect(r.code).toBe(0);
    expect(r.out).toContain(`"002-b.md" is done but NOT merged`);
    // 289: the host runs the `excluded` form, which prints the exact `!` line for the merge itself.
    expect(r.out).toContain(
      `the epic manager merges it with its docker-merge exclusion (merge-plan prints the step): \`node .claude/scripts/maestro-task-status.cjs excluded docker-merge '002-b.md'\` (run in the host's main checkout '${root}'`
    );
    expect(r.out).not.toContain("mark-merged");
  });

  it("host contrast: the same done on the host names mark-merged, not the container's host command", async () => {
    const { root } = await repo();
    const wt = path.join(path.dirname(root), `${path.basename(root)}-task-002`);
    expect(cli(root, ["worktree", "002-b.md"], SESSION_B, {}).code).toBe(0);
    fs.writeFileSync(path.join(wt, "feature.txt"), "work\n");
    git(wt, "add", "feature.txt");
    git(wt, "commit", "-q", "-m", "task 002 work");

    const r = cli(root, ["done", "002-b.md"], SESSION_B, {});

    expect(r.out).toContain("run `mark-merged 002-b.md`");
    expect(r.out).not.toContain("merges it on the host");
  });

  it("does not print the switch-back hint from a container, though the host would for a branch off default", async () => {
    const { root } = await repo();
    git(root, "switch", "-q", "-c", "feature-x");

    const inContainer = cli(root, ["done", "001-a.md"], SESSION_A, CONTAINER);
    expect(inContainer.out).not.toContain("is on feature-x, not the default branch");
    expect(inContainer.out).not.toContain("switch-back");

    const onHost = cli(root, ["done", "001-a.md"], SESSION_A, {});
    expect(onHost.out).toContain("is on feature-x, not the default branch main");
    expect(onHost.out).toContain("switch-back");
  });
});
