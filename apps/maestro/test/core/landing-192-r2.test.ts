// Second QA round for task 192 (landing), after the reviewer's blocker: a merge whose regeneration
// fails must put back every tracked file the commands changed, and `main is unchanged` may be said
// only when it is true. Also never_commit_paths through merge conflicts, aborts, successful
// regeneration and rebase, and what `mark-merged` records without `--merged-as`. Real temp git
// repositories and the installed CLI run as child processes; nothing is mocked.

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
const BUILD = "cat src/*.txt > gen/out.txt";
const HEADFILE = "notes/head";

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-192-r2-")));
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
const changed = (root: string) =>
  git(root, "status", "--porcelain", "--untracked-files=all")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.includes(".claude"));
const midMerge = (root: string) => fs.existsSync(path.join(root, ".git", "MERGE_HEAD"));

const LANDING = {
  auto_commit_paths: ["notes/**"],
  lock_files: [".lock/refresh"],
  lock_timeout_seconds: 1,
  regenerate: [{ paths: ["gen/**"], command: BUILD }],
};

/** As `landing-192-qa.test.ts`: a project on `main` with tasks 001 and 002, committed, origin/HEAD set. */
async function installed(opts: { projectRel?: string; landing?: object } = {}): Promise<string> {
  const gitRoot = await fromTemplate(JSON.stringify(opts), path.join(tmp, "repo"), async (gitRoot) => {
    const project = opts.projectRel ? path.join(gitRoot, opts.projectRel) : gitRoot;
    fs.mkdirSync(project, { recursive: true });
    git(gitRoot, "init", "-q", "-b", "main");
    writeConfig(project, defaultish);
    await installRuntime(
      project,
      PLUGIN_ROOT,
      path.join(path.dirname(gitRoot), "reports.sqlite"),
      path.join(path.dirname(gitRoot), "tags.sqlite"),
      path.join(path.dirname(gitRoot), "handoffs.sqlite")
    );
    const cfg = JSON.parse(fs.readFileSync(path.join(project, ".claude", "maestro.json"), "utf8"));
    write(project, ".claude/maestro.json", JSON.stringify({ ...cfg, landing: opts.landing ?? LANDING }, null, 2));
    write(project, "app.txt", "app\n");
    write(project, "notes/n.md", "note\n");
    write(project, "src/a.txt", "a\n");
    write(project, "gen/out.txt", "a\n");
    write(project, ".claude/maestro-tasks/001-a.md", "# A\n\n## Blocked by\n\nNone\n");
    write(project, ".claude/maestro-tasks/002-b.md", "# B\n\n## Blocked by\n\n- `001-a.md`\n");
    expect(status(project, "sync").code).toBe(0);
    commitAll(gitRoot, "init");
    git(gitRoot, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
  const project = opts.projectRel ? path.join(gitRoot, opts.projectRel) : gitRoot;
  return project;
}

/** Task 001 committed on task-001 in its own worktree, marked done from the project. */
function finished(project: string, files: Record<string, string | null>, rel = ""): string {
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

/**
 * The merge-conflict setup of the regeneration tests: the branch and main both change `gen/out.txt`
 * (a conflict only the command can resolve), and the auto-commit path `notes/n.md` is edited.
 */
async function conflicting(command: string, branchFiles: Record<string, string | null> = {}, landing?: object) {
  const root = await installed({
    landing: landing ?? { ...LANDING, regenerate: [{ paths: ["gen/**"], command }] },
  });
  const wt = finished(root, { "src/b.txt": "b\n", "gen/out.txt": "a\nb\n", ...branchFiles });
  write(root, "src/c.txt", "c\n");
  write(root, "gen/out.txt", "a\nc\n");
  commitAll(root, "main work");
  write(root, "notes/n.md", "auto change\n");
  return { root, wt, mainHead: head(root), branchHead: head(wt) };
}

describe("R2: a merge whose regeneration fails leaves the main checkout as it was", () => {
  it("a command that deletes a tracked outside file gets it back and says main is unchanged", async () => {
    const c = await conflicting("rm app.txt; exit 1");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(midMerge(c.root)).toBe(false);
    expect(head(c.root)).toBe(c.mainHead);
    expect(read(c.root, "app.txt")).toBe("app\n");
    expect(read(c.root, "notes/n.md")).toBe("auto change\n");
    expect(changed(c.root)).toEqual(["M notes/n.md"]);
    expect(r.out).toContain("main is unchanged");
  });

  it("a command that stages an outside file before failing leaves no staged change behind", async () => {
    const c = await conflicting("echo cmd > app.txt; git add app.txt; exit 1", { "app.txt": "branch app\n" });
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(midMerge(c.root)).toBe(false);
    expect(head(c.root)).toBe(c.mainHead);
    expect(read(c.root, "app.txt")).toBe("app\n");
    expect(git(c.root, "diff", "--cached", "--name-only")).toBe("");
    expect(changed(c.root)).toEqual(["M notes/n.md"]);
    expect(r.out).toContain("main is unchanged");
  });

  it("main changed the outside file too: it is put back to main's copy, not the pre-merge one", async () => {
    const root = await installed({
      landing: { ...LANDING, regenerate: [{ paths: ["gen/**"], command: `${BUILD}; echo cmd > app.txt; exit 1` }] },
    });
    finished(root, { "src/b.txt": "b\n", "gen/out.txt": "a\nb\n" });
    write(root, "src/c.txt", "c\n");
    write(root, "gen/out.txt", "a\nc\n");
    write(root, "app.txt", "main app\n");
    commitAll(root, "main work");
    const mainHead = head(root);
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(midMerge(root)).toBe(false);
    expect(head(root)).toBe(mainHead);
    expect(read(root, "app.txt")).toBe("main app\n");
    expect(changed(root)).toEqual([]);
    expect(r.out).toContain("main is unchanged");
  });

  it("in a subfolder project, a failed command's write to a tracked file above the project is undone", async () => {
    const root = await installed({
      projectRel: "app",
      landing: { ...LANDING, regenerate: [{ paths: ["gen/**"], command: `${BUILD}; echo cmd > ../top.txt; exit 1` }] },
    });
    const gitRoot = path.join(tmp, "repo");
    write(gitRoot, "top.txt", "top\n");
    commitAll(gitRoot, "top file");
    finished(root, { "src/b.txt": "b\n", "gen/out.txt": "a\nb\n" }, "app");
    write(root, "src/c.txt", "c\n");
    write(root, "gen/out.txt", "a\nc\n");
    commitAll(root, "main work");
    const mainHead = head(root);
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(midMerge(root)).toBe(false);
    expect(head(root)).toBe(mainHead);
    expect(read(gitRoot, "top.txt")).toBe("top\n");
    expect(git(gitRoot, "status", "--porcelain", "--untracked-files=no", "--", ":!app/.claude")).toBe("");
    expect(r.out).toContain("main is unchanged");
  });

  it("a failed command that stages a new file on a configured path leaves no staged file behind", async () => {
    const c = await conflicting("echo n > gen/new.txt; git add gen/new.txt; exit 1");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(midMerge(c.root)).toBe(false);
    expect(head(c.root)).toBe(c.mainHead);
    expect(git(c.root, "diff", "--cached", "--name-only")).toBe("");
    expect(fs.existsSync(path.join(c.root, "gen/new.txt"))).toBe(false);
    expect(r.out).toContain("main is unchanged");
  });

  // Found in QA round 2: the file stayed overwritten while the output said `main is unchanged`.
  it("a failed command that overwrites a user's pre-existing untracked file restores it and does not claim unchanged", async () => {
    const c = await conflicting(`${BUILD}; echo cmd > notes/local-scratch.txt; exit 1`);
    write(c.root, "notes/local-scratch.txt", "user draft\n");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).not.toContain("main is unchanged");
    expect(read(c.root, "notes/local-scratch.txt")).toBe("user draft\n");
  });

  it("a failed command that rewrites an auto-commit path keeps the user's change uncommitted", async () => {
    const c = await conflicting(`echo cmd > notes/n.md; exit 1`);
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(midMerge(c.root)).toBe(false);
    expect(head(c.root)).toBe(c.mainHead);
    expect(git(c.root, "show", "HEAD:notes/n.md")).toBe("note");
    expect(read(c.root, "notes/n.md")).toBe("auto change\n");
    expect(changed(c.root)).toEqual(["M notes/n.md"]);
    expect(r.out).toContain("main is unchanged");
  });

  it("a failed command that leaves an untracked file outside the paths is not claimed unchanged", async () => {
    const c = await conflicting("echo s > stray.txt; exit 1");
    const r = status(c.root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).not.toContain("main is unchanged");
    expect(r.out).toContain("new untracked file: stray.txt");
    expect(read(c.root, "stray.txt")).toBe("s\n");
    expect(head(c.root)).toBe(c.mainHead);
  });
});

/** The saved copies of moved never-commit files that are still there. */
const keptCopies = (root: string) => {
  const dir = path.join(root, ".git", "maestro-held");
  return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
};

describe("R2: never_commit_paths through merge, abort and rebase", () => {
  const NEVER = { ...LANDING, never_commit_paths: [HEADFILE] };

  /** Main commits the held file, then the task branch makes `branchFiles`, pulled in the project. */
  async function project(branchFiles: Record<string, string | null>, landing: object = NEVER) {
    const root = await installed({ landing });
    write(root, HEADFILE, "committed\n");
    commitAll(root, "track head file");
    const wt = finished(root, branchFiles);
    return { root, wt };
  }

  it("a successful regeneration that rewrites the never-commit file keeps it out of the merge", async () => {
    const landing = { ...NEVER, regenerate: [{ paths: ["gen/**"], command: `${BUILD}; echo cmd > ${HEADFILE}` }] };
    const { root } = await project({ "gen/out.txt": "branch\n" }, landing);
    write(root, "gen/out.txt", "main\n");
    commitAll(root, "main work");
    write(root, HEADFILE, "local\n");
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(root, HEADFILE)).toBe("local\n");
    expect(git(root, "show", `HEAD:${HEADFILE}`)).toBe("committed");
    expect(git(root, "show", "--name-only", "--format=", "HEAD~1")).not.toContain(HEADFILE);
    expect(git(root, "show", "--name-only", "--format=", "HEAD~1")).toContain("gen/out.txt");
  });

  it("a branch that deletes the never-commit file keeps the local copy after the merge", async () => {
    const { root } = await project({ [HEADFILE]: null });
    write(root, HEADFILE, "local\n");
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(root, HEADFILE)).toBe("local\n");
    expect(git(root, "ls-files", "--", HEADFILE)).toBe("");
    expect(keptCopies(root)).toEqual([]);
  });

  it("a conflict on the never-commit path itself aborts, keeps the local copy and leaves main as it was", async () => {
    const { root } = await project({ [HEADFILE]: "branch\n" });
    write(root, HEADFILE, "main\n");
    commitAll(root, "main changed it too");
    const mainHead = head(root);
    write(root, HEADFILE, "local\n");
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(midMerge(root)).toBe(false);
    expect(head(root)).toBe(mainHead);
    expect(read(root, HEADFILE)).toBe("local\n");
    expect(r.out).toContain("main is unchanged");
    expect(keptCopies(root)).toEqual([]);
  });

  it("keeps the local copy's file mode through a merge that changes the same path", async () => {
    const { root } = await project({ [HEADFILE]: "branch\n" });
    write(root, HEADFILE, "local\n");
    fs.chmodSync(path.join(root, HEADFILE), 0o755);
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(root, HEADFILE)).toBe("local\n");
    expect(fs.statSync(path.join(root, HEADFILE)).mode & 0o777).toBe(0o755);
  });

  it("keeps a local symlink that replaced the never-commit file", async () => {
    const { root } = await project({ [HEADFILE]: "branch\n" });
    fs.rmSync(path.join(root, HEADFILE));
    fs.symlinkSync("elsewhere-target", path.join(root, HEADFILE));
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(fs.lstatSync(path.join(root, HEADFILE)).isSymbolicLink()).toBe(true);
    expect(fs.readlinkSync(path.join(root, HEADFILE))).toBe("elsewhere-target");
  });

  it("a rebase that stops on a real conflict keeps the local never-commit copy in the saved folder", async () => {
    const root = await installed({ landing: NEVER });
    write(root, HEADFILE, "committed\n");
    commitAll(root, "track head file");
    const wt = finished(root, { "app.txt": "branch\n" });
    write(root, "app.txt", "main\n");
    commitAll(root, "main work");
    write(wt, HEADFILE, "local\n");
    const r = status(root, "rebase", "001-a.md");
    expect(r.code).not.toBe(0);
    expect(git(wt, "diff", "--name-only", "--diff-filter=U")).toBe("app.txt");
    expect(read(wt, HEADFILE)).toBe("committed\n");
    const [kept] = keptCopies(root);
    expect(read(path.join(root, ".git", "maestro-held", kept!), HEADFILE)).toBe("local\n");
  });
});

describe("R2: mark-merged records no commit it cannot know", () => {
  it("a fast-forward merge by hand records the branch tip it landed as", async () => {
    const root = await installed();
    const wt = finished(root, { "work.txt": "w\n" });
    const tip = head(wt);
    git(root, "merge", "-q", "--ff-only", "task-001");
    const r = status(root, "mark-merged", "001-a.md");
    expect(r.code, r.out).toBe(0);
    const tracker = JSON.parse(fs.readFileSync(path.join(root, ".claude/maestro-tasks/status.json"), "utf8"));
    expect(tracker["001-a.md"].landing.result).toBe("merged");
    expect(tracker["001-a.md"].landing.sha).toBe(tip);
  });

  it("a task whose branch was deleted after a squash by hand records merged with no sha", async () => {
    const root = await installed();
    finished(root, { "work.txt": "w\n" });
    write(root, "work.txt", "w\n");
    commitAll(root, "squash");
    git(root, "worktree", "remove", "--force", path.join(tmp, "wt-001"));
    git(root, "branch", "-D", "task-001");
    const r = status(root, "mark-merged", "001-a.md");
    expect(r.code, r.out).toBe(0);
    const tracker = JSON.parse(fs.readFileSync(path.join(root, ".claude/maestro-tasks/status.json"), "utf8"));
    expect(tracker["001-a.md"].landing.result).toBe("merged");
    expect(tracker["001-a.md"].landing.sha).toBeUndefined();
  });
});
