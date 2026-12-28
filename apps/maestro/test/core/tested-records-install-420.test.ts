// `420`: the test records folder (.claude/maestro-tasks/tested/) is git-ignored by both installers, and an uninstall removes
// it as session state. Real installRuntime / uninstallRuntime on a temp project, plus the plugin's installer copy read as text.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { installRuntime, findUpPluginRoot, GITIGNORE_ENTRIES } from "../../src/core/install.js";
import { uninstallRuntime } from "../../src/core/uninstall.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const TESTED_ENTRY = "**/.claude/maestro-tasks/tested/";
const TESTED_REL = ".claude/maestro-tasks/tested";

let tmp: string;
let DBS: string[];
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-tested-420-"));
  DBS = ["report-defaults.sqlite", "project-tags.sqlite", "handoff-defaults.sqlite"].map((n) => path.join(tmp, n));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

async function installed(name: string): Promise<string> {
  const root = path.join(tmp, name);
  fs.mkdirSync(root, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: root });
  writeConfig(root, defaultish);
  await installRuntime(root, PLUGIN_ROOT, DBS[0], DBS[1], DBS[2]);
  return root;
}

describe("the test records folder is git-ignored (420)", () => {
  it("the app's ignore entries carry it right after the claims folder, and the plugin's installer carries the same line in the same place", () => {
    const at = GITIGNORE_ENTRIES.indexOf(TESTED_ENTRY);
    expect(at).toBeGreaterThan(0);
    expect(GITIGNORE_ENTRIES[at - 1]).toBe("**/.claude/maestro-tasks/claims/");
    const pluginCopy = fs.readFileSync(path.join(PLUGIN_ROOT, "scripts", "maestro-install.js"), "utf8");
    const claims = pluginCopy.indexOf('"**/.claude/maestro-tasks/claims/",');
    const tested = pluginCopy.indexOf(`"${TESTED_ENTRY}",`);
    expect(claims).toBeGreaterThan(0);
    expect(tested).toBeGreaterThan(claims);
    expect(pluginCopy.slice(claims + 1, tested)).not.toMatch(/^\s*"[^"\n]+",\s*$/m);
  });

  it("an install writes the entry into the project's .gitignore, once, and a re-install does not repeat it", async () => {
    const root = await installed("p");
    await installRuntime(root, PLUGIN_ROOT, DBS[0], DBS[1], DBS[2]);
    const ignore = fs.readFileSync(path.join(root, ".gitignore"), "utf8");
    expect(ignore.split("\n").filter((l) => l === TESTED_ENTRY)).toHaveLength(1);
  });
});

describe("uninstall removes the test records as session state (420)", () => {
  it("a default uninstall removes tested/ with its records and reports it among the session files", async () => {
    const root = await installed("p");
    const dir = path.join(root, TESTED_REL);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "002-b.md.json"), "{}\n");
    const report = await uninstallRuntime(root, { pluginRoot: PLUGIN_ROOT });
    expect(fs.existsSync(dir)).toBe(false);
    expect(report.sessionFilesRemoved).toContain(TESTED_REL);
    expect(report.noop).toBe(false);
  });

  it("a folder holding only tested/ is not a no-op: the uninstall reports the removal", async () => {
    const root = path.join(tmp, "bare");
    fs.mkdirSync(path.join(root, TESTED_REL), { recursive: true });
    fs.writeFileSync(path.join(root, TESTED_REL, "002-b.md.json"), "{}\n");
    const report = await uninstallRuntime(root, { pluginRoot: PLUGIN_ROOT });
    expect(report.sessionFilesRemoved).toEqual([TESTED_REL]);
    expect(report.noop).toBe(false);
    expect(fs.existsSync(path.join(root, TESTED_REL))).toBe(false);
  });
});
