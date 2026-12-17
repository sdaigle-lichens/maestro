// `306`: inside Claude Code's Bash sandbox (SANDBOX_RUNTIME=1) the user's ~/.claude/settings.json is
// hidden and reads as ENOENT. For a plugin installed_plugins.json records at user scope, that missing
// file must count as unreadable: its skills go to `unconfirmed` with a note naming the `!` command that
// checks for certain, never to `dangling`. Outside the sandbox, or for a plugin with no user-scope
// install record, or one a readable settings file switches off, nothing changes.
//
// Every case pins the sandbox signal itself (the `sandboxed` option, a stubbed env, or the spawned
// script's env), so the suite gives the same answer inside and outside the sandbox.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { pinnedEnv } from "../helpers/env.js";
import {
  findStaleSkillRefs,
  isSandboxed,
  readSkillSettings,
  readSkillSources,
  seedSkillsFor,
  whyUnavailable,
} from "../../src/core/skill-availability.js";
import { runScript } from "../helpers/run-script.js";
import { shellWord } from "../../src/core/protected-plugin.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(here, "../../../../plugins/maestro/scripts/maestro-stale-refs.cjs");

const LAND = "maestro:land-the-task";
const PR = "git:create-pr";
const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
const itUnlessRoot = isRoot ? it.skip : it;

let tmp: string;
let home: string;
let project: string;
let userSettings: string;
let projectSettings: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "stale-sandbox-306-"));
  home = path.join(tmp, "home");
  project = path.join(tmp, "project");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  fs.mkdirSync(path.join(project, ".claude"), { recursive: true });
  userSettings = path.join(home, ".claude", "settings.json");
  projectSettings = path.join(project, ".claude", "settings.json");
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const file of [userSettings, projectSettings]) {
    try {
      fs.chmodSync(file, 0o644);
    } catch {
      /* not created by this case */
    }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
});

function writeJson(file: string, body: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof body === "string" ? body : JSON.stringify(body));
}

/** An installed plugin on disk, recorded in installed_plugins.json with `scope`, shipping `skills`. */
function installPlugin(key: string, skills: string[], scope: "user" | "project" = "user"): void {
  const installPath = path.join(home, ".claude", "plugins", "cache", key.replace("@", "-"));
  for (const s of skills) writeJson(path.join(installPath, "skills", s, "SKILL.md"), `---\nname: ${s}\n---\n`);
  const file = path.join(home, ".claude", "plugins", "installed_plugins.json");
  let existing: { version: number; plugins: Record<string, unknown[]> } = { version: 2, plugins: {} };
  try {
    existing = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    // first plugin
  }
  const record = scope === "user" ? { scope, installPath } : { scope, projectPath: project, installPath };
  existing.plugins[key] = [record];
  writeJson(file, existing);
}

/** The code-graph report's two references, both from plugins installed at user scope. */
function installBoth(scope: "user" | "project" = "user"): void {
  installPlugin("maestro@maestro", ["land-the-task"], scope);
  installPlugin("git@lichens-ai-dev-tools", ["create-pr"], scope);
}

const cfg = { version: 3, landing_skill: LAND, pr_skill: PR };

function writeCfg(body: unknown = cfg): void {
  writeJson(path.join(project, ".claude", "maestro.json"), body);
}

type ScriptOut = {
  checked: boolean;
  dangling: { id: string; reason: string; where: string[] }[];
  suggestions: string[];
  unconfirmed?: { id: string; where: string[] }[];
  unconfirmedNote?: string;
};

function staleRefs(sandboxed: boolean): ScriptOut {
  const res = runScript([SCRIPT, project], {
    encoding: "utf8",
    env: pinnedEnv(home, sandboxed ? { SANDBOX_RUNTIME: "1" } : {}),
  });
  expect(res.status).toBe(0);
  expect(res.stderr).toBe("");
  return JSON.parse(res.stdout) as ScriptOut;
}

describe("isSandboxed: the SANDBOX_RUNTIME signal", () => {
  it("is true only for SANDBOX_RUNTIME=1", () => {
    expect(isSandboxed({ SANDBOX_RUNTIME: "1" })).toBe(true);
    expect(isSandboxed({})).toBe(false);
    expect(isSandboxed({ SANDBOX_RUNTIME: "0" })).toBe(false);
    expect(isSandboxed({ SANDBOX_RUNTIME: "" })).toBe(false);
  });

  it("rejects every other spelling, including true and a padded 1", () => {
    for (const value of ["true", " 1", "1 ", "yes", "01"]) {
      expect(isSandboxed({ SANDBOX_RUNTIME: value })).toBe(false);
    }
  });

  it("is what findStaleSkillRefs uses when no option says otherwise", () => {
    installBoth();
    vi.stubEnv("SANDBOX_RUNTIME", "1");
    expect(findStaleSkillRefs(project, cfg, home).unconfirmed?.map((u) => u.id)).toEqual([LAND, PR]);
    vi.stubEnv("SANDBOX_RUNTIME", "");
    expect(findStaleSkillRefs(project, cfg, home).dangling.map((d) => d.id)).toEqual([LAND, PR]);
  });
});

describe("sandboxed, user settings file missing, plugin installed at user scope", () => {
  it("the skills are unconfirmed, not dangling, and get no suggestion", () => {
    installBoth();
    expect(fs.existsSync(userSettings)).toBe(false);
    const report = findStaleSkillRefs(project, cfg, home, { sandboxed: true });
    expect(report.dangling).toEqual([]);
    expect(report.unconfirmed).toEqual([
      { id: LAND, where: ["landing_skill"] },
      { id: PR, where: ["pr_skill"] },
    ]);
    expect(report.suggestions.join("\n")).not.toContain(LAND);
    expect(report.suggestions.join("\n")).not.toContain(PR);
  });

  it("the note names the hidden file and gives the `!` command that checks for certain", () => {
    installBoth();
    const report = findStaleSkillRefs(project, cfg, home, { sandboxed: true, recheckCommand: "node check.cjs ." });
    expect(report.unconfirmedNote).toMatch(/cannot confirm/i);
    expect(report.unconfirmedNote).toContain(userSettings);
    expect(report.unconfirmedNote).toContain("! node check.cjs .");
  });

  it("without a recheck command the note falls back to reading the file itself", () => {
    installBoth();
    const report = findStaleSkillRefs(project, cfg, home, { sandboxed: true });
    expect(report.unconfirmedNote).toContain(`! cat "${userSettings}"`);
  });

  it("an enabling project settings file still resolves the skill outright", () => {
    installBoth();
    writeJson(projectSettings, { enabledPlugins: { "maestro@maestro": true, "git@lichens-ai-dev-tools": true } });
    const report = findStaleSkillRefs(project, cfg, home, { sandboxed: true });
    expect(report).toEqual({ dangling: [], suggestions: [] });
  });

  it("whyUnavailable agrees (null), and the strict seed still does not name an unconfirmed skill", () => {
    installPlugin("code-graph@code-graph", ["use-code-architecture-design-check"]);
    vi.stubEnv("SANDBOX_RUNTIME", "1");
    const sources = readSkillSources(project, home);
    expect(whyUnavailable(sources, "code-graph:use-code-architecture-design-check")).toBeNull();
    expect(seedSkillsFor(project, home)).toEqual({});
  });
});

describe("not sandboxed, user settings file missing: unchanged", () => {
  it("the skills are still dangling with plugin-not-enabled", () => {
    installBoth();
    const report = findStaleSkillRefs(project, cfg, home, { sandboxed: false });
    expect(report.dangling.map((d) => [d.id, d.reason])).toEqual([
      [LAND, "plugin-not-enabled"],
      [PR, "plugin-not-enabled"],
    ]);
    expect(report).not.toHaveProperty("unconfirmed");
    expect(report).not.toHaveProperty("unconfirmedNote");
  });

  it("readSkillSettings lists nothing unreadable", () => {
    expect(readSkillSettings(project, home, false).unreadable).toEqual([]);
  });
});

describe("user settings file exists but cannot be read (EPERM/EACCES): unchanged", () => {
  for (const sandboxed of [false, true]) {
    itUnlessRoot(`${sandboxed ? "sandboxed" : "not sandboxed"}: unconfirmed, the note names the error code`, () => {
      installBoth();
      writeJson(userSettings, { enabledPlugins: { "maestro@maestro": true } });
      fs.chmodSync(userSettings, 0o000);
      const report = findStaleSkillRefs(project, cfg, home, { sandboxed });
      expect(report.dangling).toEqual([]);
      expect(report.unconfirmed?.map((u) => u.id)).toEqual([LAND, PR]);
      expect(report.unconfirmedNote).toMatch(/EACCES|EPERM/);
      expect(report.unconfirmedNote).not.toMatch(/sandbox hides/);
    });
  }
});

describe("sandboxed: references that do not depend on the user settings file stay dangling", () => {
  it("a deleted project skill is still not-found", () => {
    installBoth();
    const report = findStaleSkillRefs(project, { ...cfg, skills_available: ["deleted-skill"] }, home, {
      sandboxed: true,
    });
    expect(report.dangling).toEqual([{ id: "deleted-skill", reason: "not-found", where: ["skills_available"] }]);
  });

  it("a plugin switched off in project settings is still plugin-not-enabled", () => {
    installBoth();
    writeJson(projectSettings, { enabledPlugins: { "git@lichens-ai-dev-tools": false } });
    const report = findStaleSkillRefs(project, cfg, home, { sandboxed: true });
    expect(report.dangling).toEqual([{ id: PR, reason: "plugin-not-enabled", where: ["pr_skill"] }]);
    expect(report.unconfirmed?.map((u) => u.id)).toEqual([LAND]);
  });

  it("project settings files are never treated as hidden", () => {
    const unreadable = readSkillSettings(project, home, true).unreadable;
    expect(unreadable.map((u) => u.file)).toEqual([userSettings]);
    expect(unreadable[0].hidden).toBe(true);
  });
});

describe("sandboxed: a plugin that really is turned off is still dangling", () => {
  it("a readable user settings file that disables it", () => {
    installBoth();
    writeJson(userSettings, { enabledPlugins: { "maestro@maestro": false } });
    const report = findStaleSkillRefs(project, cfg, home, { sandboxed: true });
    expect(report.dangling.map((d) => [d.id, d.reason])).toEqual([
      [LAND, "plugin-not-enabled"],
      [PR, "plugin-not-enabled"],
    ]);
    expect(report).not.toHaveProperty("unconfirmed");
  });

  it("no install record at all: plugin-not-installed", () => {
    const report = findStaleSkillRefs(project, cfg, home, { sandboxed: true });
    expect(report.dangling.map((d) => [d.id, d.reason])).toEqual([
      [LAND, "plugin-not-installed"],
      [PR, "plugin-not-installed"],
    ]);
    expect(report).not.toHaveProperty("unconfirmed");
  });

  it("an install record at project scope only: the user file cannot enable it, so plugin-not-enabled", () => {
    installBoth("project");
    const report = findStaleSkillRefs(project, cfg, home, { sandboxed: true });
    expect(report.dangling.map((d) => [d.id, d.reason])).toEqual([
      [LAND, "plugin-not-enabled"],
      [PR, "plugin-not-enabled"],
    ]);
    expect(report).not.toHaveProperty("unconfirmed");
  });
});

describe("maestro-stale-refs.cjs (spawned) with a temp HOME: install record at user scope, no settings.json", () => {
  it("with SANDBOX_RUNTIME=1: unconfirmed, and the note re-runs this script outside the sandbox", () => {
    installBoth();
    writeCfg();
    const out = staleRefs(true);
    expect(out.checked).toBe(true);
    expect(out.dangling).toEqual([]);
    expect(out.suggestions).toEqual([]);
    expect(out.unconfirmed?.map((u) => u.id)).toEqual([LAND, PR]);
    // 319: single-quoted (shellWord), so a `$` in a folder name is not expanded by the user's shell.
    expect(out.unconfirmedNote).toContain(`! node ${shellWord(SCRIPT)} ${shellWord(project)}`);
  });

  it("without the signal: dangling with plugin-not-enabled, as before", () => {
    installBoth();
    writeCfg();
    const out = staleRefs(false);
    expect(out.dangling.map((d) => d.reason)).toEqual(["plugin-not-enabled", "plugin-not-enabled"]);
    expect(out).not.toHaveProperty("unconfirmed");
  });
});

describe("sandboxed: the hidden-file treatment is limited to a user-scope install record", () => {
  it("a malformed installed_plugins.json gives plugin-not-installed, not unconfirmed", () => {
    writeJson(path.join(home, ".claude", "plugins", "installed_plugins.json"), "{not json");
    const report = findStaleSkillRefs(project, cfg, home, { sandboxed: true });
    expect(report.dangling.map((d) => [d.id, d.reason])).toEqual([
      [LAND, "plugin-not-installed"],
      [PR, "plugin-not-installed"],
    ]);
    expect(report).not.toHaveProperty("unconfirmed");
  });

  it("an install record with no scope field is not a user-scope install: plugin-not-enabled", () => {
    installPlugin("maestro@maestro", ["land-the-task"]);
    const file = path.join(home, ".claude", "plugins", "installed_plugins.json");
    const json = JSON.parse(fs.readFileSync(file, "utf8")) as { plugins: Record<string, { scope?: string }[]> };
    for (const record of Object.values(json.plugins)) for (const r of record) delete r.scope;
    writeJson(file, json);
    const report = findStaleSkillRefs(project, { ...cfg, pr_skill: undefined }, home, { sandboxed: true });
    expect(report.dangling).toEqual([{ id: LAND, reason: "plugin-not-enabled", where: ["landing_skill"] }]);
    expect(report).not.toHaveProperty("unconfirmed");
  });

  itUnlessRoot("the note names both the hidden user file and an unreadable project file", () => {
    installBoth();
    writeJson(projectSettings, { enabledPlugins: {} });
    fs.chmodSync(projectSettings, 0o000);
    const report = findStaleSkillRefs(project, cfg, home, { sandboxed: true, recheckCommand: "node check.cjs ." });
    expect(report.unconfirmed?.map((u) => u.id)).toEqual([LAND, PR]);
    expect(report.unconfirmedNote).toContain(userSettings);
    expect(report.unconfirmedNote).toContain(projectSettings);
    expect(report.unconfirmedNote).toMatch(/EACCES|EPERM/);
    expect(report.unconfirmedNote).toContain("! node check.cjs .");
  });
});
