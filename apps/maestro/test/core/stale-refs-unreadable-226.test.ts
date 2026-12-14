// `226`: an unreadable user settings file (EACCES/EPERM, not missing and not unparseable) must not
// make the stale-reference check call a plugin's skills dangling. They go to `unconfirmed` with a
// note naming the file and the reason; exit stays 0. Covers the five cases the task names, through
// `findStaleSkillRefs`, the plugin's real maestro-stale-refs.cjs (spawned), and `whyUnavailable`.
//
// Unreadable files are made with chmod 000. As root, chmod does not block a read, so those cases
// are skipped there rather than passing for the wrong reason.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { pinnedEnv } from "../helpers/env.js";
import {
  findStaleSkillRefs,
  readSkillSources,
  seedSkillsFor,
  whyUnavailable,
} from "../../src/core/skill-availability.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(here, "../../../../plugins/maestro/scripts/maestro-stale-refs.cjs");

const DESIGN = "code-graph:use-code-architecture-design-check";
const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
const itUnlessRoot = isRoot ? it.skip : it;

let tmp: string;
let home: string;
let project: string;
let userSettings: string;
let n = 0;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "stale-unreadable-226-"));
  home = path.join(tmp, "home");
  project = path.join(tmp, `project-${n++}`);
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  fs.mkdirSync(path.join(project, ".claude"), { recursive: true });
  userSettings = path.join(home, ".claude", "settings.json");
});

afterEach(() => {
  // Restore before removal so the tree can be cleaned up whatever a case did to it.
  for (const f of [
    userSettings,
    path.join(project, ".claude", "settings.json"),
    path.join(project, ".claude", "settings.local.json"),
  ]) {
    try {
      fs.chmodSync(f, 0o644);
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

/** An installed plugin on disk, listed in installed_plugins.json, shipping `skills`. */
function installPlugin(name: string, skills: string[]): void {
  const installPath = path.join(home, ".claude", "plugins", "cache", name);
  for (const s of skills) writeJson(path.join(installPath, "skills", s, "SKILL.md"), `---\nname: ${s}\n---\n`);
  const file = path.join(home, ".claude", "plugins", "installed_plugins.json");
  let existing: { plugins: Record<string, unknown[]> } = { plugins: {} };
  try {
    existing = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    // first plugin
  }
  existing.plugins[`${name}@maestro`] = [{ installPath }];
  writeJson(file, existing);
}

/** A config that names the design-check skill once, as the stale-refs check reads it. */
const cfg = { version: 3, skills_available: [DESIGN, "ghost"] };

/** The plugin is installed (so the id is a plugin-not-enabled candidate, not plugin-not-installed). */
function installedNotEnabled(): void {
  installPlugin("code-graph", ["use-code-architecture-design-check", "scribe"]);
}

function staleRefs(projectDir: string) {
  const res = runScript([SCRIPT, projectDir], {
    encoding: "utf8",
    env: pinnedEnv(home),
  });
  return { code: res.status ?? -1, stdout: res.stdout, stderr: res.stderr };
}

type ScriptOut = {
  checked: boolean;
  dangling: { id: string; reason: string; where: string[] }[];
  suggestions: string[];
  unconfirmed?: { id: string; where: string[] }[];
  unconfirmedNote?: string;
};

function parseScript(res: { code: number; stdout: string; stderr: string }): ScriptOut {
  expect(res.code).toBe(0);
  expect(res.stderr).toBe("");
  expect(res.stdout.trimEnd().split("\n")).toHaveLength(1);
  return JSON.parse(res.stdout) as ScriptOut;
}

describe("findStaleSkillRefs: the five settings-file cases", () => {
  it("readable and enabled: the plugin's skill is not dangling and nothing is unconfirmed", () => {
    installedNotEnabled();
    writeJson(userSettings, { enabledPlugins: { "code-graph@maestro": true } });
    const report = findStaleSkillRefs(project, cfg, home);
    expect(report.dangling.map((d) => d.id)).toEqual(["ghost"]);
    expect(report).not.toHaveProperty("unconfirmed");
    expect(report).not.toHaveProperty("unconfirmedNote");
  });

  it("readable and not enabled: the plugin's skill is still reported as dangling, as before", () => {
    installedNotEnabled();
    writeJson(userSettings, { enabledPlugins: { "other@maestro": true } });
    const report = findStaleSkillRefs(project, cfg, home);
    expect(report.dangling.find((d) => d.id === DESIGN)).toEqual({
      id: DESIGN,
      reason: "plugin-not-enabled",
      where: ["skills_available"],
    });
    expect(report).not.toHaveProperty("unconfirmed");
    expect(report.suggestions.join("\n")).toContain("installed but not enabled");
  });

  it("missing: the plugin's skill is still reported as dangling, as before", () => {
    installedNotEnabled();
    expect(fs.existsSync(userSettings)).toBe(false);
    const report = findStaleSkillRefs(project, cfg, home);
    expect(report.dangling.find((d) => d.id === DESIGN)!.reason).toBe("plugin-not-enabled");
    expect(report).not.toHaveProperty("unconfirmed");
  });

  itUnlessRoot(
    "unreadable (chmod 000): the plugin's skill is unconfirmed, not dangling, and the note names file and reason",
    () => {
      installedNotEnabled();
      writeJson(userSettings, { enabledPlugins: { "code-graph@maestro": true } });
      fs.chmodSync(userSettings, 0o000);
      const report = findStaleSkillRefs(project, cfg, home);
      expect(report.dangling.map((d) => d.id)).toEqual(["ghost"]);
      expect(report.unconfirmed).toEqual([{ id: DESIGN, where: ["skills_available"] }]);
      expect(report.unconfirmedNote).toMatch(/cannot confirm/i);
      expect(report.unconfirmedNote).toContain(userSettings);
      expect(report.unconfirmedNote).toMatch(/EACCES|EPERM/);
      expect(report.unconfirmedNote).toContain(DESIGN);
      // The unconfirmed id is not also offered as a dangling suggestion.
      expect(report.suggestions.join("\n")).not.toContain(DESIGN);
    }
  );

  it("unparseable: the plugin's skill is still reported as dangling, and no unconfirmed key", () => {
    installedNotEnabled();
    writeJson(userSettings, "{ not json");
    const report = findStaleSkillRefs(project, cfg, home);
    expect(report.dangling.find((d) => d.id === DESIGN)!.reason).toBe("plugin-not-enabled");
    expect(report).not.toHaveProperty("unconfirmed");
  });
});

describe("findStaleSkillRefs: unreadable settings, edge cases", () => {
  itUnlessRoot("an unreadable project settings.json counts the same way as the user file", () => {
    installedNotEnabled();
    const projectSettings = path.join(project, ".claude", "settings.json");
    writeJson(projectSettings, { enabledPlugins: { "code-graph@maestro": true } });
    fs.chmodSync(projectSettings, 0o000);
    const report = findStaleSkillRefs(project, cfg, home);
    expect(report.dangling.map((d) => d.id)).toEqual(["ghost"]);
    expect(report.unconfirmed?.map((u) => u.id)).toEqual([DESIGN]);
    expect(report.unconfirmedNote).toContain(projectSettings);
  });

  itUnlessRoot("a skill missing from an enabled plugin stays dangling while another file is unreadable", () => {
    installPlugin("code-graph", ["scribe"]);
    writeJson(path.join(project, ".claude", "settings.json"), { enabledPlugins: { "code-graph@maestro": true } });
    writeJson(userSettings, "{}");
    fs.chmodSync(userSettings, 0o000);
    const report = findStaleSkillRefs(project, cfg, home);
    expect(report.dangling.find((d) => d.id === DESIGN)!.reason).toBe("skill-not-in-plugin");
    expect(report).not.toHaveProperty("unconfirmed");
  });

  itUnlessRoot("a bare unknown id is still reported as not-found while settings are unreadable", () => {
    writeJson(userSettings, "{}");
    fs.chmodSync(userSettings, 0o000);
    const report = findStaleSkillRefs(project, cfg, home);
    expect(report.dangling.map((d) => [d.id, d.reason])).toEqual([["ghost", "not-found"]]);
    expect(report.unconfirmed?.map((u) => u.id)).toEqual([DESIGN]);
  });

  it("readable settings with nothing unreadable: no unconfirmed key, the same report as before", () => {
    installedNotEnabled();
    writeJson(userSettings, {});
    const report = findStaleSkillRefs(project, cfg, home);
    expect(Object.keys(report).sort()).toEqual(["dangling", "suggestions"]);
  });
});

describe("seedSkillsFor: unreadable user settings", () => {
  itUnlessRoot("plugin installed but not enabled, user settings unreadable: does not seed the design check", () => {
    installedNotEnabled();
    writeJson(userSettings, "{}");
    fs.chmodSync(userSettings, 0o000);
    expect(seedSkillsFor(project, home)).toEqual({});
  });

  it("plugin enabled in a readable project file while user settings are unreadable: still seeds", () => {
    installedNotEnabled();
    writeJson(path.join(project, ".claude", "settings.json"), { enabledPlugins: { "code-graph@maestro": true } });
    writeJson(userSettings, "{}");
    if (!isRoot) fs.chmodSync(userSettings, 0o000);
    expect(seedSkillsFor(project, home)).toEqual({ designCheck: DESIGN });
  });
});

describe("whyUnavailable: unreadable user settings", () => {
  itUnlessRoot(
    "plugin installed, not enabled, user settings unreadable: null (cannot confirm, so not 'not enabled')",
    () => {
      installedNotEnabled();
      writeJson(userSettings, { enabledPlugins: { "code-graph@maestro": true } });
      fs.chmodSync(userSettings, 0o000);
      expect(whyUnavailable(readSkillSources(project, home), DESIGN)).toBeNull();
    }
  );

  itUnlessRoot("plugin not installed while user settings unreadable: null, not plugin-not-installed", () => {
    writeJson(userSettings, "{}");
    fs.chmodSync(userSettings, 0o000);
    expect(whyUnavailable(readSkillSources(project, home), DESIGN)).toBeNull();
  });

  it("missing user settings still gives plugin-not-enabled", () => {
    installedNotEnabled();
    expect(whyUnavailable(readSkillSources(project, home), DESIGN)).toBe("plugin-not-enabled");
  });

  it("unparseable user settings still gives plugin-not-enabled", () => {
    installedNotEnabled();
    writeJson(userSettings, "{ not json");
    expect(whyUnavailable(readSkillSources(project, home), DESIGN)).toBe("plugin-not-enabled");
  });

  itUnlessRoot("an enabled plugin's missing skill is still skill-not-in-plugin while unreadable", () => {
    installPlugin("code-graph", ["scribe"]);
    writeJson(path.join(project, ".claude", "settings.json"), { enabledPlugins: { "code-graph@maestro": true } });
    writeJson(userSettings, "{}");
    fs.chmodSync(userSettings, 0o000);
    expect(whyUnavailable(readSkillSources(project, home), "code-graph:nope")).toBe("skill-not-in-plugin");
  });

  itUnlessRoot("readSkillSources records the unreadable file and its error code", () => {
    writeJson(userSettings, "{}");
    fs.chmodSync(userSettings, 0o000);
    const sources = readSkillSources(project, home);
    expect(sources.unreadableSettings).toHaveLength(1);
    expect(sources.unreadableSettings[0].file).toBe(userSettings);
    expect(sources.unreadableSettings[0].reason).toMatch(/EACCES|EPERM/);
  });

  it("readSkillSources records nothing for missing or unparseable files", () => {
    // Outside the sandbox: inside it a missing user file is listed as hidden (306).
    expect(readSkillSources(project, home, false).unreadableSettings).toEqual([]);
    writeJson(userSettings, "{ not json");
    expect(readSkillSources(project, home, false).unreadableSettings).toEqual([]);
  });
});

describe("maestro-stale-refs.cjs (spawned): the five settings-file cases", () => {
  it("readable and enabled: no dangling reference, no unconfirmed key", () => {
    installedNotEnabled();
    writeJson(userSettings, { enabledPlugins: { "code-graph@maestro": true } });
    const out = parseScript(staleRefs(writeCfg(project)));
    expect(out.checked).toBe(true);
    expect(out.dangling.map((d) => d.id)).toEqual(["ghost"]);
    expect(out).not.toHaveProperty("unconfirmed");
  });

  it("readable and not enabled: dangling with reason plugin-not-enabled, no unconfirmed key", () => {
    installedNotEnabled();
    writeJson(userSettings, {});
    const out = parseScript(staleRefs(writeCfg(project)));
    expect(out.dangling.find((d) => d.id === DESIGN)!.reason).toBe("plugin-not-enabled");
    expect(out).not.toHaveProperty("unconfirmed");
  });

  it("missing: dangling with reason plugin-not-enabled, no unconfirmed key", () => {
    installedNotEnabled();
    const out = parseScript(staleRefs(writeCfg(project)));
    expect(out.dangling.find((d) => d.id === DESIGN)!.reason).toBe("plugin-not-enabled");
    expect(out).not.toHaveProperty("unconfirmed");
  });

  itUnlessRoot("unreadable: not dangling, a separate unconfirmed list and a note, exit 0", () => {
    installedNotEnabled();
    writeJson(userSettings, {});
    fs.chmodSync(userSettings, 0o000);
    const out = parseScript(staleRefs(writeCfg(project)));
    expect(out.dangling.map((d) => d.id)).toEqual(["ghost"]);
    expect(out.unconfirmed).toEqual([{ id: DESIGN, where: ["skills_available"] }]);
    expect(out.unconfirmedNote).toMatch(/cannot confirm/i);
    expect(out.unconfirmedNote).toContain(userSettings);
    expect(out.suggestions.join("\n")).not.toContain(DESIGN);
  });

  it("unparseable: dangling with reason plugin-not-enabled, no unconfirmed key", () => {
    installedNotEnabled();
    writeJson(userSettings, "{ not json");
    const out = parseScript(staleRefs(writeCfg(project)));
    expect(out.dangling.find((d) => d.id === DESIGN)!.reason).toBe("plugin-not-enabled");
    expect(out).not.toHaveProperty("unconfirmed");
  });
});

/** Writes the cfg into a fresh project directory and returns it (the script reads maestro.json). */
function writeCfg(root: string): string {
  writeJson(path.join(root, ".claude", "maestro.json"), cfg);
  return root;
}

describe("layer precedence: a readable file that names the plugin outranks an unreadable one below it", () => {
  const projectSettings = () => path.join(project, ".claude", "settings.json");
  const localSettings = () => path.join(project, ".claude", "settings.local.json");
  const off = { enabledPlugins: { "code-graph@maestro": false } };
  const on = { enabledPlugins: { "code-graph@maestro": true } };
  const unreadable = (f: string) => {
    writeJson(f, {});
    fs.chmodSync(f, 0o000);
  };

  itUnlessRoot("project false, user unreadable: definitive plugin-not-enabled, not unconfirmed", () => {
    installedNotEnabled();
    unreadable(userSettings);
    writeJson(projectSettings(), off);
    const report = findStaleSkillRefs(project, cfg, home);
    expect(report.dangling.find((d) => d.id === DESIGN)!.reason).toBe("plugin-not-enabled");
    expect(report).not.toHaveProperty("unconfirmed");
  });

  itUnlessRoot("project true, user unreadable: resolves, neither dangling nor unconfirmed", () => {
    installedNotEnabled();
    unreadable(userSettings);
    writeJson(projectSettings(), on);
    const report = findStaleSkillRefs(project, cfg, home);
    expect(report.dangling.map((d) => d.id)).toEqual(["ghost"]);
    expect(report).not.toHaveProperty("unconfirmed");
  });

  itUnlessRoot("user false, project unreadable: unconfirmed, since the project file may override", () => {
    installedNotEnabled();
    writeJson(userSettings, off);
    unreadable(projectSettings());
    const report = findStaleSkillRefs(project, cfg, home);
    expect(report.unconfirmed?.map((u) => u.id)).toEqual([DESIGN]);
    expect(report.dangling.map((d) => d.id)).toEqual(["ghost"]);
  });

  itUnlessRoot("unreadable settings.local.json above a readable project false: unconfirmed", () => {
    installedNotEnabled();
    writeJson(projectSettings(), off);
    unreadable(localSettings());
    const report = findStaleSkillRefs(project, cfg, home);
    expect(report.unconfirmed?.map((u) => u.id)).toEqual([DESIGN]);
    expect(report.unconfirmedNote).toContain(localSettings());
  });

  itUnlessRoot("readable settings.local.json false over an unreadable project file: definitive", () => {
    installedNotEnabled();
    unreadable(projectSettings());
    writeJson(localSettings(), off);
    const report = findStaleSkillRefs(project, cfg, home);
    expect(report.dangling.find((d) => d.id === DESIGN)!.reason).toBe("plugin-not-enabled");
    expect(report).not.toHaveProperty("unconfirmed");
  });

  itUnlessRoot("both user and project files unreadable: the note names both", () => {
    installedNotEnabled();
    unreadable(userSettings);
    unreadable(projectSettings());
    const report = findStaleSkillRefs(project, cfg, home);
    expect(report.unconfirmed?.map((u) => u.id)).toEqual([DESIGN]);
    expect(report.unconfirmedNote).toContain(userSettings);
    expect(report.unconfirmedNote).toContain(projectSettings());
  });

  itUnlessRoot("spawned script: project false with an unreadable user file stays dangling, exit 0", () => {
    installedNotEnabled();
    writeJson(path.join(project, ".claude", "maestro.json"), cfg);
    unreadable(userSettings);
    writeJson(projectSettings(), off);
    const out = parseScript(staleRefs(project));
    expect(out.dangling.find((d) => d.id === DESIGN)!.reason).toBe("plugin-not-enabled");
    expect(out.unconfirmed).toBeUndefined();
  });

  itUnlessRoot("spawned script: unreadable settings.local.json above a project false is unconfirmed, exit 0", () => {
    installedNotEnabled();
    writeJson(path.join(project, ".claude", "maestro.json"), cfg);
    writeJson(projectSettings(), off);
    unreadable(localSettings());
    const out = parseScript(staleRefs(project));
    expect(out.dangling.map((d) => d.id)).toEqual(["ghost"]);
    expect(out.unconfirmed?.map((u) => u.id)).toEqual([DESIGN]);
    expect(out.unconfirmedNote).toContain(localSettings());
  });
});
