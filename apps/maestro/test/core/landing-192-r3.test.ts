// Third QA round for task 192 (landing), against the new user-file handling (`landing-user-files.ts`):
// pre-existing untracked and ignored files are put back after a failed regeneration in a merge and in
// a rebase (deleted ones included), a successful run saves and names the copies it overwrote, git's own
// overwrite of an ignored file is saved, and no message says "unchanged" about what was not checked.
// Real temp git repositories and the installed script run as child processes; nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { pinnedEnv } from "../helpers/env.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const BUILD = "cat src/*.txt > gen/out.txt";
const GITIGNORE = "*.local\ndrafts/\ncache/\nnode_modules/\n";
const TEN_MIB = 10 * 1024 * 1024;

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-192-r3-")));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function env(root: string): NodeJS.ProcessEnv {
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
  return e;
}

function run(root: string, script: string, args: string[]) {
  const res = runScript([path.join(root, ".claude", "scripts", script), ...args], {
    cwd: root,
    encoding: "utf8",
    env: env(root),
  });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}
const status = (root: string, ...args: string[]) => run(root, "maestro-task-status.cjs", args);

function write(root: string, rel: string, content: string | Buffer) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
const read = (root: string, rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const commitAll = (cwd: string, message: string) => {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", message);
};
const head = (root: string) => git(root, "rev-parse", "HEAD");
const midMerge = (root: string) => fs.existsSync(path.join(root, ".git", "MERGE_HEAD"));

/** Every file called `name` under `dir`, recursively. */
function findNamed(dir: string, name: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const found: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...findNamed(p, name));
    else if (entry.name === name) found.push(p);
  }
  return found;
}

const LANDING = {
  auto_commit_paths: ["notes/**"],
  lock_files: [".lock/refresh"],
  lock_timeout_seconds: 1,
  regenerate: [{ paths: ["gen/**"], command: BUILD }],
};

/** A project on `main` with tasks 001 and 002, a .gitignore for the ignored cases, committed. */
async function installed(landing: object = LANDING): Promise<string> {
  const gitRoot = path.join(tmp, "repo");
  fs.mkdirSync(gitRoot, { recursive: true });
  git(gitRoot, "init", "-q", "-b", "main");
  writeConfig(gitRoot, defaultish);
  await installRuntime(
    gitRoot,
    PLUGIN_ROOT,
    path.join(tmp, "reports.sqlite"),
    path.join(tmp, "tags.sqlite"),
    path.join(tmp, "handoffs.sqlite")
  );
  const cfg = JSON.parse(fs.readFileSync(path.join(gitRoot, ".claude", "maestro.json"), "utf8"));
  write(gitRoot, ".claude/maestro.json", JSON.stringify({ ...cfg, landing }, null, 2));
  write(gitRoot, ".gitignore", GITIGNORE);
  write(gitRoot, "app.txt", "app\n");
  write(gitRoot, "notes/n.md", "note\n");
  write(gitRoot, "src/a.txt", "a\n");
  write(gitRoot, "gen/out.txt", "a\n");
  write(gitRoot, ".claude/maestro-tasks/001-a.md", "# A\n\n## Blocked by\n\nNone\n");
  write(gitRoot, ".claude/maestro-tasks/002-b.md", "# B\n\n## Blocked by\n\n- `001-a.md`\n");
  expect(status(gitRoot, "sync").code).toBe(0);
  commitAll(gitRoot, "init");
  git(gitRoot, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  return gitRoot;
}

/** Task 001 committed on task-001 in its own worktree, marked done from the project. */
function finished(project: string, files: Record<string, string | null>): string {
  const wt = path.join(tmp, "wt-001");
  git(project, "worktree", "add", "-q", "-b", "task-001", wt, "main");
  for (const [file, content] of Object.entries(files)) {
    if (content === null) git(wt, "rm", "-q", "--", file);
    else write(wt, file, content);
  }
  commitAll(wt, "work");
  const done = status(project, "done", "001-a.md");
  expect(done.code, done.out).toBe(0);
  return wt;
}

/**
 * Branch and main both change `gen/out.txt` (a conflict only the command can resolve); `notes/n.md` is
 * an uncommitted auto-commit change on main. `wt` is the task branch's checkout.
 */
async function conflicting(command: string, landing?: object) {
  const root = await installed(landing ?? { ...LANDING, regenerate: [{ paths: ["gen/**"], command }] });
  const wt = finished(root, { "src/b.txt": "b\n", "gen/out.txt": "a\nb\n" });
  write(root, "src/c.txt", "c\n");
  write(root, "gen/out.txt", "a\nc\n");
  commitAll(root, "main work");
  write(root, "notes/n.md", "auto change\n");
  return { root, wt, mainHead: head(root) };
}

describe("R3 merge: a failed regeneration puts back the user's pre-existing untracked files", () => {
  it("an untracked draft the command overwrites is restored and the main checkout is back as it was", async () => {
    const c = await conflicting(`${BUILD}; echo cmd > notes/draft.md; exit 1`);
    write(c.root, "notes/draft.md", "user draft\n");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(midMerge(c.root)).toBe(false);
    expect(head(c.root)).toBe(c.mainHead);
    expect(read(c.root, "notes/draft.md")).toBe("user draft\n");
    expect(r.out).toMatch(/main is back as it was/);
    expect(r.out).toContain("notes/draft.md");
  });

  it("an untracked draft the command deletes is restored", async () => {
    const c = await conflicting(`${BUILD}; rm notes/draft.md; exit 1`);
    write(c.root, "notes/draft.md", "user draft\n");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(read(c.root, "notes/draft.md")).toBe("user draft\n");
    expect(r.out).not.toMatch(/NOT as it was/);
  });

  it("an ignored file (*.local) the command overwrites is restored", async () => {
    const c = await conflicting(`${BUILD}; echo cmd > scratch.local; exit 1`);
    write(c.root, "scratch.local", "my local\n");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(read(c.root, "scratch.local")).toBe("my local\n");
    expect(r.out).toMatch(/main is back as it was/);
  });

  it("an ignored file the command deletes is restored", async () => {
    const c = await conflicting(`${BUILD}; rm -f scratch.local; exit 1`);
    write(c.root, "scratch.local", "my local\n");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(read(c.root, "scratch.local")).toBe("my local\n");
  });

  it("a whole ignored directory the command deletes is restored, nested files included", async () => {
    const c = await conflicting(`${BUILD}; rm -rf cache; exit 1`);
    write(c.root, "cache/a.json", "{a}\n");
    write(c.root, "cache/sub/b.json", "{b}\n");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(read(c.root, "cache/a.json")).toBe("{a}\n");
    expect(read(c.root, "cache/sub/b.json")).toBe("{b}\n");
    expect(r.out).toMatch(/main is back as it was/);
  });

  it("an untracked file on a generated path the command overwrites is restored", async () => {
    const c = await conflicting(`${BUILD}; echo cmd > gen/draft.txt; exit 1`);
    write(c.root, "gen/draft.txt", "draft\n");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(read(c.root, "gen/draft.txt")).toBe("draft\n");
  });

  it("an executable untracked script rewritten by the command comes back with its mode", async () => {
    const c = await conflicting(`${BUILD}; echo cmd > notes/run.sh; exit 1`);
    write(c.root, "notes/run.sh", "#!/bin/sh\necho mine\n");
    fs.chmodSync(path.join(c.root, "notes/run.sh"), 0o755);
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(read(c.root, "notes/run.sh")).toBe("#!/bin/sh\necho mine\n");
    expect(fs.statSync(path.join(c.root, "notes/run.sh")).mode & 0o777).toBe(0o755);
  });

  it("an untracked symlink the command deletes comes back as a link to the same target", async () => {
    const c = await conflicting(`${BUILD}; rm notes/link; exit 1`);
    fs.symlinkSync("../app.txt", path.join(c.root, "notes/link"));
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(fs.lstatSync(path.join(c.root, "notes/link")).isSymbolicLink()).toBe(true);
    expect(fs.readlinkSync(path.join(c.root, "notes/link"))).toBe("../app.txt");
  });

  it("a file over the copy limit the command overwrites is named as not put back, never 'unchanged'", async () => {
    const c = await conflicting(`${BUILD}; echo cmd > notes/big.bin; exit 1`);
    write(c.root, "notes/big.bin", Buffer.alloc(TEN_MIB + 1, 1));
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("NOT as it was");
    expect(r.out).toContain("notes/big.bin");
    expect(r.out).not.toMatch(/main is (unchanged|back as it was)/);
  });

  it("an untracked file the command replaces with a directory is named as not put back", async () => {
    const c = await conflicting(`${BUILD}; rm notes/dir-me && mkdir notes/dir-me; exit 1`);
    write(c.root, "notes/dir-me", "x\n");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("NOT as it was");
    expect(r.out).not.toMatch(/main is (unchanged|back as it was)/);
  });

  it("node_modules the command writes into is not looked at, so 'unchanged' is not claimed", async () => {
    const c = await conflicting(`${BUILD}; echo cmd > node_modules/pkg/index.js; exit 1`);
    write(c.root, "node_modules/pkg/index.js", "user module\n");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("NOT checked");
    expect(r.out).not.toMatch(/main is (unchanged|back as it was)/);
  });
});

describe("R3 merge: a successful run saves and names the copies it overwrote", () => {
  it("a regeneration that overwrites a user's untracked draft keeps the draft's copy and names it", async () => {
    const c = await conflicting(`${BUILD}; echo rebuilt > notes/local-scratch.txt`);
    write(c.root, "notes/local-scratch.txt", "user draft\n");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(c.root, "notes/local-scratch.txt")).toBe("rebuilt\n");
    const saved = findNamed(path.join(c.root, ".git", "maestro-overwritten"), "local-scratch.txt");
    expect(saved.map((f) => fs.readFileSync(f, "utf8"))).toEqual(["user draft\n"]);
    expect(r.out).toContain("earlier copies are saved in");
    expect(r.out).toContain("notes/local-scratch.txt");
  });

  it("a branch that adds a path the user holds as an ignored file: the user's copy is saved and named", async () => {
    const root = await installed();
    const wt = finished(root, { "src/b.txt": "b\n" });
    write(wt, "drafts/plan.md", "branch plan\n");
    git(wt, "add", "-f", "drafts/plan.md");
    git(wt, "commit", "-q", "-m", "add plan");
    write(root, "drafts/plan.md", "my plan\n");
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(root, "drafts/plan.md")).toBe("branch plan\n");
    const saved = findNamed(path.join(root, ".git", "maestro-overwritten"), "plan.md");
    expect(saved.map((f) => fs.readFileSync(f, "utf8"))).toEqual(["my plan\n"]);
    expect(r.out).toContain("drafts/plan.md");
  });
});

describe("R3 merge: a conflict that aborts after git wrote a branch-added ignored file puts the user's copy back", () => {
  it("merge without a regenerate command aborts and restores drafts/plan.md", async () => {
    const c = await conflicting("true", { ...LANDING, regenerate: [] });
    write(c.wt, "drafts/plan.md", "branch plan\n");
    git(c.wt, "add", "-f", "drafts/plan.md");
    git(c.wt, "commit", "-q", "-m", "add plan");
    write(c.root, "drafts/plan.md", "my plan\n");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(midMerge(c.root)).toBe(false);
    expect(head(c.root)).toBe(c.mainHead);
    expect(read(c.root, "drafts/plan.md")).toBe("my plan\n");
    expect(r.out).toMatch(/main is back as it was/);
  });

  it("a failed regeneration after git wrote drafts/plan.md still ends with the user's copy", async () => {
    const c = await conflicting(`${BUILD}; exit 1`);
    write(c.wt, "drafts/plan.md", "branch plan\n");
    git(c.wt, "add", "-f", "drafts/plan.md");
    git(c.wt, "commit", "-q", "-m", "add plan");
    write(c.root, "drafts/plan.md", "my plan\n");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(midMerge(c.root)).toBe(false);
    expect(read(c.root, "drafts/plan.md")).toBe("my plan\n");
    expect(r.out).not.toMatch(/main is unchanged/);
  });
});

describe("R3 rebase: a failed regeneration puts back the task checkout's untracked and ignored files", () => {
  it("an untracked draft the command deletes is restored and the rebase stops with it named", async () => {
    const c = await conflicting(`${BUILD}; rm notes/draft.md; exit 1`);
    write(c.wt, "notes/draft.md", "user draft\n");
    const r = status(c.root, "rebase", "001-a.md");
    expect(r.code).not.toBe(0);
    expect(read(c.wt, "notes/draft.md")).toBe("user draft\n");
    expect(r.out).toContain("they were put back");
    expect(r.out).toContain("notes/draft.md");
    expect(r.out).not.toMatch(/NOT as it was|could NOT be put back/);
  });

  it("an untracked draft the command overwrites is restored", async () => {
    const c = await conflicting(`${BUILD}; echo cmd > notes/draft.md; exit 1`);
    write(c.wt, "notes/draft.md", "user draft\n");
    const r = status(c.root, "rebase", "001-a.md");
    expect(r.code).not.toBe(0);
    expect(read(c.wt, "notes/draft.md")).toBe("user draft\n");
  });

  it("an ignored directory the command overwrites is restored", async () => {
    const c = await conflicting(`${BUILD}; echo cmd > cache/tool.json; exit 1`);
    write(c.wt, "cache/tool.json", "user cache\n");
    const r = status(c.root, "rebase", "001-a.md");
    expect(r.code).not.toBe(0);
    expect(read(c.wt, "cache/tool.json")).toBe("user cache\n");
  });

  it("a stopped rebase after a restore can be aborted, leaving the branch at its old head", async () => {
    const c = await conflicting(`${BUILD}; echo cmd > notes/draft.md; exit 1`);
    const branchHead = git(c.wt, "rev-parse", "HEAD");
    write(c.wt, "notes/draft.md", "user draft\n");
    status(c.root, "rebase", "001-a.md");
    expect(read(c.wt, "notes/draft.md")).toBe("user draft\n");
    git(c.wt, "rebase", "--abort");
    expect(git(c.wt, "rev-parse", "HEAD")).toBe(branchHead);
    expect(read(c.wt, "notes/draft.md")).toBe("user draft\n");
  });
});

describe("R3 rebase: a successful run saves and names what the regeneration overwrote", () => {
  it("a regeneration that overwrites a user's untracked draft keeps its copy and names it", async () => {
    const c = await conflicting(`${BUILD}; echo rebuilt > notes/local-scratch.txt`);
    write(c.wt, "notes/local-scratch.txt", "user draft\n");
    const r = status(c.root, "rebase", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(c.wt, "notes/local-scratch.txt")).toBe("rebuilt\n");
    const saved = findNamed(path.join(c.root, ".git", "maestro-overwritten"), "local-scratch.txt");
    expect(saved.map((f) => fs.readFileSync(f, "utf8"))).toEqual(["user draft\n"]);
    expect(r.out).toContain("notes/local-scratch.txt");
  });

  it("main tracks a path the task checkout holds as an ignored file: git's overwrite is saved and named", async () => {
    const root = await installed();
    const wt = finished(root, { "src/b.txt": "b\n" });
    write(root, "drafts/plan.md", "main plan\n");
    git(root, "add", "-f", "drafts/plan.md");
    git(root, "commit", "-q", "-m", "track plan on main");
    write(wt, "drafts/plan.md", "my plan\n");
    const r = status(root, "rebase", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(wt, "drafts/plan.md")).toBe("main plan\n");
    const saved = findNamed(path.join(root, ".git", "maestro-overwritten"), "plan.md");
    expect(saved.map((f) => fs.readFileSync(f, "utf8"))).toEqual(["my plan\n"]);
    expect(r.out).toContain("drafts/plan.md");
  });
});

describe("R3 regression: refusals and commits still hold", () => {
  it("a merge refused for a non-auto tracked change makes no chore commit and does not move HEAD", async () => {
    const root = await installed();
    finished(root, { "src/b.txt": "b\n" });
    write(root, "app.txt", "changed\n");
    write(root, "notes/n.md", "auto change\n");
    const before = head(root);
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("app.txt");
    expect(head(root)).toBe(before);
    expect(git(root, "log", "-1", "--format=%s")).toBe("init");
  });
});
