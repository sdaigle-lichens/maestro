// `209`: through the REAL installed command (maestro-task-status.cjs) against real git repos and
// worktrees under os.tmpdir(). Covers the bookkeeping commit `merge` makes before it merges (and its
// soft undo), and `rebase` checking the files it would rewrite before it starts, and putting the
// worktree back when git fails partway. HOME pinned and the session id deleted, as in the other CLI
// tests. Nothing is mocked: the only injected behaviour is git's own hooks and filters.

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
const BOOKKEEPING_SUBJECT = "chore: bookkeeping before merging task-001";

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-209-")));
});
afterEach(() => {
  // Read-only fixtures are restored first, so the temp tree can be removed.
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
const exists = (root: string, rel: string) => fs.existsSync(path.join(root, rel));
const commitAll = (cwd: string, message: string) => {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", message);
};
const head = (root: string) => git(root, "rev-parse", "HEAD");
const porcelain = (root: string) => git(root, "status", "--porcelain", "--untracked-files=all");

/** What a command must leave exactly as it found it: HEAD, status, and the content of the given files. */
function snapshot(root: string, rels: string[]) {
  return {
    head: head(root),
    status: porcelain(root),
    files: Object.fromEntries(rels.map((rel) => [rel, exists(root, rel) ? read(root, rel) : null])),
  };
}

type TrackerEntry = { status: string; landing?: { result?: string; reason?: string } };
const tracker = (root: string) =>
  JSON.parse(read(root, ".claude/maestro-tasks/status.json")) as Record<string, TrackerEntry>;

/** An installed project on `main`: 001 and 002 tasks, an epic directory, a code file, all committed. */
async function installed(): Promise<string> {
  return fromTemplate("installed", path.join(tmp, "repo"), async (root) => {
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "reports.sqlite"),
      path.join(path.dirname(root), "tags.sqlite"),
      path.join(path.dirname(root), "handoffs.sqlite")
    );
    write(root, "app.txt", "app\n");
    write(root, "src/a.txt", "a\n");
    write(root, ".claude/maestro-tasks/001-a.md", "# A\n\n## Blocked by\n\nNone\n");
    write(root, ".claude/maestro-tasks/002-b.md", "# B\n\n## Blocked by\n\nNone\n");
    write(root, ".claude/epics/other/state.json", "{}\n");
    expect(status(root, "sync").code).toBe(0);
    commitAll(root, "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
}

/** Task 001 committed on task-001 in its own worktree, then marked done from the main checkout. */
function finished(root: string, files: Record<string, string> = { "work.txt": "w\n" }): string {
  const wt = path.join(tmp, "wt-001");
  git(root, "worktree", "add", "-q", "-b", "task-001", wt, "main");
  for (const [rel, content] of Object.entries(files)) write(wt, rel, content);
  commitAll(wt, "work");
  const done = status(root, "done", "001-a.md");
  expect(done.code, done.out).toBe(0);
  return wt;
}

/** Leftover bookkeeping on main: a tracked epic file changed, an untracked epic inbox, an untracked scribe graph. */
function dirtyBookkeeping(root: string) {
  write(root, ".claude/epics/other/state.json", '{"phase":2}\n');
  write(root, ".claude/epics/other/inbox.md", "note\n");
  write(root, "scribe-output/graph.json", "{}\n");
}

const BOOKKEEPING_PATHS = [
  ".claude/maestro-tasks/status.json",
  ".claude/epics/other/state.json",
  ".claude/epics/other/inbox.md",
  "scribe-output/graph.json",
];

describe("merge commits main's bookkeeping in its own commit (209)", () => {
  it("makes one separate bookkeeping commit for only-bookkeeping dirt, then the merge, with no question", async () => {
    const root = await installed();
    finished(root);
    dirtyBookkeeping(root);
    const before = head(root);
    expect(porcelain(root)).toContain("scribe-output/graph.json");

    const r = status(root, "merge", "001-a.md");

    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain(`"${BOOKKEEPING_SUBJECT}"`);
    // The first parent of the merge is the bookkeeping commit; its parent is the old main.
    expect(git(root, "log", "-1", "--format=%P", "HEAD~1").split(" ")).toHaveLength(2);
    expect(git(root, "log", "-1", "--format=%s", "HEAD~1^1")).toBe(BOOKKEEPING_SUBJECT);
    expect(git(root, "rev-parse", "HEAD~1^1^")).toBe(before);
    const bookkeepingFiles = git(root, "show", "--name-only", "--format=", "HEAD~1^1").split("\n").sort();
    expect(bookkeepingFiles).toEqual([...BOOKKEEPING_PATHS].sort());
    // The merge brought the task's own change in. `212`: the landing record in the tracker is committed
    // on its own right after, so nothing is left dirty.
    expect(read(root, "work.txt")).toBe("w\n");
    expect(tracker(root)["001-a.md"]?.status).toBe("done");
    expect(tracker(root)["001-a.md"]?.landing?.result).toBe("merged");
    expect(porcelain(root).split("\n").filter(Boolean)).toEqual([]);
    expect(git(root, "log", "-1", "--format=%s")).toBe("chore: record landing of 001-a.md");
  });

  it("refuses naming only the code file when bookkeeping and a code file are dirty, changing nothing", async () => {
    const root = await installed();
    write(root, "src/foo.ts", "export const v = 1;\n");
    commitAll(root, "add foo");
    finished(root);
    dirtyBookkeeping(root);
    write(root, "src/foo.ts", "export const v = 2;\n");
    const beforeMain = snapshot(root, ["src/foo.ts", ".claude/epics/other/state.json"]);

    const r = status(root, "merge", "001-a.md");

    expect(r.code).toBe(1);
    expect(r.out).toContain("src/foo.ts");
    // Only the code file is named as the reason; no bookkeeping path is listed as a blocker.
    expect(r.out).not.toContain("scribe-output/graph.json");
    expect(r.out).not.toContain(".claude/epics/other/inbox.md");
    expect(r.out).not.toContain("bookkeeping before merging");
    // Nothing was committed, merged or undone: main is exactly as it was.
    expect(head(root)).toBe(beforeMain.head);
    expect(read(root, "src/foo.ts")).toBe("export const v = 2;\n");
    expect(read(root, ".claude/epics/other/state.json")).toBe('{"phase":2}\n');
    expect(exists(root, "scribe-output/graph.json")).toBe(true);
    expect(git(root, "log", "--format=%s", "-3")).not.toContain(BOOKKEEPING_SUBJECT);
  });

  it("takes the bookkeeping commit back (soft reset) when the merge does not happen and HEAD is still that commit", async () => {
    const root = await installed();
    const wt = finished(root, { "app.txt": "task version\n" });
    // main changes the same file after the fork: the merge conflicts and does not happen.
    write(root, "app.txt", "main version\n");
    git(root, "add", "app.txt");
    git(root, "commit", "-q", "-m", "main edits app");
    dirtyBookkeeping(root);
    const mainBefore = head(root);
    const files = Object.fromEntries(
      BOOKKEEPING_PATHS.filter((rel) => rel !== ".claude/maestro-tasks/status.json").map((rel) => [
        rel,
        read(root, rel),
      ])
    );
    // The tracker is not compared byte for byte: the refused merge records its reason in it, as it always has.
    const trackerBefore = tracker(root)["001-a.md"];

    const r = status(root, "merge", "001-a.md");

    expect(r.code).toBe(1);
    expect(r.out).toContain("bookkeeping commit made for this merge was taken back");
    // Soft undo: HEAD is back on the commit before the bookkeeping, and the files are unchanged.
    expect(head(root)).toBe(mainBefore);
    expect(git(root, "log", "--format=%s", "-5")).not.toContain(BOOKKEEPING_SUBJECT);
    for (const rel of Object.keys(files)) expect(read(root, rel), rel).toBe(files[rel]);
    expect(tracker(root)["001-a.md"]).toEqual({ ...trackerBefore, landing: tracker(root)["001-a.md"]?.landing });
    expect(tracker(root)["001-a.md"]?.landing?.result).toBe("refused");
    expect(git(root, "status", "--porcelain")).toContain(".claude/epics/other/state.json");
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-001");
  });

  it("leaves the bookkeeping commit in place and says so when HEAD moved on since it was made", async () => {
    const root = await installed();
    finished(root);
    // main edits a different file, so the merge is clean and reaches git's pre-merge-commit point.
    write(root, "other.txt", "other\n");
    git(root, "add", "other.txt");
    git(root, "commit", "-q", "-m", "main edits other");
    dirtyBookkeeping(root);
    // A real git hook moves HEAD after the bookkeeping commit was recorded, then fails the merge. The
    // soft undo must not reset to the bookkeeping commit's parent from a HEAD that is no longer it.
    fs.writeFileSync(
      path.join(root, ".git", "hooks", "pre-merge-commit"),
      "#!/bin/sh\nnew=$(git commit-tree 'HEAD^{tree}' -p HEAD -m 'moved on')\ngit update-ref HEAD \"$new\"\nexit 1\n"
    );
    fs.chmodSync(path.join(root, ".git", "hooks", "pre-merge-commit"), 0o755);

    const r = status(root, "merge", "001-a.md");

    expect(r.code).toBe(1);
    expect(r.out).toContain("HEAD has moved on since it was made");
    expect(r.out).not.toContain("was taken back");
    // The bookkeeping commit is still on the branch, under the commit that moved HEAD.
    expect(git(root, "log", "-1", "--format=%s", "HEAD")).toBe("moved on");
    expect(git(root, "log", "-1", "--format=%s", "HEAD^")).toBe(BOOKKEEPING_SUBJECT);
  });
});

describe("rebase checks the files it would rewrite before it starts (209)", () => {
  it("changes nothing and prints the ! command when a file the rebase rewrites cannot be written", async () => {
    const root = await installed();
    const wt = finished(root, { "work.txt": "w\n" });
    // main changes src/a.txt after the fork, so the rebase rewrites it in the worktree.
    write(root, "src/a.txt", "main\n");
    commitAll(root, "main changes a");
    // The worktree's copy is read-only: the write check must fail for it.
    fs.chmodSync(path.join(wt, "src", "a.txt"), 0o444);
    const rels = ["src/a.txt", "work.txt", "app.txt"];
    const before = snapshot(wt, rels);

    const r = status(root, "rebase", "001-a.md");

    expect(r.code).toBe(1);
    expect(r.out).toContain("SANDBOX-BLOCKED");
    expect(r.out).toContain("src/a.txt");
    expect(r.out).toMatch(/! git -C .*wt-001 rebase main/);
    expect(r.out).not.toContain("Nothing was rebased");
    // The worktree and branch are exactly as they were: the rebase never started.
    expect(snapshot(wt, rels)).toEqual(before);
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-001");
    expect(fs.existsSync(path.join(wt, ".git"))).toBe(true);
    expect(fs.existsSync(path.join(git(wt, "rev-parse", "--git-dir"), "rebase-merge"))).toBe(false);
  });

  it("restores the worktree and never says 'Nothing was rebased' over a changed tree when git fails partway", async () => {
    const root = await installed();
    // A required smudge filter that always fails: git's checkout of main into the rebase stops at the
    // first file that uses it, after it has already written some of the others.
    write(root, ".gitattributes", "*.bad filter=boom\n");
    commitAll(root, "attributes");
    git(root, "config", "filter.boom.smudge", "false");
    git(root, "config", "filter.boom.clean", "cat");
    git(root, "config", "filter.boom.required", "true");
    const wt = finished(root, { "work.txt": "w\n", "src/b.txt": "b\n" });
    // main adds files after the fork; the one using the failing filter is checked out last.
    write(root, "src/c.txt", "c\n");
    write(root, "zz.bad", "z\n");
    commitAll(root, "main adds files");
    const rels = ["work.txt", "src/b.txt", "src/a.txt", "app.txt", "src/c.txt", "zz.bad"];
    const before = snapshot(wt, rels);

    const r = status(root, "rebase", "001-a.md");

    expect(r.code).toBe(1);
    expect(r.out).not.toContain("SANDBOX-BLOCKED");
    // Whatever git had written is put back: the same HEAD, a clean tree, the same files.
    expect(snapshot(wt, rels)).toEqual(before);
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe("task-001");
    expect(fs.existsSync(path.join(git(wt, "rev-parse", "--git-dir"), "rebase-merge"))).toBe(false);
    expect(fs.existsSync(path.join(git(wt, "rev-parse", "--git-dir"), "rebase-apply"))).toBe(false);
    // The message says what happened; it says "Nothing was rebased" only when nothing had changed.
    expect(r.out).toMatch(/rebase (FAILED|REFUSED) rebasing task-001 onto main/);
    if (r.out.includes("Nothing was rebased")) expect(r.out).toMatch(/REFUSED/);
  });
});
