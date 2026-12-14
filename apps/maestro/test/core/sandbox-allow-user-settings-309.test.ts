// `309` through the REAL maestro-sandbox-allow.cjs, spawned against temp projects with a temp HOME. The
// --user-settings opt-in lists ~/.claude/settings.json and settings.local.json in sandbox.filesystem.allowRead.
// Contract: a hidden user settings file (ENOENT inside the sandbox, no opt-in in the main checkout) is
// reported in hiddenUserSettings, and any verdict it could decide reads as unknown (null), never false.
// The sandbox signal is SANDBOX_RUNTIME=1 (306's isSandboxed). A herdr stub on PATH makes herdr "in use".

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { CONFIG_CASES, expectedFiles, pinnedWithConfig, type ConfigCase } from "../helpers/user-settings-cases.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const ALLOW = path.join(PLUGIN_ROOT, "scripts", "maestro-sandbox-allow.cjs");

let tmp: string;
let home: string;
let bin: string;
let n = 0;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "sandbox-allow-309-")));
  home = path.join(tmp, "home");
  bin = path.join(tmp, "bin");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  // herdr on PATH: the binary is found, so the herdr opt-in is in play.
  fs.writeFileSync(path.join(bin, "herdr"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const userFiles = () => [
  path.join(home, ".claude", "settings.json"),
  path.join(home, ".claude", "settings.local.json"),
];

function project(settings?: object): { root: string; settingsPath: string } {
  const root = path.join(tmp, `p${n++}`);
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  const settingsPath = path.join(root, ".claude", "settings.local.json");
  if (settings !== undefined) fs.writeFileSync(settingsPath, JSON.stringify(settings));
  return { root, settingsPath };
}

function run(root: string, sandboxed: boolean, ...flags: string[]) {
  const res = runScript([ALLOW, root, ...flags], {
    encoding: "utf8",
    env: pinnedEnv(home, {
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      ...(sandboxed ? { SANDBOX_RUNTIME: "1" } : {}),
    }),
  });
  expect(res.stderr, res.stderr).toBe("");
  return { code: res.status ?? -1, out: JSON.parse(res.stdout) as Record<string, any> };
}

// `312`: the same runner with CLAUDE_CONFIG_DIR set or unset per case (never inherited from the caller).
function runCfg(root: string, configDir: string | undefined, sandboxed: boolean, ...flags: string[]) {
  const res = runScript([ALLOW, root, ...flags], {
    encoding: "utf8",
    env: pinnedWithConfig(home, {
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      ...(sandboxed ? { SANDBOX_RUNTIME: "1" } : {}),
      ...(configDir === undefined ? {} : { CLAUDE_CONFIG_DIR: configDir }),
    }),
  });
  expect(res.stderr, res.stderr).toBe("");
  return { code: res.status ?? -1, out: JSON.parse(res.stdout) as Record<string, any> };
}

const readSettings = (p: string) => JSON.parse(fs.readFileSync(p, "utf8"));
const allowReadOf = (p: string): string[] => (readSettings(p).sandbox?.filesystem?.allowRead ?? []) as string[];

describe("maestro-sandbox-allow.cjs: hiddenUserSettings and the unknown verdicts (309)", () => {
  it("inside the sandbox with no opt-in, both user settings files are listed as hidden", () => {
    const { root } = project();
    const { out } = run(root, true);
    expect(out.userSettings.sandboxed).toBe(true);
    expect(out.hiddenUserSettings).toEqual(userFiles());
    expect(out.userSettings.hidden).toEqual(userFiles());
    expect(out.userSettings.optIn).toBe(false);
  });

  it("outside the sandbox nothing is hidden", () => {
    const { root } = project();
    const { out } = run(root, false);
    expect(out.userSettings.sandboxed).toBe(false);
    expect(out.hiddenUserSettings).toEqual([]);
  });

  it("a hidden file makes the herdr verdict and allowAllUnixSockets unknown (null), not false", () => {
    const { root } = project();
    const { out } = run(root, true);
    // The herdr binary is on PATH, so the verdict depends on sandbox.enabled, which a hidden file could set.
    expect(out.sandboxEnabled).toBeNull();
    expect(out.herdr.ask).toBeNull();
    expect(out.herdr.allowAllUnixSockets).toBeNull();
  });

  it("outside the sandbox the same unset settings give a definite false verdict", () => {
    const { root } = project();
    const { out } = run(root, false);
    expect(out.herdr.ask).toBe(false);
    expect(out.herdr.allowAllUnixSockets).not.toBeNull();
  });

  it("a user file that is readable decides the verdict, and nothing is hidden", () => {
    const { root } = project();
    fs.writeFileSync(userFiles()[0], JSON.stringify({ sandbox: { enabled: false } }));
    fs.writeFileSync(userFiles()[1], JSON.stringify({}));
    // Opt-in present so the missing user settings.local.json is absent, not hidden.
    run(root, false, "--apply", "--user-settings");
    const { out } = run(root, true);
    expect(out.hiddenUserSettings).toEqual([]);
    expect(out.sandboxEnabled).toBe(false);
  });
});

describe("maestro-sandbox-allow.cjs: the user-settings opt-in is never in the default apply (309)", () => {
  it("a plain --apply adds no user settings read entry", () => {
    const { root, settingsPath } = project({ model: "opus" });
    run(root, false, "--apply");
    const allow = allowReadOf(settingsPath);
    for (const f of userFiles()) expect(allow).not.toContain(f);
  });

  it("--apply --user-settings adds both files read-only, and a re-run reports them present", () => {
    const { root, settingsPath } = project();
    run(root, false, "--apply", "--user-settings");
    expect(allowReadOf(settingsPath)).toEqual(expect.arrayContaining(userFiles()));
    const { out } = run(root, true, "--dry-run");
    expect(out.userSettings.optIn).toBe(false);
    expect(out.userSettings.present).toBe(true);
    expect(out.userSettings.ask).toBe(false);
  });

  it("--remove takes the user settings entries out", () => {
    const { root, settingsPath } = project();
    run(root, false, "--apply", "--user-settings");
    run(root, false, "--remove");
    for (const f of userFiles()) expect(allowReadOf(settingsPath)).not.toContain(f);
  });

  it("--remove --user-settings takes only the user settings entries out and keeps the herdr entries", () => {
    const { root, settingsPath } = project();
    run(root, false, "--apply", "--herdr", "--user-settings");
    const before = readSettings(settingsPath).sandbox.filesystem.allowWrite as string[];
    run(root, false, "--remove", "--user-settings");
    const after = readSettings(settingsPath);
    for (const f of userFiles()) expect(allowReadOf(settingsPath)).not.toContain(f);
    expect(after.sandbox.filesystem.allowWrite).toEqual(before);
  });
});

describe("maestro-sandbox-allow.cjs: the decline is recorded, not asked again, and --ask-user-settings re-asks (309)", () => {
  const declineFile = (root: string) => path.join(root, ".claude", "maestro-sandbox", "user-settings-decline.json");

  it("the offer asks in a sandbox with hidden files, and its text says host workers can read the file too", () => {
    const { root } = project();
    const { out } = run(root, true, "--dry-run");
    expect(out.userSettings.ask).toBe(true);
    expect(out.userSettings.offer).toContain("host workers");
    expect(out.userSettings.offer).toContain("env block");
  });

  it("--decline-user-settings records the No, and the offer is not asked again", () => {
    const { root } = project();
    const declined = run(root, true, "--dry-run", "--decline-user-settings");
    expect(declined.out.userSettings.declined).toBe(true);
    expect(fs.existsSync(declineFile(root))).toBe(true);
    const again = run(root, true, "--dry-run");
    expect(again.out.userSettings.declined).toBe(true);
    expect(again.out.userSettings.ask).toBe(false);
  });

  it("--ask-user-settings ignores the recorded decline for one run and asks again", () => {
    const { root } = project();
    run(root, true, "--dry-run", "--decline-user-settings");
    const { out } = run(root, true, "--dry-run", "--ask-user-settings");
    expect(out.userSettings.declined).toBe(false);
    expect(out.userSettings.ask).toBe(true);
  });

  it("the decline never adds the entries", () => {
    const { root, settingsPath } = project();
    run(root, true, "--dry-run", "--decline-user-settings");
    expect(fs.existsSync(settingsPath)).toBe(false);
  });
});

// `312`: the opt-in's entries and the sandboxed hiddenUserSettings for each CLAUDE_CONFIG_DIR case, read from
// the one definition (the lib) through the real script.
describe("maestro-sandbox-allow.cjs --user-settings: CLAUDE_CONFIG_DIR cases and the one definition (312)", () => {
  it.each(CONFIG_CASES)(
    "CLAUDE_CONFIG_DIR $name: the opt-in writes exactly the case's files, in order",
    (c: ConfigCase) => {
      const { root, settingsPath } = project();
      const configDir = c.value(home, tmp);
      const res = runCfg(root, configDir, false, "--apply", "--user-settings");
      expect(res.code).toBe(0);
      expect(allowReadOf(settingsPath)).toEqual(expectedFiles(c, home, tmp));
    }
  );

  it.each(CONFIG_CASES)(
    "CLAUDE_CONFIG_DIR $name: a sandboxed dry run lists the case's files as hidden",
    (c: ConfigCase) => {
      const { root } = project();
      const configDir = c.value(home, tmp);
      const { out } = runCfg(root, configDir, true, "--dry-run");
      expect(out.userSettings.sandboxed).toBe(true);
      expect(out.hiddenUserSettings).toEqual(expectedFiles(c, home, tmp));
      expect(out.userSettings.hidden).toEqual(expectedFiles(c, home, tmp));
    }
  );

  it.each(CONFIG_CASES)(
    "CLAUDE_CONFIG_DIR $name: the opt-in is re-run without duplicating entries",
    (c: ConfigCase) => {
      const { root, settingsPath } = project();
      const configDir = c.value(home, tmp);
      runCfg(root, configDir, false, "--apply", "--user-settings");
      runCfg(root, configDir, false, "--apply", "--user-settings");
      expect(allowReadOf(settingsPath)).toEqual(expectedFiles(c, home, tmp));
    }
  );
});
