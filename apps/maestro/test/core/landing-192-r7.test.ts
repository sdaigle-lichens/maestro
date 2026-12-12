// Task 192, test round 7 (QA after the third review): independent probes of the three reported blockers
// and the switch-back wording. Real temp git repositories; the installed
// .claude/scripts/maestro-task-status.cjs runs as a child process and nothing is mocked. Faults are injected
// from outside the script: a `git` on PATH that lets `merge --abort` succeed and then fails `update-index`
// (the restore's index write), a `git` that fails `merge --abort` outright, and a pre-merge-commit hook that
// refuses the merge.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const HEADFILE = "notes/head";
const AUTOFILE = "notes/auto";
const REAL_GIT = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-192-r7-")));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** Run the installed script. `bin` is a directory whose `git` shadows the real one on PATH. */
function status(root: string, args: string[], bin?: string) {
  const e: NodeJS.ProcessEnv = {
    ...pinnedEnv(tmp),
    CLAUDE_PROJECT_DIR: root,
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@t",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@t",
  };
  delete e.MAESTRO_WORKER_RUNTIME;
  delete e.CLAUDE_CODE_SESSION_ID;
  if (bin) e.PATH = `${bin}${path.delimiter}${e.PATH}`;
  const res = runScript([path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), ...args], {
    cwd: root,
    encoding: "utf8",
    env: e,
  });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

/** A directory holding a `git` that runs `body` first; the real git then runs unless the body exits. */
function gitShim(body: string): string {
  const bin = fs.mkdtempSync(path.join(tmp, "bin-"));
  fs.writeFileSync(path.join(bin, "git"), `#!/bin/sh\n${body}\nexec '${REAL_GIT}' "$@"\n`, { mode: 0o755 });
  return bin;
}

function write(root: string, rel: string, content: string) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
const read = (root: string, rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const commitAll = (cwd: string, message: string) => {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", message);
};

async function installed(landing: object = {}): Promise<string> {
  return fromTemplate(JSON.stringify(landing), path.join(tmp, "repo"), async (root) => {
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "reports.sqlite"),
      path.join(path.dirname(root), "tags.sqlite"),
      path.join(path.dirname(root), "handoffs.sqlite")
    );
    const cfg = JSON.parse(read(root, ".claude/maestro.json"));
    write(root, ".claude/maestro.json", JSON.stringify({ ...cfg, landing }, null, 2));
    const ignore = fs.existsSync(path.join(root, ".gitignore")) ? read(root, ".gitignore") : "";
    write(root, ".gitignore", `${ignore}*.cache\n`);
    write(root, "app.txt", "app\n");
    write(root, HEADFILE, "committed\n");
    write(root, AUTOFILE, "auto\n");
    write(root, ".claude/maestro-tasks/001-a.md", "# A\n\n## Blocked by\n\nNone\n");
    expect(status(root, ["sync"]).code).toBe(0);
    commitAll(root, "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
}

/** Task 001 finished on its branch with `files`; main then moves on by `mainFiles`, so the merge is a real merge. */
function finishedThenMainMoves(root: string, files: Record<string, string>, mainFiles: Record<string, string>) {
  const wt = path.join(tmp, "wt-001");
  git(root, "worktree", "add", "-q", "-b", "task-001", wt, "main");
  for (const [file, content] of Object.entries(files)) write(wt, file, content);
  git(wt, "add", "-f", "--", ...Object.keys(files));
  git(wt, "commit", "-q", "-m", "work");
  const done = status(root, ["done", "001-a.md"]);
  expect(done.code, done.out).toBe(0);
  for (const [file, content] of Object.entries(mainFiles)) write(root, file, content);
  commitAll(root, "main moves");
}

const hook = (root: string, name: string, body: string) =>
  fs.writeFileSync(path.join(root, ".git", "hooks", name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });

const ABORT_CLAIMS = [
  "The merge was aborted",
  "is unchanged",
  "back as it was",
  "nothing changed",
  "ask for the merge again",
  "Do NOT resolve",
];

// A real conflict on app.txt. The branch also changes the never-commit file, so it is held aside during the
// merge and must be put back by the abandon path.
const CONFLICT = { [HEADFILE]: "branch\n", "app.txt": "branch\n" };
const MAIN_CONFLICT = { "app.txt": "main\n" };

describe("r7 (1): an auto-commit and an unrestored never-commit file in the same abandoned merge", () => {
  it("a conflict whose abort succeeds, then the restore's index write fails: the auto-commit outcome and the saved copy are both reported", async () => {
    const root = await installed({ never_commit_paths: [HEADFILE], auto_commit_paths: [AUTOFILE] });
    finishedThenMainMoves(root, CONFLICT, MAIN_CONFLICT);
    write(root, HEADFILE, "local\n");
    git(root, "add", HEADFILE); // staged: the restore must write the index entry back through update-index
    write(root, AUTOFILE, "changed\n");
    // The first `merge --abort` runs for real; after it, every update-index fails.
    const flag = path.join(tmp, "abort-done");
    const bin = gitShim(
      `if [ "$1" = "update-index" ] && [ -e "${flag}" ]; then echo "fatal: injected update-index failure" >&2; exit 128; fi\n` +
        `if [ "$*" = "merge --abort" ]; then "${REAL_GIT}" "$@" || exit $?; : > "${flag}"; exit 0; fi`
    );
    const r = status(root, ["merge", "001-a.md"], bin);
    expect(r.code, r.out).not.toBe(0);
    expect(r.out).toContain("merge CONFLICT");
    expect(r.out).toMatch(/auto-commit[^\n]*(taken back|could not be taken back)/);
    expect(r.out).toContain("NOT put back");
    const dir = /saved in (\S*maestro-held\S*)/.exec(r.out)![1]!;
    expect(read(dir, HEADFILE)).toBe("local\n");
  });

  it("control: the same failed restore with no auto-commit still names the saved copy", async () => {
    const root = await installed({ never_commit_paths: [HEADFILE] });
    finishedThenMainMoves(root, CONFLICT, MAIN_CONFLICT);
    write(root, HEADFILE, "local\n");
    git(root, "add", HEADFILE);
    const flag = path.join(tmp, "abort-done");
    const bin = gitShim(
      `if [ "$1" = "update-index" ] && [ -e "${flag}" ]; then echo "fatal: injected update-index failure" >&2; exit 128; fi\n` +
        `if [ "$*" = "merge --abort" ]; then "${REAL_GIT}" "$@" || exit $?; : > "${flag}"; exit 0; fi`
    );
    const r = status(root, ["merge", "001-a.md"], bin);
    expect(r.code, r.out).not.toBe(0);
    expect(r.out).not.toContain("auto-commit");
    expect(r.out).toContain("NOT put back");
    const dir = /saved in (\S*maestro-held\S*)/.exec(r.out)![1]!;
    expect(read(dir, HEADFILE)).toBe("local\n");
  });

  it("abort fails and the merge was refused with an auto-commit: the saved folder is still named, and the auto-commit note is not dropped", async () => {
    const root = await installed({ never_commit_paths: [HEADFILE], auto_commit_paths: [AUTOFILE] });
    finishedThenMainMoves(root, CONFLICT, MAIN_CONFLICT);
    write(root, HEADFILE, "local\n");
    write(root, AUTOFILE, "changed\n");
    // The merge stops on the conflict, and an index lock appears during the abort, so the abort fails.
    const bin = gitShim(`if [ "$*" = "merge --abort" ]; then : > "${path.join(root, ".git", "index.lock")}"; fi`);
    const r = status(root, ["merge", "001-a.md"], bin);
    expect(r.code, r.out).not.toBe(0);
    expect(r.out).toContain("still mid-merge");
    expect(r.out).toMatch(/auto-commit/);
    const dir = /saved in (\S*maestro-held\S*)/.exec(r.out)![1]!;
    expect(read(dir, HEADFILE)).toBe("local\n");
  });

  it("keeps the saved-copy report next to the auto-commit one when an index lock appears after the abort", async () => {
    const root = await installed({ never_commit_paths: [HEADFILE], auto_commit_paths: [AUTOFILE] });
    finishedThenMainMoves(root, CONFLICT, MAIN_CONFLICT);
    write(root, HEADFILE, "local\n");
    git(root, "add", HEADFILE);
    write(root, AUTOFILE, "changed\n");
    // A background tool takes the index lock right after the abort, so the restore cannot write the index.
    const lock = ".git/index.lock";
    const bin = gitShim(
      `if [ "$*" = "merge --abort" ]; then "${REAL_GIT}" "$@" || exit $?; : > "${root}/${lock}"; exit 0; fi`
    );
    const r = status(root, ["merge", "001-a.md"], bin);
    expect(r.code, r.out).not.toBe(0);
    expect(r.out).toContain("auto-commit");
    expect(r.out).toContain("NOT put back");
    const dir = /saved in (\S*maestro-held\S*)/.exec(r.out)![1]!;
    expect(read(dir, HEADFILE)).toBe("local\n");
  });
});

describe("r7 (2): a failed merge --abort never says the merge was aborted", () => {
  it("a conflict whose abort fails: the checkout is named mid-merge and no claim that assumes an abort is printed", async () => {
    const root = await installed();
    finishedThenMainMoves(root, { "app.txt": "branch\n" }, { "app.txt": "main\n" });
    const bin = gitShim(`if [ "$*" = "merge --abort" ]; then : > "${path.join(root, ".git", "index.lock")}"; fi`);
    const r = status(root, ["merge", "001-a.md"], bin);
    expect(r.code, r.out).not.toBe(0);
    expect(r.out).toContain("merge CONFLICT");
    expect(r.out).toContain("could NOT be aborted");
    expect(r.out).toContain("still mid-merge");
    expect(r.out).toContain("app.txt");
    for (const claim of ABORT_CLAIMS) expect(r.out, claim).not.toContain(claim);
    expect(fs.existsSync(path.join(root, ".git", "MERGE_HEAD"))).toBe(true);
  });

  it("a merge a hook refuses, with the abort failing: the did-not-complete output says mid-merge and no abort claim", async () => {
    const root = await installed();
    finishedThenMainMoves(root, { "work.txt": "w\n" }, { "other.txt": "main\n" });
    hook(root, "pre-merge-commit", "exit 1");
    const bin = gitShim(`if [ "$*" = "merge --abort" ]; then : > "${path.join(root, ".git", "index.lock")}"; fi`);
    const r = status(root, ["merge", "001-a.md"], bin);
    expect(r.code, r.out).not.toBe(0);
    expect(r.out).toContain("did not complete");
    expect(r.out).toContain("still mid-merge");
    for (const claim of ABORT_CLAIMS) expect(r.out, claim).not.toContain(claim);
  });

  it("control: a conflict whose abort succeeds still says the merge was aborted", async () => {
    const root = await installed();
    finishedThenMainMoves(root, { "app.txt": "branch\n" }, { "app.txt": "main\n" });
    const r = status(root, ["merge", "001-a.md"]);
    expect(r.code, r.out).not.toBe(0);
    expect(r.out).toContain("The merge was aborted");
    expect(r.out).not.toContain("could NOT be aborted");
    expect(fs.existsSync(path.join(root, ".git", "MERGE_HEAD"))).toBe(false);
  });
});

describe("r7 (3): an ignored loose file past the copy limit", () => {
  async function crowded(branch: Record<string, string>) {
    const root = await installed();
    finishedThenMainMoves(root, branch, { "other.txt": "main\n" });
    for (let i = 0; i <= 5000; i++) write(root, `f${String(i).padStart(5, "0")}.cache`, "x\n");
    write(root, "zz.cache", "mine\n");
    return root;
  }

  it("an untouched overflow file is not reported as a gone directory, nor as changed, on a successful merge", async () => {
    const root = await crowded({ "work.txt": "w\n" });
    const r = status(root, ["merge", "001-a.md"]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toContain("no longer exist");
    expect(r.out).not.toContain("directory gone");
    expect(r.out).not.toContain("zz.cache");
    expect(read(root, "zz.cache")).toBe("mine\n");
  });

  it("an overwrite of the overflow file is named as a file under 'could NOT be kept', never with a trailing slash", async () => {
    const root = await crowded({ "zz.cache": "branch\n" });
    const r = status(root, ["merge", "001-a.md"]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/could NOT be kept[^\n]*\n\s*(- )?zz\.cache\n/);
    expect(r.out).not.toContain("zz.cache/");
    expect(read(root, "zz.cache")).toBe("branch\n");
  });
});

describe("r7 (4): switch-back names the manager before the user", () => {
  it("the FAILED message asks the epic's manager first and the user only when there is none", async () => {
    const root = await installed({ never_commit_paths: ["data/keep/**"] });
    git(root, "branch", "feature");
    write(root, "data/shared.txt", "main\n");
    git(root, "add", "-f", "data/shared.txt");
    commitAll(root, "main tracks data/shared.txt");
    git(root, "switch", "-q", "feature");
    write(root, "data/shared.txt", "mine\n");
    const r = status(root, ["switch-back"]);
    expect(r.code, r.out).not.toBe(0);
    expect(r.out).toContain("switch-back FAILED");
    expect(read(root, "data/shared.txt")).toBe("mine\n");
    expect(git(root, "branch", "--show-current")).toBe("feature");
    const manager = r.out.indexOf("the epic's manager");
    const user = r.out.indexOf("the user when there is none");
    expect(manager).toBeGreaterThan(-1);
    expect(user).toBeGreaterThan(manager);
    expect(r.out.slice(0, manager)).not.toMatch(/ask the user/i);
  });
});
