// `196` through the REAL installed maestro-task-status.cjs: `worktree` for a task whose branch task-NNN
// exists only as origin/task-NNN (pushed from another machine) starts from that work; with no such ref
// it keeps the default base and names the fetch to run; a local task-NNN keeps today's refusal.
// Real git repos under os.tmpdir(); nothing is mocked and nothing is fetched.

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
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESSION_A = "sess-aaa-111";
const SESSION_B = "sess-bbb-222";

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-196-")));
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

function cli(dir: string, args: string[], sessionId: string) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CLAUDE_PROJECT_DIR: dir,
    HOME: tmp,
    CLAUDE_CODE_SESSION_ID: sessionId,
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@t",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@t",
  };
  delete env.MAESTRO_WORKER_RUNTIME;
  const res = runScript([path.join(dir, ".claude", "scripts", "maestro-task-status.cjs"), ...args], {
    encoding: "utf8",
    env,
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "" };
}

const sessionDir = (root: string, id: string) => path.join(root, ".claude", "maestro_sessions", id);

function liveSession(root: string, id: string) {
  fs.mkdirSync(sessionDir(root, id), { recursive: true });
  fs.writeFileSync(path.join(sessionDir(root, id), "log.jsonl"), '{"kind":"tool_call"}\n');
}

/** A repo with two live sessions, A holding 001, so B's claim of 002 gets a worktree. */
async function repo(): Promise<string> {
  const root = await fromTemplate("repo", path.join(tmp, "repo"), async (root) => {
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
    for (const f of ["001-a.md", "002-b.md"])
      fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", f), `# ${f}\n\n## Blocked by\n\nNone\n`);
    fs.writeFileSync(path.join(root, "app.txt"), "main\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
  liveSession(root, SESSION_A);
  liveSession(root, SESSION_B);
  expect(cli(root, ["claim", "001-a.md"], SESSION_A).stdout).toContain("claimed");
  expect(cli(root, ["claim", "002-b.md"], SESSION_B).stdout).toContain("claimed");
  return root;
}

/** A commit not on main, stored as the remote-tracking ref origin/task-002 (what a fetch would leave). */
function pushedWork(root: string): string {
  git(root, "switch", "-q", "-c", "other-machine");
  fs.writeFileSync(path.join(root, "pushed.txt"), "from the other machine\n");
  git(root, "add", "pushed.txt");
  git(root, "commit", "-q", "-m", "pushed work");
  const sha = git(root, "rev-parse", "HEAD");
  git(root, "switch", "-q", "main");
  git(root, "branch", "-q", "-D", "other-machine");
  git(root, "update-ref", "refs/remotes/origin/task-002", sha);
  return sha;
}

const wtPath = (root: string) => path.join(path.dirname(root), `${path.basename(root)}-task-002`);

describe("maestro-task-status.cjs worktree from a pushed branch (196)", () => {
  it("no local task-002 and an origin/task-002: the worktree starts on the pushed commit and says so", async () => {
    const root = await repo();
    const sha = pushedWork(root);

    const run = cli(root, ["worktree", "002-b.md"], SESSION_B);

    const wt = wtPath(root);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain("started from origin/task-002");
    expect(run.stdout).toContain("! git -C"); // the exact fetch for a newer push
    expect(run.stdout).toContain("fetch origin task-002");
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-002");
    expect(git(wt, "rev-parse", "HEAD")).toBe(sha);
    expect(fs.readFileSync(path.join(wt, "pushed.txt"), "utf8")).toContain("other machine");
    expect(git(root, "rev-parse", "task-002")).toBe(sha); // a local branch, not a detached head
  });

  it("no local task-002 and no origin/task-002: keeps the default base and names the fetch to run first", async () => {
    const root = await repo();

    const run = cli(root, ["worktree", "002-b.md"], SESSION_B);

    const wt = wtPath(root);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain("started from main, the default branch from origin/HEAD");
    expect(run.stdout).toContain("No origin/task-002 is known here and nothing was fetched");
    expect(run.stdout).toContain(`! git -C '${root}' fetch origin task-002`);
    expect(git(wt, "rev-parse", "HEAD")).toBe(git(root, "rev-parse", "main"));
    expect(fs.existsSync(path.join(wt, "pushed.txt"))).toBe(false);
  });

  it("an existing local task-002 keeps today's refusal and is not rebased onto the remote ref", async () => {
    const root = await repo();
    const sha = pushedWork(root);
    git(root, "branch", "task-002", "main");

    const run = cli(root, ["worktree", "002-b.md"], SESSION_B);

    expect(run.stdout).toContain("branch task-002 already exists");
    expect(run.stdout).toContain("NOT reused or overwritten");
    expect(fs.existsSync(wtPath(root))).toBe(false);
    expect(git(root, "rev-parse", "task-002")).not.toBe(sha);
  });

  it.skipIf(process.getuid?.() === 0)(
    "a worktree creation git cannot write is handed over as an exact ! command, not retried",
    async () => {
      const root = await repo();
      pushedWork(root);
      fs.mkdirSync(path.join(root, ".git", "worktrees"));
      fs.chmodSync(path.join(root, ".git", "worktrees"), 0o500);
      try {
        const run = cli(root, ["worktree", "002-b.md"], SESSION_B);

        expect(run.stdout).toContain("SANDBOX-BLOCKED");
        expect(run.stdout).toContain("Do NOT retry");
        expect(run.stdout).toContain(
          `! git -C '${root}' worktree add -b 'task-002' '${wtPath(root)}' 'origin/task-002'`
        );
      } finally {
        fs.chmodSync(path.join(root, ".git", "worktrees"), 0o700);
      }
    }
  );
});
