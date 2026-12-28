// The secret scan's installer, the linked worktree install and the verify notice (task 424). The installer
// and verify script run as real processes; the scan repositories are scratch repositories under the temp folder.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  cleanupHomes,
  INSTALLER,
  isolateGitConfig,
  loadScript,
  makeRepo,
  newHome,
  repoAt,
  runNode,
  Repo,
  SCAN,
  VERIFY,
} from "../helpers/git-repo-424.js";

const inst = () => loadScript(INSTALLER, { env: {} }).exports;
let restore: () => void;

beforeAll(() => {
  restore = isolateGitConfig();
});
afterAll(() => {
  restore();
  cleanupHomes();
});

/** A repository whose default branch carries the scan (the installer takes its copy from there). */
function scanRepo(): Repo {
  const repo = makeRepo("main");
  repo.write(".githooks/secret-scan.mjs", fs.readFileSync(SCAN, "utf8"));
  repo.write("README.md", "hello\n");
  repo.commit("base");
  return repo;
}

const hooksDir = (repo: Repo) => path.resolve(repo.root, repo.git("rev-parse", "--git-path", "hooks"));
const hookFile = (repo: Repo) => path.join(hooksDir(repo), "pre-commit");
const copyFile = (repo: Repo) => path.join(hooksDir(repo), "maestro-secret-scan.mjs");
const cli = (script: string, repo: Repo, env: Record<string, string> = {}) =>
  runNode(script, [], repo.root, { ...repo.env, ...env });

describe("installer (in-process)", () => {
  it("writes an executable pre-commit hook and a copy of the default branch's scan, marked", () => {
    const repo = scanRepo();
    const result = inst().install(repo.root);
    expect(result.ok).toBe(true);
    expect(fs.readFileSync(hookFile(repo), "utf8")).toBe(inst().HOOK_TEXT);
    expect(fs.statSync(hookFile(repo)).mode & 0o777).toBe(0o755);
    expect(fs.readFileSync(hookFile(repo), "utf8")).toContain(inst().MARKER);
    expect(fs.readFileSync(copyFile(repo), "utf8")).toBe(fs.readFileSync(SCAN, "utf8"));
    expect(inst().hookStatus(repo.root)).toBe("current");
  });

  it("a second run with nothing changed writes nothing", () => {
    const repo = scanRepo();
    inst().install(repo.root);
    const ino = fs.statSync(hookFile(repo)).ino;
    const again = inst().install(repo.root);
    expect(again.lines).toEqual(["install-git-hooks: up to date (" + hooksDir(repo) + ")"]);
    expect(fs.statSync(hookFile(repo)).ino).toBe(ino);
  });

  it("keeps a foreign pre-commit hook byte for byte and says the line to add", () => {
    const repo = scanRepo();
    fs.mkdirSync(hooksDir(repo), { recursive: true });
    fs.writeFileSync(hookFile(repo), "#!/bin/sh\necho mine\n", { mode: 0o755 });
    const before = fs.readFileSync(hookFile(repo));
    const result = inst().install(repo.root);
    expect(result.ok).toBe(false);
    expect(result.lines.join("\n")).toContain("is a pre-commit hook of your own; left as it is");
    expect(result.lines.join("\n")).toContain('node "$(dirname "$0")/maestro-secret-scan.mjs" staged || exit 1');
    expect(fs.readFileSync(hookFile(repo)).equals(before)).toBe(true);
    expect(inst().hookStatus(repo.root)).toBe("foreign");
  });

  it("keeps a symbolic-link pre-commit as it is", () => {
    const repo = scanRepo();
    fs.mkdirSync(hooksDir(repo), { recursive: true });
    fs.symlinkSync("/bin/true", hookFile(repo));
    expect(inst().install(repo.root).ok).toBe(false);
    expect(fs.lstatSync(hookFile(repo)).isSymbolicLink()).toBe(true);
  });

  it("refuses to overwrite a copy that is not Maestro's", () => {
    const repo = scanRepo();
    fs.mkdirSync(hooksDir(repo), { recursive: true });
    fs.writeFileSync(copyFile(repo), "console.log(1);\n");
    const result = inst().install(repo.root);
    expect(result.ok).toBe(false);
    expect(result.lines.join("\n")).toContain("is not Maestro's; left as it is");
    expect(fs.readFileSync(copyFile(repo), "utf8")).toBe("console.log(1);\n");
  });

  it("never touches the reference-transaction hook", () => {
    const repo = scanRepo();
    fs.mkdirSync(hooksDir(repo), { recursive: true });
    const ref = path.join(hooksDir(repo), "reference-transaction");
    fs.writeFileSync(ref, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    inst().install(repo.root);
    expect(fs.readFileSync(ref, "utf8")).toBe("#!/bin/sh\nexit 0\n");
  });

  it("refuses when core.hooksPath is set", () => {
    const repo = scanRepo();
    repo.git("config", "core.hooksPath", ".githooks");
    expect(() => inst().install(repo.root)).toThrow(/core\.hooksPath is set/);
  });

  it("refuses in a Docker worker and writes nothing there", () => {
    const repo = scanRepo();
    const docker = loadScript(INSTALLER, { env: { MAESTRO_WORKER_RUNTIME: "docker" } }).exports;
    const result = docker.install(repo.root);
    expect(result.ok).toBe(false);
    expect(result.lines.join("\n")).toContain("read-only");
    expect(fs.existsSync(hookFile(repo))).toBe(false);
  });

  it("refuses when the default branch has no scan to copy", () => {
    const repo = makeRepo("main");
    repo.write("README.md", "hello\n");
    repo.commit("base");
    expect(() => inst().install(repo.root)).toThrow(/has no \.githooks\/secret-scan\.mjs yet/);
  });

  it("copies the default branch's scan, not the one in the worktree", () => {
    const repo = scanRepo();
    repo.write(".githooks/secret-scan.mjs", "process.exit(0);\n// worktree-only\n");
    inst().install(repo.root);
    expect(fs.readFileSync(copyFile(repo), "utf8")).toBe(fs.readFileSync(SCAN, "utf8"));
  });
});

describe("installer CLI and linked worktree (real processes)", () => {
  it("installs with the CLI and exits 0", () => {
    const repo = scanRepo();
    const out = cli(INSTALLER, repo);
    expect(out.status).toBe(0);
    expect(out.stdout).toContain("install-git-hooks: wrote");
  });

  it("refuses the CLI install with exit 1 when the default branch has no scan", () => {
    const repo = makeRepo("main");
    repo.write("README.md", "x\n");
    repo.commit("base");
    const out = cli(INSTALLER, repo);
    expect(out.status).toBe(1);
    expect(out.stderr).toContain("has no .githooks/secret-scan.mjs yet");
  });

  it("installs from a linked worktree into the shared hooks folder, copying the default branch's scan", () => {
    const repo = scanRepo();
    const wtRoot = path.join(newHome(), "wt");
    repo.git("worktree", "add", "-q", "-b", "feature", wtRoot);
    const wt = repoAt(wtRoot, repo.home);
    wt.write(".githooks/secret-scan.mjs", "process.exit(0);\n// worktree-only\n");
    expect(cli(INSTALLER, wt).status).toBe(0);
    expect(fs.existsSync(hookFile(repo))).toBe(true);
    expect(fs.readFileSync(copyFile(repo), "utf8")).toBe(fs.readFileSync(SCAN, "utf8"));
    expect(inst().hookStatus(repo.root)).toBe("current");
  });
});

describe("verify notice (real process)", () => {
  const verify = (repo: Repo, env: Record<string, string> = {}) =>
    runNode(VERIFY, [], repo.root, { ...repo.env, ...env });
  const NOTICE = "secret scan: the pre-commit hook";

  it("prints the notice when the hook is missing, and does not fail the run", () => {
    const repo = scanRepo();
    const out = verify(repo);
    expect(out.status).toBe(0);
    expect(out.stderr).toContain(NOTICE + " is not installed; run: just install-git-hooks");
    expect(out.stdout).toContain("secret scan: ok (tree");
  });

  it("prints no notice once the hook is installed and current", () => {
    const repo = scanRepo();
    cli(INSTALLER, repo);
    expect(verify(repo).stderr).not.toContain(NOTICE);
  });

  it("says the hook is outdated when its copy differs from the default branch's", () => {
    const repo = scanRepo();
    cli(INSTALLER, repo);
    fs.writeFileSync(copyFile(repo), "process.exit(0);\n");
    expect(verify(repo).stderr).toContain(NOTICE + " is outdated; run: just install-git-hooks");
  });

  it("says the hook is the user's own when a foreign pre-commit does not run the scan", () => {
    const repo = scanRepo();
    fs.mkdirSync(hooksDir(repo), { recursive: true });
    fs.writeFileSync(hookFile(repo), "#!/bin/sh\necho mine\n", { mode: 0o755 });
    expect(verify(repo).stderr).toContain(NOTICE + " is your own and does not run the scan");
  });

  it("is absent in CI and in a Docker worker", () => {
    const repo = scanRepo();
    const head = repo.git("rev-parse", "HEAD");
    expect(verify(repo, { CI: "true", MAESTRO_VERIFY_PUSH_BEFORE: head }).stderr).not.toContain(NOTICE);
    expect(verify(repo, { MAESTRO_WORKER_RUNTIME: "docker" }).stderr).not.toContain(NOTICE);
  });

  it("is absent while the default branch has no scan yet", () => {
    const repo = makeRepo("main");
    repo.write("README.md", "x\n");
    repo.commit("base");
    repo.write(".githooks/secret-scan.mjs", fs.readFileSync(SCAN, "utf8"));
    const out = verify(repo);
    expect(out.status).toBe(0);
    expect(out.stderr).not.toContain(NOTICE);
  });

  it("sends the notice through MAESTRO_VERIFY_NOTICE as well as stderr", () => {
    const repo = scanRepo();
    const sink = path.join(repo.home, "notice.txt");
    fs.writeFileSync(sink, "");
    const out = verify(repo, { MAESTRO_VERIFY_NOTICE: sink });
    expect(out.stderr).toContain(NOTICE);
    expect(fs.readFileSync(sink, "utf8")).toContain(NOTICE + " is not installed");
  });
});
