// 319: maestro-install.js writes .claude/settings.json, .claude/settings.local.json, .claude/maestro.json and
// the git exclude file through the shared writeAtomic (lib/maestro-session.cjs, built from runtime-helpers.ts),
// never with a plain writeFileSync or appendFileSync. Static, over the plugin source: each variable that names
// one of those files is written only through writeAtomic. The installer's behaviour is covered by the install
// tests; writeAtomic's own failure cleanup by runtime-helpers.test.ts.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

import os from "node:os";
import { execFileSync } from "node:child_process";

import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const SRC = fs.readFileSync(path.join(PLUGIN_ROOT, "scripts", "maestro-install.js"), "utf8");

// The variables maestro-install.js uses for the four files (settings.json, settings.local.json, maestro.json,
// the exclude file). `file` in migrateToPluginHooks is a settings file too; it is checked by its call below.
const GUARDED = ["settingsPath", "localPath", "configPath", "excludePath", "gitExcludePath"];

/** The first argument of every `fs.<fn>(` call in the source. */
function firstArgs(fn: string): string[] {
  return [...SRC.matchAll(new RegExp(`fs\\.${fn}\\(\\s*([A-Za-z_$][\\w$.]*)`, "g"))].map((m) => m[1]);
}

describe("maestro-install.js writes settings, maestro.json and the exclude file atomically (319)", () => {
  it("takes writeAtomic from ./lib/maestro-session.cjs, with no private rename", () => {
    expect(SRC).toMatch(/writeAtomic[^;]*\}\s*=\s*require\(["']\.\/lib\/maestro-session\.cjs["']\)/);
    expect(SRC).not.toMatch(/fs\.renameSync\(/);
  });

  it("no plain writeFileSync or appendFileSync targets one of those files", () => {
    for (const fn of ["writeFileSync", "appendFileSync"]) {
      for (const target of firstArgs(fn)) expect(GUARDED, `fs.${fn}(${target}`).not.toContain(target);
    }
  });

  it.each(GUARDED)("%s is written through writeAtomic", (name) => {
    expect(SRC).toMatch(new RegExp(`writeAtomic\\(${name}, `));
  });

  it("the plugin-hook migration writes each settings file through writeAtomic", () => {
    expect(SRC).toMatch(/writeAtomic\(file, JSON\.stringify\(settings, null, 2\)\)/);
    expect(SRC).not.toMatch(/fs\.writeFileSync\(file, JSON\.stringify\(settings/);
  });

  it("the remaining plain writes are the skill, handoff, report, .gitignore and formatter-ignore files", () => {
    expect([...new Set(firstArgs("writeFileSync"))].sort()).toEqual(["backup", "destPath", "filePath", "to"]);
    expect([...new Set(firstArgs("appendFileSync"))].sort()).toEqual(["file", "gitignorePath"]);
  });
});

// The installer run for real in a git project (ignore mode `ignored`, so the exclude file is written).
describe("maestro-install.js run for real: the exclude file is rewritten whole, and a failed write leaves it (319)", () => {
  let tmp: string;
  let home: string;
  let root: string;
  const exclude = () => path.join(root, ".git", "info", "exclude");
  const install = () =>
    runScript([path.join(PLUGIN_ROOT, "scripts", "maestro-install.js"), root, "--ignore-mode", "ignored"], {
      encoding: "utf8",
      env: pinnedEnv(home),
    });
  const tempLeftovers = () => (fs.readdirSync(root, { recursive: true }) as string[]).filter((n) => n.endsWith(".tmp"));

  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "install-atomic-319-")));
    home = path.join(tmp, "home");
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    root = path.join(tmp, "project");
    fs.mkdirSync(root);
    execFileSync("git", ["init", "-q"], { cwd: root });
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it("keeps every existing exclude line in order, adds the marker and entry, and leaves no temp file", () => {
    fs.writeFileSync(exclude(), "node_modules/\n*.log");
    const res = install();
    expect(res.status, res.stderr).toBe(0);
    const lines = fs.readFileSync(exclude(), "utf8").split("\n");
    expect(lines.slice(0, 2)).toEqual(["node_modules/", "*.log"]);
    expect(lines).toContain(".claude/");
    expect(tempLeftovers()).toEqual([]);
  });

  it("with an installed copy at 0.16.89 the installer registers project-form hooks, none naming the plugin", () => {
    recordInstalledPlugin(home, { version: "0.16.89" });
    const res = install();
    expect(res.status, res.stderr).toBe(0);
    const hooks = JSON.stringify(
      JSON.parse(fs.readFileSync(path.join(root, ".claude", "settings.local.json"), "utf8")).hooks
    );
    expect(hooks).toMatch(/\.claude\/scripts\//);
    expect(hooks).not.toContain("CLAUDE_PLUGIN_ROOT");
    expect(hooks).not.toContain(PLUGIN_ROOT);
  });

  it.skipIf(process.getuid?.() === 0)(
    "a write that cannot be made fails loudly, leaves the exclude file's bytes and no temp file",
    () => {
      fs.writeFileSync(exclude(), "node_modules/\n");
      const before = fs.readFileSync(exclude());
      fs.chmodSync(path.dirname(exclude()), 0o555);
      try {
        const res = install();
        expect(res.status).not.toBe(0);
        expect(res.stderr).toMatch(/EACCES|EPERM/);
      } finally {
        fs.chmodSync(path.dirname(exclude()), 0o755);
      }
      expect(fs.readFileSync(exclude())).toEqual(before);
      expect(tempLeftovers()).toEqual([]);
    }
  );
});
