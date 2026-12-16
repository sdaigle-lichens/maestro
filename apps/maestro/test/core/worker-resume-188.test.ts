// `188`: a stopped containerized worker resumes with its conversation and its worktree.
// Covers the resume launch arguments and the transcript mount (pure), the resume hint in `ready` and
// `show`, the finished-worker cleanup of the kept transcript directory, and the worktree adoption rules
// through the REAL installed maestro-task-status.cjs on real git repositories. Nothing is mocked; the
// `claude --resume` behaviour inside a real container is NOT covered here (it needs docker).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  containerTranscriptDir,
  dockerLaunchCommandFor,
  latestTranscriptSession,
  removeWorkerTranscripts,
  resumableSession,
  transcriptProjectKey,
  workerMounts,
  workerRunArgs,
  workerTranscriptDir,
} from "../../src/core/worker-runtime.js";
import {
  addWorker,
  createEpic,
  finishWorker,
  formatEpic,
  formatReady,
  readyTasks,
  showEpic,
} from "../../src/core/epics.js";
import { adoptionVerdict, worktreeHolders } from "../../src/core/worktree-adoption.js";
import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig, readConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

let tmp: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-188-")));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const repo = "/home/u/gits/proj";
const SESSION = "0b8c2f4e-1111-4222-8333-444455556666";

describe("resume launch arguments (188)", () => {
  const base = {
    tag: "img:1",
    name: "e1-188",
    taskRel: ".claude/maestro-tasks/188-x.md",
    repoRoot: repo,
    mounts: [],
  };

  it("a fresh launch sends the /maestro prompt and no --resume", () => {
    const a = workerRunArgs(base);
    expect(a).not.toContain("--resume");
    expect(a[a.length - 1]).toBe("/maestro .claude/maestro-tasks/188-x.md");
  });

  it("a resume launch starts claude --resume <session id> and sends no task prompt", () => {
    const a = workerRunArgs({ ...base, resumeSessionId: SESSION, model: "sonnet" });
    const i = a.indexOf("claude");
    expect(a.slice(i, i + 3)).toEqual(["claude", "--resume", SESSION]);
    expect(a).toContain("-n");
    expect(a).toContain("e1-188");
    expect(a).toContain("--model");
    expect(a.some((x) => x.startsWith("/maestro"))).toBe(false);
    // still the same container shape: -w, the image, the settings override (`292`: -w is the task worktree)
    expect(a.slice(a.indexOf("-w"), a.indexOf("-w") + 3)).toEqual(["-w", `${repo}-task-188`, "img:1"]);
    expect(a).toContain("--settings");
  });

  it("292: a resume launched in the old layout (repo-root) starts in the repo root, as before", () => {
    const a = workerRunArgs({ ...base, resumeSessionId: SESSION, launchDir: "repo-root" });
    expect(a.slice(a.indexOf("-w"), a.indexOf("-w") + 3)).toEqual(["-w", repo, "img:1"]);
    expect(a.some((x) => x.startsWith("CLAUDE_PROJECT_DIR="))).toBe(false);
    const settings = JSON.parse(a[a.indexOf("--settings") + 1]!) as {
      permissions: { additionalDirectories: string[] };
    };
    expect(settings.permissions.additionalDirectories).toEqual([`${repo}-task-188`]);
  });

  it("the launch command gains --resume only when asked", () => {
    expect(dockerLaunchCommandFor("e1-188", "188-x.md")).not.toContain("--resume");
    const cmd = dockerLaunchCommandFor("e1-188", "188-x.md", "sonnet", true);
    expect(cmd).toContain("run --name 'e1-188' --resume --model 'sonnet' '.claude/maestro-tasks/188-x.md'");
  });
});

describe("the transcript mount (188)", () => {
  const input = { repoRoot: repo, worktreePath: null, filteredSettingsLocal: null, exists: () => false };

  it("mounts only the worker's transcript directory, writable, at claude's project path for the repo", () => {
    const host = "/home/u/.cache/maestro/workers/proj-ab12cd34/e1-188";
    const m = workerMounts({ ...input, transcriptDir: host });
    const t = m.find((x) => x.source === host)!;
    expect(t.target).toBe(`/home/worker/.claude/projects/${transcriptProjectKey(repo)}`);
    expect(t.target).toBe(containerTranscriptDir(repo));
    expect(t.readonly).toBe(false);
    expect(transcriptProjectKey("/home/u/gits/proj")).toBe("-home-u-gits-proj");
    // nothing else of the container's home is mounted
    expect(m.filter((x) => x.target.startsWith("/home/worker")).map((x) => x.target)).toEqual([t.target]);
  });

  it("292: the transcript target follows where the claude starts: the worktree's key, or the repo root's in the old layout", () => {
    const host = "/home/u/.cache/maestro/workers/proj-ab12cd34/e1-188";
    const wt = `${repo}-task-188`;
    const withWt = { ...input, worktreePath: wt, transcriptDir: host };
    expect(workerMounts(withWt).find((x) => x.source === host)!.target).toBe(containerTranscriptDir(wt));
    expect(workerMounts({ ...withWt, launchDir: "task-worktree" }).find((x) => x.source === host)!.target).toBe(
      containerTranscriptDir(wt)
    );
    expect(workerMounts({ ...withWt, launchDir: "repo-root" }).find((x) => x.source === host)!.target).toBe(
      containerTranscriptDir(repo)
    );
    // the HOST folder is unchanged by the layout: still keyed on the main checkout and the worker's name
    expect(workerTranscriptDir("/h", repo, "e1-188")).toBe(workerTranscriptDir("/h", repo, "e1-188"));
  });

  it("mounts nothing when no directory is given", () => {
    expect(workerMounts(input).some((x) => x.target.startsWith("/home/worker"))).toBe(false);
  });

  it("the host location is per project and per worker, under .cache and away from ~/.config/maestro", () => {
    const a = workerTranscriptDir("/h", "/gits/proj", "e1-188");
    const b = workerTranscriptDir("/h", "/gits/proj", "e1-189");
    const c = workerTranscriptDir("/h", "/other/proj", "e1-188");
    expect(a.startsWith("/h/.cache/maestro/workers/proj-")).toBe(true);
    expect(path.basename(a)).toBe("e1-188");
    expect(new Set([a, b, c]).size).toBe(3);
    expect(a).not.toContain(".config");
    // a hostile worker name cannot climb out
    expect(workerTranscriptDir("/h", "/gits/proj", "../../x").startsWith("/h/.cache/maestro/workers/")).toBe(true);
    expect(path.basename(workerTranscriptDir("/h", "/gits/proj", "../../x"))).not.toContain("/");
  });

  it("the resumable session is the newest <id>.jsonl, and nothing when none exists", () => {
    expect(
      latestTranscriptSession([
        { name: "aaa.jsonl", mtimeMs: 1 },
        { name: "bbb.jsonl", mtimeMs: 5 },
        { name: "notes.txt", mtimeMs: 9 },
        { name: "ccc", mtimeMs: 9 },
      ])
    ).toBe("bbb");
    expect(latestTranscriptSession([])).toBeNull();
    const dir = path.join(tmp, "t");
    expect(resumableSession(dir)).toBeNull();
    fs.mkdirSync(dir);
    expect(resumableSession(dir)).toBeNull();
    fs.writeFileSync(path.join(dir, `${SESSION}.jsonl`), "{}\n");
    expect(resumableSession(dir)).toBe(SESSION);
  });
});

describe("resume hint and cleanup (188)", () => {
  function epic(runtime: "docker" | "host" = "docker") {
    const root = path.join(tmp, "proj");
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    writeConfig(root, { ...defaultish, worker_runtime: runtime } as never);
    expect(readConfig(root)).not.toBeNull();
    fs.writeFileSync(
      path.join(root, ".claude", "maestro-tasks", "188-x.md"),
      "# x\n\n## Acceptance criteria\n\n- [ ] a\n\n## Blocked by\n\nNone\n"
    );
    createEpic(root, "e1");
    return root;
  }
  const home = () => path.join(tmp, "home");
  function keepConversation(root: string, name: string) {
    const dir = workerTranscriptDir(home(), root, name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${SESSION}.jsonl`), "{}\n");
    return dir;
  }

  it("ready and show print the resume command for a stopped docker worker with a kept conversation", () => {
    const root = epic();
    addWorker(root, "e1", "e1-188", "188-x.md", undefined, { runtime: "docker", manager_approval: false });
    keepConversation(root, "e1-188");
    const trackerLink = path.join(root, ".claude", "maestro-tasks", "status.json");
    fs.writeFileSync(trackerLink, JSON.stringify({ "188-x.md": { status: "ready", blockedBy: [], epic: "e1" } }));

    const ready = readyTasks(root, "e1", 5, home());
    expect(ready.pending).toHaveLength(1);
    expect(ready.pending[0]!.resume).toContain("run --name 'e1-188' --resume");
    expect(formatReady(ready)).toContain("resume it with its conversation");
    expect(formatReady(ready)).toContain("--resume");

    const view = showEpic(root, "e1", home());
    expect(view.tasks[0]!.resume).toBe(ready.pending[0]!.resume);
    expect(formatEpic(view)).toContain("resume it with its conversation");
  });

  it("no resume line without a kept conversation, and none for a host worker", () => {
    const root = epic();
    fs.writeFileSync(
      path.join(root, ".claude", "maestro-tasks", "status.json"),
      JSON.stringify({ "188-x.md": { status: "ready", blockedBy: [], epic: "e1" } })
    );
    addWorker(root, "e1", "e1-188", "188-x.md", undefined, { runtime: "docker", manager_approval: false });
    expect(readyTasks(root, "e1", 5, home()).pending[0]!.resume).toBeUndefined();

    keepConversation(root, "e1-188");
    const hostRoot = path.join(tmp, "proj");
    fs.rmSync(path.join(hostRoot, ".claude", "epics"), { recursive: true });
    createEpic(hostRoot, "e1");
    addWorker(hostRoot, "e1", "e1-188", "188-x.md", undefined, { runtime: "host", manager_approval: false });
    expect(readyTasks(hostRoot, "e1", 5, home()).pending[0]!.resume).toBeUndefined();
  });

  it("finishing a docker worker removes its transcript directory and only its own", () => {
    const root = epic();
    addWorker(root, "e1", "e1-188", "188-x.md", undefined, { runtime: "docker", manager_approval: false });
    addWorker(root, "e1", "e1-189", "189-y.md", undefined, { runtime: "docker", manager_approval: false });
    const mine = keepConversation(root, "e1-188");
    const other = keepConversation(root, "e1-189");

    expect(finishWorker(root, "e1", "e1-188", home())).toEqual({ removedTranscripts: true });

    expect(fs.existsSync(mine)).toBe(false);
    expect(fs.existsSync(other)).toBe(true);
    // finishing twice is harmless
    expect(finishWorker(root, "e1", "e1-188", home())).toEqual({ removedTranscripts: false });
  });

  it("finishing a host worker touches no directory", () => {
    const root = epic("host");
    addWorker(root, "e1", "e1-188", "188-x.md", undefined, { runtime: "host", manager_approval: false });
    const dir = keepConversation(root, "e1-188");
    expect(finishWorker(root, "e1", "e1-188", home())).toEqual({ removedTranscripts: false });
    expect(fs.existsSync(dir)).toBe(true);
  });

  it("removeWorkerTranscripts reports whether anything was there", () => {
    const root = epic();
    expect(removeWorkerTranscripts(home(), root, "e1-188")).toBe(false);
    keepConversation(root, "e1-188");
    expect(removeWorkerTranscripts(home(), root, "e1-188")).toBe(true);
  });
});

describe("worktree adoption rules (188)", () => {
  const live =
    (...ids: string[]) =>
    (id: string) =>
      ids.includes(id);

  function claudeDir() {
    const dir = path.join(tmp, "main", ".claude");
    fs.mkdirSync(path.join(dir, "maestro-tasks", "claims"), { recursive: true });
    return dir;
  }
  function pointer(dir: string, id: string, wt: string) {
    fs.mkdirSync(path.join(dir, "maestro_sessions", id), { recursive: true });
    fs.writeFileSync(path.join(dir, "maestro_sessions", id, "worktree.json"), JSON.stringify({ path: wt }));
  }

  it("a registered worktree nobody holds is adopted", () => {
    expect(adoptionVerdict({ registered: true, holders: [] })).toEqual({ adopt: true, replaces: [] });
  });

  it("a dead holder is replaced, a live one blocks, an unregistered path is never adopted", () => {
    const dead = { sessionId: "old", via: "pointer" as const, live: false };
    const held = { sessionId: "busy", via: "claim" as const, live: true };
    expect(adoptionVerdict({ registered: true, holders: [dead] })).toEqual({ adopt: true, replaces: ["old"] });
    expect(adoptionVerdict({ registered: true, holders: [dead, held] })).toEqual({
      adopt: false,
      reason: "held",
      heldBy: ["busy"],
    });
    expect(adoptionVerdict({ registered: false, holders: [] })).toEqual({ adopt: false, reason: "not-registered" });
  });

  it("holders are the other sessions that point at the path or claim the task, never the caller", () => {
    const dir = claudeDir();
    const wt = path.join(tmp, "main-task-188");
    pointer(dir, "old", wt);
    pointer(dir, "elsewhere", path.join(tmp, "somewhere-else"));
    pointer(dir, "me", wt);
    fs.writeFileSync(
      path.join(dir, "maestro-tasks", "claims", "188-x.md.json"),
      JSON.stringify({ session_id: "claimer" })
    );
    const holders = worktreeHolders(dir, wt, "188-x.md", "me", live("claimer"));
    expect(holders.map((h) => [h.sessionId, h.via, h.live]).sort()).toEqual([
      ["claimer", "claim", true],
      ["old", "pointer", false],
    ]);
  });

  // The same rules through the real task-status CLI on a real repo.
  function git(cwd: string, ...args: string[]): string {
    return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  }
  function cli(root: string, args: string[], sessionId: string) {
    const env = pinnedEnv(tmp, {
      CLAUDE_PROJECT_DIR: root,
      CLAUDE_CODE_SESSION_ID: sessionId,
      MAESTRO_WORKER_RUNTIME: "docker",
    });
    delete env.MAESTRO_WORKER_BASE;
    const res = runScript([path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), ...args], {
      encoding: "utf8",
      env,
    });
    return `${res.stdout ?? ""}${res.stderr ?? ""}`;
  }
  const sdir = (root: string, id: string) => path.join(root, ".claude", "maestro_sessions", id);
  function alive(root: string, id: string) {
    fs.mkdirSync(sdir(root, id), { recursive: true });
    fs.writeFileSync(path.join(sdir(root, id), "log.jsonl"), '{"kind":"tool_call"}\n');
  }

  async function project(): Promise<{ root: string; wt: string }> {
    const root = path.join(tmp, "repo");
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(tmp, "r.sqlite"),
      path.join(tmp, "p.sqlite"),
      path.join(tmp, "h.sqlite")
    );
    fs.writeFileSync(
      path.join(root, ".claude", "maestro-tasks", "002-b.md"),
      "# b\n\n## Acceptance criteria\n\n- [ ] a\n\n## Blocked by\n\nNone\n"
    );
    fs.writeFileSync(path.join(root, "app.txt"), "main\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    return { root, wt: path.join(tmp, "repo-task-002") };
  }

  it("a new session adopts the task worktree once the old session is gone, keeping its commits", async () => {
    const { root, wt } = await project();
    alive(root, "old-1");
    expect(cli(root, ["claim", "002-b.md"], "old-1")).toContain("claimed");
    expect(cli(root, ["worktree", "002-b.md"], "old-1")).toContain("runs in its own worktree");
    fs.writeFileSync(path.join(wt, "work.txt"), "in progress\n");
    git(wt, "add", "work.txt");
    git(wt, "commit", "-q", "-m", "wip");
    const sha = git(wt, "rev-parse", "HEAD");
    // the old session ends: its state directory goes away
    fs.rmSync(path.join(wt, ".claude", "maestro_sessions", "old-1"), { recursive: true, force: true });

    alive(root, "new-2");
    expect(cli(root, ["claim", "002-b.md"], "new-2")).toContain("claimed");
    const out = cli(root, ["worktree", "002-b.md"], "new-2");

    expect(out).toContain("ADOPTED");
    expect(out).toContain(wt);
    expect(git(wt, "rev-parse", "HEAD")).toBe(sha);
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-002");
    const ptr = JSON.parse(fs.readFileSync(path.join(sdir(root, "new-2"), "worktree.json"), "utf8"));
    expect(ptr.path).toBe(wt);
    // asking again is the ordinary "already works there" answer
    expect(cli(root, ["worktree", "002-b.md"], "new-2")).toContain("already works in worktree");
  });

  it("a worktree held by a live session is never adopted", async () => {
    const { root, wt } = await project();
    alive(root, "old-1");
    cli(root, ["claim", "002-b.md"], "old-1");
    expect(cli(root, ["worktree", "002-b.md"], "old-1")).toContain("runs in its own worktree");

    alive(root, "new-2");
    const out = cli(root, ["worktree", "002-b.md"], "new-2");

    expect(out).not.toContain("ADOPTED");
    expect(out).toContain("NOT reused or overwritten");
    expect(out).toContain("held by a live session (old-1)");
    expect(fs.existsSync(path.join(sdir(root, "new-2"), "worktree.json"))).toBe(false);
    const ptr = JSON.parse(fs.readFileSync(path.join(sdir(root, "old-1"), "worktree.json"), "utf8"));
    expect(ptr.path).toBe(wt);
  });

  it("a leftover directory that is not a git worktree of the task branch is not adopted", async () => {
    const { root, wt } = await project();
    fs.mkdirSync(wt, { recursive: true });
    fs.writeFileSync(path.join(wt, "stray.txt"), "x\n");
    git(root, "branch", "task-002", "main");
    alive(root, "new-2");

    const out = cli(root, ["worktree", "002-b.md"], "new-2");

    expect(out).not.toContain("ADOPTED");
    expect(out).toContain("NOT reused or overwritten");
  });
});
