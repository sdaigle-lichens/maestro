// `204` through the REAL installed maestro-task-status.cjs: the manager's `worker-worktree` step makes the
// task's worktree and branch first and writes the commit grant into the worktree's OWN settings.local.json;
// the worker's session, started inside that worktree, adopts it (no second worktree) and still reaches the
// main checkout's claims and status. Real git repos under os.tmpdir(); nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot, GITIGNORE_ENTRIES, workerSandboxEntries } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESSION = "sess-worker-204";

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-204-")));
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

/** Runs main's installed script with `projectDir` as the session's folder (main, or a task worktree). */
function cli(
  root: string,
  projectDir: string,
  args: string[],
  sessionId = SESSION,
  script = "maestro-task-status.cjs"
) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CLAUDE_PROJECT_DIR: projectDir,
    HOME: tmp,
    CLAUDE_CODE_SESSION_ID: sessionId,
  };
  delete env.MAESTRO_WORKER_RUNTIME;
  const res = runScript([path.join(root, ".claude", "scripts", script), ...args], {
    cwd: projectDir,
    encoding: "utf8",
    env,
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

const sessionDir = (root: string, id: string) => path.join(root, ".claude", "maestro_sessions", id);

async function repo(commitTask = true): Promise<string> {
  return fromTemplate(`repo-${commitTask}`, path.join(tmp, "repo"), async (root) => {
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
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "001-a.md"), "# a\n\n## Blocked by\n\nNone\n");
    if (commitTask) {
      git(root, "add", ".claude/maestro-tasks/001-a.md");
      git(root, "commit", "-q", "-m", "task 001");
    }
    // An epic task: `worktree` always gives it a worktree, which is what a worker's orchestrator relies on.
    cli(root, root, ["create", "e1"], "sess-mgr", "maestro-epic.cjs");
    cli(root, root, ["link", "e1", "001-a.md"], "sess-mgr", "maestro-epic.cjs");
  });
}

const wtOf = (root: string) => path.join(path.dirname(root), `${path.basename(root)}-task-001`);
const worktrees = (root: string) =>
  git(root, "worktree", "list", "--porcelain")
    .split("\n")
    .filter((l) => l.startsWith("worktree "));

describe("worker-worktree (204)", () => {
  it("refuses, creating nothing, while the task file is not committed on main", async () => {
    const root = await repo(false);
    const res = cli(root, root, ["worker-worktree", "001-a.md"]);
    expect(res.stdout + res.stderr).toContain("REFUSED");
    expect(fs.existsSync(wtOf(root))).toBe(false);
    expect(worktrees(root)).toHaveLength(1);
  });

  it("creates the worktree and branch, prints the launch folder and the grant, writes it to the worktree only", async () => {
    const root = await repo();
    const mainSettings = path.join(root, ".claude", "settings.local.json");
    const before = fs.existsSync(mainSettings) ? fs.readFileSync(mainSettings, "utf8") : null;
    const res = cli(root, root, ["worker-worktree", "001-a.md"]);
    expect(res.stdout).toContain("is ready");
    expect(res.stdout).toContain(wtOf(root));
    expect(git(root, "branch", "--list", "task-001")).toContain("task-001");

    const gitDir = git(wtOf(root), "rev-parse", "--absolute-git-dir");
    const common = fs.realpathSync(path.join(root, ".git"));
    const settings = JSON.parse(fs.readFileSync(path.join(wtOf(root), ".claude", "settings.local.json"), "utf8"));
    const fsx = settings.sandbox.filesystem;
    // Exactly these, so packed-refs (every branch's refs) is not granted.
    // `248`: installRuntime also lists the main checkout's workers-cache folder, and the worktree keeps the
    // main checkout's list entries, so the grant is the five paths plus that entry, and nothing wider.
    const cache = workerSandboxEntries(root);
    expect(fsx.allowWrite).toEqual(
      expect.arrayContaining([
        gitDir,
        path.join(common, "objects"),
        path.join(common, "refs", "heads", "task-001"),
        path.join(common, "refs", "heads", "task-001.lock"),
        path.join(common, "logs", "refs", "heads", "task-001"),
        ...cache,
      ])
    );
    expect(fsx.allowWrite).toHaveLength(5 + cache.length);
    expect(JSON.stringify(fsx)).not.toContain("packed-refs");
    // `218`: plus the worktree's own .claude/scripts, which holds the sandbox-excluded advance-branch helper.
    expect(fsx.denyWrite).toEqual([
      path.join(gitDir, "config.worktree"),
      path.join(gitDir, "gitdir"),
      path.join(gitDir, "commondir"),
      path.join(fs.realpathSync(wtOf(root)), ".git"),
      path.join(fs.realpathSync(wtOf(root)), ".claude", "scripts"),
    ]);
    // Never widened: nothing outside the worktree's own git dir and the shared object / branch paths.
    // `248`: the inherited workers-cache entry is the main checkout's, not a grant, so it is not held to the worktree.
    for (const p of (fsx.allowWrite as string[]).filter((e) => !cache.includes(e)))
      expect(p.startsWith(gitDir) || p.startsWith(common)).toBe(true);
    for (const p of [...fsx.allowWrite, ...fsx.denyWrite] as string[]) expect(p).not.toBe(root);
    // `218`: the advance-branch helper runs only from an installed plugin (none in this HOME), never from a
    // folder the worker can write, so nothing is excluded here and the output says why.
    expect(settings.sandbox.excludedCommands).toEqual([]);
    expect(res.stdout).toContain("advance-branch NOT granted");
    // `291`: the grant lets the worker commit and is not a boundary. The output must not call it "this worktree only".
    expect(res.stdout).toContain("commit grant written to");
    expect(res.stdout).toContain("does not isolate the worker from the main checkout");
    expect(res.stdout).not.toContain("this worktree only");
    // The main checkout's settings are untouched.
    expect(fs.existsSync(mainSettings) ? fs.readFileSync(mainSettings, "utf8") : null).toBe(before);
    expect(before ?? "").not.toContain("config.worktree");
    // The printed names match the written ones.
    for (const p of (fsx.allowWrite as string[]).filter((e) => !cache.includes(e))) expect(res.stdout).toContain(p);
  });

  it("merges into an existing worktree settings.local.json, keeping other keys, and is idempotent", async () => {
    const root = await repo();
    cli(root, root, ["worker-worktree", "001-a.md"]);
    const file = path.join(wtOf(root), ".claude", "settings.local.json");
    const first = JSON.parse(fs.readFileSync(file, "utf8"));
    first.permissions = { allow: ["Bash(ls)"] };
    first.sandbox.filesystem.allowWrite.push("/extra/user/path");
    fs.writeFileSync(file, JSON.stringify(first));
    const again = cli(root, root, ["worker-worktree", "001-a.md"]);
    expect(again.stdout).toContain("is ready");
    expect(worktrees(root)).toHaveLength(2);
    const second = JSON.parse(fs.readFileSync(file, "utf8"));
    expect(second.permissions.allow).toContain("Bash(ls)");
    expect(second.sandbox.filesystem.allowWrite).toContain("/extra/user/path");
    const allow = second.sandbox.filesystem.allowWrite as string[];
    expect(new Set(allow).size).toBe(allow.length);
  });

  it("seeds the worktree's settings.local.json from main's, keeping existing keys, never writing main's", async () => {
    const root = await repo();
    const mainFile = path.join(root, ".claude", "settings.local.json");
    const mainSettings = {
      permissions: { allow: ["Edit(/abs/channels/**)"], deny: ["Bash(rm:*)"] },
      env: { FOO: "main", ONLY_MAIN: "1" },
      sandbox: { filesystem: { allowWrite: ["/main/extra"] } },
    };
    fs.writeFileSync(mainFile, JSON.stringify(mainSettings));
    const mainBytes = fs.readFileSync(mainFile, "utf8");

    // A pre-existing worktree file wins on conflicts: create the worktree first with its own keys.
    cli(root, root, ["worker-worktree", "001-a.md"]);
    const file = path.join(wtOf(root), ".claude", "settings.local.json");
    const own = JSON.parse(fs.readFileSync(file, "utf8"));
    own.env = { FOO: "worktree" };
    fs.writeFileSync(file, JSON.stringify(own));

    cli(root, root, ["worker-worktree", "001-a.md"]);
    const seeded = JSON.parse(fs.readFileSync(file, "utf8"));
    expect(seeded.permissions.allow).toContain("Edit(/abs/channels/**)");
    // `218`: the grant's own Edit deny sits beside main's.
    expect([...seeded.permissions.deny].sort()).toEqual(["Bash(rm:*)", "Edit(/.claude/scripts/**)"]);
    expect(seeded.env).toEqual({ FOO: "worktree", ONLY_MAIN: "1" });
    expect(seeded.sandbox.filesystem.allowWrite).toContain("/main/extra");
    expect(seeded.sandbox.filesystem.denyWrite.some((p: string) => p.endsWith("config.worktree"))).toBe(true);
    expect(fs.readFileSync(mainFile, "utf8")).toBe(mainBytes);

    // Idempotent: a third run changes nothing.
    const once = fs.readFileSync(file, "utf8");
    cli(root, root, ["worker-worktree", "001-a.md"]);
    expect(fs.readFileSync(file, "utf8")).toBe(once);
    expect(fs.readFileSync(mainFile, "utf8")).toBe(mainBytes);
  });

  it("with no settings.local.json in main, only the grant is written", async () => {
    const root = await repo();
    fs.rmSync(path.join(root, ".claude", "settings.local.json"), { force: true });
    cli(root, root, ["worker-worktree", "001-a.md"]);
    const seeded = JSON.parse(fs.readFileSync(path.join(wtOf(root), ".claude", "settings.local.json"), "utf8"));
    // `218`: plus the Edit deny that keeps the excluded helper's folder unwritable.
    expect(Object.keys(seeded)).toEqual(["sandbox", "permissions"]);
    expect(seeded.permissions).toEqual({ deny: ["Edit(/.claude/scripts/**)"] });
    expect(fs.existsSync(path.join(root, ".claude", "settings.local.json"))).toBe(false);
  });
});

// Acceptance criterion 2 (`204`): when git cannot write the worktree's metadata, the command hands the
// user the exact `!` command and changes nothing; a rerun after the user ran it finds the worktree.
describe("when the sandbox cannot create the worktree (204)", () => {
  it.skipIf(process.getuid?.() === 0)(
    "prints the exact ! command and creates nothing; after the user runs it, a rerun writes the grant",
    async () => {
      const root = await repo();
      const metaDir = path.join(root, ".git", "worktrees");
      fs.mkdirSync(metaDir, { recursive: true });
      fs.chmodSync(metaDir, 0o555); // git cannot create .git/worktrees/<name>, as under the sandbox
      let printed: string | undefined;
      try {
        const blocked = cli(root, root, ["worker-worktree", "001-a.md"]);
        const out = blocked.stdout + blocked.stderr;
        expect(out).toContain("SANDBOX-BLOCKED");
        expect(out).toContain("Do NOT retry");
        const bang = out.split("\n").find((l) => l.trim().startsWith("! git "));
        expect(bang, out).toBeDefined();
        expect(bang).toContain(`-C '${root}'`);
        expect(bang).toContain("worktree add");
        expect(bang).toContain("task-001");
        expect(bang).toContain(wtOf(root));
        printed = bang;
        // Nothing was created by the refused attempt.
        expect(fs.existsSync(wtOf(root))).toBe(false);
        expect(git(root, "branch", "--list", "task-001")).toBe("");
        expect(worktrees(root)).toHaveLength(1);
      } finally {
        fs.chmodSync(metaDir, 0o755);
      }

      // The user runs the printed command (here: the same git call, with the write allowed again).
      const argv = printed!
        .trim()
        .replace(/^! /, "")
        .split(" ")
        .map((p) => p.replace(/^'(.*)'$/, "$1"));
      expect(argv[0]).toBe("git");
      execFileSync(argv[0], argv.slice(1), { cwd: root, stdio: ["ignore", "pipe", "pipe"] });

      // The rerun finds the worktree, writes its grant and says where to launch from.
      const rerun = cli(root, root, ["worker-worktree", "001-a.md"]);
      expect(rerun.stdout).toContain("is ready");
      expect(rerun.stdout).toContain(wtOf(root));
      expect(worktrees(root)).toHaveLength(2);
      expect(fs.existsSync(path.join(wtOf(root), ".claude", "settings.local.json"))).toBe(true);
    }
  );
});

describe("a task branch that already exists is never reused or deleted (204)", () => {
  it("worker-worktree leaves a pre-existing task-001 branch (no worktree) exactly as it was", async () => {
    const root = await repo();
    git(root, "branch", "task-001");
    const tip = git(root, "rev-parse", "task-001");
    const res = cli(root, root, ["worker-worktree", "001-a.md"]);
    expect(res.stdout).toContain("already exists");
    expect(git(root, "rev-parse", "task-001")).toBe(tip);
    expect(fs.existsSync(wtOf(root))).toBe(false);
  });
});

describe("a worker started inside its task worktree (204)", () => {
  async function prepared(): Promise<string> {
    const root = await repo();
    cli(root, root, ["worker-worktree", "001-a.md"]);
    return root;
  }

  it("claims into the main checkout and works in the prepared worktree: no second one is created", async () => {
    const root = await prepared();
    const wt = wtOf(root);
    fs.mkdirSync(sessionDir(wt, SESSION), { recursive: true });
    fs.writeFileSync(path.join(sessionDir(wt, SESSION), "log.jsonl"), '{"kind":"tool_call"}\n');
    expect(cli(root, wt, ["claim", "001-a.md"]).stdout).toContain("claimed");
    expect(fs.existsSync(path.join(root, ".claude", "maestro-tasks", "claims", "001-a.md.json"))).toBe(true);
    expect(fs.existsSync(path.join(wt, ".claude", "maestro-tasks", "claims"))).toBe(false);

    const res = cli(root, wt, ["worktree", "001-a.md"]);
    // `294`: the claim bound this session (its log is in the worktree), so there is nothing left to adopt.
    // Adoption (188) stays the path of a session whose directory is in the main checkout, tested below.
    expect(res.stdout).toContain("already works in");
    expect(res.stdout).not.toContain("ADOPTED");
    expect(res.stdout).toContain(wt);
    expect(worktrees(root)).toHaveLength(2);
    expect(fs.readdirSync(path.dirname(root)).filter((n) => n.includes("-task-"))).toEqual([
      `${path.basename(root)}-task-001`,
    ]);
  });

  it("the prepared worktree carries maestro.json; if it is lost, adoption restores it and makes no second worktree", async () => {
    const root = await repo();
    cli(root, root, ["worker-worktree", "001-a.md"]);
    const wt = wtOf(root);
    const cfg = path.join(wt, ".claude", "maestro.json");
    // `worker-worktree` copies the (untracked) project config into the worktree.
    expect(fs.existsSync(cfg)).toBe(true);
    fs.rmSync(cfg);
    fs.mkdirSync(sessionDir(root, SESSION), { recursive: true });
    fs.writeFileSync(path.join(sessionDir(root, SESSION), "log.jsonl"), '{"kind":"tool_call"}\n');
    expect(cli(root, wt, ["claim", "001-a.md"]).stdout).toContain("claimed");
    expect(fs.existsSync(path.join(root, ".claude", "maestro-tasks", "claims", "001-a.md.json"))).toBe(true);
    const res = cli(root, wt, ["worktree", "001-a.md"]);
    expect(res.code).toBe(0);
    expect(worktrees(root)).toHaveLength(2);
    expect(fs.existsSync(cfg)).toBe(true);
  });

  it("a done mark from the worktree writes the main checkout's status.json", async () => {
    const root = await prepared();
    const wt = wtOf(root);
    fs.mkdirSync(sessionDir(wt, SESSION), { recursive: true });
    fs.writeFileSync(path.join(sessionDir(wt, SESSION), "log.jsonl"), '{"kind":"tool_call"}\n');
    cli(root, wt, ["claim", "001-a.md"]);
    cli(root, wt, ["done", "001-a.md"]);
    const status = JSON.parse(fs.readFileSync(path.join(root, ".claude", "maestro-tasks", "status.json"), "utf8"));
    expect(JSON.stringify(status)).toContain("001-a.md");
    expect(fs.existsSync(path.join(wt, ".claude", "maestro-tasks", "status.json"))).toBe(false);
  });
});

// `204` binding: a session STARTED in the prepared worktree has its state (session.json) only there. The first
// CLI call from it leaves a worktree.json pointer in the MAIN checkout's session directory, so later calls find
// the worktree through the pointer and `worktree` answers "already works in" rather than adopting again.
describe("a session started in the prepared worktree is bound to it (204)", () => {
  it("claim leaves worktree.json in main's session directory, and worktree then answers 'already works in'", async () => {
    const root = await repo();
    cli(root, root, ["worker-worktree", "001-a.md"]);
    const wt = wtOf(root);
    // State only in the worktree, as the hooks of a session started there write it.
    fs.mkdirSync(sessionDir(wt, SESSION), { recursive: true });
    fs.writeFileSync(path.join(sessionDir(wt, SESSION), "session.json"), "{}\n");
    fs.writeFileSync(path.join(sessionDir(wt, SESSION), "log.jsonl"), '{"kind":"tool_call"}\n');
    expect(fs.existsSync(sessionDir(root, SESSION))).toBe(false);

    expect(cli(root, wt, ["claim", "001-a.md"]).stdout).toContain("claimed");
    const pointerFile = path.join(sessionDir(root, SESSION), "worktree.json");
    expect(fs.existsSync(pointerFile)).toBe(true);
    const pointer = JSON.parse(fs.readFileSync(pointerFile, "utf8"));
    expect(fs.realpathSync(pointer.path)).toBe(fs.realpathSync(wt));
    expect(pointer.branch).toBe("task-001");
    expect(fs.existsSync(path.join(sessionDir(wt, SESSION), "worktree.json"))).toBe(false);

    const res = cli(root, wt, ["worktree", "001-a.md"]);
    expect(res.stdout).toContain("already works in");
    expect(res.stdout).not.toContain("ADOPTED");
    expect(worktrees(root)).toHaveLength(2);
  });
});

// Acceptance criterion 5 (`204`): from a session started in the task worktree, the epic report and the
// channel payload land in the MAIN checkout, where the manager (and the orchestrator's lane reader) look.
// Run under both values of CLAUDE_PROJECT_DIR: the task worktree (what Claude Code sets for a session
// launched there, and what the claim/done tests above use) and the main checkout (the project the
// session belongs to). Only one arm used to run, so a resolver that ignored the worktree was never caught.
describe.each([
  ["CLAUDE_PROJECT_DIR at the task worktree", "wt"],
  ["CLAUDE_PROJECT_DIR at the main checkout", "root"],
] as const)("a worktree session's epic report and channel payload land in main (204): %s", (_label, at) => {
  // The shell and cwd are the task worktree; the scripts resolve the project from CLAUDE_PROJECT_DIR.
  function fromWorktree(root: string, wt: string, script: string, args: string[], stdin?: string) {
    const r = runScript([path.join(root, ".claude", "scripts", script), ...args], {
      cwd: wt,
      encoding: "utf8",
      input: stdin,
      env: {
        ...process.env,
        CLAUDE_PROJECT_DIR: at === "wt" ? wt : root,
        HOME: tmp,
        CLAUDE_CODE_SESSION_ID: SESSION,
      },
    });
    return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
  }

  function guardDecision(root: string, wt: string, agent: string, file: string): string {
    const r = fromWorktree(
      root,
      wt,
      "maestro-channel-write-guard.cjs",
      [],
      JSON.stringify({
        cwd: wt,
        session_id: SESSION,
        hook_event_name: "PreToolUse",
        agent_type: agent,
        tool_name: "Write",
        tool_input: { file_path: file },
      })
    );
    expect(r.code, r.stderr).toBe(0);
    return r.stdout.trim() ? (JSON.parse(r.stdout).hookSpecificOutput.permissionDecision as string) : "allow";
  }

  async function worktreeSession(): Promise<{ root: string; wt: string }> {
    const root = await repo();
    cli(root, root, ["worker-worktree", "001-a.md"]);
    const wt = wtOf(root);
    // The session's live state is in main (where its claim and status are written).
    fs.mkdirSync(sessionDir(root, SESSION), { recursive: true });
    fs.writeFileSync(path.join(sessionDir(root, SESSION), "log.jsonl"), '{"kind":"tool_call"}\n');
    // Claim, then the worker's `worktree` call adopts the prepared worktree (no second one).
    expect(fromWorktree(root, wt, "maestro-task-status.cjs", ["claim", "001-a.md"]).stdout).toContain("claimed");
    const adopt = fromWorktree(root, wt, "maestro-task-status.cjs", ["worktree", "001-a.md"]);
    expect(adopt.code, adopt.stderr).toBe(0);
    expect(worktrees(root)).toHaveLength(2);
    return { root, wt };
  }

  it("maestro-epic.cjs report from the worktree is written to main's inbox and the manager reads it there", async () => {
    const { root, wt } = await worktreeSession();
    const body = path.join(tmp, "report-body.md");
    fs.writeFileSync(body, "Worker report for 001-a from the worktree.\n");

    const res = fromWorktree(root, wt, "maestro-epic.cjs", ["report", "--task", "001-a.md", "--file", body]);
    expect(res.code, res.stderr + res.stdout).toBe(0);
    expect(res.stdout).toContain(path.join(root, ".claude", "epics", "e1", "inbox"));

    const inbox = fs.readdirSync(path.join(root, ".claude", "epics", "e1", "inbox"));
    expect(inbox.some((n) => /^r\d+-001-a\.md$/.test(n))).toBe(true);
    // Nothing was written into the worktree's own tree.
    expect(fs.existsSync(path.join(wt, ".claude", "epics"))).toBe(false);

    // The manager, in main, lists the report and its body.
    const shown = cli(root, root, ["reports", "e1"], "sess-mgr", "maestro-epic.cjs");
    expect(shown.code, shown.stderr).toBe(0);
    expect(shown.stdout).toContain("001-a.md");
  });

  it("a channel payload written at the absolute main-checkout lane path from the worktree is allowed and lands in main", async () => {
    const { root, wt } = await worktreeSession();
    // The worktree session's own scope is task-001 (the claim moved the session to the task's scope).
    const lanePath = path.join(root, ".claude", "channels", "task-001", "test", "backend.1.md");
    // The worktree session may write its own scope's payload, at the absolute main path the session is shown.
    expect(guardDecision(root, wt, "backend", lanePath)).toBe("allow");
    // Another scope in the same main checkout stays denied from the same session.
    expect(
      guardDecision(root, wt, "backend", path.join(root, ".claude", "channels", "task-999", "test", "backend.1.md"))
    ).toBe("deny");

    fs.mkdirSync(path.dirname(lanePath), { recursive: true });
    fs.writeFileSync(lanePath, '{"tests_added":[]}\n');
    expect(fs.readFileSync(lanePath, "utf8")).toContain("tests_added");
    // The payload is in main's lane, not in a channels folder the worktree would keep.
    expect(fs.existsSync(path.join(wt, ".claude", "channels"))).toBe(false);
  });
});

describe(".claude/logs/ is gitignored by both installers (204)", () => {
  it("the app's list and the plugin script's list are equal and carry it", () => {
    const req = createRequire(import.meta.url);
    const plugin = req(path.join(PLUGIN_ROOT, "scripts", "maestro-install.js")) as { GITIGNORE_ENTRIES: string[] };
    expect(GITIGNORE_ENTRIES).toContain("**/.claude/logs/");
    expect(plugin.GITIGNORE_ENTRIES).toEqual(GITIGNORE_ENTRIES);
  });
});
