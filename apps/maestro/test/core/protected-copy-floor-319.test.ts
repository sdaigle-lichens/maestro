// 319: an installed maestro plugin recorded older than PINNED_COMMANDS_MIN_VERSION (0.16.177 since `426`, the first
// that runs every `--project` command maestro pins to it, `--session` on `worktree` and `freeform-check` included) is no protected copy: no exclusion is written, `ready`'s prepare
// line is the project copy with a `!`, the hooks stay in the project form, and the reason says to update the
// plugin. The printed `!` lines of maestro-sandbox-allow.cjs and maestro-stale-refs.cjs name the protected copy,
// not the folder the script ran from (a plugin installed from a `directory` marketplace runs its skills'
// `${CLAUDE_PLUGIN_ROOT}` commands from its writable source folder). Each test has its own HOME and
// CLAUDE_CONFIG_DIR; the record is written only there.

import { describe, it, expect, beforeEach, beforeAll, afterEach, afterAll, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { installRuntime } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { fromTemplate } from "../helpers/template.js";

import {
  EXCLUDED_IDS,
  PINNED_COMMANDS_MIN_VERSION,
  excludedCommands,
  excludedCommandText,
  isProtectedCopy,
  protectedPluginCopy,
  protectedScriptOr,
  shellWord,
  tooOldForPinnedCommands,
  unprotectedCommandText,
} from "../../src/core/protected-plugin.js";
import { hookDelivery } from "../../src/core/hook-delivery.js";
import { prepareCommandFor } from "../../src/core/epics.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";
import { runScript } from "../helpers/run-script.js";
import { pinnedEnv } from "../helpers/env.js";

vi.setConfig({ testTimeout: 30_000 });

let tmp: string;
let home: string;
let main: string;

const envFor = (extra: Record<string, string> = {}): NodeJS.ProcessEnv => ({
  HOME: home,
  CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
  SANDBOX_RUNTIME: "0",
  ...extra,
});

function enablePlugin(): void {
  const file = path.join(home, ".claude", "settings.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ enabledPlugins: { "maestro@lichens-test": true } }));
}

const realPlugin = () => fs.realpathSync(PLUGIN_ROOT);

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "p319-")));
  home = path.join(tmp, "home");
  main = path.join(tmp, "main");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(path.join(main, ".claude"), { recursive: true });
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("the pinned-commands floor (319)", () => {
  it("is one named version, 0.16.177 (426: the first whose worktree and freeform-check take --session)", () => {
    expect(PINNED_COMMANDS_MIN_VERSION).toBe("0.16.177");
  });

  it("refuses only a version older than the floor; equal, newer and unknown pass", () => {
    expect(tooOldForPinnedCommands("0.16.89")).toMatch(/0\.16\.89 is older than 0\.16\.177/);
    expect(tooOldForPinnedCommands("0.16.105")).toMatch(/0\.16\.105 is older than 0\.16\.177/);
    expect(tooOldForPinnedCommands("0.16.177")).toBeNull();
    expect(tooOldForPinnedCommands("0.17.0")).toBeNull();
    expect(tooOldForPinnedCommands(null)).toBeNull();
  });

  it("an unknown version string is not refused; a pre-release of the floor is older than it, so it is", () => {
    expect(tooOldForPinnedCommands("")).toBeNull();
    expect(tooOldForPinnedCommands("latest")).toBeNull();
    expect(tooOldForPinnedCommands("0.16.177-rc.1")).toMatch(/0\.16\.177-rc\.1 is older than 0\.16\.177/);
  });
});

describe("a record with no usable version is not refused by the floor (319)", () => {
  function recordRaw(extra: Record<string, unknown>): void {
    const file = path.join(home, ".claude", "plugins", "installed_plugins.json");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const entry = { scope: "user", installPath: PLUGIN_ROOT, ...extra };
    fs.writeFileSync(file, JSON.stringify({ version: 2, plugins: { "maestro@lichens-test": [entry] } }));
    enablePlugin();
  }

  it.each([
    ["no version field", {}],
    ["a version that does not parse", { version: "latest" }],
  ])("%s: the copy is protected and the pinned form is used", (_name, extra) => {
    recordRaw(extra);
    expect(isProtectedCopy(protectedPluginCopy(main, { env: envFor() }))).toBe(true);
    const res = excludedCommands(main, { env: envFor() });
    expect(res.needBang).toEqual([]);
    expect(res.entries.map((e) => e.id)).toEqual([...EXCLUDED_IDS]);
  });
});

describe("an installed copy at 0.16.89 is no protected copy (319)", () => {
  beforeEach(() => {
    recordInstalledPlugin(home, { version: "0.16.89" });
    enablePlugin();
  });

  it("protectedPluginCopy: none, and the reason says to update the plugin and reload plugins", () => {
    const copy = protectedPluginCopy(main, { env: envFor() });
    expect(isProtectedCopy(copy)).toBe(false);
    if (isProtectedCopy(copy)) return;
    expect(copy.why).toContain("0.16.89");
    expect(copy.why).toContain("0.16.177");
    expect(copy.why).toMatch(/update the plugin with \/plugin, then run \/reload-plugins/);
    expect(copy.installRoot).toBe(realPlugin());
  });

  it("excludedCommands: no entry, every id for the user's `!`, the same reason", () => {
    const res = excludedCommands(main, { env: envFor() });
    expect(res.entries).toEqual([]);
    expect(res.needBang).toEqual([...EXCLUDED_IDS]);
    expect(res.why).toMatch(/older than 0\.16\.177/);
  });

  it("ready's prepare line is the project copy with a `!`, never the old plugin's script", () => {
    const prev = { HOME: process.env.HOME, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR };
    process.env.HOME = home;
    process.env.CLAUDE_CONFIG_DIR = path.join(home, ".claude");
    try {
      const line = prepareCommandFor("042-task.md", main);
      expect(line.startsWith("! node ")).toBe(true);
      expect(line).toContain(path.join(main, ".claude", "scripts", "maestro-task-status.cjs"));
      expect(line).not.toContain(`${realPlugin()}/scripts/`);
    } finally {
      for (const [k, v] of Object.entries(prev)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it("hookDelivery falls back to the project form with the update reason", () => {
    const d = hookDelivery(main, { env: envFor() });
    expect(d).toMatchObject({ protected: false, delivery: "project", pluginRoot: null });
    expect(d.why).toMatch(/older than 0\.16\.177/);
  });
});

describe.each(["0.16.177", "0.16.180"])("an installed copy at %s is protected (319)", (version) => {
  beforeEach(() => {
    recordInstalledPlugin(home, { version });
    enablePlugin();
  });

  it("protectedPluginCopy and excludedCommands accept it", () => {
    expect(isProtectedCopy(protectedPluginCopy(main, { env: envFor() }))).toBe(true);
    const res = excludedCommands(main, { env: envFor() });
    expect(res.needBang).toEqual([]);
    expect(res.entries.map((e) => e.id)).toEqual([...EXCLUDED_IDS]);
  });

  it("hookDelivery uses the plugin form", () => {
    expect(hookDelivery(main, { env: envFor() })).toMatchObject({ protected: true, delivery: "plugin" });
  });
});

describe("printed `!` lines name the protected copy (319)", () => {
  it("uninstall prints the protected copy's uninstaller with a `!`; with no copy, the no-copy form", () => {
    const none = excludedCommandText(main, "uninstall", { env: envFor() });
    expect(none.text).toBeNull();
    expect(unprotectedCommandText("uninstall", main)).toBe(
      `! node \${CLAUDE_PLUGIN_ROOT}/scripts/maestro-uninstall.js ${main}`
    );
    recordInstalledPlugin(home);
    const r = excludedCommandText(main, "uninstall", { env: envFor() });
    expect(r.text).toBe(`! node ${realPlugin()}/scripts/maestro-uninstall.js ${fs.realpathSync(main)}`);
  });

  it("protectedScriptOr: the copy's script, else the fallback with the reason", () => {
    const none = protectedScriptOr(main, "maestro-stale-refs.cjs", "/fallback.cjs", { env: envFor() });
    expect(none).toMatchObject({ file: "/fallback.cjs", protected: false });
    expect(none.why).toMatch(/not installed/);
    recordInstalledPlugin(home, { version: "0.16.89" });
    const old = protectedScriptOr(main, "maestro-stale-refs.cjs", "/fallback.cjs", { env: envFor() });
    expect(old).toMatchObject({ file: "/fallback.cjs", protected: false });
    expect(old.why).toMatch(/older than 0\.16\.177/);
    recordInstalledPlugin(home);
    expect(protectedScriptOr(main, "maestro-stale-refs.cjs", "/fallback.cjs", { env: envFor() })).toEqual({
      file: path.join(realPlugin(), "scripts", "maestro-stale-refs.cjs"),
      protected: true,
      why: null,
    });
  });

  // The script runs from a writable copy of the plugin's scripts (the source folder of a `directory`
  // marketplace), while installed_plugins.json records the protected copy.
  function writableScripts(): string {
    const dir = path.join(tmp, "source", "scripts");
    fs.cpSync(path.join(PLUGIN_ROOT, "scripts"), dir, { recursive: true });
    return dir;
  }

  it("maestro-sandbox-allow.cjs: apply, remove and decline commands name the protected copy, not the script's folder", () => {
    const scripts = writableScripts();
    recordInstalledPlugin(home);
    const res = runScript([path.join(scripts, "maestro-sandbox-allow.cjs"), main], {
      encoding: "utf8",
      env: pinnedEnv(home, { CLAUDE_CONFIG_DIR: path.join(home, ".claude") }),
    });
    const out = JSON.parse(res.stdout);
    const copy = path.join(realPlugin(), "scripts", "maestro-sandbox-allow.cjs");
    expect(out.commandsProtected).toBe(true);
    expect(out.commandsWhy).toBeNull();
    for (const text of [
      out.applyCommand,
      out.removeCommand,
      out.herdr.declineCommand,
      out.userSettings.declineCommand,
      out.userSettings.applyCommand,
    ]) {
      expect(text.startsWith(`node ${copy} `)).toBe(true);
      expect(text).not.toContain(scripts);
    }
  });

  it("maestro-sandbox-allow.cjs: an installed copy at 0.16.89 falls back to the script's own path and says why", () => {
    const scripts = writableScripts();
    recordInstalledPlugin(home, { version: "0.16.89" });
    const res = runScript([path.join(scripts, "maestro-sandbox-allow.cjs"), main], {
      encoding: "utf8",
      env: pinnedEnv(home, { CLAUDE_CONFIG_DIR: path.join(home, ".claude") }),
    });
    const out = JSON.parse(res.stdout);
    expect(out.commandsProtected).toBe(false);
    expect(out.commandsWhy).toMatch(/older than 0\.16\.177/);
    expect(out.excludedWhy).toMatch(/older than 0\.16\.177/);
    expect(out.applyCommand.startsWith(`node ${path.join(scripts, "maestro-sandbox-allow.cjs")} `)).toBe(true);
  });

  it("maestro-sandbox-allow.cjs --print uninstall prints the protected copy's line", () => {
    const scripts = writableScripts();
    recordInstalledPlugin(home);
    const res = runScript([path.join(scripts, "maestro-sandbox-allow.cjs"), main, "--print", "uninstall"], {
      encoding: "utf8",
      env: pinnedEnv(home, { CLAUDE_CONFIG_DIR: path.join(home, ".claude") }),
    });
    expect(res.stdout.trim()).toBe(`! node ${realPlugin()}/scripts/maestro-uninstall.js ${fs.realpathSync(main)}`);
  });

  it("maestro-sandbox-allow.cjs --print uninstall: a folder with a dollar sign reaches the user's shell intact", () => {
    const scripts = writableScripts();
    const dir = path.join(tmp, "uninstall $HOME");
    fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
    recordInstalledPlugin(home);
    const res = runScript([path.join(scripts, "maestro-sandbox-allow.cjs"), dir, "--print", "uninstall"], {
      encoding: "utf8",
      env: pinnedEnv(home, { CLAUDE_CONFIG_DIR: path.join(home, ".claude") }),
    });
    expect(shellArgs(res.stdout.trim())).toEqual([
      path.join(realPlugin(), "scripts", "maestro-uninstall.js"),
      fs.realpathSync(dir),
    ]);
  });

  it("maestro-stale-refs.cjs: under hidden user settings the re-check command takes the no-copy path", () => {
    const scripts = writableScripts();
    recordInstalledPlugin(home);
    // The re-check command is printed only when the sandbox hides a user settings file, and a hidden file is
    // itself no protected copy (`309`, fail closed): the line takes the no-copy path, the script that ran.
    fs.writeFileSync(
      path.join(main, ".claude", "maestro.json"),
      JSON.stringify({ version: 3, start_skills: { maestro: ["maestro:confidence-check"] } })
    );
    const res = runScript([path.join(scripts, "maestro-stale-refs.cjs"), main], {
      encoding: "utf8",
      env: pinnedEnv(home, { CLAUDE_CONFIG_DIR: path.join(home, ".claude"), SANDBOX_RUNTIME: "1" }),
    });
    const out = JSON.parse(res.stdout);
    expect(out.unconfirmedNote).toContain(
      `! node ${shellWord(path.join(scripts, "maestro-stale-refs.cjs"))} ${shellWord(main)}`
    );
  });

  // The words a shell reads from a printed `!` command after `node`: what the user's shell would pass as argv.
  function shellArgs(cmd: string): string[] {
    const rest = cmd.replace(/^! /, "").replace(/^node /, "");
    return execFileSync("/bin/sh", ["-c", `printf '%s\\n' ${rest}`], { encoding: "utf8" })
      .split("\n")
      .slice(0, -1);
  }

  it("maestro-sandbox-allow.cjs: a project folder with a space and a dollar sign is passed to the user's shell intact", () => {
    const dir = path.join(tmp, "my project $HOME");
    fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
    recordInstalledPlugin(home);
    const res = runScript([path.join(PLUGIN_ROOT, "scripts", "maestro-sandbox-allow.cjs"), dir], {
      encoding: "utf8",
      env: pinnedEnv(home, { CLAUDE_CONFIG_DIR: path.join(home, ".claude") }),
    });
    const out = JSON.parse(res.stdout);
    const copy = path.join(realPlugin(), "scripts", "maestro-sandbox-allow.cjs");
    expect(shellArgs(out.applyCommand)).toEqual([copy, fs.realpathSync(dir), "--apply"]);
  });

  it("maestro-stale-refs.cjs: the re-check line is passed to the user's shell intact for a folder with a dollar sign", () => {
    const dir = path.join(tmp, "stale $HOME");
    fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, ".claude", "maestro.json"),
      JSON.stringify({ version: 3, start_skills: { maestro: ["maestro:confidence-check"] } })
    );
    recordInstalledPlugin(home);
    const res = runScript([path.join(PLUGIN_ROOT, "scripts", "maestro-stale-refs.cjs"), dir], {
      encoding: "utf8",
      env: pinnedEnv(home, { CLAUDE_CONFIG_DIR: path.join(home, ".claude"), SANDBOX_RUNTIME: "1" }),
    });
    const out = JSON.parse(res.stdout);
    const m = /! (node .+)$/m.exec(out.unconfirmedNote);
    expect(m, out.unconfirmedNote).not.toBeNull();
    const copy = path.join(realPlugin(), "scripts", "maestro-stale-refs.cjs");
    expect(shellArgs(m![1])).toEqual([copy, fs.realpathSync(dir)]);
  });
});

// A real project with the plugin installed under a fake HOME, its record set per test: `ready` and
// `worker-worktree` run for real (the 309 fixture, built once for this file).
describe("ready and worker-worktree in a project whose installed copy is too old (319)", () => {
  const GIT = ["-c", "user.email=t@t", "-c", "user.name=t", "-c", "commit.gpgsign=false"];
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", [...GIT, ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  let base: string;
  let fhome: string;
  let root: string;
  const fenv = (): NodeJS.ProcessEnv =>
    pinnedEnv(fhome, {
      CLAUDE_PROJECT_DIR: root,
      CLAUDE_CODE_SESSION_ID: "sess-319-ready",
      CLAUDE_CONFIG_DIR: path.join(fhome, ".claude"),
      TMPDIR: path.join(base, "t"),
    });

  beforeAll(async () => {
    base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "p319-fx-")));
    fhome = path.join(base, "home");
    fs.mkdirSync(path.join(fhome, ".claude"), { recursive: true });
    fs.mkdirSync(path.join(base, "t"));
    root = await fromTemplate("repo-319-ready", path.join(base, "w", "r"), async (r) => {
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
      runScript([epic, "create", "e1"], { cwd: r, encoding: "utf8", env: pinnedEnv(fhome, { CLAUDE_PROJECT_DIR: r }) });
      runScript([epic, "link", "e1", "001-a.md"], {
        cwd: r,
        encoding: "utf8",
        env: pinnedEnv(fhome, { CLAUDE_PROJECT_DIR: r }),
      });
    });
  });
  afterAll(() => fs.rmSync(base, { recursive: true, force: true }));

  it("at 0.16.89: ready's prepare line is the project copy with a `!`, never the installed copy's path", () => {
    recordInstalledPlugin(fhome, { version: "0.16.89" });
    const res = runScript([path.join(root, ".claude", "scripts", "maestro-epic.cjs"), "ready", "e1"], {
      cwd: root,
      encoding: "utf8",
      env: fenv(),
    });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain(`1. prepare (`);
    expect(res.stdout).toContain(`: ! node ${root}/.claude/scripts/maestro-task-status.cjs`);
    expect(res.stdout).not.toContain(realPlugin());
  });

  // Acceptance (319): `ready` gives the update-the-plugin message at 0.16.89. Its prepare line carries none today.
  it("at 0.16.89: ready's output says to update the plugin and reload plugins", () => {
    recordInstalledPlugin(fhome, { version: "0.16.89" });
    const res = runScript([path.join(root, ".claude", "scripts", "maestro-epic.cjs"), "ready", "e1"], {
      cwd: root,
      encoding: "utf8",
      env: fenv(),
    });
    expect(res.stdout).toMatch(/0\.16\.89 is older than 0\.16\.177/);
    expect(res.stdout).toMatch(/update the plugin with \/plugin, then run \/reload-plugins/);
  });

  // Last: this run creates the task's worktree. The advance helper is not granted from the too-old copy.
  it("at 0.16.89: worker-worktree grants no advance helper from the old copy and says why", () => {
    recordInstalledPlugin(fhome, { version: "0.16.89" });
    const res = runScript(
      [path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), "worker-worktree", "001-a.md"],
      {
        cwd: root,
        encoding: "utf8",
        env: fenv(),
      }
    );
    const text = `${res.stdout}${res.stderr}`;
    expect(text).toMatch(/0\.16\.89 is older than 0\.16\.177/);
    expect(text).not.toContain(realPlugin());
    const local = path.join(base, "w", "r-task-001", ".claude", "settings.local.json");
    const granted = fs.existsSync(local) ? fs.readFileSync(local, "utf8") : "";
    expect(granted).not.toContain("maestro-advance-branch.cjs");
  });
});

// `319` part (c): every `!` line the install, update and uninstall skills hand the user is taken from a script's
// printed output (the protected installed copy when `commandsProtected` is true, else the no-copy line with
// `commandsWhy`), never built from ${CLAUDE_PLUGIN_ROOT} or ${CLAUDE_SKILL_DIR}: a plugin installed from a
// `directory` marketplace resolves those to its writable source folder. Static over the skill text; the script
// output those lines come from is tested above.
describe("the install, update and uninstall skills take every `!` line from script output (319)", () => {
  const SKILLS = ["maestro-install", "maestro-update", "maestro-uninstall"];
  const skill = (name: string) => fs.readFileSync(path.join(PLUGIN_ROOT, "skills", name, "SKILL.md"), "utf8");
  // A `!` line that hands the user a command starting with ${CLAUDE_PLUGIN_ROOT} or ${CLAUDE_SKILL_DIR}, optionally
  // in backticks and with the script path quoted.
  const BANG_FROM_PLUGIN = /!\s*`?node\s+"?\$\{CLAUDE_(?:PLUGIN_ROOT|SKILL_DIR)\}/;

  it("the bang-line check catches a line built from the plugin folder (self-check of the pattern)", () => {
    expect(BANG_FROM_PLUGIN.test("! node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-sandbox-allow.cjs . --apply")).toBe(
      true
    );
    expect(BANG_FROM_PLUGIN.test('`! node "${CLAUDE_SKILL_DIR}/../../scripts/maestro-uninstall.js" .`')).toBe(true);
    expect(BANG_FROM_PLUGIN.test("node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-sandbox-allow.cjs .")).toBe(false);
    expect(BANG_FROM_PLUGIN.test("! node <protected copy>/scripts/maestro-uninstall.js .")).toBe(false);
  });

  it.each(SKILLS)("%s hands the user no `!` line built from the plugin folder", (name) => {
    expect(skill(name)).not.toMatch(BANG_FROM_PLUGIN);
  });

  it.each(SKILLS)("%s takes a `!` line's command, and the no-copy reason, from the script's output fields", (name) => {
    const t = skill(name);
    expect(t).toMatch(/commandsProtected/);
    expect(t).toMatch(/commandsWhy/);
  });

  it.each(["maestro-install", "maestro-update"])(
    "%s states that its `!` lines come from script output, never from ${CLAUDE_PLUGIN_ROOT}",
    (name) => {
      expect(skill(name)).toMatch(
        /`!` line comes from (?:the script's|a script's) output, never from `\$\{CLAUDE_PLUGIN_ROOT\}`/
      );
    }
  );

  it("uninstall gives its `!` line from the --print uninstall and --remove --dry-run output", () => {
    const t = skill("maestro-uninstall");
    expect(t).toMatch(/--print uninstall/);
    expect(t).toMatch(/`! <removeCommand>`/);
  });
});

// 334: the rewrite of the install skill must keep the guidance the old text stated: a user is told that anything beyond the seed is edited on the canvas or by hand, then
// /maestro-update. Static over the skill text (plus its references/ file, where the rewrite may have moved it).
describe("the install skill keeps its re-run and not-an-editor guarantees (334)", () => {
  const installText = [
    fs.readFileSync(path.join(PLUGIN_ROOT, "skills", "maestro-install", "SKILL.md"), "utf8"),
    fs.readFileSync(path.join(PLUGIN_ROOT, "skills", "maestro-install", "references", "installer-writes.md"), "utf8"),
  ].join("\n");

  it("the install skill says that anything beyond the seed is not edited by the installer", () => {
    expect(installText).toMatch(/not an editor/i);
  });
});
