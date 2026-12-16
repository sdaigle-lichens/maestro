// 290: Maestro's hooks run only from a file a sandboxed session cannot replace. When the installed maestro
// plugin is protected (289's `protectedPluginCopy`), applies to the project, is enabled and delivers every
// hook, an install registers no Maestro hook in the project's settings and removes the old ones. Each test
// uses its own HOME and CLAUDE_CONFIG_DIR (the plugin record and enabledPlugins live only there).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import {
  hookDelivery,
  linkedWorktrees,
  MAESTRO_HOOK_SCRIPT_NAMES,
  oldFormWorktrees,
  registersMaestroHooks,
  removeMaestroHooks,
  undeliveredHooks,
} from "../../src/core/hook-delivery.js";
import { HOOK_REGISTRATIONS } from "../../src/core/hook-registrations.js";
import type { Settings } from "../../src/core/hook-arbitration.js";
import { installRuntime, installStatus } from "../../src/core/install.js";
import { uninstallRuntime } from "../../src/core/uninstall.js";
import { writeConfig } from "../../src/core/config.js";
import { pluginBehindWarning } from "../../src/core/runtime-version.js";
import {
  containerProjectHooks,
  containerSettingsCopy,
  containerSettingsOverride,
  launchManagedSettingsJson,
  managedSettingsJson,
  secretFileDenyRules,
} from "../../src/core/worker-runtime.js";
import { defaultish } from "./fixtures/configs.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";
import { runScript, runScriptOrThrow } from "../helpers/run-script.js";
import { pinnedEnv } from "../helpers/env.js";

let tmp: string;
let home: string;
let project: string;

const envFor = (extra: Record<string, string> = {}): NodeJS.ProcessEnv => ({
  HOME: home,
  CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
  SANDBOX_RUNTIME: "0",
  ...extra,
});

function enablePlugin(value: unknown = true): void {
  const file = path.join(home, ".claude", "settings.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ enabledPlugins: { "maestro@lichens-test": value } }));
}

const PROJECT_HOOK = (script: string) => `node "$CLAUDE_PROJECT_DIR/.claude/scripts/${script}"`;
const USER_HOOK = { type: "command", command: "node tools/own-hook.js" };

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "p290-")));
  home = path.join(tmp, "home");
  project = path.join(tmp, "project");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(path.join(project, ".claude"), { recursive: true });
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("hookDelivery (290)", () => {
  it("is protected when the recorded user-scope plugin is protected, enabled and delivers every hook", () => {
    recordInstalledPlugin(home);
    enablePlugin();
    const d = hookDelivery(project, { env: envFor() });
    expect(d).toMatchObject({ protected: true, delivery: "plugin", why: null });
    expect(d.pluginRoot).toBe(fs.realpathSync(PLUGIN_ROOT));
  });

  it("stays on the project form, with the reason, when no plugin is installed", () => {
    enablePlugin();
    const d = hookDelivery(project, { env: envFor() });
    expect(d).toMatchObject({ protected: false, delivery: "project", pluginRoot: null });
    expect(d.why).toMatch(/not installed/);
  });

  it("stays on the project form when the plugin is not enabled, or explicitly disabled", () => {
    recordInstalledPlugin(home);
    expect(hookDelivery(project, { env: envFor() }).why).toMatch(/not enabled/);
    enablePlugin(false);
    expect(hookDelivery(project, { env: envFor() })).toMatchObject({ protected: false, delivery: "project" });
  });

  it("stays on the project form for a project-scope install recorded for another project", () => {
    const other = path.join(tmp, "other");
    fs.mkdirSync(other);
    recordInstalledPlugin(home, { projectPath: other });
    enablePlugin();
    const d = hookDelivery(project, { env: envFor() });
    expect(d.protected).toBe(false);
    expect(d.why).toContain(other);
  });

  it("is protected for a project-scope install recorded for this project", () => {
    recordInstalledPlugin(home, { projectPath: project });
    enablePlugin();
    expect(hookDelivery(project, { env: envFor() }).protected).toBe(true);
  });

  it("stays on the project form when a write grant reaches the plugin folder (the copy is not protected)", () => {
    recordInstalledPlugin(home);
    enablePlugin();
    fs.writeFileSync(
      path.join(project, ".claude", "settings.local.json"),
      JSON.stringify({ permissions: { additionalDirectories: [fs.realpathSync(PLUGIN_ROOT)] } })
    );
    expect(hookDelivery(project, { env: envFor() })).toMatchObject({ protected: false, delivery: "project" });
  });
});

describe("undeliveredHooks (290)", () => {
  it("the shipped hooks.json delivers every Maestro hook", () => {
    const hooksJson = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, "hooks", "hooks.json"), "utf8"));
    expect(undeliveredHooks(hooksJson)).toEqual([]);
  });

  it("the shipped hooks.json resolves every script from the plugin root and fires each Maestro hook once per event", () => {
    const hooksJson = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, "hooks", "hooks.json"), "utf8"));
    const seen = new Map<string, number>();
    for (const [event, entries] of Object.entries(hooksJson.hooks as Record<string, any[]>)) {
      for (const entry of entries) {
        for (const h of entry.hooks ?? []) {
          const words = [h.command, ...(h.args ?? [])].join(" ");
          // No hook may resolve through the git root, the working directory or the project.
          expect(words).not.toMatch(/rev-parse|CLAUDE_PROJECT_DIR|\.claude\/scripts/);
          const script = words.match(/maestro-[\w-]+\.(?:js|sh)/)?.[0];
          if (!script) continue;
          const key = `${event}|${entry.matcher ?? ""}|${script}`;
          seen.set(key, (seen.get(key) ?? 0) + 1);
        }
      }
    }
    for (const [key, count] of seen) expect([key, count]).toEqual([key, 1]);
    for (const reg of HOOK_REGISTRATIONS) {
      const stem = reg.script.replace(/\.cjs$/, "");
      const key = [...seen.keys()].find((k) => k.startsWith(`${reg.event}|${reg.matcher}|${stem}.`));
      expect(key, reg.id).toBeDefined();
    }
  });

  it("names a hook whose entry is missing, on another matcher, or run from outside the plugin root", () => {
    const reg = HOOK_REGISTRATIONS[0]!;
    const stem = reg.script.replace(/\.cjs$/, "");
    const entry = (matcher: string, command: string) => ({
      hooks: { [reg.event]: [{ matcher, hooks: [{ type: "command", command }] }] },
    });
    const ok = entry(reg.matcher, `node "\${CLAUDE_PLUGIN_ROOT}/scripts/${stem}.js"`);
    expect(undeliveredHooks(ok, [reg])).toEqual([]);
    expect(undeliveredHooks({}, [reg])).toEqual([reg.id]);
    expect(
      undeliveredHooks(entry(`${reg.matcher}x`, `node "\${CLAUDE_PLUGIN_ROOT}/scripts/${stem}.js"`), [reg])
    ).toEqual([reg.id]);
    expect(
      undeliveredHooks(entry(reg.matcher, `node "$CLAUDE_PROJECT_DIR/.claude/scripts/${stem}.cjs"`), [reg])
    ).toEqual([reg.id]);
  });
});

describe("removeMaestroHooks and registersMaestroHooks (290)", () => {
  it("removes every Maestro registration and keeps the project's own hooks", () => {
    const script = [...MAESTRO_HOOK_SCRIPT_NAMES][0]!;
    const settings = {
      hooks: {
        Stop: [{ hooks: [{ type: "command", command: PROJECT_HOOK(script) }, USER_HOOK] }],
        SessionStart: [{ hooks: [{ type: "command", command: PROJECT_HOOK(script) }] }],
      },
    } as unknown as Settings;
    expect(registersMaestroHooks(settings)).toBe(true);
    expect(removeMaestroHooks(settings).sort()).toEqual([`SessionStart:${script}`, `Stop:${script}`]);
    expect(settings.hooks).toEqual({ Stop: [{ hooks: [USER_HOOK] }] });
    expect(registersMaestroHooks(settings)).toBe(false);
  });

  it("does not count a lookalike or a script outside .claude/scripts as Maestro's", () => {
    const script = [...MAESTRO_HOOK_SCRIPT_NAMES][0]!;
    expect(
      registersMaestroHooks({
        hooks: { Stop: [{ hooks: [{ type: "command", command: `node "$X/.claude/scripts/x-${script}"` }] }] },
      })
    ).toBe(false);
    expect(registersMaestroHooks({ hooks: { Stop: [{ hooks: [{ command: `node ~/bin/${script}` }] }] } })).toBe(false);
    expect(registersMaestroHooks(null)).toBe(false);
  });

  it("oldFormWorktrees lists only the worktrees whose settings still register a Maestro hook", () => {
    const script = [...MAESTRO_HOOK_SCRIPT_NAMES][0]!;
    const old = path.join(tmp, "wt-old");
    const local = path.join(tmp, "wt-local");
    const fresh = path.join(tmp, "wt-new");
    for (const wt of [old, local, fresh]) fs.mkdirSync(path.join(wt, ".claude"), { recursive: true });
    const registering = JSON.stringify({ hooks: { Stop: [{ hooks: [{ command: PROJECT_HOOK(script) }] }] } });
    fs.writeFileSync(path.join(old, ".claude", "settings.json"), registering);
    fs.writeFileSync(path.join(local, ".claude", "settings.local.json"), registering);
    fs.writeFileSync(
      path.join(fresh, ".claude", "settings.json"),
      JSON.stringify({ hooks: { Stop: [{ hooks: [USER_HOOK] }] } })
    );
    expect(oldFormWorktrees([old, local, fresh, path.join(tmp, "missing")])).toEqual([old, local]);
  });
});

describe("pluginBehindWarning (290)", () => {
  it("warns once, naming both versions and the fix, only when the plugin is older than expected", () => {
    const older = pluginBehindWarning("0.16.93", "0.16.92");
    expect(older).toContain("0.16.92");
    expect(older).toContain("0.16.93");
    expect(older).toContain("Update the plugin with /plugin, then /reload-plugins.");
    expect(pluginBehindWarning("0.16.93", "0.16.93")).toBeNull();
    expect(pluginBehindWarning("0.16.92", "0.16.93")).toBeNull();
    expect(pluginBehindWarning(undefined, "0.16.93")).toBeNull();
    expect(pluginBehindWarning("0.16.93", undefined)).toBeNull();
  });
});

describe("the Docker worker's project hooks (290)", () => {
  it("registers every Maestro hook from the read-only main checkout by absolute, quoted path", () => {
    const hooks = containerProjectHooks("/repo it's");
    const commands = Object.values(hooks)
      .flat()
      .flatMap((e) => (e as { hooks: { command: string }[] }).hooks.map((h) => h.command));
    expect(commands).toHaveLength(HOOK_REGISTRATIONS.length);
    for (const reg of HOOK_REGISTRATIONS)
      expect(commands).toContain(`node '/repo it'\\''s/.claude/scripts/${reg.script}'`);
    expect(commands.some((c) => c.includes("rev-parse") || c.includes("CLAUDE_PROJECT_DIR"))).toBe(false);
  });

  it("292: the launch settings carry only herdr's hooks; Maestro's are in the launch's managed settings, beside the baked deny rules", () => {
    const override = JSON.parse(containerSettingsOverride("/repo"));
    expect(JSON.stringify(override)).not.toContain(".claude/scripts/");
    const managed = JSON.parse(launchManagedSettingsJson("/repo"));
    expect(managed.hooks).toEqual(containerProjectHooks("/repo"));
    // everything the image bakes stays: sandbox off, the guardrails exclude and the secret-file deny rules
    const { hooks: _hooks, ...rest } = managed;
    expect(rest).toEqual(JSON.parse(managedSettingsJson()));
    expect(managed.permissions.deny).toEqual(secretFileDenyRules());
  });

  it("containerSettingsCopy strips Maestro's hooks and the read block, keeps the rest, and is null when nothing changes", () => {
    const script = [...MAESTRO_HOOK_SCRIPT_NAMES][0]!;
    const text = JSON.stringify({
      permissions: { allow: ["Bash(ls)"], blockReadsOutsideWorkingDirectories: true },
      hooks: { Stop: [{ hooks: [{ type: "command", command: PROJECT_HOOK(script) }, USER_HOOK] }] },
    });
    const copy = JSON.parse(containerSettingsCopy(text)!);
    expect(copy.permissions).toEqual({ allow: ["Bash(ls)"] });
    expect(copy.hooks).toEqual({ Stop: [{ hooks: [USER_HOOK] }] });
    expect(containerSettingsCopy(JSON.stringify({ permissions: { allow: [] } }))).toBeNull();
    expect(containerSettingsCopy("not json")).toBeNull();
  });
});

describe("an install with the protected plugin (290)", () => {
  const saved: Record<string, string | undefined> = {};
  const KEYS = ["HOME", "CLAUDE_CONFIG_DIR", "SANDBOX_RUNTIME"] as const;

  beforeEach(() => {
    for (const k of KEYS) saved[k] = process.env[k];
    Object.assign(process.env, envFor());
    execFileSync("git", ["init", "-q"], { cwd: project });
    writeConfig(project, defaultish);
  });
  afterEach(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  const install = () =>
    installRuntime(
      project,
      PLUGIN_ROOT,
      path.join(tmp, "report-defaults.sqlite"),
      path.join(tmp, "project-tags.sqlite"),
      path.join(tmp, "handoff-defaults.sqlite")
    );
  const settingsOf = (file: string) => JSON.parse(fs.readFileSync(path.join(project, ".claude", file), "utf8"));

  it("migrates an old-form install: removes Maestro's hooks from both files, keeps the user's, and is idempotent", async () => {
    // First the project form (no plugin recorded yet), plus a hook of the user's own and a moved Maestro hook.
    const first = await install();
    expect(first.hooksProtected).toBe(false);
    expect(registersMaestroHooks(settingsOf("settings.json"))).toBe(true);
    const shared = settingsOf("settings.json");
    shared.hooks.Stop = [...(shared.hooks.Stop ?? []), { hooks: [USER_HOOK] }];
    fs.writeFileSync(path.join(project, ".claude", "settings.json"), JSON.stringify(shared));
    const script = HOOK_REGISTRATIONS[0]!.script;
    const localFile = path.join(project, ".claude", "settings.local.json");
    const local = fs.existsSync(localFile) ? settingsOf("settings.local.json") : {};
    local.hooks = { Stop: [{ hooks: [{ type: "command", command: PROJECT_HOOK(script) }] }] };
    fs.writeFileSync(localFile, JSON.stringify(local));

    recordInstalledPlugin(home);
    enablePlugin();
    expect((await installStatus(project, PLUGIN_ROOT)).stale).toBe(true);

    const second = await install();
    expect(second.hooksProtected).toBe(true);
    expect(second.hooksWhy).toBeNull();
    expect(second.hooksMigrated!.length).toBeGreaterThan(0);
    expect(second.hooksMigrated).toContain(`Stop:${script}`);
    expect(registersMaestroHooks(settingsOf("settings.json"))).toBe(false);
    expect(registersMaestroHooks(settingsOf("settings.local.json"))).toBe(false);
    expect(settingsOf("settings.json").hooks.Stop).toEqual([{ hooks: [USER_HOOK] }]);
    expect(JSON.stringify(settingsOf("settings.json"))).not.toContain(home);

    const status = await installStatus(project, PLUGIN_ROOT);
    expect(status.hooksProtected).toBe(true);
    expect(status.hooksMissing).toEqual([]);
    expect(status.stale).toBe(false);

    const before = fs.readFileSync(path.join(project, ".claude", "settings.json"), "utf8");
    const third = await install();
    expect(third.hooksMigrated).toEqual([]);
    expect(fs.readFileSync(path.join(project, ".claude", "settings.json"), "utf8")).toBe(before);
  });

  it("a fresh protected install registers no Maestro hook, and uninstall still removes a hook left in settings.local.json", async () => {
    recordInstalledPlugin(home);
    enablePlugin();
    const report = await install();
    expect(report.hooksProtected).toBe(true);
    const sharedFile = path.join(project, ".claude", "settings.json");
    if (fs.existsSync(sharedFile)) expect(registersMaestroHooks(settingsOf("settings.json"))).toBe(false);

    const script = HOOK_REGISTRATIONS[0]!.script;
    const localFile = path.join(project, ".claude", "settings.local.json");
    const local = fs.existsSync(localFile) ? settingsOf("settings.local.json") : {};
    local.hooks = { Stop: [{ hooks: [{ type: "command", command: PROJECT_HOOK(script) }, USER_HOOK] }] };
    fs.writeFileSync(localFile, JSON.stringify(local));
    const removed = await uninstallRuntime(project, { pluginRoot: PLUGIN_ROOT });
    expect(removed.hooksRemoved).toContain(`Stop:${script}`);
    expect(settingsOf("settings.local.json").hooks).toEqual({ Stop: [{ hooks: [USER_HOOK] }] });
  });
});

// A real repository with one commit, so `git worktree add` works. Identity is passed inline.
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.email=qa@example.com", "-c", "user.name=qa", ...args], {
    cwd,
    stdio: "ignore",
  });
const initRepo = (dir: string) => {
  git(dir, "init", "-q");
  git(dir, "commit", "-q", "--allow-empty", "-m", "init");
};
const OLD_FORM = (script: string) =>
  JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: PROJECT_HOOK(script) }] }] } });

describe("linkedWorktrees and oldFormWorktrees on a real git worktree (290)", () => {
  it("lists each linked worktree and never the main checkout; nothing outside a repository", () => {
    initRepo(project);
    const wt = path.join(tmp, "wt-task");
    git(project, "worktree", "add", "-q", wt, "-b", "task-290-qa");
    expect(linkedWorktrees(project)).toEqual([fs.realpathSync(wt)]);
    expect(linkedWorktrees(path.join(tmp, "not-a-repo"))).toEqual([]);
  });

  it("finds the old-form linked worktree and not the main checkout that also registers a hook", () => {
    initRepo(project);
    const script = HOOK_REGISTRATIONS[0]!.script;
    const wt = path.join(tmp, "wt-old");
    git(project, "worktree", "add", "-q", wt, "-b", "task-old-290");
    fs.mkdirSync(path.join(wt, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(wt, ".claude", "settings.json"), OLD_FORM(script));
    fs.writeFileSync(path.join(project, ".claude", "settings.json"), OLD_FORM(script));
    expect(oldFormWorktrees(linkedWorktrees(project))).toEqual([fs.realpathSync(wt)]);
  });
});

describe("maestro-install.js JSON summary (290)", () => {
  const INSTALLER = path.join(PLUGIN_ROOT, "scripts", "maestro-install.js");
  const settingsIn = (file: string) => {
    const p = path.join(project, ".claude", file);
    return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : {};
  };
  const runInstaller = () => {
    // The installer writes one JSON line; take the last line in case anything precedes it.
    const stdout = runScriptOrThrow([INSTALLER, project], { encoding: "utf8", env: pinnedEnv(home) });
    return JSON.parse(stdout.trim().split("\n").pop()!);
  };

  beforeEach(() => {
    initRepo(project);
    writeConfig(project, defaultish);
  });

  it("without a plugin: says the hooks are not protected, why, and registers them in the project form", () => {
    const s = runInstaller();
    expect(s).toMatchObject({
      hooksProtected: false,
      hooksDelivery: "project",
      hooksMigrated: [],
      oldFormWorktrees: [],
    });
    expect(s.hooksWhy).toMatch(/not installed/);
    expect(registersMaestroHooks(settingsIn("settings.json"))).toBe(true);
  });

  it("with the protected plugin: registers no Maestro hook, reports the plugin, lists the old-form task worktree, and leaves that worktree alone", () => {
    recordInstalledPlugin(home);
    enablePlugin();
    const script = HOOK_REGISTRATIONS[0]!.script;
    const wt = path.join(tmp, "wt-old");
    git(project, "worktree", "add", "-q", wt, "-b", "task-old-290");
    fs.mkdirSync(path.join(wt, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(wt, ".claude", "settings.json"), OLD_FORM(script));

    const s = runInstaller();
    expect(s).toMatchObject({
      hooksProtected: true,
      hooksDelivery: "plugin",
      hooksWhy: null,
      oldFormWorktrees: [fs.realpathSync(wt)],
    });
    expect(registersMaestroHooks(settingsIn("settings.json"))).toBe(false);
    expect(JSON.stringify(settingsIn("settings.json"))).not.toContain(home);
    // The installer never edits another worktree's settings: it only lists them.
    expect(registersMaestroHooks(JSON.parse(fs.readFileSync(path.join(wt, ".claude", "settings.json"), "utf8")))).toBe(
      true
    );
  });

  it("an update from the project form to the protected plugin migrates once, keeps the project's own hook, and is idempotent", () => {
    const first = runInstaller();
    expect(first.hooksProtected).toBe(false);
    const shared = settingsIn("settings.json");
    shared.hooks.Stop = [...(shared.hooks.Stop ?? []), { hooks: [USER_HOOK] }];
    fs.writeFileSync(path.join(project, ".claude", "settings.json"), JSON.stringify(shared));

    recordInstalledPlugin(home);
    enablePlugin();
    const migrated = runInstaller();
    expect(migrated.hooksProtected).toBe(true);
    expect(migrated.hooksMigrated.length).toBeGreaterThan(0);
    expect(registersMaestroHooks(settingsIn("settings.json"))).toBe(false);
    expect(settingsIn("settings.json").hooks.Stop).toEqual([{ hooks: [USER_HOOK] }]);

    const again = runInstaller();
    expect(again.hooksMigrated).toEqual([]);
    expect(again.hooksProtected).toBe(true);
  });
});

// `290`: the session-start warning comes from the plugin's `.js` copy only. The fixture is a fake plugin
// folder holding the real scripts and a manifest at the version under test.
describe("the session-start plugin-behind warning from the hook script (290)", () => {
  const HEARTBEAT = "maestro-session-heartbeat.js";
  const EXPECTED = "0.16.93";

  function fakePlugin(version: string): string {
    const root = path.join(tmp, `plugin-${version}`);
    fs.cpSync(path.join(PLUGIN_ROOT, "scripts"), path.join(root, "scripts"), { recursive: true });
    fs.mkdirSync(path.join(root, ".claude-plugin"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "maestro", version }));
    return root;
  }

  /** Run one SessionStart through `script` in the project; returns the systemMessage it printed, or null. */
  function sessionStart(script: string): string | null {
    fs.mkdirSync(path.join(project, ".claude"), { recursive: true });
    fs.writeFileSync(
      path.join(project, ".claude", "maestro.json"),
      JSON.stringify({ ...defaultish, runtimeVersion: EXPECTED })
    );
    const r = runScript([script], {
      cwd: project,
      env: pinnedEnv(home),
      input: JSON.stringify({ hook_event_name: "SessionStart", cwd: project }),
    });
    expect(r.status).toBe(0); // a warning never blocks the session
    const out = r.stdout.trim();
    return out ? (JSON.parse(out).systemMessage as string) : null;
  }

  it("warns once, with both versions and the fix, when the plugin is older than the project expects", () => {
    const script = path.join(fakePlugin("0.16.92"), "scripts", HEARTBEAT);
    expect(sessionStart(script)).toBe(pluginBehindWarning(EXPECTED, "0.16.92"));
    expect(sessionStart(script)).toContain("Update the plugin with /plugin, then /reload-plugins.");
  });

  it("prints nothing when the plugin is equal to, or newer than, the project's version", () => {
    expect(sessionStart(path.join(fakePlugin(EXPECTED), "scripts", HEARTBEAT))).toBeNull();
    expect(sessionStart(path.join(fakePlugin("0.16.94"), "scripts", HEARTBEAT))).toBeNull();
  });

  it("never warns from a project's .cjs copy, even when the plugin manifest beside it is older", () => {
    const root = fakePlugin("0.16.92");
    const cjs = path.join(root, "scripts", "maestro-session-heartbeat.cjs");
    fs.copyFileSync(path.join(root, "scripts", HEARTBEAT), cjs);
    expect(sessionStart(cjs)).toBeNull();
  });
});
