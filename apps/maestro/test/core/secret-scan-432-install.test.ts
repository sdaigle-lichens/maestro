// The secret scan's terminal installer and its hook, end to end (task 432): the plugin's maestro-install.js run as
// a real process with an absolute project folder, the hook it wrote run by a real commit in scratch repositories
// under the OS temp folder, and the user's own-hook line from a linked worktree. Secret-shaped values come from the
// 424 helper's pieces, so this file holds no literal the scan would flag.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanupHomes, makeRepo, POSITIVE, Repo, ROOT, runNode } from "../helpers/git-repo-424.js";
import { recordInstalledPlugin } from "../helpers/protected-copy.js";

afterAll(() => cleanupHomes());

const INSTALL = path.join(ROOT, "plugins/maestro/scripts/maestro-install.js");
const SECRET = POSITIVE.find((p) => p.rule === "github-token")!.value;
const isRoot = process.getuid?.() === 0;
const QUIET_COMMIT = ["-c", "commit.gpgsign=false", "commit", "-q", "-m"];

const hooksOf = (root: string) => path.join(root, ".git", "hooks");
const SCAN_FILES = ["maestro-secret-scan.mjs", "maestro-secret-scan.sh", "pre-commit"];
const sha = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file).toString("base64") : null);

/** The terminal installer as the real command runs it: an absolute project folder, from another folder. */
function install(repo: Repo, ...flags: string[]) {
  const r = runNode(INSTALL, [repo.root, ...flags], os.tmpdir(), repo.env);
  const last = r.stdout.trim().split("\n").pop() ?? "";
  let json: any = null;
  try {
    json = JSON.parse(last);
  } catch {
    json = null;
  }
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, json, ss: json?.secretScan ?? null };
}

/** A quiet commit with no signing and no editor, run with the repository's own environment. */
function quietCommit(repo: Repo, message: string) {
  return repo.raw(...QUIET_COMMIT, message);
}

/** A repository with one clean commit, whose HOME records this repository's plugin folder as the protected copy. */
function plainRepo(): Repo {
  const repo = makeRepo("main");
  recordInstalledPlugin(repo.home);
  repo.write("README.md", "hello\n");
  repo.commit("base");
  return repo;
}

describe("terminal installer, setting on (real process, absolute folder)", () => {
  it("writes the hook; a key-shaped commit is refused naming file, line and rule, never the value; a clean commit prints nothing", () => {
    const repo = plainRepo();
    const r = install(repo, "--secret-scan", "on");
    expect(r.status).toBe(0);
    expect(r.ss.state).toBe("installed");
    for (const f of SCAN_FILES) expect(fs.existsSync(path.join(hooksOf(repo.root), f))).toBe(true);
    expect(fs.readFileSync(path.join(hooksOf(repo.root), "pre-commit"), "utf8")).toContain(
      "# maestro-secret-scan version:"
    );

    repo.write("leak.txt", "ok\n" + SECRET + "\n");
    repo.git("add", "leak.txt");
    const head = repo.git("rev-parse", "HEAD");
    const bad = quietCommit(repo, "add leak");
    expect(bad.status).not.toBe(0);
    expect(bad.stderr).toMatch(/leak\.txt:2: github-token/);
    expect(bad.stdout + bad.stderr).not.toContain(SECRET);
    expect(repo.git("rev-parse", "HEAD")).toBe(head);

    repo.git("rm", "-q", "--cached", "leak.txt");
    fs.rmSync(path.join(repo.root, "leak.txt"));
    repo.write("clean.txt", "nothing secret here\n");
    repo.git("add", "clean.txt");
    const ok = quietCommit(repo, "clean");
    expect(ok.status).toBe(0);
    expect(ok.stdout).toBe("");
    expect(ok.stderr).toBe("");
    expect(repo.git("rev-parse", "HEAD")).not.toBe(head);
  });

  it("a second run with nothing changed writes nothing: same bytes, same mtimes, state current", () => {
    const repo = plainRepo();
    install(repo, "--secret-scan", "on");
    const mt = (f: string) => fs.statSync(path.join(hooksOf(repo.root), f)).mtimeMs;
    const before = SCAN_FILES.map((f) => [sha(path.join(hooksOf(repo.root), f)), mt(f)]);
    const r = install(repo, "--secret-scan", "on");
    expect(r.status).toBe(0);
    expect(r.ss.state).toBe("current");
    expect(r.ss.lines).toEqual([]);
    expect(SCAN_FILES.map((f) => [sha(path.join(hooksOf(repo.root), f)), mt(f)])).toEqual(before);
  });

  it("records the answer in maestro.json as secret_scan true", () => {
    const repo = plainRepo();
    install(repo, "--secret-scan", "on");
    const cfg = JSON.parse(fs.readFileSync(path.join(repo.root, ".claude", "maestro.json"), "utf8"));
    expect(cfg.secret_scan).toBe(true);
  });

  it("refuses an answer other than on or off before writing anything", () => {
    const repo = plainRepo();
    const r = install(repo, "--secret-scan", "maybe");
    expect(r.status).toBe(1);
    expect(r.json).toMatchObject({ ok: false, refused: "secret-scan" });
    expect(fs.existsSync(path.join(hooksOf(repo.root), "maestro-secret-scan.sh"))).toBe(false);
  });
});

describe("setting off, absent, or non-interactive (real process)", () => {
  it("with no answer and no value (non-interactive), no file in the hooks folder changes", () => {
    const repo = plainRepo();
    const r = install(repo);
    expect(r.status).toBe(0);
    expect(r.ss.state).toBe("unset");
    for (const f of SCAN_FILES) expect(fs.existsSync(path.join(hooksOf(repo.root), f))).toBe(false);
  });

  it("--secret-scan off on a clone with no hook writes nothing", () => {
    const repo = plainRepo();
    const r = install(repo, "--secret-scan", "off");
    expect(r.status).toBe(0);
    expect(r.ss.state).toBe("off");
    for (const f of SCAN_FILES) expect(fs.existsSync(path.join(hooksOf(repo.root), f))).toBe(false);
  });

  it("turning it off later keeps the installed hook and prints the command that removes it", () => {
    const repo = plainRepo();
    install(repo, "--secret-scan", "on");
    const before = SCAN_FILES.map((f) => sha(path.join(hooksOf(repo.root), f)));
    const r = install(repo, "--secret-scan", "off");
    expect(r.status).toBe(0);
    expect(r.ss.state).toBe("off-installed");
    expect(SCAN_FILES.map((f) => sha(path.join(hooksOf(repo.root), f)))).toEqual(before);
    const line = r.ss.lines.join("\n");
    expect(line).toContain("off in .claude/maestro.json");
    expect(line).toContain("To remove it, run: rm -f ");
    for (const f of SCAN_FILES) expect(line).toContain(path.join(hooksOf(repo.root), f));
  });

  it("a later run with the setting absent again writes nothing and keeps the hook", () => {
    const repo = plainRepo();
    install(repo, "--secret-scan", "on");
    const cfgPath = path.join(repo.root, ".claude", "maestro.json");
    const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
    delete cfg.secret_scan;
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
    const before = SCAN_FILES.map((f) => sha(path.join(hooksOf(repo.root), f)));
    const r = install(repo);
    expect(r.status).toBe(0);
    expect(r.ss.state).toBe("unset");
    expect(SCAN_FILES.map((f) => sha(path.join(hooksOf(repo.root), f)))).toEqual(before);
  });
});

describe("protected copy as the only source (real process)", () => {
  it("without a protected copy, writes nothing, says why, and the rest of the install succeeds", () => {
    const repo = plainRepo();
    fs.writeFileSync(
      path.join(repo.home, ".claude", "plugins", "installed_plugins.json"),
      JSON.stringify({ version: 2, plugins: {} })
    );
    const r = install(repo, "--secret-scan", "on");
    expect(r.status).toBe(0);
    expect(r.json.ok).toBe(true);
    expect(r.json.runtimeVersion).toBeTruthy();
    expect(r.ss.state).toBe("skipped");
    expect(r.ss.lines.join("\n")).toContain("there is no protected Maestro plugin copy");
    for (const f of SCAN_FILES) expect(fs.existsSync(path.join(hooksOf(repo.root), f))).toBe(false);
  });

  it("copies the protected plugin's scan, never one the project carries", () => {
    const repo = plainRepo();
    repo.write(
      "plugins/maestro/scripts/maestro-secret-scan.mjs",
      "// a project's own scan, not the plugin's\nprocess.exit(0);\n"
    );
    const r = install(repo, "--secret-scan", "on");
    expect(r.status).toBe(0);
    const copied = fs.readFileSync(path.join(hooksOf(repo.root), "maestro-secret-scan.mjs"), "utf8");
    const plugin = fs.readFileSync(path.join(ROOT, "plugins/maestro/scripts/maestro-secret-scan.mjs"), "utf8");
    expect(copied).toContain("maestro-secret-scan version:");
    expect(copied.replace(/^.*maestro-secret-scan version:.*\n/m, "")).toBe(plugin);
  });

  it("replaces an unversioned Maestro copy and refreshes the hook", () => {
    const repo = plainRepo();
    install(repo, "--secret-scan", "on");
    const hooks = hooksOf(repo.root);
    for (const f of SCAN_FILES) {
      const text = fs.readFileSync(path.join(hooks, f), "utf8").replace(/^.*maestro-secret-scan version:.*\n/m, "");
      fs.writeFileSync(path.join(hooks, f), text);
    }
    const r = install(repo, "--secret-scan", "on");
    expect(r.status).toBe(0);
    expect(r.ss.state).toBe("refreshed");
    expect(fs.readFileSync(path.join(hooks, "maestro-secret-scan.mjs"), "utf8")).toContain(
      "maestro-secret-scan version:"
    );
  });

  it("keeps an installed scan newer than this plugin's, and says so", () => {
    const repo = plainRepo();
    install(repo, "--secret-scan", "on");
    const hooks = hooksOf(repo.root);
    for (const f of SCAN_FILES) {
      const p = path.join(hooks, f);
      fs.writeFileSync(
        p,
        fs
          .readFileSync(p, "utf8")
          .replace(/maestro-secret-scan version: [0-9.]+/, "maestro-secret-scan version: 99.0.0")
      );
    }
    const before = SCAN_FILES.map((f) => sha(path.join(hooks, f)));
    const r = install(repo, "--secret-scan", "on");
    expect(r.status).toBe(0);
    expect(r.ss.state).toBe("skipped");
    expect(r.ss.lines.join("\n")).toContain("kept the installed scan (version 99.0.0)");
    expect(SCAN_FILES.map((f) => sha(path.join(hooks, f)))).toEqual(before);
  });
});

describe("skips that leave the rest of the install intact (real process)", () => {
  it("outside a git repository: one reason line, exit 0, install ok", () => {
    const repo = plainRepo();
    const plain = fs.mkdtempSync(path.join(repo.home, "plain-"));
    const r = runNode(INSTALL, [plain, "--secret-scan", "on"], os.tmpdir(), repo.env);
    const json = JSON.parse(r.stdout.trim().split("\n").pop() ?? "{}");
    expect(r.status).toBe(0);
    expect(json.ok).toBe(true);
    expect(json.secretScan.state).toBe("skipped");
    expect(json.secretScan.lines).toEqual([expect.stringContaining("is not in a git repository")]);
  });

  it.skipIf(isRoot)("an unwritable hooks folder skips with one line; the rest of the install succeeds", () => {
    const repo = plainRepo();
    fs.chmodSync(hooksOf(repo.root), 0o555);
    try {
      const r = install(repo, "--secret-scan", "on");
      expect(r.status).toBe(0);
      expect(r.json.ok).toBe(true);
      expect(r.ss.state).toBe("skipped");
      expect(r.ss.lines.join("\n")).toMatch(/is not writable \(EACCES\)/);
    } finally {
      fs.chmodSync(hooksOf(repo.root), 0o755);
    }
  });

  it("in a Docker worker: writes nothing and says why", () => {
    const repo = plainRepo();
    const r = runNode(INSTALL, [repo.root, "--secret-scan", "on"], os.tmpdir(), {
      ...repo.env,
      MAESTRO_WORKER_RUNTIME: "docker",
    });
    const json = JSON.parse(r.stdout.trim().split("\n").pop() ?? "{}");
    expect(r.status).toBe(0);
    expect(json.secretScan.state).toBe("skipped");
    expect(json.secretScan.lines.join("\n")).toContain("Docker worker");
    for (const f of SCAN_FILES) expect(fs.existsSync(path.join(hooksOf(repo.root), f))).toBe(false);
  });
});

describe("first install lists findings without values (real process)", () => {
  it("lists file, line and rule of a committed secret, never its value, and still installs", () => {
    const repo = makeRepo("main");
    recordInstalledPlugin(repo.home);
    repo.write("old/config.txt", "ok\n" + SECRET + "\n");
    repo.commit("committed before the hook");
    const r = install(repo, "--secret-scan", "on");
    expect(r.status).toBe(0);
    expect(r.ss.state).toBe("installed");
    expect(r.ss.findings).toEqual([expect.stringMatching(/old\/config\.txt:2: github-token/)]);
    expect(r.stdout + r.stderr).not.toContain(SECRET);
    expect(r.ss.lines.join("\n")).toContain("found 1 possible secret(s)");
    expect(fs.existsSync(path.join(hooksOf(repo.root), "maestro-secret-scan.sh"))).toBe(true);
  });
});
