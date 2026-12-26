// `402`: `rebase` in a checkout that already holds uncommitted changes, through the REAL installed command
// (maestro-task-status.cjs) against real git repos and worktrees under os.tmpdir(). An up-to-date branch
// changes nothing; a branch behind the default branch with an uncommitted tracked change (a source file,
// the task tracker, the task's own file) is refused before git runs; a sandboxed rebase over a changed
// never-commit file names the task-status command; no message suggests discarding changes when the
// checkout had tracked changes before. HOME pinned and the session id deleted, as in the other CLI tests.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { restoreCommand, type RebaseSnapshot } from "../../src/core/rebase-guard.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const HEADFILE = "head.txt";
const TRACKER = ".claude/maestro-tasks/status.json";
const TASK_FILE = ".claude/maestro-tasks/001-a.md";

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-402-")));
});
afterEach(() => {
  execFileSync("chmod", ["-R", "u+w", tmp]);
  fs.rmSync(tmp, { recursive: true, force: true });
});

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

function status(root: string, ...args: string[]) {
  const res = runScript([path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), ...args], {
    cwd: root,
    encoding: "utf8",
    env: env(root),
  });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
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
const gitDir = (wt: string) => git(wt, "rev-parse", "--absolute-git-dir");
const rebaseInProgress = (wt: string) =>
  ["rebase-merge", "rebase-apply"].some((d) => fs.existsSync(path.join(gitDir(wt), d)));

/** Everything a refused or no-op command must leave as it was: HEAD, branch, status, index and file bytes. */
function snapshot(wt: string, rels: string[]) {
  return {
    head: git(wt, "rev-parse", "HEAD"),
    branch: git(wt, "rev-parse", "--abbrev-ref", "HEAD"),
    status: git(wt, "status", "--porcelain", "--untracked-files=all"),
    index: git(wt, "ls-files", "--stage"),
    staged: git(wt, "diff", "--cached", "--name-only"),
    files: Object.fromEntries(rels.map((rel) => [rel, fs.readFileSync(path.join(wt, rel)).toString("base64")])),
  };
}

/** An installed project on `main` with a never-commit file and the 001 task, all committed. */
async function installed(): Promise<string> {
  return fromTemplate("rebase-402", path.join(tmp, "repo"), async (root) => {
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
    write(
      root,
      ".claude/maestro.json",
      JSON.stringify({ ...cfg, landing: { never_commit_paths: [HEADFILE] } }, null, 2)
    );
    write(root, "app.txt", "app\n");
    write(root, HEADFILE, "committed\n");
    write(root, "src/a.txt", "a\n");
    write(root, TASK_FILE, "# A\n\n## Blocked by\n\nNone\n");
    expect(status(root, "sync").code).toBe(0);
    commitAll(root, "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
}

/** task-001 with one commit in its own worktree. `behind`: main then moves on with a commit of its own. */
async function taskWorktree(behind: boolean, mainFiles: Record<string, string> = { "other.txt": "other\n" }) {
  const root = await installed();
  const wt = path.join(tmp, "wt-001");
  git(root, "worktree", "add", "-q", "-b", "task-001", wt, "main");
  write(wt, "work.txt", "w\n");
  commitAll(wt, "work");
  if (behind) {
    for (const [rel, content] of Object.entries(mainFiles)) write(root, rel, content);
    commitAll(root, "main moves on");
  }
  return { root, wt };
}

describe("rebase on an up-to-date branch (402)", () => {
  it("exits 0, says it is up to date, runs no rebase and leaves every uncommitted file byte for byte", async () => {
    const { root, wt } = await taskWorktree(false);
    write(wt, "src/a.txt", "unstaged\n");
    write(wt, TRACKER, '{"edited":true}\n');
    git(wt, "add", TRACKER);
    write(wt, TASK_FILE, "# A\n\n## Post-mortem\n\nnotes\n");
    write(wt, HEADFILE, "local\n");
    write(wt, "draft.txt", "untracked\n");
    const rels = ["src/a.txt", TRACKER, TASK_FILE, HEADFILE, "draft.txt", "work.txt"];
    const before = snapshot(wt, rels);

    const r = status(root, "rebase", "001-a.md");

    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("up to date");
    expect(r.out).not.toMatch(/REFUSED|FAILED|reset --hard|switch --force/);
    expect(snapshot(wt, rels)).toEqual(before);
    expect(rebaseInProgress(wt)).toBe(false);
  });
});

describe("rebase refuses over uncommitted tracked changes before git runs (402)", () => {
  const cases: [string, string, boolean][] = [
    ["an unstaged source file", "src/a.txt", false],
    ["a staged source file", "src/a.txt", true],
    ["the task tracker, unstaged", TRACKER, false],
    ["the task tracker, staged", TRACKER, true],
    ["the task's own file, unstaged", TASK_FILE, false],
    ["the task's own file, staged", TASK_FILE, true],
  ];
  it.each(cases)("%s: refused, with file contents and the index unchanged", async (_label, rel, staged) => {
    const { root, wt } = await taskWorktree(true);
    write(wt, rel, `${read(wt, rel)}local change\n`);
    if (staged) git(wt, "add", rel);
    const rels = ["src/a.txt", TRACKER, TASK_FILE, HEADFILE, "work.txt"];
    const before = snapshot(wt, rels);

    const r = status(root, "rebase", "001-a.md");

    expect(r.code, r.out).toBe(1);
    expect(r.out).toContain("rebase REFUSED");
    expect(r.out).toContain(rel);
    expect(r.out).toContain("Nothing was changed");
    expect(snapshot(wt, rels)).toEqual(before);
    expect(rebaseInProgress(wt)).toBe(false);
    // Nothing was set aside: no saved copy folder exists.
    expect(
      fs.existsSync(path.join(git(wt, "rev-parse", "--path-format=absolute", "--git-common-dir"), "maestro-held"))
    ).toBe(false);
  });

  it("is one message naming every file and the next step, and never suggests a stash or a discard", async () => {
    const { root, wt } = await taskWorktree(true);
    write(wt, "src/a.txt", "unstaged\n");
    write(wt, TRACKER, '{"done":true}\n');
    git(wt, "add", TRACKER);
    write(wt, TASK_FILE, "# A\n\n## Post-mortem\n\nnotes\n");
    write(wt, HEADFILE, "local\n");

    const r = status(root, "rebase", "001-a.md");

    expect(r.code, r.out).toBe(1);
    expect(r.out.match(/rebase REFUSED/g)).toHaveLength(1);
    for (const rel of ["src/a.txt", TRACKER, TASK_FILE]) expect(r.out).toContain(rel);
    // The never-commit file is not a reason to refuse, so it is not listed.
    expect(r.out).not.toContain(HEADFILE);
    expect(r.out).toContain("commit these files on task-001 once the user approves, then run");
    expect(r.out).toMatch(/maestro-task-status\.cjs'? (--project \S+ )?rebase '?001-a\.md'?` again/);
    expect(r.out).not.toMatch(/reset --hard|switch --force|git stash|checkout --/);
    expect(read(wt, HEADFILE)).toBe("local\n");
  });

  it("untracked files alone do not cause the refusal: the rebase runs", async () => {
    const { root, wt } = await taskWorktree(true);
    write(wt, "draft.txt", "untracked\n");
    const main = git(root, "rev-parse", "main");

    const r = status(root, "rebase", "001-a.md");

    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("rebased task-001 onto main");
    expect(git(wt, "merge-base", "--is-ancestor", main, "HEAD")).toBe("");
    expect(read(wt, "draft.txt")).toBe("untracked\n");
  });
});

describe("never-commit files and the printed commands (402)", () => {
  it("a path this session cannot write and a changed never-commit file: the ! command is the task-status rebase", async () => {
    const { root, wt } = await taskWorktree(true, { "src/a.txt": "main\n" });
    write(wt, HEADFILE, "local\n");
    fs.chmodSync(path.join(wt, "src", "a.txt"), 0o444);
    const rels = ["src/a.txt", HEADFILE, "work.txt"];
    const before = snapshot(wt, rels);

    const r = status(root, "rebase", "001-a.md");

    expect(r.code, r.out).toBe(1);
    expect(r.out).toContain("SANDBOX-BLOCKED");
    const line = r.out.split("\n").find((l) => l.trim().startsWith("! "));
    expect(line, r.out).toBeDefined();
    expect(line).toMatch(/maestro-task-status\.cjs'? (--project \S+ )?rebase '?001-a\.md'?$/);
    expect(line).not.toMatch(/git -C .* rebase/);
    expect(snapshot(wt, rels)).toEqual(before);
  });

  it("a clean checkout keeps the raw git rebase as its ! command", async () => {
    const { root, wt } = await taskWorktree(true, { "src/a.txt": "main\n" });
    fs.chmodSync(path.join(wt, "src", "a.txt"), 0o444);

    const r = status(root, "rebase", "001-a.md");

    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/! git -C .*wt-001 rebase main/);
  });

  it("a rebase that fails in a checkout whose only change is a never-commit file prints no discard command", async () => {
    const root = await installed();
    // A required smudge filter that always fails: git's checkout of main stops at the file that uses it.
    write(root, ".gitattributes", "*.bad filter=boom\n");
    commitAll(root, "attributes");
    git(root, "config", "filter.boom.smudge", "false");
    git(root, "config", "filter.boom.clean", "cat");
    git(root, "config", "filter.boom.required", "true");
    const wt = path.join(tmp, "wt-001");
    git(root, "worktree", "add", "-q", "-b", "task-001", wt, "main");
    write(wt, "work.txt", "w\n");
    commitAll(wt, "work");
    write(root, "src/c.txt", "c\n");
    write(root, "zz.bad", "z\n");
    commitAll(root, "main adds files");
    write(wt, HEADFILE, "local\n");
    const head = git(wt, "rev-parse", "HEAD");

    const r = status(root, "rebase", "001-a.md");

    // The no-discard branch end to end: git did fail partway (not a refusal before git ran), the
    // checkout differs afterwards, and nothing was switched, reset or cleaned over it.
    expect(r.code, r.out).toBe(1);
    expect(r.out).toContain("rebase FAILED rebasing task-001 onto main");
    expect(r.out).not.toContain("REFUSED");
    expect(r.out).toContain("could NOT be fully put back");
    expect(r.out).toContain("nothing that discards changes is suggested");
    expect(r.out).not.toContain("reset --hard");
    expect(r.out).not.toContain("switch --force");
    // No `git clean` ran: the file git left behind is still there and is named.
    expect(r.out).toContain("src/c.txt");
    expect(read(wt, "src/c.txt")).toBe("c\n");
    // The branch and its commit are as before (the rebase was aborted, never reset).
    expect(git(wt, "rev-parse", "HEAD")).toBe(head);
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-001");
    expect(rebaseInProgress(wt)).toBe(false);
    // The never-commit file's local change is not lost: its set-aside copy is named and holds it.
    const saved = /saved in (\S+)/.exec(r.out)?.[1];
    expect(saved, r.out).toBeDefined();
    expect(fs.readFileSync(path.join(saved!, HEADFILE), "utf8")).toBe("local\n");
    expect(r.out).toContain(`  ${HEADFILE}`);
  });
});

describe("restoreCommand (402)", () => {
  const before: RebaseSnapshot = {
    headRef: "refs/heads/task-001",
    head: "a".repeat(40),
    untracked: [],
    clean: true,
    tracked: [],
  };

  it("gives no discard command when the checkout had tracked changes before, whatever the later snapshot says", () => {
    expect(restoreCommand("/w", before, true)).toBeNull();
  });

  it("keeps the switch and reset for a checkout that was clean", () => {
    expect(restoreCommand("/w", before, false)).toBe(
      `! git -C /w switch --force task-001 && git -C /w reset --hard ${"a".repeat(40)}`
    );
  });
});

describe("clean checkouts: a failed rebase is put back and a conflict stops with its files (402)", () => {
  it("a clean checkout whose rebase fails partway is aborted and put back, HEAD and status as before", async () => {
    const root = await installed();
    write(root, ".gitattributes", "*.bad filter=boom\n");
    commitAll(root, "attributes");
    git(root, "config", "filter.boom.smudge", "false");
    git(root, "config", "filter.boom.clean", "cat");
    git(root, "config", "filter.boom.required", "true");
    const wt = path.join(tmp, "wt-001");
    git(root, "worktree", "add", "-q", "-b", "task-001", wt, "main");
    write(wt, "work.txt", "w\n");
    commitAll(wt, "work");
    write(root, "src/c.txt", "c\n");
    write(root, "zz.bad", "z\n");
    commitAll(root, "main adds files");
    const head = git(wt, "rev-parse", "HEAD");

    const r = status(root, "rebase", "001-a.md");

    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/rebase (FAILED|REFUSED) rebasing task-001 onto main/);
    expect(rebaseInProgress(wt)).toBe(false);
    expect(git(wt, "rev-parse", "HEAD")).toBe(head);
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-001");
    expect(git(wt, "status", "--porcelain", "--untracked-files=no")).toBe("");
  });

  it("a conflict stops the rebase, names the conflicting file and leaves the rebase in progress", async () => {
    const { root, wt } = await taskWorktree(true, { "src/a.txt": "main\n" });
    write(wt, "src/a.txt", "task\n");
    commitAll(wt, "task edit");

    const r = status(root, "rebase", "001-a.md");

    expect(r.code, r.out).toBe(1);
    expect(r.out).toContain("rebase STOPPED rebasing task-001 onto main");
    expect(r.out).toContain("Files to resolve");
    expect(r.out).toContain("src/a.txt");
    expect(rebaseInProgress(wt)).toBe(true);
    expect(r.out).not.toMatch(/reset --hard|switch --force/);
    git(wt, "rebase", "--abort");
  });
});

describe("a clean checkout whose automatic put-back does not finish (402)", () => {
  it("prints could NOT be fully put back with the ! switch and reset line, and no discard refusal wording", async () => {
    const root = await installed();
    write(root, ".gitattributes", "*.bad filter=boom\n");
    commitAll(root, "attributes");
    // The smudge filter for *.bad makes the src folder read-only, then fails: git has already written
    // src/c.txt by then, and the automatic clean cannot remove it, so the put-back leaves a difference.
    const smudge = path.join(tmp, "smudge-lock-src.sh");
    fs.writeFileSync(smudge, `chmod 555 "${path.join(tmp, "wt-001", "src")}"\nexit 1\n`);
    git(root, "config", "filter.boom.smudge", `sh ${smudge}`);
    git(root, "config", "filter.boom.clean", "cat");
    git(root, "config", "filter.boom.required", "true");
    const wt = path.join(tmp, "wt-001");
    git(root, "worktree", "add", "-q", "-b", "task-001", wt, "main");
    write(wt, "work.txt", "w\n");
    commitAll(wt, "work");
    write(root, "src/c.txt", "c\n");
    write(root, "zz.bad", "z\n");
    commitAll(root, "main adds files");
    const head = git(wt, "rev-parse", "HEAD");

    const r = status(root, "rebase", "001-a.md");

    expect(r.code, r.out).toBe(1);
    expect(r.out).toContain("rebase FAILED rebasing task-001 onto main");
    expect(r.out).toContain("could NOT be fully put back");
    expect(r.out).not.toContain("REFUSED");
    expect(r.out).not.toContain("nothing that discards changes is suggested");
    // The printed line is restoreCommand's for a clean checkout: switch back to the branch, then reset.
    const line = r.out.split("\n").find((l) => l.trim().startsWith("! "));
    expect(line, r.out).toBeDefined();
    expect(line!.trim()).toBe(`! git -C ${wt} switch --force task-001 && git -C ${wt} reset --hard ${head}`);
    expect(line!.trim()).toBe(
      restoreCommand(wt, { headRef: "refs/heads/task-001", head, untracked: [], clean: true, tracked: [] }, false)
    );
    // The branch and its commit are as before; the left-behind file is still there and named.
    expect(git(wt, "rev-parse", "HEAD")).toBe(head);
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-001");
    expect(rebaseInProgress(wt)).toBe(false);
    expect(read(wt, "src/c.txt")).toBe("c\n");
    expect(r.out).toContain("src/c.txt");
    fs.chmodSync(path.join(wt, "src"), 0o755);
  });
});
