// `248`: install writes the project's workers cache folder into the sandbox allowed writes
// (settings.local.json), so the manager's finish-worker can delete worker folders. Both
// implementations (installRuntime and maestro-install.js) must write the same entries, idempotently.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  installRuntime,
  findUpPluginRoot,
  addSandboxAllowWrite,
  removeSandboxAllowWrite,
  workersCacheAllowEntries,
} from "../../src/core/install.js";
import { uninstallRuntime } from "../../src/core/uninstall.js";
import { workerTranscriptDir } from "../../src/core/worker-runtime.js";
import { pinnedEnv } from "../helpers/env.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const INSTALL = path.join(PLUGIN_ROOT, "scripts", "maestro-install.js");

vi.setConfig({ testTimeout: 30_000 });

let tmp: string;
let n = 0;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-248-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function project(): string {
  const root = path.join(tmp, `p${n++}`);
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: root });
  return root;
}
const localSettings = (root: string) =>
  JSON.parse(fs.readFileSync(path.join(root, ".claude", "settings.local.json"), "utf8"));
const allowWrite = (root: string): string[] => localSettings(root).sandbox?.filesystem?.allowWrite ?? [];

function runScript(root: string, ...extra: string[]) {
  execFileSync("node", [INSTALL, root, ...extra], {
    cwd: root,
    env: { ...pinnedEnv(), HOME: tmp },
    stdio: "ignore",
  });
}

describe("workers cache sandbox entry (248)", () => {
  it("names the folder finish-worker deletes under", () => {
    const root = fs.realpathSync(project());
    const dir = path.dirname(workerTranscriptDir(os.homedir(), root, "w"));
    expect(workersCacheAllowEntries(root)).toEqual([`~/${path.relative(os.homedir(), dir)}`]);
  });

  it("installRuntime writes it to settings.local.json, once", async () => {
    const root = project();
    await installRuntime(root, PLUGIN_ROOT);
    expect(allowWrite(root)).toEqual(workersCacheAllowEntries(root));
    await installRuntime(root, PLUGIN_ROOT);
    expect(allowWrite(root)).toEqual(workersCacheAllowEntries(root));
  });

  it("maestro-install.js writes the same entries as installRuntime (parity), in both ignore modes", async () => {
    const a = project();
    await installRuntime(a, PLUGIN_ROOT);
    const b = project();
    runScript(b, "--ignore-mode", "committed");
    const c = project();
    runScript(c, "--ignore-mode", "ignored");
    // The folder name differs per project, so compare the shape: same count, same prefix, and each
    // script's entries equal what installRuntime computes for that project.
    expect(allowWrite(b)).toEqual(workersCacheAllowEntries(b));
    expect(allowWrite(c)).toEqual(workersCacheAllowEntries(c));
    expect(allowWrite(a).length).toBe(allowWrite(b).length);
    runScript(b, "--ignore-mode", "committed");
    expect(allowWrite(b)).toEqual(workersCacheAllowEntries(b));
  });

  it("lists the entry in permissionsAdded (both implementations) and removes it on uninstall (both)", async () => {
    const a = project();
    const report = await installRuntime(a, PLUGIN_ROOT);
    for (const e of workersCacheAllowEntries(a)) expect(report.permissionsAdded).toContain(e);

    const b = project();
    const out = execFileSync("node", [INSTALL, b, "--ignore-mode", "committed"], {
      cwd: b,
      env: { ...pinnedEnv(), HOME: tmp },
      encoding: "utf8",
    });
    for (const e of workersCacheAllowEntries(b)) expect(out).toContain(e);

    // The user's own allowed write beside ours survives; ours goes, and only ours.
    for (const root of [a, b]) {
      const file = path.join(root, ".claude", "settings.local.json");
      const s = JSON.parse(fs.readFileSync(file, "utf8"));
      s.sandbox.filesystem.allowWrite.push("/mine");
      fs.writeFileSync(file, JSON.stringify(s, null, 2));
    }
    await uninstallRuntime(a, { pluginRoot: PLUGIN_ROOT });
    execFileSync("node", [path.join(PLUGIN_ROOT, "scripts", "maestro-uninstall.js"), b], {
      cwd: b,
      env: { ...pinnedEnv(), HOME: tmp },
      stdio: "ignore",
    });
    expect(allowWrite(a)).toEqual(["/mine"]);
    expect(allowWrite(b)).toEqual(["/mine"]);
  });

  it("purge deletes a settings.local.json that held only our entries, and keeps one the user added to (both implementations)", async () => {
    const a = project();
    await installRuntime(a, PLUGIN_ROOT);
    await uninstallRuntime(a, { pluginRoot: PLUGIN_ROOT, purge: true });
    expect(fs.existsSync(path.join(a, ".claude", "settings.local.json"))).toBe(false);

    const b = project();
    runScript(b, "--ignore-mode", "committed");
    execFileSync("node", [path.join(PLUGIN_ROOT, "scripts", "maestro-uninstall.js"), b, "--purge"], {
      cwd: b,
      env: { ...pinnedEnv(), HOME: tmp },
      stdio: "ignore",
    });
    expect(fs.existsSync(path.join(b, ".claude", "settings.local.json"))).toBe(false);

    const c = project();
    await installRuntime(c, PLUGIN_ROOT);
    const cFile = path.join(c, ".claude", "settings.local.json");
    const cSettings = JSON.parse(fs.readFileSync(cFile, "utf8"));
    cSettings.model = "haiku";
    fs.writeFileSync(cFile, JSON.stringify(cSettings, null, 2));
    await uninstallRuntime(c, { pluginRoot: PLUGIN_ROOT, purge: true });
    expect(localSettings(c)).toEqual({ model: "haiku" });
  });

  it("removeSandboxAllowWrite empties only what it emptied", () => {
    const s: Record<string, unknown> = {};
    addSandboxAllowWrite(s, ["~/y"]);
    expect(removeSandboxAllowWrite(s, ["~/y"])).toBe(true);
    expect(s).toEqual({});
    const keep = { sandbox: { enabled: true, filesystem: { allowWrite: ["~/y"] } } };
    expect(removeSandboxAllowWrite(keep, ["~/y"])).toBe(true);
    expect(keep).toEqual({ sandbox: { enabled: true } });
    expect(removeSandboxAllowWrite(keep, ["~/y"])).toBe(false);
  });

  it("keeps the user's other sandbox settings and leaves a malformed value alone", () => {
    const s: Record<string, unknown> = { sandbox: { enabled: true, filesystem: { allowWrite: ["/x"] } } };
    expect(addSandboxAllowWrite(s, ["~/y"])).toEqual(["~/y"]);
    expect(s).toEqual({ sandbox: { enabled: true, filesystem: { allowWrite: ["/x", "~/y"] } } });
    const bad = { sandbox: { filesystem: { allowWrite: "nope" } } };
    expect(addSandboxAllowWrite(bad, ["~/y"])).toEqual([]);
    expect(bad).toEqual({ sandbox: { filesystem: { allowWrite: "nope" } } });
  });

  it("the manager skill hands one ! command for finish-worker, worktree remove and prune", () => {
    const text = fs.readFileSync(path.join(PLUGIN_ROOT, "skills", "maestro-manager", "SKILL.md"), "utf8");
    expect(text).toContain("A sandbox error is not retried");
    expect(text).toContain("ONE `!` command");
    expect(text).toContain("worktree remove");
  });

  it("the manager skill's prune step does not forbid the manager from running prune (acceptance 1)", () => {
    const text = fs.readFileSync(path.join(PLUGIN_ROOT, "skills", "maestro-manager", "SKILL.md"), "utf8");
    const start = text.indexOf("3. **Then prune:**");
    const end = text.indexOf("4. **Prune again");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    // After an install the manager runs finish-worker and prune itself (acceptance 1); a leftover
    // "Never run it yourself" from before 248 contradicts that.
    expect(text.slice(start, end)).not.toContain("Never run it yourself");
  });
});
