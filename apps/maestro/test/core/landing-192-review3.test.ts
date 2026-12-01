// Task 192, third review: what a merge that went wrong, or one over many ignored files, reports.
// Real temp git repositories and the installed CLI run as child processes. A fault no repository state
// produces on demand (a lock appearing, `merge --abort` failing) is injected by a `git` on PATH that
// otherwise hands every call to the real one.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { pinnedEnv } from "../helpers/env.js";
import { defaultish } from "./fixtures/configs.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const HEADFILE = "notes/head";
const REAL_GIT = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-192-review3-")));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function status(root: string, args: string[], bin?: string) {
  const e: NodeJS.ProcessEnv = {
    ...pinnedEnv(tmp),
    CLAUDE_PROJECT_DIR: root,
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@t",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@t",
  };
  if (bin) e.PATH = `${bin}${path.delimiter}${e.PATH}`;
  const res = spawnSync("node", [path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), ...args], {
    cwd: root,
    encoding: "utf8",
    env: e,
  });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

/** A directory holding a `git` that runs `body` in place of `git merge --abort`. */
function onMergeAbort(body: string): string {
  const bin = path.join(tmp, "bin");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(
    path.join(bin, "git"),
    `#!/bin/sh\nif [ "$*" = "merge --abort" ]; then\n${body}\nfi\nexec '${REAL_GIT}' "$@"\n`,
    { mode: 0o755 }
  );
  return bin;
}
const ABORT_FAILS = "echo 'fatal: injected abort failure' >&2\nexit 128";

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
  const root = path.join(tmp, "repo");
  fs.mkdirSync(root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  writeConfig(root, defaultish);
  await installRuntime(
    root,
    PLUGIN_ROOT,
    path.join(tmp, "reports.sqlite"),
    path.join(tmp, "tags.sqlite"),
    path.join(tmp, "handoffs.sqlite")
  );
  const cfg = JSON.parse(read(root, ".claude/maestro.json"));
  write(root, ".claude/maestro.json", JSON.stringify({ ...cfg, landing }, null, 2));
  const ignore = fs.existsSync(path.join(root, ".gitignore")) ? read(root, ".gitignore") : "";
  write(root, ".gitignore", `${ignore}*.cache\n`);
  write(root, "app.txt", "app\n");
  write(root, HEADFILE, "committed\n");
  write(root, "notes/auto", "auto\n");
  write(root, ".claude/maestro-tasks/001-a.md", "# A\n\n## Blocked by\n\nNone\n");
  expect(status(root, ["sync"]).code).toBe(0);
  commitAll(root, "init");
  git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  return root;
}

function finished(root: string, files: Record<string, string>) {
  const wt = path.join(tmp, "wt-001");
  git(root, "worktree", "add", "-q", "-b", "task-001", wt, "main");
  for (const [file, content] of Object.entries(files)) write(wt, file, content);
  git(wt, "add", "-f", "--", ...Object.keys(files));
  git(wt, "commit", "-q", "-m", "work");
  const done = status(root, ["done", "001-a.md"]);
  expect(done.code, done.out).toBe(0);
}

/** A task whose branch conflicts with main on `app.txt`. */
async function conflicting(landing: object = {}, branch: Record<string, string> = {}) {
  const root = await installed(landing);
  finished(root, { "app.txt": "branch\n", ...branch });
  write(root, "app.txt", "main\n");
  git(root, "add", "app.txt");
  git(root, "commit", "-q", "-m", "main work");
  return root;
}

describe("a merge that did not happen reports an auto-commit and an unrestored file together", () => {
  it("keeps the saved-copy report next to the auto-commit one", async () => {
    const root = await conflicting(
      { never_commit_paths: [HEADFILE], auto_commit_paths: ["notes/auto"] },
      { [HEADFILE]: "branch\n" }
    );
    write(root, "notes/auto", "changed\n");
    write(root, HEADFILE, "local\n");
    git(root, "add", HEADFILE);
    // A background tool takes the index lock right after the abort.
    const bin = onMergeAbort(`'${REAL_GIT}' "$@" || exit $?\n: > .git/index.lock\nexit 0`);
    const r = status(root, ["merge", "001-a.md"], bin);
    expect(r.code, r.out).not.toBe(0);
    expect(r.out).toContain("auto-commit");
    expect(r.out).toContain("NOT put back");
    const dir = /saved in (\S*maestro-held\S*)/.exec(r.out)![1]!;
    expect(read(dir, HEADFILE)).toBe("local\n");
  });
});

describe("a merge whose abort fails does not say it was aborted", () => {
  const assumesAborted = [
    "The merge was aborted",
    "is unchanged",
    "back as it was",
    "nothing changed",
    "ask for the merge again",
    "Do NOT resolve them",
  ];

  it("on a conflict", async () => {
    const root = await conflicting();
    const r = status(root, ["merge", "001-a.md"], onMergeAbort(ABORT_FAILS));
    expect(r.code, r.out).not.toBe(0);
    expect(git(root, "rev-parse", "MERGE_HEAD")).toBeTruthy();
    expect(r.out).toContain("merge CONFLICT");
    expect(r.out).toContain("could NOT be aborted");
    expect(r.out).toContain("still mid-merge");
    expect(r.out).toContain("app.txt");
    for (const claim of assumesAborted) expect(r.out).not.toContain(claim);
  });

  it("on a merge a hook refuses", async () => {
    const root = await installed();
    finished(root, { "work.txt": "w\n" });
    fs.writeFileSync(path.join(root, ".git", "hooks", "pre-merge-commit"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    const r = status(root, ["merge", "001-a.md"], onMergeAbort(ABORT_FAILS));
    expect(r.code, r.out).not.toBe(0);
    expect(r.out).toContain("did not complete");
    expect(r.out).toContain("still mid-merge");
    for (const claim of assumesAborted) expect(r.out).not.toContain(claim);
  });
});

describe("an ignored file past the copy limit", () => {
  // The default limit is 5000 ignored files; loose ones are listed one by one, in name order.
  async function crowded(branch: Record<string, string>) {
    const root = await installed();
    finished(root, branch);
    for (let i = 0; i <= 5000; i++) write(root, `f${String(i).padStart(5, "0")}.cache`, "x\n");
    write(root, "zz.cache", "mine\n");
    return root;
  }

  it("is not reported as a directory that is gone", async () => {
    const root = await crowded({ "work.txt": "w\n" });
    const r = status(root, ["merge", "001-a.md"]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toContain("no longer exist");
    expect(r.out).not.toContain("zz.cache");
    expect(read(root, "zz.cache")).toBe("mine\n");
  }, 30_000); // 5000+ files: slow under parallel load. Task 200 owns the global load timeouts.

  it("is named when the merge overwrites it, as a file whose content was not kept", async () => {
    const root = await crowded({ "zz.cache": "branch\n" });
    const r = status(root, ["merge", "001-a.md"]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/could NOT be kept[^\n]*\n\s*(- )?zz\.cache\n/);
    expect(r.out).not.toContain("zz.cache/");
  }, 30_000); // see above: task 200 owns the global load timeouts
});
