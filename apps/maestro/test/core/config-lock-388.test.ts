// 388: the .git/config.lock placeholder (282) stops only a command that is about to write .git/config, after a bounded
// wait, and names a running sandboxed command first and the rm last. Real git repos and worktrees under os.tmpdir(),
// the REAL installed maestro-task-status.cjs, HOME pinned. Nothing is mocked: the "running sandboxed command" is a real
// process whose command line names the placeholder (a tail under the name bwrap), and the early removal is a real
// shell process that deletes the placeholder during the wait.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESSION_A = "sess-aaa-388-lock";
const SESSION_B = "sess-bbb-388-lock";
const q = (s: string) => `'${s}'`;

let tmp: string;
const children: ChildProcess[] = [];
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-388-lock-")));
});
afterEach(() => {
  for (const c of children.splice(0)) c.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

const lockOf = (root: string) => path.join(root, ".git", "config.lock");
const wtOf = (root: string) => path.join(path.dirname(root), `${path.basename(root)}-task-002`);
const sessionDir = (root: string, id: string) => path.join(root, ".claude", "maestro_sessions", id);

/** The environment a spawned command sees: HOME pinned to the temp folder, a short or chosen lock wait. */
function envOf(root: string, wait: string, session: string | null): NodeJS.ProcessEnv {
  const env = pinnedEnv(tmp, {
    CLAUDE_PROJECT_DIR: root,
    MAESTRO_CONFIG_LOCK_WAIT_MS: wait,
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@t",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@t",
  });
  delete env.MAESTRO_WORKER_RUNTIME;
  if (session === null) delete env.CLAUDE_CODE_SESSION_ID;
  else env.CLAUDE_CODE_SESSION_ID = session;
  return env;
}

function cli(root: string, args: string[], session: string | null, wait = "700") {
  const res = runScript([path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), ...args], {
    cwd: root,
    encoding: "utf8",
    env: envOf(root, wait, session),
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

/** A live session: its folder and log, as the hooks write them (a session with no log is not live). */
function live(root: string, id: string) {
  fs.mkdirSync(sessionDir(root, id), { recursive: true });
  fs.writeFileSync(path.join(sessionDir(root, id), "log.jsonl"), '{"kind":"tool_call"}\n');
}

function placeholder(root: string) {
  fs.writeFileSync(lockOf(root), "");
  fs.chmodSync(lockOf(root), 0o444);
}

async function installed(): Promise<string> {
  return fromTemplate("installed-388-lock", path.join(tmp, "repo"), async (root) => {
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "reports.sqlite"),
      path.join(path.dirname(root), "tags.sqlite"),
      path.join(path.dirname(root), "handoffs.sqlite")
    );
    fs.writeFileSync(path.join(root, "app.txt"), "main\n");
    for (const n of ["001-a.md", "002-b.md"]) {
      fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
      fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", n), "# T\n\n## Blocked by\n\nNone\n");
    }
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
}

/** Session A holds 001, session B claims 002 and gets its worktree; B's work is committed and marked done. */
async function doneTask2(): Promise<string> {
  const root = await installed();
  for (const s of [SESSION_A, SESSION_B]) live(root, s);
  expect(cli(root, ["claim", "001-a.md"], SESSION_A, "700").stdout).toContain("claimed");
  expect(cli(root, ["claim", "002-b.md"], SESSION_B, "700").stdout).toContain("claimed");
  expect(cli(root, ["worktree", "002-b.md"], SESSION_B, "700").code).toBe(0);
  fs.writeFileSync(path.join(wtOf(root), "work.txt"), "w\n");
  git(wtOf(root), "add", "-A");
  git(wtOf(root), "commit", "-q", "-m", "work");
  expect(cli(root, ["done", "002-b.md"], SESSION_B, "700").code).toBe(0);
  return root;
}

/** The stop must name the running sandboxed command first and the rm last, and delete nothing. */
function expectStopOrder(stderr: string, root: string) {
  const first = stderr.indexOf("First: a sandboxed command still running");
  const running = stderr.indexOf("Running now:");
  const rm = stderr.indexOf(`  ! rm -f ${q(lockOf(root))}`);
  expect(first).toBeGreaterThan(-1);
  expect(rm).toBeGreaterThan(first);
  if (running !== -1) expect(running).toBeGreaterThan(first);
  expect(stderr.trimEnd().endsWith(`! rm -f ${q(lockOf(root))}`)).toBe(true);
}

describe("mark-merged stops before it deletes a branch with a config section (388)", () => {
  it("after the bounded wait, names the placeholder first and the rm last, and changes nothing", async () => {
    const root = await doneTask2();
    git(root, "config", "branch.task-002.remote", "origin");
    const before = git(root, "rev-parse", "main");
    placeholder(root);
    const started = Date.now();
    const r = cli(root, ["mark-merged", "002-b.md"], SESSION_B, "700");
    const took = Date.now() - started;
    expect(r.code).toBe(1);
    expect(took).toBeGreaterThanOrEqual(650);
    expect(took).toBeLessThan(8000);
    expect(r.stderr).toContain(
      "mark-merged stopped before any git step: deleting branch task-002 and its config section writes .git/config"
    );
    expect(r.stderr).toContain("(waited 700 ms for it to go).");
    expect(r.stderr).toContain("Nothing was changed and this command did not delete the file.");
    expectStopOrder(r.stderr, root);
    expect(fs.existsSync(lockOf(root))).toBe(true);
    expect(git(root, "rev-parse", "main")).toBe(before);
    expect(git(root, "config", "--get", "branch.task-002.remote")).toBe("origin");
  });
});

describe("the stop names a running sandboxed command that holds the placeholder (388)", () => {
  // Linux only: the product lists the holders from /proc/<pid>/cmdline, documented there as "best effort, Linux only"
  // (`sandboxHoldersOf`, maestro-task-status.cjs). macOS has no /proc, so the listing is empty on a macOS host and this
  // test would read an empty command line there.
  it.skipIf(process.platform !== "linux")(
    "lists the holder's pid under Running now, after the First line and before the rm",
    async () => {
      const root = await installed();
      for (const s of [SESSION_A, SESSION_B]) live(root, s);
      expect(cli(root, ["claim", "001-a.md"], SESSION_A).stdout).toContain("claimed");
      expect(cli(root, ["claim", "002-b.md"], SESSION_B).stdout).toContain("claimed");
      git(root, "update-ref", "refs/remotes/origin/task-002", "HEAD");
      placeholder(root);
      // a real process whose command line is "bwrap -f <placeholder>": tail under the name bwrap
      const bin = path.join(tmp, "bin");
      fs.mkdirSync(bin);
      const tail = execFileSync("which", ["tail"], { encoding: "utf8" }).trim();
      fs.symlinkSync(tail, path.join(bin, "bwrap"));
      const holder = spawn(path.join(bin, "bwrap"), ["-f", lockOf(root)], { stdio: "ignore" });
      children.push(holder);
      const cmdline = () => {
        try {
          return fs.readFileSync(`/proc/${holder.pid}/cmdline`, "utf8");
        } catch {
          return "";
        }
      };
      for (let i = 0; i < 50 && !cmdline().includes("bwrap"); i++) execFileSync("sleep", ["0.1"]);
      expect(cmdline()).toContain("bwrap");

      const r = cli(root, ["worktree", "002-b.md"], SESSION_B);
      expect(r.code).toBe(1);
      expect(r.stderr).toContain("Running now:");
      expect(r.stderr).toContain(`${holder.pid}: `);
      expect(r.stderr).toContain(`-f ${lockOf(root)}`);
      expectStopOrder(r.stderr, root);
      expect(fs.existsSync(lockOf(root))).toBe(true);
      expect(fs.existsSync(wtOf(root))).toBe(false);
    }
  );
});

describe("a command that writes .git/config waits and goes on when the placeholder goes (388)", () => {
  it("the placeholder removed during the wait lets worktree record its upstream and finish", async () => {
    const root = await installed();
    for (const s of [SESSION_A, SESSION_B]) live(root, s);
    expect(cli(root, ["claim", "001-a.md"], SESSION_A).stdout).toContain("claimed");
    expect(cli(root, ["claim", "002-b.md"], SESSION_B).stdout).toContain("claimed");
    git(root, "update-ref", "refs/remotes/origin/task-002", "HEAD");
    placeholder(root);
    // a separate shell removes the placeholder after 300 ms, while this command waits for it
    const remover = spawn("sh", ["-c", `sleep 0.3; rm -f ${q(lockOf(root))}`], { stdio: "ignore", detached: true });
    children.push(remover);
    const started = Date.now();
    const r = cli(root, ["worktree", "002-b.md"], SESSION_B, "5000");
    const took = Date.now() - started;
    expect(r.code, r.stderr).toBe(0);
    expect(r.stderr).not.toContain("stopped before any git step");
    expect(took).toBeLessThan(4000);
    expect(fs.existsSync(lockOf(root))).toBe(false);
    expect(fs.statSync(wtOf(root)).isDirectory()).toBe(true);
  });
});

describe("the lock gate follows whether this run would record an upstream (388)", () => {
  it("branch.autoSetupMerge always records an upstream even from a local start point: stopped before the worktree", async () => {
    const root = await installed();
    for (const s of [SESSION_A, SESSION_B]) live(root, s);
    expect(cli(root, ["claim", "001-a.md"], SESSION_A).stdout).toContain("claimed");
    expect(cli(root, ["claim", "002-b.md"], SESSION_B).stdout).toContain("claimed");
    git(root, "config", "branch.autoSetupMerge", "always");
    placeholder(root);
    const r = cli(root, ["worktree", "002-b.md"], SESSION_B);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(
      /worktree stopped before any git step: creating branch task-002 with its upstream \S+ writes .git\/config/
    );
    expectStopOrder(r.stderr, root);
    expect(fs.existsSync(wtOf(root))).toBe(false);
  });

  it("branch.autoSetupMerge false records no upstream even from a remote start point: not stopped", async () => {
    const root = await installed();
    for (const s of [SESSION_A, SESSION_B]) live(root, s);
    expect(cli(root, ["claim", "001-a.md"], SESSION_A).stdout).toContain("claimed");
    expect(cli(root, ["claim", "002-b.md"], SESSION_B).stdout).toContain("claimed");
    git(root, "update-ref", "refs/remotes/origin/task-002", "HEAD");
    git(root, "config", "branch.autoSetupMerge", "false");
    placeholder(root);
    const r = cli(root, ["worktree", "002-b.md"], SESSION_B);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stderr).not.toContain("stopped before any git step");
    expect(fs.statSync(wtOf(root)).isDirectory()).toBe(true);
    expect(fs.existsSync(lockOf(root))).toBe(true);
  });

  it("mark-merged of a branch with no config section is not stopped, even with the placeholder present", async () => {
    const root = await doneTask2();
    placeholder(root);
    const r = cli(root, ["mark-merged", "002-b.md"], SESSION_B);
    expect(r.stderr).not.toContain("stopped before any git step");
    expect(r.stdout + r.stderr).not.toContain(".git/config");
    expect(fs.existsSync(lockOf(root))).toBe(true);
  });

  it("an invalid MAESTRO_CONFIG_LOCK_WAIT_MS falls back to the 10 s default before stopping", async () => {
    const root = await installed();
    for (const s of [SESSION_A, SESSION_B]) live(root, s);
    expect(cli(root, ["claim", "001-a.md"], SESSION_A).stdout).toContain("claimed");
    expect(cli(root, ["claim", "002-b.md"], SESSION_B).stdout).toContain("claimed");
    git(root, "update-ref", "refs/remotes/origin/task-002", "HEAD");
    placeholder(root);
    const started = Date.now();
    const r = cli(root, ["worktree", "002-b.md"], SESSION_B, "abc");
    const took = Date.now() - started;
    expect(r.code).toBe(1);
    expect(took).toBeGreaterThanOrEqual(9500);
    expect(r.stderr).toContain("(waited 10 s for it to go).");
    expectStopOrder(r.stderr, root);
  }, 30000);
});
