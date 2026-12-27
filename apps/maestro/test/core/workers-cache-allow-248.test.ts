// `248`: install writes the project's workers cache folder into the sandbox allowed writes
// (settings.local.json), so the manager's finish-worker can delete worker folders. Both
// implementations (installRuntime and maestro-install.js) must write the same entries, idempotently.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

import {
  installRuntime,
  findUpPluginRoot,
  addSandboxAllowWrite,
  removeSandboxAllowWrite,
  addSandboxAllowRead,
  addSandboxReadWrite,
  removeSandboxReadWrite,
  workersCacheAllowEntries,
  workerModulesAllowEntries,
  workerSandboxEntries,
  launchesAllowReadEntries,
} from "../../src/core/install.js";
import { uninstallRuntime } from "../../src/core/uninstall.js";
import { workerModulesDir, workerTranscriptDir } from "../../src/core/worker-runtime.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScriptOrThrow } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const INSTALL = path.join(PLUGIN_ROOT, "scripts", "maestro-install.js");
// `327`: the plugin script's own launchesAllowReadEntries, to compare with the TypeScript one.
const installCjs = createRequire(import.meta.url)(INSTALL) as {
  launchesAllowReadEntries: (env?: Record<string, string | undefined>) => string[];
};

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
const allowRead = (root: string): string[] => localSettings(root).sandbox?.filesystem?.allowRead ?? [];

function install(root: string, ...extra: string[]) {
  runScriptOrThrow([INSTALL, root, ...extra], {
    cwd: root,
    env: { ...pinnedEnv(), HOME: tmp },
  });
}

describe("workers cache sandbox entry (248)", () => {
  it("names the folder finish-worker deletes under", () => {
    const root = fs.realpathSync(project());
    const dir = path.dirname(workerTranscriptDir(os.homedir(), root, "w"));
    expect(workersCacheAllowEntries(root)).toEqual([`~/${path.relative(os.homedir(), dir)}`]);
    // `271`: and the worker-modules project folder finish-worker also deletes from (`216`).
    const modules = path.dirname(workerModulesDir(os.homedir(), root, "w"));
    expect(workerModulesAllowEntries(root)).toEqual([`~/${path.relative(os.homedir(), modules)}`]);
    expect(workerSandboxEntries(root)).toEqual([...workersCacheAllowEntries(root), ...workerModulesAllowEntries(root)]);
  });

  it("`271`: both implementations write every entry to allowRead as well as allowWrite, and the lists stay in parity", async () => {
    const a = project();
    await installRuntime(a, PLUGIN_ROOT);
    expect(allowRead(a)).toEqual([...workerSandboxEntries(a), ...launchesAllowReadEntries()]);
    expect(allowWrite(a)).toEqual(workerSandboxEntries(a));
    const b = project();
    install(b, "--ignore-mode", "committed");
    expect(allowRead(b)).toEqual([...workerSandboxEntries(b), ...launchesAllowReadEntries()]);
    expect(allowWrite(b)).toEqual(workerSandboxEntries(b));
    expect(allowRead(a).length).toBe(allowRead(b).length);
    // Idempotent.
    install(b, "--ignore-mode", "committed");
    expect(allowRead(b)).toEqual([...workerSandboxEntries(b), ...launchesAllowReadEntries()]);
  });

  it("`271`: both uninstallers remove exactly those entries from both lists; the user's own survive", async () => {
    const a = project();
    await installRuntime(a, PLUGIN_ROOT);
    const b = project();
    install(b, "--ignore-mode", "committed");
    for (const root of [a, b]) {
      const file = path.join(root, ".claude", "settings.local.json");
      const s = JSON.parse(fs.readFileSync(file, "utf8"));
      s.sandbox.filesystem.allowWrite.push("/mine-w");
      s.sandbox.filesystem.allowRead.push("/mine-r");
      fs.writeFileSync(file, JSON.stringify(s, null, 2));
    }
    await uninstallRuntime(a, { pluginRoot: PLUGIN_ROOT });
    runScriptOrThrow([path.join(PLUGIN_ROOT, "scripts", "maestro-uninstall.js"), b], {
      cwd: b,
      env: { ...pinnedEnv(), HOME: tmp },
    });
    for (const root of [a, b]) {
      expect(allowWrite(root)).toEqual(["/mine-w"]);
      expect(allowRead(root)).toEqual(["/mine-r"]);
    }
  });

  it("`271`: removal drops only the objects it emptied, in both lists", () => {
    const s: Record<string, unknown> = {};
    expect(addSandboxReadWrite(s, ["~/y"])).toEqual(["~/y"]);
    expect(s).toEqual({ sandbox: { filesystem: { allowWrite: ["~/y"], allowRead: ["~/y"] } } });
    expect(removeSandboxReadWrite(s, ["~/y"])).toBe(true);
    expect(s).toEqual({});
    const keep = { sandbox: { filesystem: { allowRead: ["/r", "~/y"], allowWrite: ["~/y"], denyRead: ["/d"] } } };
    expect(removeSandboxReadWrite(keep, ["~/y"])).toBe(true);
    expect(keep).toEqual({ sandbox: { filesystem: { allowRead: ["/r"], denyRead: ["/d"] } } });
    const bad = { sandbox: { filesystem: { allowRead: "nope" } } };
    expect(addSandboxAllowRead(bad, ["~/y"])).toEqual([]);
  });

  it("installRuntime writes it to settings.local.json, once", async () => {
    const root = project();
    await installRuntime(root, PLUGIN_ROOT);
    expect(allowWrite(root)).toEqual(workerSandboxEntries(root));
    await installRuntime(root, PLUGIN_ROOT);
    expect(allowWrite(root)).toEqual(workerSandboxEntries(root));
  });

  it("maestro-install.js writes the same entries as installRuntime (parity), in both ignore modes", async () => {
    const a = project();
    await installRuntime(a, PLUGIN_ROOT);
    const b = project();
    install(b, "--ignore-mode", "committed");
    const c = project();
    install(c, "--ignore-mode", "ignored");
    // The folder name differs per project, so compare the shape: same count, same prefix, and each
    // script's entries equal what installRuntime computes for that project.
    expect(allowWrite(b)).toEqual(workerSandboxEntries(b));
    expect(allowWrite(c)).toEqual(workerSandboxEntries(c));
    expect(allowWrite(a).length).toBe(allowWrite(b).length);
    install(b, "--ignore-mode", "committed");
    expect(allowWrite(b)).toEqual(workerSandboxEntries(b));
  });

  it("lists the entry in permissionsAdded (both implementations) and removes it on uninstall (both)", async () => {
    const a = project();
    const report = await installRuntime(a, PLUGIN_ROOT);
    for (const e of workerSandboxEntries(a)) expect(report.permissionsAdded).toContain(e);

    const b = project();
    const out = runScriptOrThrow([INSTALL, b, "--ignore-mode", "committed"], {
      cwd: b,
      env: { ...pinnedEnv(), HOME: tmp },
      encoding: "utf8",
    });
    for (const e of workerSandboxEntries(b)) expect(out).toContain(e);

    // The user's own allowed write beside ours survives; ours goes, and only ours.
    for (const root of [a, b]) {
      const file = path.join(root, ".claude", "settings.local.json");
      const s = JSON.parse(fs.readFileSync(file, "utf8"));
      s.sandbox.filesystem.allowWrite.push("/mine");
      fs.writeFileSync(file, JSON.stringify(s, null, 2));
    }
    await uninstallRuntime(a, { pluginRoot: PLUGIN_ROOT });
    runScriptOrThrow([path.join(PLUGIN_ROOT, "scripts", "maestro-uninstall.js"), b], {
      cwd: b,
      env: { ...pinnedEnv(), HOME: tmp },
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
    install(b, "--ignore-mode", "committed");
    runScriptOrThrow([path.join(PLUGIN_ROOT, "scripts", "maestro-uninstall.js"), b, "--purge"], {
      cwd: b,
      env: { ...pinnedEnv(), HOME: tmp },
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
    // 412: the cleanup procedure moved to the manager skill's references/cleanup.md.
    const text = fs.readFileSync(
      path.join(PLUGIN_ROOT, "skills", "maestro-manager", "references", "cleanup.md"),
      "utf8"
    );
    expect(text).toContain("A sandbox error is not retried");
    expect(text).toContain("ONE `!` command");
    expect(text).toContain("worktree remove");
  });

  it("the manager skill's prune step does not forbid the manager from running prune (acceptance 1)", () => {
    const text = fs.readFileSync(
      path.join(PLUGIN_ROOT, "skills", "maestro-manager", "references", "cleanup.md"),
      "utf8"
    );
    const start = text.indexOf("3. **Then prune:**");
    const end = text.indexOf("4. **Prune again");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    // After an install the manager runs finish-worker and prune itself (acceptance 1); a leftover
    // "Never run it yourself" from before 248 contradicts that.
    expect(text.slice(start, end)).not.toContain("Never run it yourself");
    // 374: the prune's Docker details moved to the containerized-worker reference.
    const ref = fs.readFileSync(
      path.join(PLUGIN_ROOT, "skills", "maestro-manager", "references", "containerized-worker.md"),
      "utf8"
    );
    const prune = ref.slice(ref.indexOf("Step 3, the prune:"));
    expect(prune).toContain("you run it yourself");
    expect(prune.slice(0, prune.indexOf("\n\n"))).not.toContain("Never run it yourself");
  });
});

// `327`: the host launch-record folder (~/.config/maestro/launches, or MAESTRO_LAUNCHES_DIR) is a sandbox READ
// entry only. A sandboxed manager reads the records close-worker needs; nothing may give it write access to them.
describe("host launch-record allowRead entry (327)", () => {
  const LAUNCHES = "~/.config/maestro/launches";
  let savedLaunches: string | undefined;

  beforeEach(() => {
    savedLaunches = process.env.MAESTRO_LAUNCHES_DIR;
    delete process.env.MAESTRO_LAUNCHES_DIR;
  });
  afterEach(() => {
    if (savedLaunches === undefined) delete process.env.MAESTRO_LAUNCHES_DIR;
    else process.env.MAESTRO_LAUNCHES_DIR = savedLaunches;
  });

  /** A script env with the launches override set, or explicitly unset (never inherited from the developer). */
  const scriptEnv = (launches?: string) => {
    const e = { ...pinnedEnv(), HOME: tmp };
    delete e.MAESTRO_LAUNCHES_DIR;
    if (launches !== undefined) e.MAESTRO_LAUNCHES_DIR = launches;
    return e;
  };
  const writeLocal = (root: string, edit: (s: any) => void) => {
    const file = path.join(root, ".claude", "settings.local.json");
    const s = JSON.parse(fs.readFileSync(file, "utf8"));
    edit(s);
    fs.writeFileSync(file, JSON.stringify(s, null, 2));
  };

  it("names ~/.config/maestro/launches by default and MAESTRO_LAUNCHES_DIR verbatim when set, the same in both implementations", () => {
    expect(launchesAllowReadEntries({})).toEqual([LAUNCHES]);
    expect(installCjs.launchesAllowReadEntries({})).toEqual([LAUNCHES]);
    // A blank override is no override.
    expect(launchesAllowReadEntries({ MAESTRO_LAUNCHES_DIR: "   " })).toEqual([LAUNCHES]);
    expect(installCjs.launchesAllowReadEntries({ MAESTRO_LAUNCHES_DIR: "   " })).toEqual([LAUNCHES]);
    const over = " /srv/launches ";
    expect(launchesAllowReadEntries({ MAESTRO_LAUNCHES_DIR: over })).toEqual(["/srv/launches"]);
    expect(installCjs.launchesAllowReadEntries({ MAESTRO_LAUNCHES_DIR: over })).toEqual(["/srv/launches"]);
    // Never the whole ~/.config/maestro (it holds the signing keys and approvals).
    for (const e of [...launchesAllowReadEntries({}), ...installCjs.launchesAllowReadEntries({})]) {
      expect(e).not.toBe("~/.config/maestro");
      expect(e).not.toBe("~/.config");
    }
  });

  it("installRuntime writes the launches folder to allowRead only, once, and never to allowWrite", async () => {
    const root = project();
    await installRuntime(root, PLUGIN_ROOT);
    expect(allowRead(root).filter((e) => e === LAUNCHES)).toHaveLength(1);
    expect(allowWrite(root)).not.toContain(LAUNCHES);
    expect(allowWrite(root).some((e) => e.includes(".config/maestro"))).toBe(false);
    await installRuntime(root, PLUGIN_ROOT);
    expect(allowRead(root).filter((e) => e === LAUNCHES)).toHaveLength(1);
    expect(allowWrite(root)).not.toContain(LAUNCHES);
  });

  it.each(["committed", "ignored"])(
    "maestro-install.js (ignore mode %s) writes the same allowRead-only entry, and a re-run adds no duplicate",
    (mode) => {
      const root = project();
      runScriptOrThrow([INSTALL, root, "--ignore-mode", mode], { cwd: root, env: scriptEnv() });
      expect(allowRead(root).filter((e) => e === LAUNCHES)).toHaveLength(1);
      expect(allowWrite(root)).not.toContain(LAUNCHES);
      runScriptOrThrow([INSTALL, root, "--ignore-mode", mode], { cwd: root, env: scriptEnv() });
      expect(allowRead(root).filter((e) => e === LAUNCHES)).toHaveLength(1);
      expect(allowWrite(root)).not.toContain(LAUNCHES);
    }
  );

  it("MAESTRO_LAUNCHES_DIR is the entry both installers write to allowRead, the default is not added beside it, and allowWrite gets none", async () => {
    const over = path.join(tmp, "custom-launches");
    process.env.MAESTRO_LAUNCHES_DIR = over;
    const a = project();
    await installRuntime(a, PLUGIN_ROOT);
    delete process.env.MAESTRO_LAUNCHES_DIR;
    expect(allowRead(a)).toContain(over);
    expect(allowRead(a)).not.toContain(LAUNCHES);
    expect(allowWrite(a)).not.toContain(over);

    const b = project();
    runScriptOrThrow([INSTALL, b, "--ignore-mode", "committed"], { cwd: b, env: scriptEnv(over) });
    expect(allowRead(b)).toContain(over);
    expect(allowRead(b)).not.toContain(LAUNCHES);
    expect(allowWrite(b)).not.toContain(over);
  });

  it("addSandboxAllowRead leaves a malformed allowRead alone for the launches entry", () => {
    const bad = { sandbox: { filesystem: { allowRead: "nope" } } };
    expect(addSandboxAllowRead(bad, launchesAllowReadEntries({}))).toEqual([]);
    expect(bad).toEqual({ sandbox: { filesystem: { allowRead: "nope" } } });
  });

  it("both uninstallers remove the launches entry from allowRead and keep the user's own allowWrite for the same folder", async () => {
    const a = project();
    await installRuntime(a, PLUGIN_ROOT);
    const b = project();
    runScriptOrThrow([INSTALL, b, "--ignore-mode", "committed"], { cwd: b, env: scriptEnv() });
    for (const root of [a, b]) {
      writeLocal(root, (s) => {
        s.sandbox.filesystem.allowWrite.push(LAUNCHES, "/mine-w");
        s.sandbox.filesystem.allowRead.push("/mine-r");
      });
    }
    await uninstallRuntime(a, { pluginRoot: PLUGIN_ROOT });
    runScriptOrThrow([path.join(PLUGIN_ROOT, "scripts", "maestro-uninstall.js"), b], {
      cwd: b,
      env: scriptEnv(),
    });
    for (const root of [a, b]) {
      expect(allowRead(root)).toEqual(["/mine-r"]);
      expect(allowWrite(root)).toEqual([LAUNCHES, "/mine-w"]);
    }
  });

  it("both uninstallers also drop a launches allowRead entry hand-moved into the shared settings.json, and keep the rest", async () => {
    const a = project();
    await installRuntime(a, PLUGIN_ROOT);
    const b = project();
    runScriptOrThrow([INSTALL, b, "--ignore-mode", "committed"], { cwd: b, env: scriptEnv() });
    for (const root of [a, b]) {
      fs.writeFileSync(
        path.join(root, ".claude", "settings.json"),
        JSON.stringify({ sandbox: { filesystem: { allowRead: [LAUNCHES, "/keep"] } } }, null, 2)
      );
    }
    await uninstallRuntime(a, { pluginRoot: PLUGIN_ROOT });
    runScriptOrThrow([path.join(PLUGIN_ROOT, "scripts", "maestro-uninstall.js"), b], {
      cwd: b,
      env: scriptEnv(),
    });
    for (const root of [a, b]) {
      const shared = JSON.parse(fs.readFileSync(path.join(root, ".claude", "settings.json"), "utf8"));
      expect(shared.sandbox.filesystem.allowRead).toEqual(["/keep"]);
    }
  });
});
