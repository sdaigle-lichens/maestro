// The secret scan's hook when the project has its own pre-commit or core.hooksPath (task 432): the one line the
// installer prints, added by the user, refuses a secret in the main checkout and in a linked worktree, refuses a
// crashed scan, lets a commit through with a notice when the scan copy is absent, and runs with node off the PATH.
// Real commits in scratch repositories under the OS temp folder; uninstall runs as a real process.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanupHomes, makeRepo, POSITIVE, Repo, repoAt, ROOT, runNode } from "../helpers/git-repo-424.js";
import { recordInstalledPlugin } from "../helpers/protected-copy.js";

afterAll(() => cleanupHomes());

const INSTALL = path.join(ROOT, "plugins/maestro/scripts/maestro-install.js");
const UNINSTALL = path.join(ROOT, "plugins/maestro/scripts/maestro-uninstall.js");
const SECRET = POSITIVE.find((p) => p.rule === "github-token")!.value;
const QUIET_COMMIT = ["-c", "commit.gpgsign=false", "commit", "-q", "-m"];
const SCAN_FILES = ["maestro-secret-scan.mjs", "maestro-secret-scan.sh", "pre-commit"];

const hooksOf = (root: string) => path.join(root, ".git", "hooks");
const bytes = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file).toString("base64") : null);

function install(repo: Repo, ...flags: string[]) {
  const r = runNode(INSTALL, [repo.root, ...flags], os.tmpdir(), repo.env);
  const json = JSON.parse(r.stdout.trim().split("\n").pop() ?? "{}");
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, json, ss: json.secretScan ?? null };
}

function quietCommit(repo: Repo, message: string) {
  return repo.raw(...QUIET_COMMIT, message);
}

function plainRepo(): Repo {
  const repo = makeRepo("main");
  recordInstalledPlugin(repo.home);
  repo.write("README.md", "hello\n");
  repo.commit("base");
  return repo;
}

/** A repository whose own pre-commit hook (a user's, not Maestro's) is written before the install. */
function foreignHookRepo(userHook: string): Repo {
  const repo = plainRepo();
  fs.mkdirSync(hooksOf(repo.root), { recursive: true });
  fs.writeFileSync(path.join(hooksOf(repo.root), "pre-commit"), userHook, { mode: 0o755 });
  return repo;
}

/** Writes the user's pre-commit as the printed line says to: their own hook plus that one line. */
function addLineToUserHook(repo: Repo, line: string) {
  fs.writeFileSync(path.join(hooksOf(repo.root), "pre-commit"), "#!/bin/sh\necho mine\n" + line + "\n", {
    mode: 0o755,
  });
}

describe("a foreign pre-commit or core.hooksPath (real process)", () => {
  it("keeps the user's pre-commit, reference-transaction and git config byte for byte, writes the scan copy, and prints the line", () => {
    const repo = foreignHookRepo("#!/bin/sh\necho mine\n");
    fs.writeFileSync(path.join(hooksOf(repo.root), "reference-transaction"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    const before = {
      pre: bytes(path.join(hooksOf(repo.root), "pre-commit")),
      rt: bytes(path.join(hooksOf(repo.root), "reference-transaction")),
      config: bytes(path.join(repo.root, ".git", "config")),
    };
    const r = install(repo, "--secret-scan", "on");
    expect(r.status).toBe(0);
    expect(r.ss.state).toBe("installed");
    expect(r.ss.userHookLine).toContain("maestro-secret-scan.sh");
    expect(r.ss.lines.join("\n")).toContain("is your own hook");
    expect(bytes(path.join(hooksOf(repo.root), "pre-commit"))).toBe(before.pre);
    expect(bytes(path.join(hooksOf(repo.root), "reference-transaction"))).toBe(before.rt);
    expect(bytes(path.join(repo.root, ".git", "config"))).toBe(before.config);
    expect(fs.existsSync(path.join(hooksOf(repo.root), "maestro-secret-scan.sh"))).toBe(true);
  });

  it("core.hooksPath set: writes the scan copy only, names the user's hook, leaves the config and the hook as they are", () => {
    const repo = plainRepo();
    repo.git("config", "core.hooksPath", ".husky");
    fs.mkdirSync(path.join(repo.root, ".husky"), { recursive: true });
    fs.writeFileSync(path.join(repo.root, ".husky", "pre-commit"), "#!/bin/sh\necho husky\n", { mode: 0o755 });
    const huskyBefore = bytes(path.join(repo.root, ".husky", "pre-commit"));
    const configBefore = bytes(path.join(repo.root, ".git", "config"));
    const r = install(repo, "--secret-scan", "on");
    expect(r.status).toBe(0);
    expect(r.ss.lines.join("\n")).toContain("core.hooksPath is set (.husky)");
    expect(fs.existsSync(path.join(hooksOf(repo.root), "pre-commit"))).toBe(false);
    expect(bytes(path.join(repo.root, ".husky", "pre-commit"))).toBe(huskyBefore);
    expect(bytes(path.join(repo.root, ".git", "config"))).toBe(configBefore);
  });

  it("with the printed line added, refuses a secret in the main checkout", () => {
    const repo = foreignHookRepo("#!/bin/sh\necho mine\n");
    const r = install(repo, "--secret-scan", "on");
    addLineToUserHook(repo, r.ss.userHookLine);
    const head = repo.git("rev-parse", "HEAD");
    repo.write("leak.txt", "ok\n" + SECRET + "\n");
    repo.git("add", "leak.txt");
    const bad = quietCommit(repo, "main checkout leak");
    expect(bad.status).not.toBe(0);
    expect(bad.stderr).toMatch(/leak\.txt:2: github-token/);
    expect(bad.stdout + bad.stderr).not.toContain(SECRET);
    expect(repo.git("rev-parse", "HEAD")).toBe(head);
    repo.git("rm", "-q", "--cached", "leak.txt");
    fs.rmSync(path.join(repo.root, "leak.txt"));
    repo.write("clean.txt", "fine\n");
    repo.git("add", "clean.txt");
    expect(quietCommit(repo, "clean").status).toBe(0);
  });

  it("with the printed line added, refuses a secret in a linked worktree", () => {
    const repo = foreignHookRepo("#!/bin/sh\necho mine\n");
    const r = install(repo, "--secret-scan", "on");
    addLineToUserHook(repo, r.ss.userHookLine);
    const wt = path.join(repo.home, "linked-wt");
    repo.raw("worktree", "add", "-q", wt, "-b", "linked-432");
    const wtRepo = repoAt(wt, repo.home);
    wtRepo.write("leak.txt", "ok\n" + SECRET + "\n");
    wtRepo.git("add", "leak.txt");
    const bad = quietCommit(wtRepo, "linked worktree leak");
    expect(bad.status).not.toBe(0);
    expect(bad.stderr).toMatch(/leak\.txt:2: github-token/);
    expect(bad.stdout + bad.stderr).not.toContain(SECRET);
  });

  it("with the printed line added, refuses when the scan crashes", () => {
    const repo = foreignHookRepo("#!/bin/sh\necho mine\n");
    const r = install(repo, "--secret-scan", "on");
    addLineToUserHook(repo, r.ss.userHookLine);
    fs.writeFileSync(path.join(hooksOf(repo.root), "maestro-secret-scan.mjs"), "this is not javascript {{{\n");
    repo.write("clean.txt", "fine\n");
    repo.git("add", "clean.txt");
    const crash = quietCommit(repo, "crash");
    expect(crash.status).not.toBe(0);
    expect(crash.stderr).toMatch(/the scan could not run \(exit 2\)/);
  });

  it("with the printed line added and the scan copy absent, lets the commit through with a notice", () => {
    const repo = foreignHookRepo("#!/bin/sh\necho mine\n");
    const r = install(repo, "--secret-scan", "on");
    addLineToUserHook(repo, r.ss.userHookLine);
    fs.rmSync(path.join(hooksOf(repo.root), "maestro-secret-scan.sh"));
    repo.write("leak.txt", "ok\n" + SECRET + "\n");
    repo.git("add", "leak.txt");
    const pass = quietCommit(repo, "no copy");
    expect(pass.status).toBe(0);
    expect(pass.stderr).toContain("this commit is not scanned");
  });
});

describe("node off the PATH (real commits)", () => {
  /** A folder on PATH holding only the programs the hook needs (git, sh, dirname), never node. */
  function binWithoutNode(repo: Repo): string {
    const bin = path.join(repo.home, "bin-no-node");
    fs.mkdirSync(bin, { recursive: true });
    for (const name of ["git", "sh", "dirname"]) {
      const found = (process.env.PATH ?? "")
        .split(path.delimiter)
        .map((d) => path.join(d, name))
        .find((p) => fs.existsSync(p));
      if (!found) throw new Error("test needs " + name + " on PATH");
      fs.symlinkSync(fs.realpathSync(found), path.join(bin, name));
    }
    return bin;
  }

  it("the recorded node runs the scan when node is not on the PATH; a secret is still refused", () => {
    const repo = plainRepo();
    const r = install(repo, "--secret-scan", "on");
    expect(r.status).toBe(0);
    expect(fs.readFileSync(path.join(hooksOf(repo.root), "maestro-secret-scan.sh"), "utf8")).toContain(
      "MAESTRO_NODE='"
    );
    const savedPath = repo.env.PATH;
    repo.env.PATH = binWithoutNode(repo);
    try {
      repo.write("leak.txt", "ok\n" + SECRET + "\n");
      repo.git("add", "leak.txt");
      const bad = quietCommit(repo, "no node path leak");
      expect(bad.status).not.toBe(0);
      expect(bad.stderr).toMatch(/leak\.txt:2: github-token/);
    } finally {
      repo.env.PATH = savedPath;
    }
  });

  it("neither node on the PATH nor a working recorded node: the commit is refused with a clear message", () => {
    const repo = plainRepo();
    install(repo, "--secret-scan", "on");
    const runner = path.join(hooksOf(repo.root), "maestro-secret-scan.sh");
    fs.writeFileSync(
      runner,
      fs.readFileSync(runner, "utf8").replace(/^MAESTRO_NODE=.*$/m, "MAESTRO_NODE='/nonexistent/node'")
    );
    const savedPath = repo.env.PATH;
    repo.env.PATH = binWithoutNode(repo);
    try {
      repo.write("clean.txt", "fine\n");
      repo.git("add", "clean.txt");
      const refused = quietCommit(repo, "neither node");
      expect(refused.status).not.toBe(0);
      expect(refused.stderr).toContain("no node on PATH and no working recorded node");
    } finally {
      repo.env.PATH = savedPath;
    }
  });
});

describe("uninstall, both levels (real process)", () => {
  for (const flags of [[], ["--purge"]] as const) {
    const level = flags.length ? "purge" : "plain";

    it(level + ": removes only Maestro's hook files and keeps the allowlist", () => {
      const repo = plainRepo();
      install(repo, "--secret-scan", "on");
      repo.write(".githooks/secret-scan-allowlist.json", "[]\n");
      const r = runNode(UNINSTALL, [repo.root, ...flags], os.tmpdir(), repo.env);
      expect(r.status).toBe(0);
      for (const f of SCAN_FILES) expect(fs.existsSync(path.join(hooksOf(repo.root), f))).toBe(false);
      expect(fs.readFileSync(path.join(repo.root, ".githooks", "secret-scan-allowlist.json"), "utf8")).toBe("[]\n");
      expect(r.stdout + r.stderr).toContain("for the whole repository");
    });

    it(level + ": keeps a foreign pre-commit and the reference-transaction hook byte for byte", () => {
      const repo = foreignHookRepo("#!/bin/sh\necho mine\n");
      fs.writeFileSync(path.join(hooksOf(repo.root), "reference-transaction"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
      install(repo, "--secret-scan", "on");
      const pre = bytes(path.join(hooksOf(repo.root), "pre-commit"));
      const rt = bytes(path.join(hooksOf(repo.root), "reference-transaction"));
      const r = runNode(UNINSTALL, [repo.root, ...flags], os.tmpdir(), repo.env);
      expect(r.status).toBe(0);
      expect(bytes(path.join(hooksOf(repo.root), "pre-commit"))).toBe(pre);
      expect(bytes(path.join(hooksOf(repo.root), "reference-transaction"))).toBe(rt);
      expect(fs.existsSync(path.join(hooksOf(repo.root), "maestro-secret-scan.sh"))).toBe(false);
    });
  }
});
