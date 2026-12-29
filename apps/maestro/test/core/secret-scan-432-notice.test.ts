// The secret scan's start-of-run notice and the verify notice (task 432). Criterion 5: the Step 0 check
// (maestro-check-runtime.cjs) run as a process in a fresh clone with secret_scan on and no hook, and the cases where
// the line must be absent. Criterion 11: the verify script (scripts/secret-scan-verify.mjs) run as a process in a
// scratch repository, comparing the installed hook with what an install would write, or only checking presence when
// the protected copy cannot be determined. Real repositories under the OS temp folder; no mocks.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { installRuntime } from "../../src/core/install.js";
import { cleanupHomes, makeRepo, Repo, ROOT, runNode } from "../helpers/git-repo-424.js";
import { recordInstalledPlugin } from "../helpers/protected-copy.js";

afterAll(() => cleanupHomes());

const PLUGIN = path.join(ROOT, "plugins/maestro");
const INSTALL = path.join(PLUGIN, "scripts/maestro-install.js");
const CHECK = path.join(PLUGIN, "scripts/maestro-check-runtime.cjs");
const VERIFY = path.join(ROOT, "scripts/secret-scan-verify.mjs");
const hooksOf = (root: string) => path.join(root, ".git", "hooks");
const bytes = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null);

/** A repository with one commit whose HOME records this plugin folder as the protected copy. */
function plainRepo(): Repo {
  const repo = makeRepo("main");
  recordInstalledPlugin(repo.home);
  repo.write("README.md", "hello\n");
  repo.commit("base");
  return repo;
}

/** The desktop install in-process, with the scratch home as HOME (the protected copy is read from it). Seeds maestro.json. */
async function seedRuntime(repo: Repo) {
  const saved = process.env.HOME;
  process.env.HOME = repo.home;
  try {
    const dbs = ["report-defaults.sqlite", "project-tags.sqlite", "handoff-defaults.sqlite"].map((f) =>
      path.join(repo.home, f)
    );
    await installRuntime(repo.root, PLUGIN, dbs[0], dbs[1], dbs[2]);
  } finally {
    process.env.HOME = saved;
  }
}

function setSecretScan(repo: Repo, value: boolean) {
  const cfgPath = path.join(repo.root, ".claude", "maestro.json");
  const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  cfg.secret_scan = value;
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + "\n");
}

/** The Step 0 check as the session runs it: the script as a process, with the project folder in the environment. */
function checkRuntime(repo: Repo, extra: Record<string, string> = {}, drop: string[] = []) {
  const env: Record<string, string> = { ...repo.env, CLAUDE_PROJECT_DIR: repo.root, ...extra };
  for (const k of drop) delete env[k];
  const r = runNode(CHECK, [], repo.root, env);
  return { status: r.status, json: JSON.parse(r.stdout.trim().split("\n").pop() ?? "{}"), stderr: r.stderr };
}

/** The verify script as a process in the repository, with the environment cleared of the CI and Docker switches. */
function verify(repo: Repo, extra: Record<string, string> = {}, drop: string[] = []) {
  const env: Record<string, string> = { ...repo.env, ...extra };
  for (const k of drop) delete env[k];
  return runNode(VERIFY, [], repo.root, env);
}

describe("criterion 5: the Step 0 notice (maestro-check-runtime.cjs as a process)", () => {
  it("fresh clone, secret_scan on, no hook: one line with the command, and the run is not blocked", async () => {
    const repo = plainRepo();
    await seedRuntime(repo);
    setSecretScan(repo, true);
    expect(fs.existsSync(path.join(hooksOf(repo.root), "maestro-secret-scan.sh"))).toBe(false);
    const c = checkRuntime(repo);
    expect(c.status).toBe(0);
    expect(c.json.action).not.toBe("install");
    expect(c.json.ok).toBe(true);
    expect(c.json.secretScanNotice).toContain("run /maestro-update to install it");
    expect(c.json.secretScanNotice.split("\n")).toHaveLength(1);
  });

  it("with no protected copy: the reason is given instead of the command", async () => {
    const repo = plainRepo();
    await seedRuntime(repo);
    setSecretScan(repo, true);
    fs.writeFileSync(
      path.join(repo.home, ".claude", "plugins", "installed_plugins.json"),
      JSON.stringify({ version: 2, plugins: {} })
    );
    const c = checkRuntime(repo);
    expect(c.json.secretScanNotice).toContain("there is no protected Maestro plugin copy");
    expect(c.json.secretScanNotice).not.toContain("/maestro-update");
  });

  it("absent in a Docker worker", async () => {
    const repo = plainRepo();
    await seedRuntime(repo);
    setSecretScan(repo, true);
    const c = checkRuntime(repo, { MAESTRO_WORKER_RUNTIME: "docker" });
    expect(c.json.secretScanNotice).toBeUndefined();
  });

  it("absent outside a git repository", async () => {
    const repo = plainRepo();
    const plain = fs.mkdtempSync(path.join(repo.home, "plain-"));
    await seedRuntime({ root: plain, home: repo.home, env: repo.env } as Repo);
    setSecretScan({ root: plain } as Repo, true);
    const env: Record<string, string> = { ...repo.env, CLAUDE_PROJECT_DIR: plain };
    const r = runNode(CHECK, [], plain, env);
    const json = JSON.parse(r.stdout.trim().split("\n").pop() ?? "{}");
    expect(r.status).toBe(0);
    expect(json.secretScanNotice).toBeUndefined();
  });

  it("absent once the scan copy is installed, even with the project's own pre-commit", async () => {
    const repo = plainRepo();
    await seedRuntime(repo);
    setSecretScan(repo, true);
    fs.mkdirSync(hooksOf(repo.root), { recursive: true });
    fs.writeFileSync(path.join(hooksOf(repo.root), "pre-commit"), "#!/bin/sh\necho mine\n", { mode: 0o755 });
    const r = runNode(INSTALL, [repo.root, "--secret-scan", "on"], os.tmpdir(), repo.env);
    expect(r.status).toBe(0);
    expect(fs.existsSync(path.join(hooksOf(repo.root), "maestro-secret-scan.sh"))).toBe(true);
    const c = checkRuntime(repo);
    expect(c.json.action).not.toBe("install");
    expect(c.json.secretScanNotice).toBeUndefined();
    expect(bytes(path.join(hooksOf(repo.root), "pre-commit"))).toBe("#!/bin/sh\necho mine\n");
  });
});
describe("criterion 11: the verify notice (scripts/secret-scan-verify.mjs as a process)", () => {
  it("the installed hook matches what an install would write: no notice", () => {
    const repo = plainRepo();
    runNode(INSTALL, [repo.root, "--secret-scan", "on"], os.tmpdir(), repo.env);
    const v = verify(repo);
    expect(v.stderr).not.toContain("secret scan: the pre-commit hook");
    expect(v.stdout).toContain("secret scan: ok");
  });

  it("no hook installed, the protected copy known: the notice says it is not installed and names the command", () => {
    const repo = plainRepo();
    const v = verify(repo);
    expect(v.stderr).toContain("secret scan: the pre-commit hook is not installed; run: just install-git-hooks");
  });

  it("an installed hook that differs from what an install would write now: the notice says it is outdated", () => {
    const repo = plainRepo();
    runNode(INSTALL, [repo.root, "--secret-scan", "on"], os.tmpdir(), repo.env);
    const runner = path.join(hooksOf(repo.root), "maestro-secret-scan.sh");
    fs.writeFileSync(
      runner,
      fs
        .readFileSync(runner, "utf8")
        .replace(/^# maestro-secret-scan version:.*$/m, "# maestro-secret-scan version: 0.0.1")
    );
    const v = verify(repo);
    expect(v.stderr).toContain("secret scan: the pre-commit hook is outdated; run: just install-git-hooks");
  });

  it("a file of another tool at Maestro's scan name: the notice says it is not Maestro's", () => {
    const repo = plainRepo();
    fs.mkdirSync(hooksOf(repo.root), { recursive: true });
    fs.writeFileSync(path.join(hooksOf(repo.root), "maestro-secret-scan.sh"), "#!/bin/sh\necho other tool\n", {
      mode: 0o755,
    });
    const v = verify(repo);
    expect(v.stderr).toContain(
      "secret scan: the pre-commit hook is not Maestro's (a file of another tool is at its name); run: just install-git-hooks"
    );
    expect(bytes(path.join(hooksOf(repo.root), "maestro-secret-scan.sh"))).toBe("#!/bin/sh\necho other tool\n");
  });

  it("the user's own pre-commit that does not call Maestro's installed scan: the notice says it is the user's own", () => {
    const repo = plainRepo();
    runNode(INSTALL, [repo.root, "--secret-scan", "on"], os.tmpdir(), repo.env);
    fs.writeFileSync(path.join(hooksOf(repo.root), "pre-commit"), "#!/bin/sh\necho mine\n", { mode: 0o755 });
    const v = verify(repo);
    expect(v.stderr).toContain("is your own and does not run the scan");
    expect(bytes(path.join(hooksOf(repo.root), "pre-commit"))).toBe("#!/bin/sh\necho mine\n");
  });

  it("the protected copy cannot be determined: only Maestro's hook presence is checked, so an installed hook gives no notice", () => {
    const repo = plainRepo();
    runNode(INSTALL, [repo.root, "--secret-scan", "on"], os.tmpdir(), repo.env);
    fs.writeFileSync(
      path.join(repo.home, ".claude", "plugins", "installed_plugins.json"),
      JSON.stringify({ version: 2, plugins: {} })
    );
    const v = verify(repo);
    expect(v.stderr).not.toContain("secret scan: the pre-commit hook");
    expect(v.stdout).toContain("secret scan: ok");
  });

  it("the protected copy cannot be determined and no hook is installed: the notice still says it is not installed", () => {
    const repo = plainRepo();
    fs.writeFileSync(
      path.join(repo.home, ".claude", "plugins", "installed_plugins.json"),
      JSON.stringify({ version: 2, plugins: {} })
    );
    const v = verify(repo);
    expect(v.stderr).toContain("secret scan: the pre-commit hook is not installed");
  });

  it("a Docker worker and CI: no notice", () => {
    const repo = plainRepo();
    const docker = verify(repo, { MAESTRO_WORKER_RUNTIME: "docker" }, ["CI"]);
    expect(docker.stderr).not.toContain("secret scan: the pre-commit hook");
    const ci = verify(repo, { CI: "true" });
    expect(ci.stderr).not.toContain("secret scan: the pre-commit hook");
  });
});
