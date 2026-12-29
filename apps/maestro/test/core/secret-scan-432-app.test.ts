// The app's side of the secret scan (task 432): the desktop install (installRuntime) and uninstall (uninstallRuntime,
// uninstallPlan) against the terminal installer, and the Step 0 notice (secretScanNotice) for a fresh clone, an own hook,
// a Docker worker, a folder outside git, and a missing protected copy. Real repositories under the OS temp folder.
import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { installRuntime } from "../../src/core/install.js";
import { uninstallPlan, uninstallRuntime } from "../../src/core/uninstall.js";
import { secretScanNotice } from "../../src/core/secret-scan-hook.js";
import { cleanupHomes, makeRepo, Repo, ROOT, runNode } from "../helpers/git-repo-424.js";
import { recordInstalledPlugin } from "../helpers/protected-copy.js";
import os from "node:os";

afterAll(() => cleanupHomes());

const PLUGIN = path.join(ROOT, "plugins/maestro");
const INSTALL = path.join(PLUGIN, "scripts/maestro-install.js");
const SCAN_FILES = ["maestro-secret-scan.mjs", "maestro-secret-scan.sh", "pre-commit"];
const hooksOf = (root: string) => path.join(root, ".git", "hooks");
const bytes = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null);
const noMaestroNode = (text: string | null) => (text ?? "").replace(/^MAESTRO_NODE=.*$/m, "MAESTRO_NODE=<node>");

function plainRepo(): Repo {
  const repo = makeRepo("main");
  recordInstalledPlugin(repo.home);
  repo.write("README.md", "hello\n");
  repo.commit("base");
  return repo;
}

/** The desktop install, run in-process with the scratch home as HOME (the protected copy is read from it). */
async function appInstall(repo: Repo, secretScan: boolean) {
  repo.write(
    ".claude/maestro.json",
    JSON.stringify({ version: 3, secret_scan: secretScan, workflow_instances: [] }, null, 2) + "\n"
  );
  const saved = process.env.HOME;
  process.env.HOME = repo.home;
  try {
    const dbs = ["report-defaults.sqlite", "project-tags.sqlite", "handoff-defaults.sqlite"].map((f) =>
      path.join(repo.home, f)
    );
    return await installRuntime(repo.root, PLUGIN, dbs[0], dbs[1], dbs[2]);
  } finally {
    process.env.HOME = saved;
  }
}

describe("desktop install matches the terminal installer (in-process and real process)", () => {
  it("setting on: same hook bytes (runner compared without its recorded node line), and the same state from both", async () => {
    const term = plainRepo();
    const termRun = runNode(INSTALL, [term.root, "--secret-scan", "on"], os.tmpdir(), term.env);
    expect(termRun.status).toBe(0);
    const termState = JSON.parse(termRun.stdout.trim().split("\n").pop() ?? "{}").secretScan.state;

    const app = plainRepo();
    await appInstall(app, true);
    for (const f of SCAN_FILES) {
      const a = noMaestroNode(bytes(path.join(hooksOf(app.root), f)));
      const t = noMaestroNode(bytes(path.join(hooksOf(term.root), f)));
      expect(a.length).toBeGreaterThan(0);
      expect(a).toBe(t);
    }
    expect(termState).toBe("installed");
    expect(fs.readFileSync(path.join(hooksOf(app.root), "maestro-secret-scan.sh"), "utf8")).toContain("MAESTRO_NODE='");
  });

  it("setting off or absent: the app writes no hook file", async () => {
    const offRepo = plainRepo();
    await appInstall(offRepo, false);
    for (const f of SCAN_FILES) expect(fs.existsSync(path.join(hooksOf(offRepo.root), f))).toBe(false);
  });
});

describe("uninstall plan and both uninstall levels (app)", () => {
  it("uninstallPlan lists the hook files Maestro wrote", async () => {
    const repo = plainRepo();
    await appInstall(repo, true);
    const plan = uninstallPlan(repo.root, PLUGIN);
    for (const f of SCAN_FILES) expect(plan.secretScanFiles).toContain(path.join(hooksOf(repo.root), f));
  });

  for (const purge of [false, true]) {
    it(
      (purge ? "purge" : "plain") +
        ": removes only Maestro's hook files and keeps the allowlist and a foreign pre-commit",
      async () => {
        const repo = plainRepo();
        await appInstall(repo, true);
        repo.write(".githooks/secret-scan-allowlist.json", "[]\n");
        const foreign = repo.root + "/.git/hooks/pre-commit";
        fs.writeFileSync(foreign, "#!/bin/sh\necho mine\n", { mode: 0o755 });
        await uninstallRuntime(repo.root, { purge, pluginRoot: PLUGIN });
        expect(fs.existsSync(path.join(hooksOf(repo.root), "maestro-secret-scan.sh"))).toBe(false);
        expect(fs.existsSync(path.join(hooksOf(repo.root), "maestro-secret-scan.mjs"))).toBe(false);
        expect(bytes(foreign)).toBe("#!/bin/sh\necho mine\n");
        expect(bytes(path.join(repo.root, ".githooks", "secret-scan-allowlist.json"))).toBe("[]\n");
      }
    );
  }
});

describe("Step 0 notice (secretScanNotice)", () => {
  const on = { secret_scan: true };

  it("a fresh clone with the setting on and a protected copy: one line asking for /maestro-update", () => {
    const repo = plainRepo();
    const line = secretScanNotice(repo.root, on, repo.env);
    expect(line).toContain("run /maestro-update to install it");
  });

  it("an own scan copy in the hooks folder: no notice", async () => {
    const repo = plainRepo();
    await appInstall(repo, true);
    expect(secretScanNotice(repo.root, on, repo.env)).toBeNull();
  });

  it("the setting off or absent: no notice", () => {
    const repo = plainRepo();
    expect(secretScanNotice(repo.root, { secret_scan: false }, repo.env)).toBeNull();
    expect(secretScanNotice(repo.root, {}, repo.env)).toBeNull();
  });

  it("a Docker worker: no notice", () => {
    const repo = plainRepo();
    expect(secretScanNotice(repo.root, on, { ...repo.env, MAESTRO_WORKER_RUNTIME: "docker" })).toBeNull();
  });

  it("a folder outside git: no notice", () => {
    const repo = plainRepo();
    const plain = fs.mkdtempSync(path.join(repo.home, "plain-"));
    expect(secretScanNotice(plain, on, repo.env)).toBeNull();
  });

  it("no protected copy: the notice gives the reason", () => {
    const repo = plainRepo();
    fs.writeFileSync(
      path.join(repo.home, ".claude", "plugins", "installed_plugins.json"),
      JSON.stringify({ version: 2, plugins: {} })
    );
    const line = secretScanNotice(repo.root, on, repo.env);
    expect(line).toContain("there is no protected Maestro plugin copy");
  });
});
