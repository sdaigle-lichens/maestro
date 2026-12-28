// scripts/refresh-runtime.mjs: the one command that refreshes this repo's tracked runtime.
// Order is the contract (libs, then the install that copies mirrors and syncs STEPS and settings,
// then the HANDOFFS render), and a failing step must stop the chain.

import { describe, it, expect, afterEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { syncManagedRegions } from "../../src/core/skill-regions.js";
import { APPROVAL_DENY_RULES, RETIRED_HOOK_SCRIPTS } from "../../src/core/install.js";
import { registersMaestroHooks } from "../../src/core/hook-delivery.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { PLUGIN_ROOT, pluginVersion } from "../helpers/protected-copy.js";

// @ts-expect-error plain .mjs script with no type declarations
import { refresh, refreshSteps, REFRESH_COMMAND, stripMaestroHooks } from "../../../../scripts/refresh-runtime.mjs";
import { REFRESH_COMMAND as TEST_COMMAND, staleMirrors, describeStale } from "../helpers/mirror-parity.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

describe("refresh-runtime script", () => {
  it("runs the libs build, then the install, then the render, in that order", () => {
    const names = refreshSteps(ROOT).map((s: { args: string[] }) => path.basename(s.args[0]));
    expect(names).toEqual(["build-plugin-libs.mjs", "maestro-install.js", "maestro-render-orchestrator.cjs"]);
  });

  it("names the same command the parity messages name", () => {
    expect(REFRESH_COMMAND).toBe(TEST_COMMAND);
  });

  it("stops at the first failing step and returns its status", () => {
    const calls: string[] = [];
    const run = (_cmd: string, args: string[]) => {
      calls.push(path.basename(args[0]));
      return { status: calls.length === 2 ? 3 : 0 };
    };
    expect(refresh(ROOT, run)).toBe(3);
    expect(calls).toEqual(["build-plugin-libs.mjs", "maestro-install.js"]);
  });

  it("returns 0 when every step succeeds", () => {
    // A temp root, never ROOT: the strip step rewrites <root>/.claude/settings.json, and the tracked one must stay put.
    const root = scratch();
    expect(refresh(root, () => ({ status: 0 }))).toBe(0);
  });

  it("maps a null exit status (killed step) to 1 and skips the rest", () => {
    const calls: number[] = [];
    expect(refresh(ROOT, () => (calls.push(1), { status: null }))).toBe(1);
    expect(calls).toHaveLength(1);
  });
});

describe("stale detection names the one command (negative controls)", () => {
  const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

  it("a stale mirror is reported with the command and no cp line", () => {
    const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/tmp", "mirror-"));
    try {
      fs.mkdirSync(path.join(tmp, "plugin"));
      fs.mkdirSync(path.join(tmp, "proj"));
      fs.writeFileSync(path.join(tmp, "plugin/a.js"), "new");
      fs.writeFileSync(path.join(tmp, "proj/a.cjs"), "old");
      const stale = staleMirrors(path.join(tmp, "plugin"), path.join(tmp, "proj"), [
        { src: "a.js", dest: "a.cjs" },
        { src: "a.js", dest: "gone.cjs" },
      ]);
      expect(stale.map((s) => s.reason)).toEqual(["differs", "missing"]);
      const msg = describeStale(stale);
      expect(msg).toContain("pnpm refresh:runtime");
      expect(msg).not.toContain("cp ");
      expect(describeStale([])).toBe("");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("a tampered STEPS region is detected by the same check parity.test.ts uses", () => {
    const template = read("plugins/maestro/templates/maestro/SKILL.md");
    const installed = read(".claude/skills/maestro/SKILL.md");
    expect(syncManagedRegions(installed, template).text).toBe(installed);
    const stale = installed.replace("<!-- Maestro:STEPS:START -->", "<!-- Maestro:STEPS:START -->\nSTALE LINE");
    expect(stale).not.toBe(installed);
    const { text, missing } = syncManagedRegions(stale, template);
    expect(missing).toEqual([]);
    expect(text === stale).toBe(false);
    expect(text).toBe(installed);
  });
});

// ── 353: the strip keeps Maestro hook registrations out of <root>/.claude/settings.json ──────────
//
// Two causes make the install write the project-local form: an installed plugin copy that lacks one hook
// (`maestro-next-action`, cause 1), and a project-scope install record for ANOTHER path listed before the user
// entry, so a linked worktree gets the project form (cause 2). Both run the REAL installer (maestro-install.js)
// in a throwaway HOME; build and render are stubbed. The copies and records sit under HOME or the temp project,
// outside the repo, except the stale cause-1 copy, which sits in the repo's gitignored node_modules/.cache: a
// copy under /tmp is a folder a sandboxed session can write, so the protected-copy check would refuse it.

const dirsToClean: string[] = [];
afterEach(() => {
  for (const d of dirsToClean.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** A fresh throwaway folder under /tmp/claude-<uid>/ (never the real home). */
function scratch(): string {
  const uidRoot = path.join("/tmp", `claude-${process.getuid?.() ?? 0}`);
  fs.mkdirSync(uidRoot, { recursive: true });
  const base = fs.mkdtempSync(path.join(uidRoot, "maestro-353-"));
  dirsToClean.push(base);
  return base;
}

const SEED_SETTINGS = {
  permissions: { deny: ["Bash(rm -rf /)"] },
  hooks: {
    PreToolUse: [
      {
        matcher: "Bash",
        hooks: [{ type: "command", command: 'node "$CLAUDE_PROJECT_DIR/.claude/hooks/use-just-commands.mjs"' }],
      },
      {
        matcher: "Bash",
        hooks: [{ type: "command", command: 'bash "$CLAUDE_PROJECT_DIR/.claude/scripts/bash-validation.sh"' }],
      },
    ],
  },
};

/** A throwaway HOME with the maestro plugin enabled for the user. */
function makeHome(base: string): string {
  const home = path.join(base, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  fs.writeFileSync(
    path.join(home, ".claude", "settings.json"),
    JSON.stringify({ enabledPlugins: { "maestro@lichens-test": true } })
  );
  return home;
}

/** The pinned env for a run under `home`, with the user's config folder override removed. */
function envFor(home: string): NodeJS.ProcessEnv {
  const env = pinnedEnv(home);
  delete env.CLAUDE_CONFIG_DIR;
  return env;
}

/** Writes `<home>/.claude/plugins/installed_plugins.json` with the given maestro entries, in order. */
function recordPlugin(home: string, entries: Record<string, unknown>[]): void {
  const file = path.join(home, ".claude", "plugins", "installed_plugins.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ version: 2, plugins: { "maestro@lichens-test": entries } }));
}

/** A copy of the plugin whose hooks.json lacks the maestro-next-action registration (cause 1). */
function staleCopy(): string {
  const cache = path.join(ROOT, "node_modules", ".cache");
  fs.mkdirSync(cache, { recursive: true });
  const dir = fs.mkdtempSync(path.join(cache, "maestro-353-stale-plugin-"));
  dirsToClean.push(dir);
  // .mcp.json stays out: Claude Code's sandbox refuses to write a file of that name inside the project (EPERM),
  // and the installer and the hook-delivery check do not read it from the installed copy.
  const mcp = path.join(PLUGIN_ROOT, ".mcp.json");
  fs.cpSync(PLUGIN_ROOT, dir, { recursive: true, filter: (src) => path.resolve(src) !== mcp });
  const file = path.join(dir, "hooks", "hooks.json");
  const hooks = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const event of Object.keys(hooks.hooks)) {
    hooks.hooks[event] = hooks.hooks[event]
      .map((e: { hooks: unknown[] }) => ({
        ...e,
        hooks: e.hooks.filter((h) => !JSON.stringify(h).includes("maestro-next-action")),
      }))
      .filter((e: { hooks: unknown[] }) => e.hooks.length > 0);
  }
  fs.writeFileSync(file, JSON.stringify(hooks, null, 2));
  return dir;
}

/** The repo's plugins folder and the seeded settings, in a folder that is a git checkout of one commit. */
function gitRepo(dir: string, env: NodeJS.ProcessEnv): void {
  fs.mkdirSync(dir, { recursive: true });
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, env, stdio: "ignore" });
  git("init", "-q");
  fs.writeFileSync(path.join(dir, "README.md"), "x\n");
  git("add", "README.md");
  git("commit", "-q", "-m", "init");
}

/** Makes `dir` a runnable runtime root: the plugins folder (linked) and a seeded settings.json. */
function seedRuntime(dir: string): void {
  fs.symlinkSync(path.join(ROOT, "plugins"), path.join(dir, "plugins"));
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".claude", "settings.json"), JSON.stringify(SEED_SETTINGS, null, 2));
}

const settingsPath = (root: string) => path.join(root, ".claude", "settings.json");

/**
 * Runs refresh() on `root`. The install step is the real script, run with the given env; build and render
 * are stubbed to succeed. Returns the status and what the script printed.
 */
function runRefresh(root: string, env: NodeJS.ProcessEnv): { status: number; out: string; err: string } {
  const out: string[] = [];
  const err: string[] = [];
  const outSpy = vi.spyOn(process.stdout, "write").mockImplementation((c: unknown) => (out.push(String(c)), true));
  const errSpy = vi.spyOn(process.stderr, "write").mockImplementation((c: unknown) => (err.push(String(c)), true));
  try {
    const run = (_cmd: string, args: string[], opts: { cwd: string; env: NodeJS.ProcessEnv }) => {
      if (path.basename(args[0]) !== "maestro-install.js") return { status: 0 };
      const r = runScript(args as [string, ...string[]], { cwd: opts.cwd, env: opts.env });
      if (r.status !== 0) err.push(r.stderr);
      return { status: r.status };
    };
    const status: number = refresh(root, run, env);
    return { status, out: out.join(""), err: err.join("") };
  } finally {
    outSpy.mockRestore();
    errSpy.mockRestore();
  }
}

/** The settings after a strip: no Maestro hook, the installer's other edits present, the user's own hook kept. */
function assertStripped(root: string): void {
  const text = fs.readFileSync(settingsPath(root), "utf8");
  const s = JSON.parse(text);
  expect(registersMaestroHooks(s)).toBe(false);
  expect(JSON.stringify(s.hooks ?? {})).not.toMatch(/maestro-[a-z-]+\.(cjs|js)/);
  // The installer's other edits still land.
  expect(s.permissions.deny).toEqual(expect.arrayContaining([...APPROVAL_DENY_RULES, "Bash(rm -rf /)"]));
  expect(s.permissions.allow).toContain("Edit(/.claude/channels/**)");
  expect(text).not.toContain(RETIRED_HOOK_SCRIPTS[0]);
  // The user's own project hook is kept.
  expect(text).toContain("use-just-commands.mjs");
}

describe("refresh strips Maestro hook registrations from settings.json (353)", () => {
  it("is a no-op when there is no settings.json to strip", () => {
    expect(stripMaestroHooks(scratch())).toEqual({ removed: [], why: null });
  });

  it("cause 1: an installed copy lacking one hook: every registration goes, other edits stay, a second run is byte-identical", () => {
    const base = scratch();
    const home = makeHome(base);
    const project = path.join(base, "project");
    gitRepo(project, envFor(home));
    seedRuntime(project);
    recordPlugin(home, [{ scope: "user", installPath: staleCopy(), version: pluginVersion() }]);

    const first = runRefresh(project, envFor(home));
    expect(first.status).toBe(0);
    expect(first.out).toMatch(/removed \d+ Maestro hook registrations from .claude\/settings.json/);
    expect(first.out).toContain("does not deliver");
    expect(first.out).toContain("next-action");
    assertStripped(project);

    const once = fs.readFileSync(settingsPath(project));
    const second = runRefresh(project, envFor(home));
    expect(second.status).toBe(0);
    expect(second.out).toMatch(/removed \d+ Maestro hook registrations/);
    expect(fs.readFileSync(settingsPath(project))).toEqual(once);
  });

  // `356` removed cause 2: main's project-scope record now applies to its linked worktree (recordedInstall), so the
  // install takes the plugin form there and the strip has nothing to remove.
  it("former cause 2 (356): main's project-scope record listed first, run on a linked worktree: plugin form, nothing removed, main untouched", () => {
    const base = scratch();
    const home = makeHome(base);
    const env = envFor(home);
    const main = path.join(base, "main");
    gitRepo(main, env);
    seedRuntime(main);
    const mainBefore = fs.readFileSync(settingsPath(main));
    const wt = path.join(base, "wt");
    execFileSync("git", ["worktree", "add", "-q", "-b", "task-353", wt], { cwd: main, env, stdio: "ignore" });
    seedRuntime(wt);
    recordPlugin(home, [
      { scope: "project", projectPath: main, installPath: PLUGIN_ROOT, version: pluginVersion() },
      { scope: "user", installPath: PLUGIN_ROOT, version: pluginVersion() },
    ]);

    const first = runRefresh(wt, env);
    expect(first.status).toBe(0);
    expect(first.out).not.toContain("removed ");
    assertStripped(wt);
    expect(fs.readFileSync(settingsPath(main))).toEqual(mainBefore);

    const once = fs.readFileSync(settingsPath(wt));
    expect(runRefresh(wt, env).status).toBe(0);
    expect(fs.readFileSync(settingsPath(wt))).toEqual(once);
  });

  it("control: the plugin form delivers every hook, so nothing is removed and no removed line is printed", () => {
    const base = scratch();
    const home = makeHome(base);
    const project = path.join(base, "project");
    gitRepo(project, envFor(home));
    seedRuntime(project);
    recordPlugin(home, [{ scope: "user", installPath: PLUGIN_ROOT, version: pluginVersion() }]);

    const r = runRefresh(project, envFor(home));
    expect(r.status).toBe(0);
    expect(r.out).not.toContain("removed ");
    assertStripped(project);
  });
});
