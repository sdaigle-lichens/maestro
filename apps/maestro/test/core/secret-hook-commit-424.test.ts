// The secret scan's pre-commit hook end to end (task 424): a real `git commit` in scratch repositories under
// the OS temp folder, with the hook written by the real installer (task 432: the plugin's shared installer,
// taking the scan from a recorded protected plugin copy). Secret-shaped values come from the helper's
// pieces, so this file holds no literal the scan would flag.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  cleanupHomes,
  INSTALLER,
  makeRepo,
  newHome,
  POSITIVE,
  repoAt,
  Repo,
  runNode,
  SCAN,
  withoutVersionLine,
} from "../helpers/git-repo-424.js";
import { recordInstalledPlugin } from "../helpers/protected-copy.js";

afterAll(() => cleanupHomes());

const SECRET = POSITIVE.find((p) => p.rule === "github-token")!.value;
// The hook runs `node` from PATH: put the test's own node first, so a clean commit proves it runs.
const NODE_DIR = path.dirname(process.execPath);

const hooksDir = (repo: Repo) => path.resolve(repo.root, repo.git("rev-parse", "--git-path", "hooks"));

/** A repository on main with the hook installed by the real installer from the recorded plugin copy. */
function installedRepo(): Repo {
  const repo = makeRepo("main");
  recordInstalledPlugin(repo.home);
  repo.write("README.md", "hello\n");
  repo.commit("base");
  const inst = runNode(INSTALLER, ["install", repo.root], repo.root, repo.env);
  expect(inst.status).toBe(0);
  return repo;
}

/** A real `git commit` (no signing, no editor) with the commit's own hook environment. */
function commitRaw(repo: Repo, message: string) {
  const env = { ...repo.env, PATH: NODE_DIR + path.delimiter + (repo.env.PATH ?? "") };
  const res = spawnSync("git", ["-c", "commit.gpgsign=false", "commit", "-q", "-m", message], {
    cwd: repo.root,
    env,
    encoding: "utf8",
  });
  return { status: res.status, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

describe("pre-commit hook on real commits (task 424)", () => {
  it("refuses a staged secret: HEAD does not move, the output names file, line and rule, never the value", () => {
    const repo = installedRepo();
    const head = repo.git("rev-parse", "HEAD");
    repo.write("leak.txt", "ok\n" + SECRET + "\n");
    repo.git("add", "leak.txt");
    const out = commitRaw(repo, "add leak");
    expect(out.status).toBe(1);
    expect(repo.git("rev-parse", "HEAD")).toBe(head);
    expect(out.stderr).toContain("secret scan: leak.txt:2: github-token\n");
    expect(out.stderr).toContain("the commit is refused");
    expect(out.stdout + out.stderr).not.toContain(SECRET);
  });

  it("does not block a secret that is only in the working copy", () => {
    const repo = installedRepo();
    repo.write("a.txt", "clean\n");
    repo.commit("a");
    repo.write("a.txt", "ok\n" + SECRET + "\n");
    repo.write("b.txt", "clean\n");
    repo.git("add", "b.txt");
    const head = repo.git("rev-parse", "HEAD");
    const out = commitRaw(repo, "b");
    expect(out.status).toBe(0);
    expect(repo.git("rev-parse", "HEAD")).not.toBe(head);
    expect(out.stderr).not.toContain("secret scan");
  });

  it("a clean commit succeeds and the hook prints nothing", () => {
    const repo = installedRepo();
    repo.write("a.txt", "clean\n");
    repo.git("add", "a.txt");
    const head = repo.git("rev-parse", "HEAD");
    const out = commitRaw(repo, "clean");
    expect(out.status).toBe(0);
    expect(out.stdout).toBe("");
    expect(out.stderr).toBe("");
    expect(repo.git("rev-parse", "HEAD")).not.toBe(head);
  });

  it.each([
    ["an uncaught error", 'throw new Error("boom");\n'],
    ["a syntax error", "process.exitCode = ;\n"],
    ["a missing import", 'import "./no-such-module-424.mjs";\n'],
    ["an async throw", 'await Promise.resolve();\nthrow new Error("late");\n'],
    ["an unhandled rejection", 'Promise.reject(new Error("unhandled"));\n'],
    ["an explicit exit 2", "process.exit(2);\n"],
    ["a missing copy", null],
  ] as const)("refuses the commit when the installed scan crashes: %s", (_label, body) => {
    const repo = installedRepo();
    const copy = path.join(hooksDir(repo), "maestro-secret-scan.mjs");
    if (body === null) fs.rmSync(copy);
    else fs.writeFileSync(copy, body);
    repo.write("a.txt", "clean\n");
    repo.git("add", "a.txt");
    const head = repo.git("rev-parse", "HEAD");
    const out = commitRaw(repo, "crash");
    expect(out.status).not.toBe(0);
    expect(repo.git("rev-parse", "HEAD")).toBe(head);
    expect(out.stderr).toContain("the scan could not run (exit 2), so the commit is refused");
  });

  it("a linked worktree's changed scan does not reach the installed hook, and reinstalling copies the plugin's scan", () => {
    const repo = installedRepo();
    const wtRoot = path.join(newHome(), "wt");
    repo.git("worktree", "add", "-q", "-b", "feature", wtRoot);
    const wt = repoAt(wtRoot, repo.home);
    wt.write("plugins/maestro/scripts/maestro-secret-scan.mjs", "process.exit(0);\n");
    wt.write("leak.txt", "ok\n" + SECRET + "\n");
    wt.git("add", "-A");
    const head = wt.git("rev-parse", "HEAD");
    const out = commitRaw(wt, "leak in worktree");
    expect(out.status).toBe(1);
    expect(wt.git("rev-parse", "HEAD")).toBe(head);
    expect(out.stderr).toContain("secret scan: leak.txt:2: github-token");
    expect(out.stdout + out.stderr).not.toContain(SECRET);

    fs.writeFileSync(path.join(hooksDir(repo), "maestro-secret-scan.mjs"), "// maestro-secret-scan version: 0.0.1\n");
    const inst = runNode(INSTALLER, ["install", wtRoot], wtRoot, wt.env);
    expect(inst.status).toBe(0);
    const copy = path.join(hooksDir(repo), "maestro-secret-scan.mjs");
    expect(withoutVersionLine(fs.readFileSync(copy, "utf8"))).toBe(fs.readFileSync(SCAN, "utf8"));
    expect(fs.readFileSync(copy, "utf8")).not.toBe("process.exit(0);\n");
  });
});
