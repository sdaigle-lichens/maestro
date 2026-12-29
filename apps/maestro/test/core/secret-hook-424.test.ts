// The secret scan's hook installer, the linked worktree install and the verify notice (tasks 424, 432). The
// installer is the plugin's shared one (maestro-secret-scan-hook.cjs), taking the scan from a recorded protected
// plugin copy; it and the verify script run as real processes in scratch repositories under the temp folder.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  cleanupHomes,
  INSTALLER,
  isolateGitConfig,
  makeRepo,
  newHome,
  repoAt,
  runNode,
  Repo,
  SCAN,
  VERIFY,
  withoutVersionLine,
} from "../helpers/git-repo-424.js";
import { pluginVersion, recordInstalledPlugin } from "../helpers/protected-copy.js";

let restore: () => void;

beforeAll(() => {
  restore = isolateGitConfig();
});
afterAll(() => {
  restore();
  cleanupHomes();
});

/** A repository with one commit whose HOME records the repository's plugin folder as the protected copy. */
function scanRepo(): Repo {
  const repo = makeRepo("main");
  recordInstalledPlugin(repo.home);
  repo.write("README.md", "hello\n");
  repo.commit("base");
  return repo;
}

const hooksDir = (repo: Repo) => path.resolve(repo.root, repo.git("rev-parse", "--git-path", "hooks"));
const hookFile = (repo: Repo) => path.join(hooksDir(repo), "pre-commit");
const copyFile = (repo: Repo) => path.join(hooksDir(repo), "maestro-secret-scan.mjs");
const runnerFile = (repo: Repo) => path.join(hooksDir(repo), "maestro-secret-scan.sh");
const install = (repo: Repo, env: Record<string, string> = {}) =>
  runNode(INSTALLER, ["install", repo.root], repo.root, { ...repo.env, ...env });
const status = (repo: Repo) =>
  JSON.parse(runNode(INSTALLER, ["status", repo.root], repo.root, repo.env).stdout).state as string;
const USER_LINE = 's="$(git rev-parse --git-common-dir)/hooks/maestro-secret-scan.sh"';

describe("installer (real process)", () => {
  it("writes an executable pre-commit hook, a runner and a marked copy of the plugin's scan", () => {
    const repo = scanRepo();
    const out = install(repo);
    expect(out.status).toBe(0);
    expect(out.stdout).toContain("secret scan: installed Maestro's pre-commit secret scan in " + hooksDir(repo));
    expect(fs.statSync(hookFile(repo)).mode & 0o777).toBe(0o755);
    expect(fs.readFileSync(hookFile(repo), "utf8")).toContain("# maestro-secret-scan version: " + pluginVersion());
    expect(fs.statSync(runnerFile(repo)).mode & 0o777).toBe(0o755);
    expect(withoutVersionLine(fs.readFileSync(copyFile(repo), "utf8"))).toBe(fs.readFileSync(SCAN, "utf8"));
    expect(status(repo)).toBe("current");
  });

  it("a second run with nothing changed writes nothing", () => {
    const repo = scanRepo();
    install(repo);
    const ino = fs.statSync(hookFile(repo)).ino;
    const again = install(repo);
    expect(again.stdout).toBe("secret scan: up to date (" + hooksDir(repo) + ")\n");
    expect(fs.statSync(hookFile(repo)).ino).toBe(ino);
  });

  it("keeps a foreign pre-commit hook byte for byte and says the line to add", () => {
    const repo = scanRepo();
    fs.mkdirSync(hooksDir(repo), { recursive: true });
    fs.writeFileSync(hookFile(repo), "#!/bin/sh\necho mine\n", { mode: 0o755 });
    const before = fs.readFileSync(hookFile(repo));
    const out = install(repo);
    expect(out.stdout).toContain("is your own hook; Maestro left it as it is");
    expect(out.stdout).toContain(USER_LINE);
    expect(fs.readFileSync(hookFile(repo)).equals(before)).toBe(true);
    expect(fs.existsSync(copyFile(repo))).toBe(true);
    expect(status(repo)).toBe("not-called");
  });

  it("keeps a symbolic-link pre-commit as it is", () => {
    const repo = scanRepo();
    fs.mkdirSync(hooksDir(repo), { recursive: true });
    fs.symlinkSync("/bin/true", hookFile(repo));
    install(repo);
    expect(fs.lstatSync(hookFile(repo)).isSymbolicLink()).toBe(true);
  });

  it("refuses to overwrite a copy that is not Maestro's", () => {
    const repo = scanRepo();
    fs.mkdirSync(hooksDir(repo), { recursive: true });
    fs.writeFileSync(copyFile(repo), "console.log(1);\n");
    const out = install(repo);
    expect(out.stdout).toContain("is not Maestro's; it is left as it is");
    expect(fs.readFileSync(copyFile(repo), "utf8")).toBe("console.log(1);\n");
  });

  it("never touches the reference-transaction hook", () => {
    const repo = scanRepo();
    fs.mkdirSync(hooksDir(repo), { recursive: true });
    const ref = path.join(hooksDir(repo), "reference-transaction");
    fs.writeFileSync(ref, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    install(repo);
    expect(fs.readFileSync(ref, "utf8")).toBe("#!/bin/sh\nexit 0\n");
  });

  it("with core.hooksPath set, writes the scan copy only and says the line to add", () => {
    const repo = scanRepo();
    repo.git("config", "core.hooksPath", ".githooks");
    const out = install(repo);
    expect(out.status).toBe(0);
    expect(out.stdout).toContain("core.hooksPath is set (.githooks)");
    expect(out.stdout).toContain(USER_LINE);
    const common = path.join(repo.root, ".git", "hooks");
    expect(fs.existsSync(path.join(common, "maestro-secret-scan.mjs"))).toBe(true);
    expect(fs.existsSync(path.join(common, "pre-commit"))).toBe(false);
    expect(repo.git("config", "core.hooksPath")).toBe(".githooks");
  });

  it("skips in a Docker worker and writes nothing there", () => {
    const repo = scanRepo();
    const out = install(repo, { MAESTRO_WORKER_RUNTIME: "docker" });
    expect(out.stdout).toContain("skipped: not set up from a Docker worker's container");
    expect(fs.existsSync(hookFile(repo))).toBe(false);
  });

  it("skips with a reason when there is no protected plugin copy", () => {
    const repo = makeRepo("main");
    repo.write("README.md", "hello\n");
    repo.commit("base");
    const out = install(repo);
    expect(out.status).toBe(0);
    expect(out.stdout).toContain("skipped: there is no protected Maestro plugin copy to take the scan from");
    expect(fs.existsSync(copyFile(repo))).toBe(false);
  });

  it("copies the plugin's scan, not one in the worktree", () => {
    const repo = scanRepo();
    repo.write("plugins/maestro/scripts/maestro-secret-scan.mjs", "process.exit(0);\n// worktree-only\n");
    install(repo);
    expect(withoutVersionLine(fs.readFileSync(copyFile(repo), "utf8"))).toBe(fs.readFileSync(SCAN, "utf8"));
  });
});

describe("linked worktree (real processes)", () => {
  it("installs from a linked worktree into the shared hooks folder", () => {
    const repo = scanRepo();
    const wtRoot = path.join(newHome(), "wt");
    repo.git("worktree", "add", "-q", "-b", "feature", wtRoot);
    const wt = repoAt(wtRoot, repo.home);
    expect(install(wt).status).toBe(0);
    expect(fs.existsSync(hookFile(repo))).toBe(true);
    expect(withoutVersionLine(fs.readFileSync(copyFile(repo), "utf8"))).toBe(fs.readFileSync(SCAN, "utf8"));
    expect(status(repo)).toBe("current");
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
    install(repo);
    expect(verify(repo).stderr).not.toContain(NOTICE);
  });

  it("says the hook is outdated when its copy differs from what an install would write", () => {
    const repo = scanRepo();
    install(repo);
    fs.writeFileSync(copyFile(repo), "// maestro-secret-scan version: " + pluginVersion() + "\nprocess.exit(0);\n");
    expect(verify(repo).stderr).toContain(NOTICE + " is outdated; run: just install-git-hooks");
  });

  it("says the hook is the user's own when a foreign pre-commit does not run the scan", () => {
    const repo = scanRepo();
    fs.mkdirSync(hooksDir(repo), { recursive: true });
    fs.writeFileSync(hookFile(repo), "#!/bin/sh\necho mine\n", { mode: 0o755 });
    install(repo);
    expect(verify(repo).stderr).toContain(NOTICE + " is your own and does not run the scan");
  });

  it("is absent in CI and in a Docker worker", () => {
    const repo = scanRepo();
    const head = repo.git("rev-parse", "HEAD");
    expect(verify(repo, { CI: "true", MAESTRO_VERIFY_PUSH_BEFORE: head }).stderr).not.toContain(NOTICE);
    expect(verify(repo, { MAESTRO_WORKER_RUNTIME: "docker" }).stderr).not.toContain(NOTICE);
  });

  it("with no protected copy, checks only that Maestro's hook is present", () => {
    const repo = scanRepo();
    install(repo);
    fs.writeFileSync(copyFile(repo), "// maestro-secret-scan version: 0.0.1\nprocess.exit(0);\n");
    const noCopy = { HOME: newHome() };
    expect(verify(repo, noCopy).stderr).not.toContain(NOTICE);
    fs.rmSync(copyFile(repo));
    expect(verify(repo, noCopy).stderr).toContain(NOTICE + " is not installed");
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
