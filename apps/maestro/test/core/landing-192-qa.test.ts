// QA for task 192 (landing): real temp git repositories, the installed CLIs run as child processes,
// and the app's own tracker module. Complements `landing-192.test.ts` with the cases it does not
// cover: subfolder projects, pathspec edge cases, rebase edge cases (several commits, empty commit,
// modify/delete, a regenerate that leaves markers or touches outside paths), squash and rebase
// `mark-merged`, lock refusals recorded in the tracker, install migration, and the twin trackers.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig, readConfig } from "../../src/core/config.js";
import { resolveSkillLists, skillListsSlice } from "../../src/core/skill-lists.js";
import { seedMissingSkillLists } from "../../src/core/seed.js";
import { closeTask, readTaskTracker } from "../../src/core/tasks.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const AUTO_SUBJECT = "chore: commit generated files left in the main checkout before a task merge";
const BUILD = "cat src/*.txt > gen/out.txt";
const PR = "https://example.test/pr/9";

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-192-qa-")));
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
const epic = (root: string, ...args: string[]) => run(root, "maestro-epic.cjs", args);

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
const head = (root: string) => git(root, "rev-parse", "HEAD");

// `209`: the tracker a claim or `done` left modified is committed first, as its own bookkeeping
// commit; this is the commit below it (or `sha` itself when there is none).
const belowBookkeeping = (root: string, sha: string) =>
  git(root, "log", "-1", "--format=%s", sha).startsWith("chore: bookkeeping before merging")
    ? git(root, "rev-parse", `${sha}^`)
    : sha;
const tracked = (root: string) => git(root, "status", "--porcelain", "--untracked-files=no");

type Tracker = Record<string, { status: string; unmerged?: boolean; landing?: Record<string, string> }>;
const tracker = (root: string): Tracker => JSON.parse(read(root, ".claude/maestro-tasks/status.json"));

const LANDING = {
  auto_commit_paths: ["notes/**"],
  lock_files: [".lock/refresh"],
  lock_timeout_seconds: 0,
  regenerate: [{ paths: ["gen/**"], command: BUILD }],
};

/**
 * A project installed under `gitRoot` at `projectRel` (`""` = the git top level), on `main`, with
 * tasks 001 and 002, every file committed, and origin/HEAD set so the default branch resolves.
 */
async function installed(opts: { projectRel?: string; landing?: object; fresh?: boolean } = {}): Promise<string> {
  const gitRoot = await fromTemplate(JSON.stringify(opts), path.join(tmp, "repo"), async (root) => {
    const project = opts.projectRel ? path.join(root, opts.projectRel) : root;
    const scratch = path.dirname(root);
    fs.mkdirSync(project, { recursive: true });
    git(root, "init", "-q", "-b", "main");
    // `fresh`: no config at all, so the install itself seeds the skill lists (the first-install path).
    if (!opts.fresh) writeConfig(project, defaultish);
    await installRuntime(
      project,
      PLUGIN_ROOT,
      path.join(scratch, "reports.sqlite"),
      path.join(scratch, "tags.sqlite"),
      path.join(scratch, "handoffs.sqlite")
    );
    const cfg = JSON.parse(read(project, ".claude/maestro.json"));
    write(project, ".claude/maestro.json", JSON.stringify({ ...cfg, landing: opts.landing ?? LANDING }, null, 2));
    if (opts.fresh) expect(readConfig(project)).toBeTruthy();
    write(project, "app.txt", "app\n");
    write(project, "notes/n.md", "note\n");
    write(project, "src/a.txt", "a\n");
    write(project, "gen/out.txt", "a\n");
    write(project, ".claude/maestro-tasks/001-a.md", "# A\n\n## Blocked by\n\nNone\n");
    write(project, ".claude/maestro-tasks/002-b.md", "# B\n\n## Blocked by\n\n- `001-a.md`\n");
    expect(status(project, "sync").code).toBe(0);
    commitAll(root, "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
  return opts.projectRel ? path.join(gitRoot, opts.projectRel) : gitRoot;
}

/**
 * Task 001 committed on task-001 in its own worktree, marked done from the project. `rel` is the
 * project's path below the git top level. Returns the worktree's copy of the project.
 */
function finished(project: string, files: Record<string, string | null> = { "work.txt": "w\n" }, rel = ""): string {
  const gitRoot = path.join(tmp, "repo");
  const wt = path.join(tmp, "wt-001");
  git(gitRoot, "worktree", "add", "-q", "-b", "task-001", wt, "main");
  const wtProject = rel ? path.join(wt, rel) : wt;
  for (const [file, content] of Object.entries(files)) {
    if (content === null) git(wtProject, "rm", "-q", "--", file);
    else write(wtProject, file, content);
  }
  commitAll(wtProject, "work");
  const done = status(project, "done", "001-a.md");
  expect(done.code, done.out).toBe(0);
  return wtProject;
}

describe("QA: auto-commit in a subfolder project", () => {
  it("matches auto_commit_paths against the project, never a same-named path outside it", async () => {
    const project = await installed({ projectRel: "app" });
    const gitRoot = path.join(tmp, "repo");
    // A tracked file OUTSIDE the project that textually matches the project's `notes/**` glob.
    write(gitRoot, "notes/top.md", "top\n");
    commitAll(gitRoot, "top-level notes");
    finished(project, { "work.txt": "w\n" }, "app");

    write(gitRoot, "notes/top.md", "changed outside the project\n");
    write(project, "notes/n.md", "changed in the project\n");
    const refused = status(project, "merge", "001-a.md");
    expect(refused.code).toBe(1);
    expect(refused.out).toContain("notes/top.md");
    expect(tracker(project)["001-a.md"]!.landing!.result).toBe("refused");
    expect(read(gitRoot, "notes/top.md")).toBe("changed outside the project\n");
    git(gitRoot, "checkout", "-q", "--", "notes/top.md");

    const before = head(gitRoot);
    const ok = status(project, "merge", "001-a.md");
    expect(ok.code, ok.out).toBe(0);
    expect(head(gitRoot)).not.toBe(before);
    // HEAD is the merge; its first parent is the chore commit that holds only the project's file.
    expect(git(gitRoot, "log", "-1", "--format=%s", "HEAD~1^1")).toBe(AUTO_SUBJECT);
    expect(git(gitRoot, "show", "--name-only", "--format=", "HEAD~1^1")).toBe("app/notes/n.md");
  });
});

describe("QA: auto-commit pathspec edge cases", () => {
  it("commits a file whose name holds spaces and glob characters, exactly and only that file", async () => {
    const root = await installed();
    // Tracked on main first: an untracked match is the accepted limitation, not this case.
    const odd = "notes/my note [draft]*?!.md";
    write(root, odd, "x\n");
    commitAll(root, "odd-named note");
    finished(root);
    write(root, odd, "changed odd\n");
    write(root, "notes/n.md", "changed\n");
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    const files = git(root, "show", "--name-only", "--format=", "HEAD~1^1").split("\n").sort();
    expect(files).toEqual([odd, "notes/n.md"].sort());
  });

  it("refuses, commits nothing, and keeps a pre-staged unrelated file staged", async () => {
    const root = await installed();
    finished(root);
    write(root, "notes/n.md", "changed\n");
    write(root, "app.txt", "staged by hand\n");
    git(root, "add", "app.txt");
    const before = head(root);
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("app.txt");
    expect(head(root)).toBe(before);
    expect(git(root, "diff", "--cached", "--name-only")).toBe("app.txt");
    expect(tracker(root)["001-a.md"]!.landing!.result).toBe("refused");
  });

  it("does not commit an untracked file that matches the glob (accepted limitation)", async () => {
    const root = await installed();
    finished(root);
    write(root, "notes/brand-new.md", "untracked\n");
    const before = head(root);
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    // The merge's first parent is the old main tip: no chore commit was made for the untracked file.
    expect(belowBookkeeping(root, git(root, "rev-parse", "HEAD~1^1"))).toBe(before);
    expect(git(root, "ls-files", "--others", "--exclude-standard", "notes")).toBe("notes/brand-new.md");
  });

  it("refuses a tracked change that is only a lookalike of an auto-commit glob", async () => {
    const root = await installed();
    finished(root);
    write(root, "notes-extra/n.md", "x\n");
    git(root, "add", "notes-extra");
    git(root, "commit", "-q", "-m", "tracked lookalike");
    write(root, "notes-extra/n.md", "y\n");
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("notes-extra/n.md");
  });
});

describe("QA: lock refusal is recorded", () => {
  it("a timed-out lock wait records refused with the lock as the reason, and changes nothing", async () => {
    const root = await installed();
    finished(root);
    write(root, ".lock/refresh", "held\n");
    const before = head(root);
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("waiting up to 0s");
    expect(r.out).toContain(".lock/refresh");
    expect(head(root)).toBe(before);
    const landing = tracker(root)["001-a.md"]!.landing!;
    expect(landing.result).toBe("refused");
    expect(landing.reason).toContain(".lock/refresh");
  });
});

describe("QA: rebase regeneration edge cases", () => {
  it("rebuilds a conflict on each of several conflicting commits in one rebase", async () => {
    const root = await installed();
    const wt = finished(root, { "src/b1.txt": "b1\n", "gen/out.txt": "a\nb1\n" });
    write(wt, "src/b2.txt", "b2\n");
    write(wt, "gen/out.txt", "a\nb1\nb2\n");
    commitAll(wt, "second branch commit");
    write(root, "src/c.txt", "c\n");
    write(root, "gen/out.txt", "a\nc\n");
    commitAll(root, "main work");

    const r = status(root, "rebase", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(wt, "gen/out.txt")).toBe("a\nb1\nb2\nc\n");
    expect(git(wt, "branch", "--show-current")).toBe("task-001");
    expect(tracked(wt)).toBe("");
    expect(git(wt, "rev-list", "--count", "main..HEAD")).toBe("2");
  });

  it("skips a commit that comes out empty once its generated file is rebuilt", async () => {
    const root = await installed();
    const wt = finished(root, { "gen/out.txt": "X\n" });
    write(root, "src/c.txt", "c\n");
    write(root, "gen/out.txt", "a\nc\n");
    commitAll(root, "main work");

    const r = status(root, "rebase", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(git(wt, "rev-list", "--count", "main..HEAD")).toBe("0");
    expect(read(wt, "gen/out.txt")).toBe("a\nc\n");
    expect(git(wt, "status", "--porcelain")).toBe("");
  });

  it("stops on a modify/delete conflict on a generated path, never keeping a side", async () => {
    const root = await installed();
    const wt = finished(root, { "src/b.txt": "b\n", "gen/out.txt": null });
    write(root, "gen/out.txt", "a\nc\n");
    write(root, "src/c.txt", "c\n");
    commitAll(root, "main changes gen");

    const r = status(root, "rebase", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("rebase STOPPED");
    expect(r.out).toContain("gen/out.txt");
    expect(git(wt, "diff", "--name-only", "--diff-filter=U")).toContain("gen/out.txt");
  });

  it("stops when the regenerate command leaves the conflict markers in place", async () => {
    const root = await installed({ landing: { ...LANDING, regenerate: [{ paths: ["gen/**"], command: "true" }] } });
    const wt = finished(root, { "src/b.txt": "b\n", "gen/out.txt": "a\nb\n" });
    write(root, "src/c.txt", "c\n");
    write(root, "gen/out.txt", "a\nc\n");
    commitAll(root, "main work");

    const r = status(root, "rebase", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("did not rebuild");
    expect(r.out).toContain("gen/out.txt");
    expect(git(wt, "diff", "--name-only", "--diff-filter=U")).toContain("gen/out.txt");
  });

  it("stops when the regenerate command also changes a tracked file outside the configured paths", async () => {
    const root = await installed({
      landing: { ...LANDING, regenerate: [{ paths: ["gen/**"], command: `${BUILD} && echo changed > app.txt` }] },
    });
    finished(root, { "src/b.txt": "b\n", "gen/out.txt": "a\nb\n" });
    write(root, "src/c.txt", "c\n");
    write(root, "gen/out.txt", "a\nc\n");
    commitAll(root, "main work");

    const r = status(root, "rebase", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("outside the configured paths");
    expect(r.out).toContain("app.txt");
  });

  it("aborts a merge whose regenerate command leaves markers, leaving main and the branch unchanged", async () => {
    const root = await installed({ landing: { ...LANDING, regenerate: [{ paths: ["gen/**"], command: "true" }] } });
    const wt = finished(root, { "src/b.txt": "b\n", "gen/out.txt": "a\nb\n" });
    write(root, "src/c.txt", "c\n");
    write(root, "gen/out.txt", "a\nc\n");
    commitAll(root, "main work");
    const mainHead = head(root);
    const branchHead = head(wt);

    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("Regenerating did not resolve it");
    expect(head(root)).toBe(mainHead);
    expect(head(wt)).toBe(branchHead);
    expect(fs.existsSync(path.join(root, ".git", "MERGE_HEAD"))).toBe(false);
  });
});

describe("QA: mark-merged for squash and rebase merges", () => {
  async function prOpened() {
    const root = await installed();
    const wt = finished(root);
    const prHead = head(wt);
    const r = status(root, "land-result", "001-a.md", "pr-opened", PR, "--head", prHead);
    expect(r.code, r.out).toBe(0);
    return { root, wt, prHead };
  }

  it("a rebase-merged PR: the PR head is not on main, the rebased commit is; --merged-as takes it", async () => {
    const { root, prHead } = await prOpened();
    // A rebase merge replays the PR's commit onto main: same change, new sha, original head absent.
    git(root, "stash", "-q");
    // main moves on first, so the replayed commit gets a new sha (as a real rebase merge does).
    write(root, "other.txt", "moved on\n");
    git(root, "add", "other.txt");
    git(root, "commit", "-q", "-m", "main moved on");
    git(root, "cherry-pick", prHead);
    git(root, "stash", "pop", "-q");
    const rebased = head(root);
    expect(rebased).not.toBe(prHead);

    const plain = status(root, "mark-merged", "001-a.md");
    expect(plain.code).toBe(1);
    expect(plain.out).toContain("not on the local main");
    expect(tracker(root)["001-a.md"]!.landing!.result).toBe("pr-opened");

    const ok = status(root, "mark-merged", "001-a.md", "--merged-as", rebased.slice(0, 12));
    expect(ok.code, ok.out).toBe(0);
    expect(tracker(root)["001-a.md"]!.landing).toMatchObject({ result: "merged", sha: rebased });
    expect(tracker(root)["002-b.md"]!.status).toBe("ready");
  });

  it("a squash-merged PR: --merged-as the squash commit marks it merged and unblocks the dependent", async () => {
    const { root, prHead } = await prOpened();
    git(root, "stash", "-q");
    write(root, "work.txt", "w\n");
    git(root, "add", "work.txt");
    git(root, "commit", "-q", "-m", "squash of the PR");
    git(root, "stash", "pop", "-q");
    const squashed = head(root);
    expect(squashed).not.toBe(prHead);

    expect(status(root, "mark-merged", "001-a.md").code).toBe(1);
    const ok = status(root, "mark-merged", "001-a.md", "--merged-as", squashed);
    expect(ok.code, ok.out).toBe(0);
    expect(tracker(root)["001-a.md"]!.landing).toMatchObject({ result: "merged", sha: squashed });
    expect(tracker(root)["002-b.md"]!.status).toBe("ready");
  });

  it("refuses --merged-as with no value, a ref name, or a commit not on the local default branch", async () => {
    const { root, wt } = await prOpened();
    const before = read(root, ".claude/maestro-tasks/status.json");
    expect(status(root, "mark-merged", "001-a.md", "--merged-as").code).toBe(1);
    expect(status(root, "mark-merged", "001-a.md", "--merged-as", "task-001").code).toBe(1);
    write(wt, "later.txt", "x\n");
    commitAll(wt, "not on main");
    expect(status(root, "mark-merged", "001-a.md", "--merged-as", head(wt)).code).toBe(1);
    expect(read(root, ".claude/maestro-tasks/status.json")).toBe(before);
  });

  it("marks a refused task merged with --merged-as once that commit is on the default branch", async () => {
    const root = await installed();
    finished(root);
    write(root, "app.txt", "dirty\n");
    expect(status(root, "merge", "001-a.md").code).toBe(1);
    expect(tracker(root)["001-a.md"]!.landing!.result).toBe("refused");
    git(root, "checkout", "-q", "--", "app.txt");
    write(root, "work.txt", "landed by hand\n");
    commitAll(root, "hand merge");
    const by = head(root);
    const r = status(root, "mark-merged", "001-a.md", "--merged-as", by);
    expect(r.code, r.out).toBe(0);
    expect(tracker(root)["001-a.md"]!.landing).toMatchObject({ result: "merged", sha: by });
  });
});

describe("QA: the landing record in the tracker and the CLI views", () => {
  it("a refusal shows in epic show, and a later successful merge replaces it with merged", async () => {
    const root = await installed();
    finished(root);
    write(root, "app.txt", "dirty\n");
    expect(status(root, "merge", "001-a.md").code).toBe(1);
    expect(epic(root, "create", "e").code).toBe(0);
    expect(epic(root, "link", "e", "001-a.md", "002-b.md").code).toBe(0);
    expect(epic(root, "show", "e").out).toContain("refused");

    git(root, "checkout", "-q", "--", "app.txt");
    const ok = status(root, "merge", "001-a.md");
    expect(ok.code, ok.out).toBe(0);
    expect(tracker(root)["001-a.md"]!.landing!.result).toBe("merged");
    expect(tracker(root)["001-a.md"]!.landing!.sha).toBe(git(root, "rev-parse", "HEAD~1"));
    expect(epic(root, "show", "e").out).toContain("merged");
  });

  it("the twins keep a pr-opened record through the app's close and the CLI sync", async () => {
    const root = await installed();
    const wt = finished(root);
    expect(status(root, "land-result", "001-a.md", "pr-opened", PR, "--head", head(wt)).code).toBe(0);
    closeTask(root, "002-b.md");
    expect(readTaskTracker(root)["001-a.md"]!.landing).toMatchObject({ result: "pr-opened", url: PR });
    expect(status(root, "sync").code).toBe(0);
    expect(tracker(root)["001-a.md"]!.landing).toMatchObject({ result: "pr-opened", url: PR });
    expect(tracker(root)["001-a.md"]!.status).toBe("done");
  });
});

describe("QA: the landing_skill setting and its migration", () => {
  it("a fresh install gets landing_skill and the end-skills line names it last, exactly once", async () => {
    const root = await installed({ fresh: true });
    const cfg = readConfig(root) as unknown as Record<string, unknown>;
    expect(cfg.landing_skill).toBe("maestro:land-the-task");
    const end = run(root, "maestro-end-skills.cjs", []);
    expect(end.out.split("/maestro:land-the-task").length - 1).toBe(1);
    expect(end.out.trim().endsWith("/maestro:land-the-task.")).toBe(true);
  });

  it("an existing config that lists the built-in in end_skills migrates once and is not run twice", () => {
    const cfg = {
      version: 3,
      start_skills: { maestro: [], to_maestro_tasks: [], maestro_manager: [] },
      end_skills: { maestro: ["maestro:other", "maestro:land-the-task"], maestro_manager: [] },
    };
    const first = seedMissingSkillLists(cfg as never);
    expect(first.seeded.landingSkillMigrated).toBe("maestro:land-the-task");
    const migrated = first.config as unknown as Record<string, unknown>;
    expect(migrated.landing_skill).toBe("maestro:land-the-task");
    expect((migrated.end_skills as { maestro: string[] }).maestro).toEqual(["maestro:other"]);
    const again = seedMissingSkillLists(first.config);
    expect(again.seeded.landingSkillMigrated).toBeUndefined();
    expect(again.changed).toBe(false);
    expect(resolveSkillLists(first.config).maestroEnd).toEqual(["maestro:other"]);
  });

  it("a config that never listed the built-in gets no landing skill on install", () => {
    const cfg = {
      version: 3,
      start_skills: { maestro: [] },
      end_skills: { maestro: ["maestro:other"] },
    };
    const out = seedMissingSkillLists(cfg as never);
    expect(out.seeded.landingSkillMigrated).toBeUndefined();
    expect(resolveSkillLists(out.config).landingSkill).toBeNull();
  });

  it("an explicit none survives a save, and a save resolves a legacy built-in out of the end list", () => {
    const legacy = { version: 3, start_skills: {}, end_skills: { maestro: ["maestro:land-the-task", "x:y"] } };
    // The app's save with no landing_skill in the payload resolves the way ipc.ts does.
    const saved = skillListsSlice({ ...legacy, landing_skill: undefined });
    expect(saved.landing_skill).toBe("maestro:land-the-task");
    expect(saved.end_skills.maestro).toEqual(["x:y"]);
    const none = skillListsSlice({ ...legacy, landing_skill: null });
    expect(none.landing_skill).toBeNull();
    expect(none.end_skills.maestro).toEqual(["x:y"]);
  });
});

/** Tracked changes of the main checkout, Maestro's own state aside. */
const changed = (root: string) =>
  git(root, "status", "--porcelain", "--untracked-files=all")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.includes(".claude"));
const midMerge = (root: string) => fs.existsSync(path.join(root, ".git", "MERGE_HEAD"));

describe("QA: a merge whose regeneration fails restores the main checkout", () => {
  async function conflicting(command: string, branchFiles: Record<string, string> = {}) {
    const root = await installed({ landing: { ...LANDING, regenerate: [{ paths: ["gen/**"], command }] } });
    const wt = finished(root, { "src/b.txt": "b\n", "gen/out.txt": "a\nb\n", ...branchFiles });
    write(root, "src/c.txt", "c\n");
    write(root, "gen/out.txt", "a\nc\n");
    commitAll(root, "main work");
    write(root, "notes/n.md", "auto change\n");
    return { root, wt, mainHead: head(root), branchHead: head(wt) };
  }

  function expectRestored(c: Awaited<ReturnType<typeof conflicting>>, out: string, extra: string[] = []) {
    expect(midMerge(c.root), out).toBe(false);
    expect(head(c.root)).toBe(c.mainHead);
    expect(head(c.wt)).toBe(c.branchHead);
    expect(read(c.root, "app.txt")).toBe("app\n");
    expect(read(c.root, "notes/n.md")).toBe("auto change\n");
    expect(changed(c.root)).toEqual(["M notes/n.md", ...extra]);
    expect(out).toContain("app.txt");
  }

  it.each([
    ["the branch also changed the outside file", { "app.txt": "branch app\n" }],
    ["the merge does not touch the outside file", {}],
  ])("%s", async (_name, branchFiles) => {
    const c = await conflicting(`${BUILD}; echo cmd > app.txt`, branchFiles);
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("outside the configured paths");
    expect(r.out).toContain("main is unchanged");
    expectRestored(c, r.out);
  });

  it("a command that exits non-zero after writing an outside file and a new generated file", async () => {
    const c = await conflicting("echo cmd > app.txt; echo n > gen/new.txt; exit 3", { "app.txt": "branch app\n" });
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("failed (exit 3");
    expect(r.out).toContain("main is unchanged");
    expect(fs.existsSync(path.join(c.root, "gen/new.txt"))).toBe(false);
    expect(midMerge(c.root)).toBe(false);
    expect(head(c.root)).toBe(c.mainHead);
    expect(read(c.root, "app.txt")).toBe("app\n");
    expect(changed(c.root)).toEqual(["M notes/n.md"]);
  });

  it("leaves a new file outside the configured paths, and then does not claim main is unchanged", async () => {
    const c = await conflicting("echo s > stray.txt; exit 1");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).not.toContain("main is unchanged");
    expect(r.out).toContain("new untracked file: stray.txt");
    expect(read(c.root, "stray.txt")).toBe("s\n");
  });

  it("commits a new file the successful command creates on a configured path", async () => {
    const c = await conflicting(`${BUILD}; echo n > gen/new.txt`);
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(git(c.root, "show", "HEAD:gen/new.txt")).toBe("n");
  });

  it("takes the auto-commit back leaving a staged new file staged", async () => {
    const root = await installed();
    finished(root, { "app.txt": "branch\n" });
    write(root, "app.txt", "main\n");
    commitAll(root, "main work");
    write(root, "notes/added.md", "new\n");
    git(root, "add", "notes/added.md");
    const mainHead = head(root);
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(head(root)).toBe(mainHead);
    expect(changed(root)).toEqual(["A  notes/added.md"]);
    expect(r.out).toContain("main is unchanged");
  });
});

/** The saved copies of moved never-commit files that are still there. */
const keptCopies = (root: string) => {
  const dir = path.join(root, ".git", "maestro-held");
  return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
};

describe("QA: never_commit_paths", () => {
  const HEADFILE = "notes/head";
  const NEVER = { ...LANDING, never_commit_paths: [HEADFILE] };

  async function project(branchFiles: Record<string, string> = { "work.txt": "w\n" }, landing: object = NEVER) {
    const root = await installed({ landing });
    write(root, HEADFILE, "committed\n");
    commitAll(root, "track head file");
    const wt = finished(root, branchFiles);
    return { root, wt };
  }

  it("is never committed and does not block, although an auto-commit glob matches it", async () => {
    const { root } = await project();
    write(root, HEADFILE, "local\n");
    const before = head(root);
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(belowBookkeeping(root, git(root, "rev-parse", "HEAD~1^1"))).toBe(before);
    expect(read(root, HEADFILE)).toBe("local\n");
    expect(git(root, "show", `HEAD:${HEADFILE}`)).toBe("committed");
  });

  it.each([false, true])("keeps the local copy when the branch changes the same path (staged: %s)", async (staged) => {
    const { root } = await project({ [HEADFILE]: "branch\n" });
    write(root, HEADFILE, "local\n");
    if (staged) git(root, "add", HEADFILE);
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("kept your local copy");
    expect(read(root, HEADFILE)).toBe("local\n");
    expect(git(root, "show", `HEAD:${HEADFILE}`)).toBe("branch");
    expect(git(root, "diff", "--cached", "--name-only")).toBe(staged ? HEADFILE : "");
    expect(keptCopies(root)).toEqual([]);
  });

  it("keeps a staged change and a local deletion through a conflicting merge", async () => {
    const { root } = await project({ [HEADFILE]: "branch\n", "app.txt": "branch\n" });
    write(root, "app.txt", "main\n");
    commitAll(root, "main work");
    write(root, HEADFILE, "staged\n");
    git(root, "add", HEADFILE);
    write(root, HEADFILE, "unstaged on top\n");
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("main is unchanged");
    expect(read(root, HEADFILE)).toBe("unstaged on top\n");
    expect(git(root, "show", `:${HEADFILE}`)).toBe("staged");

    git(root, "reset", "-q", "--", HEADFILE);
    fs.rmSync(path.join(root, HEADFILE));
    expect(status(root, "merge", "001-a.md").code).toBe(1);
    expect(fs.existsSync(path.join(root, HEADFILE))).toBe(false);
  });

  it("keeps the local copy when a failing regenerate command rewrites it", async () => {
    const landing = { ...NEVER, regenerate: [{ paths: ["gen/**"], command: `echo cmd > ${HEADFILE}; exit 1` }] };
    const { root } = await project({ "gen/out.txt": "branch\n" }, landing);
    write(root, "gen/out.txt", "main\n");
    commitAll(root, "main work");
    write(root, HEADFILE, "local\n");
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("main is unchanged");
    expect(read(root, HEADFILE)).toBe("local\n");
  });

  it("holds an untracked local file the branch adds", async () => {
    const root = await installed({ landing: NEVER });
    finished(root, { [HEADFILE]: "branch\n" });
    write(root, HEADFILE, "local\n");
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(root, HEADFILE)).toBe("local\n");
  });

  it("leaves a saved copy kept by an earlier run alone and is not blocked by it", async () => {
    const { root } = await project({ [HEADFILE]: "branch\n" });
    write(root, HEADFILE, "local\n");
    write(root, `.git/maestro-held/earlier/${HEADFILE}`, "earlier\n");
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(root, `.git/maestro-held/earlier/${HEADFILE}`)).toBe("earlier\n");
    expect(keptCopies(root)).toEqual(["earlier"]);
    expect(read(root, HEADFILE)).toBe("local\n");
  });

  it("does not block rebase or switch-back for a branch checked out in the main checkout", async () => {
    const root = await installed({ landing: NEVER });
    write(root, HEADFILE, "committed\n");
    commitAll(root, "track head file");
    git(root, "switch", "-q", "-c", "task-001");
    write(root, HEADFILE, "branch\n");
    commitAll(root, "branch work");
    git(root, "switch", "-q", "main");
    write(root, "other.txt", "moved\n");
    commitAll(root, "main moved");
    git(root, "switch", "-q", "task-001");
    write(root, HEADFILE, "local\n");

    const rebased = status(root, "rebase", "001-a.md");
    expect(rebased.code, rebased.out).toBe(0);
    expect(read(root, HEADFILE)).toBe("local\n");

    const back = status(root, "switch-back");
    expect(back.code, back.out).toBe(0);
    expect(git(root, "branch", "--show-current")).toBe("main");
    expect(read(root, HEADFILE)).toBe("local\n");
  });
});

describe("QA: mark-merged records no commit it cannot know", () => {
  it("a squash merge by hand, marked without --merged-as, records no sha", async () => {
    const root = await installed();
    finished(root);
    write(root, "work.txt", "w\n");
    commitAll(root, "squash");
    const r = status(root, "mark-merged", "001-a.md");
    expect(r.code, r.out).toBe(0);
    const landing = tracker(root)["001-a.md"]!.landing!;
    expect(landing.result).toBe("merged");
    expect(landing.sha).toBeUndefined();
  });
});
