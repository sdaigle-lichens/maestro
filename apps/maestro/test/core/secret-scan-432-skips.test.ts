// The secret scan's installer skips and scan lines the other files do not reach (task 432): a protected copy whose
// scan has no version line, a user's own maestro-secret-scan.mjs in the hooks folder, a Maestro pre-commit with a
// newer version, and the first-scan lines for a repository with no commit and a clean one. Real installs run as
// processes in scratch repositories under the OS temp folder.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanupHomes, makeRepo, Repo, ROOT, runNode } from "../helpers/git-repo-424.js";
import { recordInstalledPlugin } from "../helpers/protected-copy.js";

afterAll(() => cleanupHomes());

const INSTALL = path.join(ROOT, "plugins/maestro/scripts/maestro-install.js");
const hooksOf = (root: string) => path.join(root, ".git", "hooks");
const bytes = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file).toString("base64") : null);

function install(repo: Repo) {
  const r = runNode(INSTALL, [repo.root, "--secret-scan", "on"], os.tmpdir(), repo.env);
  const json = JSON.parse(r.stdout.trim().split("\n").pop() ?? "{}");
  return { status: r.status, json, ss: json.secretScan ?? null };
}

describe("installer skips and first-scan lines (real process)", () => {
  it("a protected copy inside the temp folder (a folder the worker can write) is refused: one skip line, nothing written", () => {
    const repo = makeRepo("main");
    const plugin = path.join(repo.home, "unversioned-plugin");
    fs.mkdirSync(path.join(plugin, "scripts"), { recursive: true });
    fs.writeFileSync(path.join(plugin, "scripts", "maestro-secret-scan.mjs"), "process.exit(0);\n");
    recordInstalledPlugin(repo.home, { installPath: plugin });
    repo.write("README.md", "hello\n");
    repo.commit("base");
    const r = install(repo);
    expect(r.status).toBe(0);
    expect(r.json.ok).toBe(true);
    expect(r.ss.state).toBe("skipped");
    expect(r.ss.lines.join("\n")).toContain("lies inside");
    expect(fs.existsSync(path.join(hooksOf(repo.root), "maestro-secret-scan.mjs"))).toBe(false);
  });

  it("the user's own maestro-secret-scan.mjs in the hooks folder is foreign: skipped, its bytes kept", () => {
    const repo = makeRepo("main");
    recordInstalledPlugin(repo.home);
    repo.write("README.md", "hello\n");
    repo.commit("base");
    fs.mkdirSync(hooksOf(repo.root), { recursive: true });
    const mine = "// my own scan\nprocess.exit(0);\n";
    fs.writeFileSync(path.join(hooksOf(repo.root), "maestro-secret-scan.mjs"), mine);
    const r = install(repo);
    expect(r.status).toBe(0);
    expect(r.ss.state).toBe("skipped");
    expect(r.ss.lines.join("\n")).toContain("is not Maestro's");
    expect(fs.readFileSync(path.join(hooksOf(repo.root), "maestro-secret-scan.mjs"), "utf8")).toBe(mine);
  });

  it("a Maestro pre-commit with a newer version blocks the refresh: its bytes stay", () => {
    const repo = makeRepo("main");
    recordInstalledPlugin(repo.home);
    repo.write("README.md", "hello\n");
    repo.commit("base");
    fs.mkdirSync(hooksOf(repo.root), { recursive: true });
    const newer = "#!/bin/sh\n# maestro-secret-scan version: 99.0.0\nexit 0\n";
    fs.writeFileSync(path.join(hooksOf(repo.root), "pre-commit"), newer, { mode: 0o755 });
    const before = bytes(path.join(hooksOf(repo.root), "pre-commit"));
    const r = install(repo);
    expect(r.status).toBe(0);
    expect(bytes(path.join(hooksOf(repo.root), "pre-commit"))).toBe(before);
    expect(r.ss.state).not.toBe("installed");
  });

  it("a repository with no commit yet: the first scan says so", () => {
    const repo = makeRepo("main");
    recordInstalledPlugin(repo.home);
    const r = install(repo);
    expect(r.status).toBe(0);
    expect(r.ss.state).toBe("installed");
    expect(r.ss.lines.join("\n")).toContain("no commit yet");
  });

  it("a clean repository: the first scan finds nothing and says so", () => {
    const repo = makeRepo("main");
    recordInstalledPlugin(repo.home);
    repo.write("README.md", "nothing secret\n");
    repo.commit("base");
    const r = install(repo);
    expect(r.status).toBe(0);
    expect(r.ss.state).toBe("installed");
    expect(r.ss.findings).toEqual([]);
    expect(r.ss.lines.join("\n")).toContain("found nothing");
  });
});
