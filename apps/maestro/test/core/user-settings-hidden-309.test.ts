// `309` through the REAL scripts: a sandboxed command cannot see ~/.claude/settings.json when the sandbox
// hides it, and reads ENOENT. Three readers must tell that apart from "absent":
//   - `maestro-task-status.cjs user-settings` (the per-file rule; `absent` only when the MAIN checkout's
//     settings.local.json lists the file in sandbox.filesystem.allowRead, the `--user-settings` opt-in);
//   - `worker-worktree` (the advance-branch helper is never granted while any user settings file is hidden);
//   - `maestro-worker-runtime.cjs` (`image`, `--print-tag` and `run` refuse; `prune` keeps every image).
// The sandbox signal is SANDBOX_RUNTIME=1, the variable 306's isSandboxed reads. HOME is a temp folder, so
// the files are really missing; nothing is mocked. The opt-in is applied by the real sandbox-allow script.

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
import { pinnedEnv } from "../helpers/env.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESSION = "sess-user-settings-309";
const HELPER = "maestro-advance-branch.cjs";
const ALLOW = path.join(PLUGIN_ROOT, "scripts", "maestro-sandbox-allow.cjs");
const WORKER = path.join(PLUGIN_ROOT, "scripts", "maestro-worker-runtime.cjs");

let tmp: string;
let home: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-309-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  for (const d of ["w", "t"]) fs.mkdirSync(path.join(tmp, d));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const ID = ["-c", "user.email=t@t", "-c", "user.name=t", "-c", "commit.gpgsign=false"];
function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", [...ID, ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

const scriptIn = (dir: string) => path.join(dir, ".claude", "scripts", "maestro-task-status.cjs");
const wtOf = (root: string, n = "001") => path.join(path.dirname(root), `${path.basename(root)}-task-${n}`);
const pluginCache = () => path.join(home, ".claude", "plugins");
const userFile = (name = "settings.json") => path.join(home, ".claude", name);

/** A committed maestro project with the plugin installed under the fake HOME; no worktree yet. */
async function fixture(dirName: string): Promise<string> {
  const root = await fromTemplate("repo", path.join(tmp, "w", dirName), async (r) => {
    fs.mkdirSync(path.join(r, ".claude", "maestro-tasks"), { recursive: true });
    git(r, "init", "-q", "-b", "main");
    writeConfig(r, defaultish);
    await installRuntime(
      r,
      PLUGIN_ROOT,
      path.join(path.dirname(r), "r.sqlite"),
      path.join(path.dirname(r), "p.sqlite"),
      path.join(path.dirname(r), "h.sqlite")
    );
    fs.writeFileSync(path.join(r, "app.txt"), "main\n");
    fs.writeFileSync(path.join(r, ".claude", "maestro-tasks", "001-a.md"), "# a\n\n## Blocked by\n\nNone\n");
    git(r, "add", "-A");
    git(r, "commit", "-q", "-m", "init");
    git(r, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    const epic = path.join(r, ".claude", "scripts", "maestro-epic.cjs");
    runScript([epic, "create", "e1"], { cwd: r, encoding: "utf8", env: env(r) });
    runScript([epic, "link", "e1", "001-a.md"], { cwd: r, encoding: "utf8", env: env(r) });
  });
  // The versioned plugin folder Claude Code would install, named by installed_plugins.json.
  const installPath = path.join(pluginCache(), "cache", "maestro", "maestro", "9.9.9");
  fs.mkdirSync(path.join(installPath, "scripts"), { recursive: true });
  fs.copyFileSync(path.join(PLUGIN_ROOT, "scripts", HELPER), path.join(installPath, "scripts", HELPER));
  fs.writeFileSync(
    path.join(pluginCache(), "installed_plugins.json"),
    JSON.stringify({ version: 2, plugins: { "maestro@maestro": [{ scope: "user", installPath, version: "9.9.9" }] } })
  );
  return root;
}

/** The environment a script sees: sandboxed (SANDBOX_RUNTIME=1) or not, HOME pinned to the temp home. */
function env(root: string, sandboxed = false, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return pinnedEnv(home, {
    CLAUDE_PROJECT_DIR: root,
    CLAUDE_CODE_SESSION_ID: SESSION,
    // The 218 rule refuses a helper the worker can write; the sandbox's own TMPDIR (/tmp/claude-<uid>)
    // holds the fake HOME, so the child's TMPDIR is a folder of the temp tree, as in advance-branch-218.
    TMPDIR: path.join(tmp, "t"),
    ...(sandboxed ? { SANDBOX_RUNTIME: "1" } : {}),
    ...extra,
  });
}

function prepare(root: string, sandboxed: boolean) {
  const res = runScript([scriptIn(root), "worker-worktree", "001-a.md"], {
    cwd: root,
    encoding: "utf8",
    env: env(root, sandboxed),
  });
  return { code: res.status ?? -1, out: res.stdout ?? "", err: res.stderr ?? "" };
}

/** The real opt-in: `maestro-sandbox-allow.cjs --apply --user-settings`, run outside the sandbox. */
function optIn(root: string) {
  const res = runScript([ALLOW, root, "--apply", "--user-settings"], { cwd: root, encoding: "utf8", env: env(root) });
  expect(res.status, res.stderr).toBe(0);
}

function userSettingsState(root: string, sandboxed: boolean, extra: NodeJS.ProcessEnv = {}) {
  const res = runScript([scriptIn(root), "user-settings"], {
    cwd: root,
    encoding: "utf8",
    env: env(root, sandboxed, extra),
  });
  expect(res.status, res.stderr).toBe(0);
  return JSON.parse(res.stdout) as {
    sandboxed: boolean;
    files: { file: string; state: string }[];
    hidden: string[];
  };
}

const excludedOf = (wt: string) => {
  const s = JSON.parse(fs.readFileSync(path.join(wt, ".claude", "settings.local.json"), "utf8"));
  return ((s.sandbox && s.sandbox.excludedCommands) || []) as string[];
};

describe("worker-worktree prepare with the user settings files hidden or granted (309)", () => {
  it("opt-in applied and settings.json grants write to the plugin cache: the helper is refused, with the reason", async () => {
    const root = await fixture("granted");
    optIn(root);
    fs.writeFileSync(userFile(), JSON.stringify({ sandbox: { filesystem: { allowWrite: [pluginCache()] } } }));
    const res = prepare(root, true);
    expect(res.err).toBe("");
    expect(res.out).toContain("is ready");
    expect(excludedOf(wtOf(root)).some((c) => c.includes(HELPER))).toBe(false);
    // The reason names the grant the helper could not be ruled clear of (not a silent omission).
    expect(res.out).toMatch(/advance-branch|advance/i);
  });

  it("opt-in applied and settings.local.json absent: the advance-branch entry is written", async () => {
    const root = await fixture("absent");
    optIn(root);
    // settings.json is also absent; both are covered by the opt-in, so both are really absent.
    const res = prepare(root, true);
    expect(res.out).toContain("is ready");
    expect(
      excludedOf(wtOf(root)).some((c) => c.includes(HELPER)),
      res.out
    ).toBe(true);
  });

  it("no opt-in and the user settings files hidden: no advance-branch entry, the reason, and both remedies", async () => {
    const root = await fixture("hidden");
    const res = prepare(root, true);
    expect(res.out).toContain("is ready");
    expect(excludedOf(wtOf(root)).some((c) => c.includes(HELPER))).toBe(false);
    // Remedy 1: the opt-in, named by its real command. Remedy 2: this prepare command on the host with `!`.
    expect(res.out).toContain("--apply --user-settings");
    expect(res.out).toContain("! node ");
    expect(res.out).toContain("worker-worktree '001-a.md'");
    expect(res.out).toContain(userFile());
    expect(res.out).toContain("host workers");
  });

  it("outside the sandbox the same missing files are absent and the helper is granted, with no hidden-file reason", async () => {
    const root = await fixture("outside");
    const res = prepare(root, false);
    expect(res.out).toContain("is ready");
    expect(res.out).not.toContain("hides");
    expect(res.out).not.toContain("--user-settings");
    expect(
      excludedOf(wtOf(root)).some((c) => c.includes(HELPER)),
      res.out
    ).toBe(true);
  });
});

describe("maestro-task-status.cjs user-settings: the per-file rule and its output (309)", () => {
  it("inside the sandbox with no opt-in, both missing files are hidden", async () => {
    const root = await fixture("state-hidden");
    const out = userSettingsState(root, true);
    expect(out.sandboxed).toBe(true);
    expect(out.files.map((f) => f.state)).toEqual(["hidden", "hidden"]);
    expect(out.hidden).toEqual([userFile("settings.json"), userFile("settings.local.json")]);
  });

  it("inside the sandbox with the opt-in in the main checkout, the missing files are absent", async () => {
    const root = await fixture("state-absent");
    optIn(root);
    const out = userSettingsState(root, true);
    expect(out.files.map((f) => f.state)).toEqual(["absent", "absent"]);
    expect(out.hidden).toEqual([]);
  });

  it("a file that exists and parses is read, whatever the opt-in says", async () => {
    const root = await fixture("state-read");
    fs.writeFileSync(userFile(), JSON.stringify({ enabledPlugins: {} }));
    const out = userSettingsState(root, true);
    expect(out.files[0]).toEqual({ file: userFile("settings.json"), state: "read" });
    expect(out.hidden).toEqual([userFile("settings.local.json")]);
  });

  it("the opt-in in the worktree's own settings copy does not count: only the main checkout's does", async () => {
    const root = await fixture("state-worktree");
    const wt = wtOf(root);
    // Prepare the worktree first (not sandboxed, so it succeeds), then give only the worktree copy the entry.
    expect(prepare(root, false).out).toContain("is ready");
    const local = path.join(wt, ".claude", "settings.local.json");
    const s = JSON.parse(fs.readFileSync(local, "utf8"));
    s.sandbox = {
      ...(s.sandbox || {}),
      filesystem: { allowRead: [userFile("settings.json"), userFile("settings.local.json")] },
    };
    fs.writeFileSync(local, JSON.stringify(s));
    const out = userSettingsState(wt, true, { CLAUDE_PROJECT_DIR: wt });
    expect(out.hidden).toEqual([userFile("settings.json"), userFile("settings.local.json")]);
  });

  it("outside the sandbox every missing file is absent and nothing is hidden", async () => {
    const root = await fixture("state-outside");
    const out = userSettingsState(root, false);
    expect(out.sandboxed).toBe(false);
    expect(out.files.map((f) => f.state)).toEqual(["absent", "absent"]);
    expect(out.hidden).toEqual([]);
  });
});

describe("maestro-worker-runtime.cjs refuses or keeps images while ~/.claude/settings.json is hidden (309)", () => {
  // A docker stub on PATH that logs every call; `image ls` names one image so prune has something to keep.
  function dockerStub(): { bin: string; log: string } {
    const bin = path.join(tmp, "bin");
    fs.mkdirSync(bin, { recursive: true });
    const log = path.join(tmp, "docker.log");
    fs.writeFileSync(
      path.join(bin, "docker"),
      `#!/bin/sh\necho "$@" >> "${log}"\nif [ "$1" = "image" ] && [ "$2" = "ls" ]; then echo "maestro-worker:keep"; fi\nexit 0\n`,
      { mode: 0o755 }
    );
    fs.writeFileSync(path.join(bin, "claude"), `#!/bin/sh\necho "2.1.322 (Claude Code)"\n`, { mode: 0o755 });
    return { bin, log };
  }
  const workerEnv = (root: string, bin: string, sandboxed: boolean) =>
    env(root, sandboxed, { PATH: `${bin}:${process.env.PATH ?? ""}`, TMPDIR: path.join(tmp, "t") });

  it.each([
    ["image", []],
    ["image", ["--print-tag"]],
    ["run", ["--name", "w1", "001-a.md"]],
  ])("%s %s refuses sandboxed with the exact ! command", async (cmd, args) => {
    const root = await fixture(`worker-${cmd}-${args.length}`);
    // The launcher reads the worker token before it looks at the image; a fake one (never printed) is enough to reach the check.
    fs.mkdirSync(path.join(home, ".config", "maestro"), { recursive: true });
    fs.writeFileSync(path.join(home, ".config", "maestro", "worker-token"), "tok-TEST-ONLY-309\n", { mode: 0o600 });
    const { bin, log } = dockerStub();
    const res = runScript([WORKER, cmd, ...args], { cwd: root, encoding: "utf8", env: workerEnv(root, bin, true) });
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain("the sandbox hides");
    expect(res.stderr).toContain(userFile());
    expect(res.stderr).toContain(`! node ${WORKER} ${cmd}`);
    expect(fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "").not.toMatch(/\bbuild\b|\brun\b/);
  });

  it("prune keeps every image while the current tag is unknown (no rmi or image rm)", async () => {
    const root = await fixture("worker-prune");
    const { bin, log } = dockerStub();
    const res = runScript([WORKER, "prune"], { cwd: root, encoding: "utf8", env: workerEnv(root, bin, true) });
    expect(res.status, res.stderr).toBe(0);
    expect(res.stderr).toContain("no image is removed");
    const calls = fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "";
    expect(calls).not.toMatch(/\brmi\b/);
    expect(calls).not.toMatch(/image rm\b/);
  });
});
