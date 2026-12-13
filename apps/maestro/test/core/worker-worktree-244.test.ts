// `244` through the REAL installed scripts: a project installed in ignored mode (`maestro-install.js
// --ignore-mode ignored`, git excludes `.claude/`) can start a host worker. `worker-worktree` copies the
// git-ignored task file, and the ignored `.claude` runtime a worker's session loads, into the new worktree;
// it never copies the queue, epics, channels or session state. Real git repos under a unique temp folder;
// every spawn runs with a pinned HOME (`pinnedEnv`), never the developer's own.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";
import {
  assertFreshTaskBodies,
  isFreshShared,
  stampTaskBodies,
  staleSharedMessage,
} from "../../src/core/shared-stamp.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplateSync } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_SCRIPTS = path.join(findUpPluginRoot(here)!, "scripts");
const INSTALLER = path.join(PLUGIN_SCRIPTS, "maestro-install.js");
const SESSION = "sess-worker-244";
const MGR = "sess-mgr-244";
const TASK = "001-a.md";
const TASK_BODY = "# a\n\n## Acceptance criteria\n\n- it works\n\n## Blocked by\n\nNone\n";

let tmp: string;
let home: string;

beforeEach(() => {
  // A unique folder per test (mkdtemp), never a hardcoded uid path.
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-244-")));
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

function gitStatus(cwd: string): string {
  return execFileSync("git", ["status", "--porcelain", "-uall"], { cwd, encoding: "utf8" }).trim();
}

function install(root: string, ...flags: string[]) {
  const r = runScript([INSTALLER, root, ...flags], { encoding: "utf8", env: pinnedEnv(home) });
  if (r.status !== 0) throw new Error(`install failed: ${r.stdout}\n${r.stderr}`);
  return JSON.parse(r.stdout.trim().split("\n").pop()!);
}

/** Runs an installed script with `projectDir` as the session's folder (main, or the task worktree). */
function cli(
  root: string,
  projectDir: string,
  args: string[],
  sessionId = SESSION,
  script = "maestro-task-status.cjs"
) {
  const r = runScript([path.join(root, ".claude", "scripts", script), ...args], {
    cwd: projectDir,
    encoding: "utf8",
    env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: projectDir, CLAUDE_CODE_SESSION_ID: sessionId }),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

const wtOf = (root: string) => path.join(path.dirname(root), `${path.basename(root)}-task-001`);
const worktrees = (root: string) =>
  git(root, "worktree", "list", "--porcelain")
    .split("\n")
    .filter((l) => l.startsWith("worktree "));
const mainSettings = (root: string) => path.join(root, ".claude", "settings.local.json");
const readOrNull = (f: string) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null);

/** A repo installed in ignored mode: `.claude/` is git-excluded, the task file is ignored, not committed. */
function ignoredRepo(): string {
  return fromTemplateSync("ignored", path.join(tmp, "repo"), (root) => {
    git(root, "init", "-q", "-b", "main");
    install(root, "--ignore-mode", "ignored");
    fs.writeFileSync(path.join(root, "app.txt"), "main\n");
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), TASK_BODY);
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    cli(root, root, ["create", "e1"], MGR, "maestro-epic.cjs");
    cli(root, root, ["link", "e1", TASK], MGR, "maestro-epic.cjs");
  });
}

/** A committed-mode repo (the default install). `commitTask` decides whether the task file is committed. */
function committedRepo(commitTask: boolean): string {
  return fromTemplateSync(`committed-${commitTask}`, path.join(tmp, "repo"), (root) => {
    git(root, "init", "-q", "-b", "main");
    install(root);
    fs.writeFileSync(path.join(root, "app.txt"), "main\n");
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), TASK_BODY);
    git(root, "add", "-A");
    if (!commitTask) git(root, "reset", "-q", "--", `.claude/maestro-tasks/${TASK}`);
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    cli(root, root, ["create", "e1"], MGR, "maestro-epic.cjs");
    cli(root, root, ["link", "e1", TASK], MGR, "maestro-epic.cjs");
  });
}

describe("ignored-mode worker-worktree copies the ignored task file (244)", () => {
  it("creates the worktree with the task file and the commit grant, and prints one notice", () => {
    const root = ignoredRepo();
    const before = readOrNull(mainSettings(root));
    const res = cli(root, root, ["worker-worktree", TASK]);
    const out = res.stdout + res.stderr;
    expect(res.code, out).toBe(0);
    expect(out).toContain("is ready");
    expect(out).toContain(wtOf(root));

    // The task file is in the worktree at the same path, with the same bytes.
    const wtTask = path.join(wtOf(root), ".claude", "maestro-tasks", TASK);
    expect(fs.readFileSync(wtTask, "utf8")).toBe(TASK_BODY);
    // Exactly one notice line for the copied task file.
    const notices = out.split("\n").filter((l) => l.includes("copied the ignored task file"));
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain(`.claude/maestro-tasks/${TASK}`);

    // The copy is git-ignored in the worktree, so it is never an untracked file a commit or merge sees.
    expect(
      spawnSync("git", ["check-ignore", "-q", "--", `.claude/maestro-tasks/${TASK}`], { cwd: wtOf(root) }).status
    ).toBe(0);
    expect(gitStatus(wtOf(root))).toBe("");

    // The commit grant is in the worktree's own settings.local.json.
    const grant = JSON.parse(fs.readFileSync(path.join(wtOf(root), ".claude", "settings.local.json"), "utf8"));
    const gitDir = git(wtOf(root), "rev-parse", "--absolute-git-dir");
    expect(grant.sandbox.filesystem.denyWrite).toEqual(
      expect.arrayContaining([
        path.join(gitDir, "config.worktree"),
        path.join(gitDir, "gitdir"),
        path.join(gitDir, "commondir"),
      ])
    );
    expect(JSON.stringify(grant.sandbox.filesystem.allowWrite)).toContain(gitDir);

    // The main checkout's settings are never written.
    expect(readOrNull(mainSettings(root))).toBe(before);
    expect(before ?? "").not.toContain("config.worktree");
  });

  it("copies the ignored runtime a session loads, and never the queue, epics, channels or session state", () => {
    const root = ignoredRepo();
    // Live state in the main checkout: a status file, a claim, an epic inbox entry, a channel payload, a session.
    const m = (...p: string[]) => path.join(root, ".claude", ...p);
    fs.writeFileSync(m("maestro-tasks", "status.json"), '{"tasks":{}}\n');
    fs.mkdirSync(m("maestro-tasks", "claims"), { recursive: true });
    fs.writeFileSync(m("maestro-tasks", "claims", `${TASK}.json`), "{}\n");
    fs.mkdirSync(m("epics", "e1", "inbox"), { recursive: true });
    fs.writeFileSync(m("epics", "e1", "inbox", "r1-001-a.md"), "report\n");
    fs.mkdirSync(m("channels", "task-999", "test"), { recursive: true });
    fs.writeFileSync(m("channels", "task-999", "test", "backend.1.md"), "{}\n");
    fs.mkdirSync(m("maestro_sessions", "sess-other"), { recursive: true });
    fs.writeFileSync(m("maestro_sessions", "sess-other", "session.json"), "{}\n");

    expect(cli(root, root, ["worker-worktree", TASK]).code).toBe(0);
    const wt = wtOf(root);
    const w = (...p: string[]) => path.join(wt, ".claude", ...p);

    // Runtime the session loads: copied, and a copy, not a link.
    expect(fs.existsSync(w("scripts", "maestro-task-status.cjs"))).toBe(true);
    expect(fs.existsSync(w("scripts", "lib"))).toBe(true);
    expect(fs.lstatSync(w("scripts", "maestro-task-status.cjs")).isSymbolicLink()).toBe(false);
    expect(fs.existsSync(w("skills", "maestro"))).toBe(true);
    expect(fs.existsSync(w("settings.local.json"))).toBe(true);

    // Never the queue, epics, channels or session state.
    expect(fs.existsSync(w("maestro-tasks", "status.json"))).toBe(false);
    expect(fs.existsSync(w("maestro-tasks", "claims"))).toBe(false);
    expect(fs.existsSync(w("epics"))).toBe(false);
    expect(fs.existsSync(w("channels"))).toBe(false);
    expect(fs.existsSync(w("maestro_sessions"))).toBe(false);
    // The queue folder holds only the task file itself.
    expect(fs.readdirSync(w("maestro-tasks"))).toEqual([TASK]);
    // Main's state is untouched by the copy.
    expect(fs.readFileSync(m("maestro-tasks", "status.json"), "utf8")).toBe('{"tasks":{}}\n');
  });

  it("a re-run neither overwrites a worktree copy nor repeats the notice", () => {
    const root = ignoredRepo();
    cli(root, root, ["worker-worktree", TASK]);
    const wtTask = path.join(wtOf(root), ".claude", "maestro-tasks", TASK);
    fs.writeFileSync(wtTask, "# edited in the worktree\n");
    const again = cli(root, root, ["worker-worktree", TASK]);
    expect(again.code).toBe(0);
    expect(again.stdout).toContain("is ready");
    expect(again.stdout).not.toContain("copied the ignored task file");
    expect(fs.readFileSync(wtTask, "utf8")).toBe("# edited in the worktree\n");
  });

  it("the copied task file is unstamped, so a Docker worker's stale-task check still sees it as fresh", () => {
    const root = ignoredRepo();
    cli(root, root, ["worker-worktree", TASK]);
    const wtTasks = path.join(wtOf(root), ".claude", "maestro-tasks");
    const wtFile = path.join(wtTasks, TASK);
    expect(isFreshShared(wtFile)).toBe(true);
    expect(() => assertFreshTaskBodies(wtTasks, true)).not.toThrow();
    // The stamp folder itself is never copied.
    expect(fs.existsSync(path.join(wtTasks, ".stamps"))).toBe(false);
  });

  it("the stale-task check on the main checkout is unchanged: a host edit after a stamp is refused in a container", () => {
    const root = ignoredRepo();
    const mainTasks = path.join(root, ".claude", "maestro-tasks");
    stampTaskBodies(mainTasks);
    expect(() => assertFreshTaskBodies(mainTasks, true)).not.toThrow();
    // The host rewrites the task body with no stamp: a container that still sees the old stamp list refuses.
    fs.writeFileSync(path.join(mainTasks, TASK), TASK_BODY + "\n## Manager direction\n\nchanged\n");
    expect(() => assertFreshTaskBodies(mainTasks, true)).toThrow(
      staleSharedMessage(path.join(mainTasks, TASK), `the task file ${TASK}`)
    );
    // On the host (not a container) the same check never refuses.
    expect(() => assertFreshTaskBodies(mainTasks, false)).not.toThrow();
  });
});

describe("what the ignored runtime copy must not get wrong (244)", () => {
  it("a failed listing of the runtime files prints NOT ready, never ready, and writes no grant", () => {
    const root = ignoredRepo();
    // A `git` on PATH that fails `ls-files` only; every other call is the real git.
    const realGit = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
    const bin = path.join(tmp, "bin");
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "git"), `#!/bin/sh\n[ "$1" = ls-files ] && exit 128\nexec '${realGit}' "$@"\n`, {
      mode: 0o755,
    });
    const script = path.join(root, ".claude", "scripts", "maestro-task-status.cjs");
    const res = runScript([script, "worker-worktree", TASK], {
      cwd: root,
      encoding: "utf8",
      env: pinnedEnv(home, {
        CLAUDE_PROJECT_DIR: root,
        CLAUDE_CODE_SESSION_ID: SESSION,
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
      }),
    });
    expect(res.stdout).toContain("is NOT ready");
    expect(res.stdout).toContain("Do not launch the worker");
    expect(res.stdout).not.toContain("is ready");
    const grantFile = path.join(wtOf(root), ".claude", "settings.local.json");
    expect(readOrNull(grantFile) ?? "").not.toContain("config.worktree");
  });

  it("keeps a relative symlink relative, so it resolves inside the worktree and not in main", () => {
    const root = ignoredRepo();
    const skills = path.join(root, ".claude", "skills");
    fs.mkdirSync(path.join(skills, "real"), { recursive: true });
    fs.writeFileSync(path.join(skills, "real", "SKILL.md"), "real\n");
    fs.symlinkSync("real", path.join(skills, "alias"));
    const res = cli(root, root, ["worker-worktree", TASK]);
    expect(res.stdout).toContain("is ready");
    expect(res.stdout).not.toContain("NOT copied");
    const alias = path.join(wtOf(root), ".claude", "skills", "alias");
    expect(fs.readlinkSync(alias)).toBe("real");
    expect(fs.realpathSync(alias)).toBe(path.join(wtOf(root), ".claude", "skills", "real"));
  });

  it("reports a relative symlink whose target does not reach the worktree, and leaves it on a re-run", () => {
    const root = ignoredRepo();
    fs.appendFileSync(path.join(root, ".git", "info", "exclude"), ".agents/\n");
    fs.mkdirSync(path.join(root, ".agents", "ext"), { recursive: true });
    fs.symlinkSync("../../.agents/ext", path.join(root, ".claude", "skills", "ext"));
    const res = cli(root, root, ["worker-worktree", TASK]);
    expect(res.stdout).toContain("NOT copied");
    expect(res.stdout).toContain(".claude/skills/ext");
    const link = path.join(wtOf(root), ".claude", "skills", "ext");
    expect(fs.readlinkSync(link)).toBe("../../.agents/ext");
    // `222`: the re-run keeps the link and repeats the warning.
    expect(cli(root, root, ["worker-worktree", TASK]).stdout).toContain("NOT copied");
    expect(fs.readlinkSync(link)).toBe("../../.agents/ext");
  });

  it("copies no installed dependencies and no secret dot-env files from the runtime folders", () => {
    const root = ignoredRepo();
    const dir = path.join(root, ".claude", "skills", "tool");
    for (const dep of ["node_modules/pkg", ".venv/lib"]) {
      fs.mkdirSync(path.join(dir, dep), { recursive: true });
      fs.writeFileSync(path.join(dir, dep, "f.txt"), "dep\n");
    }
    for (const name of [".env", ".env.local", "prod.env", ".env.example", "SKILL.md"]) {
      fs.writeFileSync(path.join(dir, name), "x\n");
    }
    expect(cli(root, root, ["worker-worktree", TASK]).stdout).toContain("is ready");
    const copied = fs.readdirSync(path.join(wtOf(root), ".claude", "skills", "tool")).sort();
    expect(copied).toEqual([".env.example", "SKILL.md"]);
  });
});

describe("a task file git does NOT ignore is still refused (244)", () => {
  it("an untracked, not-ignored task file is refused with a message telling the user to commit it, and nothing is created", () => {
    const root = committedRepo(false);
    const res = cli(root, root, ["worker-worktree", TASK]);
    const out = res.stdout + res.stderr;
    expect(out).toContain("REFUSED");
    expect(out).toContain("Git does not ignore the file");
    expect(out).toContain("Commit the task file");
    expect(fs.existsSync(wtOf(root))).toBe(false);
    expect(worktrees(root)).toHaveLength(1);
  });

  it("a task file that is missing altogether is refused, and nothing is created", () => {
    const root = ignoredRepo();
    fs.rmSync(path.join(root, ".claude", "maestro-tasks", TASK));
    const res = cli(root, root, ["worker-worktree", TASK]);
    const out = res.stdout + res.stderr;
    expect(out).toContain("REFUSED");
    expect(out).toContain("does not exist");
    expect(out).not.toContain("Commit the task file");
    expect(out).not.toContain("copied the ignored task file");
    expect(fs.existsSync(wtOf(root))).toBe(false);
    expect(worktrees(root)).toHaveLength(1);
  });

  it("when the start branch does not ignore the copy, prints NOT ready, removes the copy and writes no grant", () => {
    // Main ignores the task file only through an UNCOMMITTED .gitignore rule, so the worktree (from HEAD) lacks it.
    const root = committedRepo(false);
    fs.appendFileSync(path.join(root, ".gitignore"), `.claude/maestro-tasks/${TASK}\n`);
    const settingsBefore = readOrNull(mainSettings(root));
    const res = cli(root, root, ["worker-worktree", TASK]);
    const out = res.stdout + res.stderr;
    expect(out).toContain("is NOT ready");
    expect(out).toContain("Do not launch the worker");
    expect(out).not.toContain("copied the ignored task file");
    expect(out).not.toContain("is ready");
    const wt = wtOf(root);
    expect(fs.existsSync(path.join(wt, ".claude", "maestro-tasks", TASK))).toBe(false);
    const grantFile = path.join(wt, ".claude", "settings.local.json");
    const grant = fs.existsSync(grantFile) ? fs.readFileSync(grantFile, "utf8") : "";
    expect(grant).not.toContain("config.worktree");
    expect(readOrNull(mainSettings(root))).toBe(settingsBefore);
    expect(git(root, "branch", "--list", "task-001")).toContain("task-001");
  });

  it("a committed task file behaves as before: no copy notice, no ignored runtime copied", () => {
    const root = committedRepo(true);
    const res = cli(root, root, ["worker-worktree", TASK]);
    const out = res.stdout + res.stderr;
    expect(res.code, out).toBe(0);
    expect(out).toContain("is ready");
    expect(out).not.toContain("copied the ignored task file");
    expect(out).not.toContain("ignored .claude file");
    expect(fs.existsSync(path.join(wtOf(root), ".claude", "maestro-tasks", TASK))).toBe(true);
    expect(gitStatus(wtOf(root))).toBe("");
  });

  it("a task file that is tracked although its folder is ignored is treated as committed (no copy, no notice)", () => {
    const root = ignoredRepo();
    // Force-add the task file: a tracked file is never reported as ignored by check-ignore.
    git(root, "add", "-f", `.claude/maestro-tasks/${TASK}`);
    git(root, "commit", "-q", "-m", "force-add task");
    const res = cli(root, root, ["worker-worktree", TASK]);
    const out = res.stdout + res.stderr;
    expect(res.code, out).toBe(0);
    expect(out).toContain("is ready");
    expect(out).not.toContain("copied the ignored task file");
  });
});

describe("ready's prepare line for an ignored task file (244)", () => {
  it("says the file will be copied, in text and in the --json view", () => {
    const root = ignoredRepo();
    const text = cli(root, root, ["ready", "e1"], MGR, "maestro-epic.cjs");
    expect(text.code, text.stderr).toBe(0);
    expect(text.stdout).toContain(TASK);
    expect(text.stdout).toContain("git ignores this task file, so this step copies it into the worktree");
    const json = cli(root, root, ["ready", "e1", "--json"], MGR, "maestro-epic.cjs");
    expect(json.code, json.stderr).toBe(0);
    const view = JSON.parse(json.stdout);
    expect(view.ready.find((t: { filename: string }) => t.filename === TASK).copiesIgnoredTask).toBe(true);
  });

  it("a committed task file gets no copy sentence on its prepare line", () => {
    const root = committedRepo(true);
    const text = cli(root, root, ["ready", "e1"], MGR, "maestro-epic.cjs");
    expect(text.code, text.stderr).toBe(0);
    expect(text.stdout).toContain("prepare (run first");
    expect(text.stdout).not.toContain("copies it into the worktree");
  });

  it("a docker-runtime project gets no copy sentence (no host worktree is prepared)", () => {
    const root = ignoredRepo();
    const cfgPath = path.join(root, ".claude", "maestro.json");
    const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
    cfg.worker_runtime = "docker";
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
    const text = cli(root, root, ["ready", "e1"], MGR, "maestro-epic.cjs");
    expect(text.code, text.stderr).toBe(0);
    expect(text.stdout).toContain(TASK);
    expect(text.stdout).not.toContain("copies it into the worktree");
    const json = cli(root, root, ["ready", "e1", "--json"], MGR, "maestro-epic.cjs");
    const view = JSON.parse(json.stdout);
    expect(view.ready.find((t: { filename: string }) => t.filename === TASK).copiesIgnoredTask).toBeUndefined();
  });
});

describe("from an ignored-mode worktree, the worker's commands land in the main checkout (244)", () => {
  // Claim (which binds the session to the prepared worktree it started in, `294`), confirm the
  // worktree, and let the worker commit its work on the task branch.
  function workerRan(): { root: string; wt: string } {
    const root = ignoredRepo();
    expect(cli(root, root, ["worker-worktree", TASK]).code).toBe(0);
    const wt = wtOf(root);
    fs.mkdirSync(path.join(wt, ".claude", "maestro_sessions", SESSION), { recursive: true });
    fs.writeFileSync(path.join(wt, ".claude", "maestro_sessions", SESSION, "log.jsonl"), '{"kind":"tool_call"}\n');
    expect(cli(root, wt, ["claim", TASK]).stdout).toContain("claimed");
    expect(cli(root, wt, ["worktree", TASK]).stdout).toContain("already works in");
    fs.writeFileSync(path.join(wt, "worker.txt"), "worker's change\n");
    git(wt, "add", "worker.txt");
    git(wt, "commit", "-q", "-m", "worker change");
    return { root, wt };
  }

  it("claim writes main's claims, and the worktree keeps none", () => {
    const { root, wt } = workerRan();
    expect(fs.existsSync(path.join(root, ".claude", "maestro-tasks", "claims", `${TASK}.json`))).toBe(true);
    expect(fs.existsSync(path.join(wt, ".claude", "maestro-tasks", "claims"))).toBe(false);
  });

  it("done from the worktree writes main's status.json", () => {
    const { root, wt } = workerRan();
    const done = cli(root, wt, ["done", TASK]);
    expect(done.code, done.stdout + done.stderr).toBe(0);
    const status = JSON.parse(fs.readFileSync(path.join(root, ".claude", "maestro-tasks", "status.json"), "utf8"));
    expect(JSON.stringify(status)).toContain(TASK);
    expect(fs.existsSync(path.join(wt, ".claude", "maestro-tasks", "status.json"))).toBe(false);
  });

  it("an epic report from the worktree lands in main's inbox, and the manager reads it there", () => {
    const { root, wt } = workerRan();
    const body = path.join(tmp, "report-body.md");
    fs.writeFileSync(body, "Worker report for 001-a from the ignored-mode worktree.\n");
    const res = cli(root, wt, ["report", "--task", TASK, "--file", body], SESSION, "maestro-epic.cjs");
    expect(res.code, res.stderr + res.stdout).toBe(0);
    expect(res.stdout).toContain(path.join(root, ".claude", "epics", "e1", "inbox"));
    const inbox = fs.readdirSync(path.join(root, ".claude", "epics", "e1", "inbox"));
    expect(inbox.some((n) => /^r\d+-001-a\.md$/.test(n))).toBe(true);
    expect(fs.existsSync(path.join(wt, ".claude", "epics"))).toBe(false);
    const shown = cli(root, root, ["reports", "e1"], MGR, "maestro-epic.cjs");
    expect(shown.code, shown.stderr).toBe(0);
    expect(shown.stdout).toContain(TASK);
  });

  it("merging the task from main lands cleanly: the worker's change arrives, no collision, main stays clean", () => {
    const { root, wt } = workerRan();
    expect(cli(root, wt, ["done", TASK]).code).toBe(0);
    const merged = cli(root, root, ["merge", TASK]);
    expect(merged.code, merged.stdout + merged.stderr).toBe(0);
    expect(fs.readFileSync(path.join(root, "worker.txt"), "utf8")).toBe("worker's change\n");
    // The copied ignored files are not in any commit on the task branch.
    const tracked = git(root, "ls-tree", "-r", "--name-only", "HEAD").split("\n");
    expect(tracked.some((p) => p.startsWith(".claude/"))).toBe(false);
    expect(gitStatus(root)).toBe("");
  });
});
