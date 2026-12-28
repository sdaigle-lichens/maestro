// 324: in a Docker worker (MAESTRO_WORKER_RUNTIME=docker), `excluded worktree` and `excluded freeform-check`
// print a plain command the worker runs itself: the main checkout's own .claude/scripts copy, pinned with
// `--project <main>`, never a `! ` line. Every other id, and every line on the host, prints as before.
// Isolated HOME per test; the end-to-end case uses a real repo, the real installed scripts and git.
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { EXCLUDED_IDS, protectedCommandFor, protectedCommandWithWhy } from "../../src/core/protected-plugin.js";
import { installRuntime } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { recordInstalledPlugin } from "../helpers/protected-copy.js";
import { runScript } from "../helpers/run-script.js";

vi.setConfig({ testTimeout: 30_000 });

const PLUGIN_ROOT = fileURLToPath(new URL("../../../../plugins/maestro", import.meta.url));

let tmp: string;
let home: string;
let main: string;

const envFor = (extra: Record<string, string> = {}): NodeJS.ProcessEnv => ({
  HOME: home,
  CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
  SANDBOX_RUNTIME: "0",
  ...extra,
});
const docker = () => envFor({ MAESTRO_WORKER_RUNTIME: "docker" });

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "p324-")));
  home = path.join(tmp, "home");
  main = path.join(tmp, "main");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(path.join(main, ".claude"), { recursive: true });
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** Puts every exclusion's exact value in main's settings.local.json (the entry-present host case). */
function writeExclusions(): void {
  const values = EXCLUDED_IDS.map((id) => {
    const text = protectedCommandFor(main, id, "", { env: envFor() }).replace(/^! /, "");
    return ["render", "agent-forks-update", "install"].includes(id) ? text : `${text} *`;
  });
  fs.writeFileSync(
    path.join(main, ".claude", "settings.local.json"),
    JSON.stringify({ sandbox: { excludedCommands: values } })
  );
}

describe("a Docker worker runs worktree and freeform-check itself (324)", () => {
  it.each([["worktree"], ["freeform-check"]] as const)(
    "%s: no `! `, the main checkout's .claude/scripts copy, pinned with --project <main>",
    (id) => {
      for (const installed of [false, true]) {
        if (installed) recordInstalledPlugin(home);
        const res = protectedCommandWithWhy(main, id, "", { env: docker() });
        const script = path.join(main, ".claude", "scripts", "maestro-task-status.cjs");
        expect(res.text).toBe(`node ${script} --project ${main} ${id}`);
        expect(res.why).toBeNull();
        expect(res.text).not.toContain(PLUGIN_ROOT);
      }
    }
  );

  it("appends the arguments after the pinned subcommand", () => {
    const text = protectedCommandFor(main, "worktree", "'001-a.md'", { env: docker() });
    expect(text.endsWith(`--project ${main} worktree '001-a.md'`)).toBe(true);
    expect(text.startsWith("! ")).toBe(false);
  });

  // 407: the marker is read one way (isContainerWorker, trimmed and lowercased): `host`, empty and unset
  // keep the host text; `Docker` and ` docker ` are the same worker as `docker`.
  it("a runtime that is not docker, read as isContainerWorker reads it, keeps the host text", () => {
    recordInstalledPlugin(home);
    const hostText = protectedCommandFor(main, "worktree", "", { env: envFor() });
    expect(hostText.startsWith("! ")).toBe(true);
    for (const runtime of ["host", ""]) {
      expect(protectedCommandFor(main, "worktree", "", { env: envFor({ MAESTRO_WORKER_RUNTIME: runtime }) })).toBe(
        hostText
      );
    }
  });

  it("Docker and ' docker ' get the worker text, as docker does (407)", () => {
    recordInstalledPlugin(home);
    const workerText = protectedCommandFor(main, "worktree", "", { env: docker() });
    for (const runtime of ["Docker", " docker "]) {
      expect(protectedCommandFor(main, "worktree", "", { env: envFor({ MAESTRO_WORKER_RUNTIME: runtime }) })).toBe(
        workerText
      );
    }
  });
});

describe("every other id prints byte-identical in a Docker worker (324)", () => {
  const others = [
    "approve",
    "approval-escalate",
    "approval-check",
    "finish-worker",
    "docker-merge",
    "render",
    "install",
    "agent-forks-update",
    "worker-worktree",
    "merge",
    "rebase",
    "switch-back",
    "uninstall",
  ] as const;

  it.each(others)("%s, with a protected copy, entry absent and present", (id) => {
    recordInstalledPlugin(home);
    const before = protectedCommandFor(main, id, "--x", { env: envFor() });
    expect(protectedCommandFor(main, id, "--x", { env: docker() })).toBe(before);
    writeExclusions();
    expect(protectedCommandFor(main, id, "--x", { env: docker() })).toBe(
      protectedCommandFor(main, id, "--x", { env: envFor() })
    );
  });

  it.each(others)("%s, with no protected copy (the project copy with `! `)", (id) => {
    const text = protectedCommandFor(main, id, "", { env: docker() });
    expect(text).toBe(protectedCommandFor(main, id, "", { env: envFor() }));
    expect(text.startsWith("! ")).toBe(true);
  });
});

describe("the host is unchanged (324)", () => {
  it.each([["worktree"], ["freeform-check"]] as const)("%s: entry absent prints `! `, entry present does not", (id) => {
    recordInstalledPlugin(home);
    const script = path.join(PLUGIN_ROOT, "scripts", "maestro-task-status.cjs");
    const bare = `node ${script} --project ${main} ${id}`;
    expect(protectedCommandFor(main, id, "", { env: envFor() })).toBe(`! ${bare}`);
    writeExclusions();
    expect(protectedCommandFor(main, id, "", { env: envFor() })).toBe(bare);
  });
});

describe("the printed worktree line, run in a Docker worker, adopts its worktree (324)", () => {
  function git(cwd: string, ...args: string[]): string {
    return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  }

  it("runs as printed, points at the existing task worktree and creates no second one", async () => {
    const root = path.join(tmp, "repo");
    const wt = path.join(tmp, "repo-task-002");
    const session = "sess-324-docker";
    fs.mkdirSync(root, { recursive: true });
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(tmp, "report-defaults.sqlite"),
      path.join(tmp, "project-tags.sqlite"),
      path.join(tmp, "handoff-defaults.sqlite")
    );
    fs.mkdirSync(path.join(root, ".claude/maestro-tasks"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude/maestro-tasks/002-b.md"), "# 002-b.md\n\n## Blocked by\n\nNone\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    const live = path.join(root, ".claude/maestro_sessions", session);
    fs.mkdirSync(live, { recursive: true });
    fs.writeFileSync(path.join(live, "log.jsonl"), '{"kind":"tool_call"}\n');

    const env = (runtime?: string): NodeJS.ProcessEnv => {
      const e: NodeJS.ProcessEnv = {
        ...process.env,
        CLAUDE_PROJECT_DIR: root,
        HOME: home,
        CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
        CLAUDE_CODE_SESSION_ID: session,
        GIT_AUTHOR_NAME: "t",
        GIT_AUTHOR_EMAIL: "t@t",
        GIT_COMMITTER_NAME: "t",
        GIT_COMMITTER_EMAIL: "t@t",
      };
      delete e.MAESTRO_WORKER_RUNTIME;
      if (runtime) e.MAESTRO_WORKER_RUNTIME = runtime;
      return e;
    };
    const status = path.join(root, ".claude/scripts/maestro-task-status.cjs");
    const run = (args: string[], runtime?: string, cwd = root) => {
      const r = runScript(args, { encoding: "utf8", env: env(runtime), cwd });
      return { code: r.status ?? -1, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
    };

    // The worker's worktree exists already (the host prepared it before the container started).
    expect(run([status, "claim", "002-b.md"]).code).toBe(0);
    const made = run([status, "worktree", "002-b.md"], "docker");
    expect(made.code, made.out).toBe(0);
    expect(fs.existsSync(wt), made.out).toBe(true);
    const before = git(root, "worktree", "list", "--porcelain");

    const printed = run([status, "excluded", "worktree", "002-b.md"], "docker");
    expect(printed.code, printed.out).toBe(0);
    const line = printed.out.trim();
    expect(line.startsWith("! ")).toBe(false);
    expect(line).toBe(`node ${status} --project ${root} worktree '002-b.md' --session '${session}'`);

    // No word here needs the shell: only the appended task file is quoted.
    const [node, ...args] = line.split(" ").map((w) => w.replace(/^'(.*)'$/, "$1"));
    expect(node).toBe("node");
    const adopted = run(args, "docker", wt);
    expect(adopted.code, adopted.out).toBe(0);
    expect(adopted.out).toContain(wt);
    expect(git(root, "worktree", "list", "--porcelain")).toBe(before);
  });
});

describe("criterion 3 and freeform-check end to end in a Docker worker (324)", () => {
  let root: string;
  let base3: string;
  let shipped: string;
  const session = "sess-324-freeform";

  beforeAll(async () => {
    base3 = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "p324f-")));
    root = path.join(base3, "repo");
    const h = path.join(base3, "home");
    fs.mkdirSync(h, { recursive: true });
    fs.mkdirSync(root, { recursive: true });
    const g = (...a: string[]) =>
      execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: root, stdio: "ignore" });
    g("init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(base3, "report-defaults.sqlite"),
      path.join(base3, "project-tags.sqlite"),
      path.join(base3, "handoff-defaults.sqlite")
    );
    fs.writeFileSync(path.join(root, ".gitignore"), ".claude/\n");
    g("add", "-A");
    g("commit", "-q", "-m", "init");
    g("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    shipped = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, ".claude-plugin", "plugin.json"), "utf8")).version;
  });
  afterAll(() => fs.rmSync(base3, { recursive: true, force: true }));

  it("the printed script is the project's own copy, and maestro.json stamps the shipped runtime version", () => {
    const cfg = JSON.parse(fs.readFileSync(path.join(root, ".claude", "maestro.json"), "utf8"));
    expect(cfg.runtimeVersion).toBe(shipped);
    const text = protectedCommandFor(root, "freeform-check", "", {
      env: {
        HOME: path.join(base3, "home"),
        CLAUDE_CONFIG_DIR: path.join(base3, "home", ".claude"),
        MAESTRO_WORKER_RUNTIME: "docker",
      },
    });
    const copy = path.join(root, ".claude", "scripts", "maestro-task-status.cjs");
    expect(text).toBe(`node ${copy} --project ${fs.realpathSync(root)} freeform-check`);
    expect(fs.existsSync(copy)).toBe(true);
    expect(text).not.toContain(PLUGIN_ROOT);
  });

  it("the printed freeform-check line, run as printed in the worker, creates this session's freeform worktree", () => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      CLAUDE_PROJECT_DIR: root,
      HOME: path.join(base3, "home"),
      CLAUDE_CONFIG_DIR: path.join(base3, "home", ".claude"),
      CLAUDE_CODE_SESSION_ID: session,
      MAESTRO_WORKER_RUNTIME: "docker",
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@t",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@t",
    };
    const line = protectedCommandFor(root, "freeform-check", "", { env }).replace(/^node /, "");
    const parts = line.split(" ");
    const script = parts[0]!;
    const rest = parts.slice(1);
    const r = runScript([script, ...rest.slice(2)], { encoding: "utf8", env, cwd: root });
    const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    expect(r.status, out).toBe(0);
    const wts = execFileSync("git", ["worktree", "list", "--porcelain"], { cwd: root, encoding: "utf8" });
    expect(wts.split("\n").filter((l) => l.startsWith("worktree ")).length, out).toBe(2);
    expect(wts).toContain("-freeform-");
  });
});
