// Task 192, test round 4 (QA after the second review): independent probes of the reviewer's two
// blockers and the five verification items. Real temp git repositories; the installed
// .claude/scripts/maestro-task-status.cjs runs as a child process; nothing is mocked.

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
const SCRIBE_HEAD = "scribe-output/.update-skills.head";

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-192-r5-")));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function status(root: string, ...args: string[]) {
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
  const res = runScript([path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), ...args], {
    cwd: root,
    encoding: "utf8",
    env: e,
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

const LANDING = {
  auto_commit_paths: ["scribe-output/**"],
  never_commit_paths: [HEADFILE, SCRIBE_HEAD],
  regenerate: [{ paths: ["gen/**"], command: "cat src/*.txt > gen/out.txt" }],
};

async function installed(landing: object = LANDING): Promise<string> {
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
    write(root, ".gitignore", `${fs.existsSync(path.join(root, ".gitignore")) ? read(root, ".gitignore") : ""}data/\n`);
    write(root, "app.txt", "app\n");
    write(root, HEADFILE, "committed\n");
    write(root, "src/a.txt", "a\n");
    write(root, "gen/out.txt", "a\n");
    write(root, ".claude/maestro-tasks/001-a.md", "# A\n\n## Blocked by\n\nNone\n");
    expect(status(root, "sync").code).toBe(0);
    commitAll(root, "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
}

function finished(root: string, files: Record<string, string>): string {
  const wt = path.join(tmp, "wt-001");
  git(root, "worktree", "add", "-q", "-b", "task-001", wt, "main");
  for (const [file, content] of Object.entries(files)) write(wt, file, content);
  git(wt, "add", "-f", "--", ...Object.keys(files));
  git(wt, "commit", "-q", "-m", "work");
  const done = status(root, "done", "001-a.md");
  expect(done.code, done.out).toBe(0);
  return wt;
}

function hook(root: string, name: string, body: string) {
  const file = path.join(root, ".git", "hooks", name);
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`);
  fs.chmodSync(file, 0o755);
}

/** The first directory the output names as a saved-copy folder. */
function savedDirIn(out: string): string {
  const m = /saved in (\S+)/.exec(out);
  expect(m, out).not.toBeNull();
  return m![1]!.replace(/[,;.]$/, "");
}

describe("R5 (1): a stopped rebase keeps the never-commit copy through abort and worktree removal", () => {
  async function stopped(prepare: (wt: string) => void = (wt) => write(wt, HEADFILE, "local\n")) {
    const root = await installed();
    const wt = finished(root, { "app.txt": "branch\n" });
    write(root, "app.txt", "main\n");
    commitAll(root, "main work");
    prepare(wt);
    const r = status(root, "rebase", "001-a.md");
    expect(r.code, r.out).not.toBe(0);
    expect(r.out).toContain("rebase STOPPED");
    return { root, wt, r };
  }

  it("rebase --abort: the copy is kept under the common git dir, the checkout holds the branch's file, and nothing claims the copy is back", async () => {
    const { root, wt, r } = await stopped();
    const dir = savedDirIn(r.out);
    expect(dir.startsWith(path.join(root, ".git") + path.sep)).toBe(true);
    git(wt, "rebase", "--abort");
    expect(read(dir, HEADFILE)).toBe("local\n");
    expect(read(wt, HEADFILE)).toBe("committed\n");
    expect(r.out).not.toMatch(/back in the checkout|put back/i);
  });

  it("removing the worktree with --force after the stop leaves the copy intact", async () => {
    const { root, wt, r } = await stopped();
    const dir = savedDirIn(r.out);
    git(root, "worktree", "remove", "--force", wt);
    expect(fs.existsSync(wt)).toBe(false);
    expect(read(dir, HEADFILE)).toBe("local\n");
  });

  it("removing the worktree after rebase --abort leaves the copy intact", async () => {
    const { root, wt, r } = await stopped();
    const dir = savedDirIn(r.out);
    git(wt, "rebase", "--abort");
    git(root, "worktree", "remove", "--force", wt);
    expect(read(dir, HEADFILE)).toBe("local\n");
  });
});

describe("R5 (2): files git does not need moved are never rewritten", () => {
  it("a post-checkout hook write to a never-commit file the switch does not change survives switch-back", async () => {
    const root = await installed();
    git(root, "switch", "-q", "-c", "feature");
    write(root, HEADFILE, "local\n");
    hook(root, "post-checkout", `echo hook > ${HEADFILE}`);
    const r = status(root, "switch-back");
    expect(r.code, r.out).toBe(0);
    expect(git(root, "branch", "--show-current")).toBe("main");
    expect(read(root, HEADFILE)).toBe("hook\n");
    expect(fs.existsSync(path.join(root, ".git", "maestro-held"))).toBe(false);
  });

  it("a post-merge hook write to a never-commit file the branch does not change survives the merge", async () => {
    const root = await installed();
    finished(root, { "work.txt": "w\n" });
    write(root, HEADFILE, "local\n");
    hook(root, "post-merge", `echo hook > ${HEADFILE}`);
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(root, HEADFILE)).toBe("hook\n");
  });

  it("a file the branch changes is moved, and the user's copy goes back over a later hook write, with the output saying so", async () => {
    const root = await installed();
    finished(root, { [HEADFILE]: "branch\n" });
    write(root, HEADFILE, "local\n");
    hook(root, "post-merge", `echo hook > ${HEADFILE}`);
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(root, HEADFILE)).toBe("local\n");
    expect(r.out).toContain(`kept your local copy of ${HEADFILE}`);
  });
});

describe("R5 (4): an ignored directory git replaces with a branch file", () => {
  it("a merge saves the nested user files, names them, and leaves the branch's file in place", async () => {
    const root = await installed();
    finished(root, { data: "a file\n" });
    write(root, "data/deep/notes", "mine\n");
    write(root, "data/node_modules/pkg/i.js", "x\n");
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(root, "data")).toBe("a file\n");
    const dir = savedDirIn(r.out);
    expect(r.out).toContain("data/deep/notes");
    expect(read(dir, "data/deep/notes")).toBe("mine\n");
    expect(r.out).toContain("data/node_modules/");
    expect(r.out).toContain("were not copied");
    expect(r.out).not.toMatch(/unchanged/);
  });
});

describe("R5 (5): a dirty scribe-output/.update-skills.head does not block landing", () => {
  it("landing succeeds with the head file dirty, even when a post-commit hook rewrites it after every commit", async () => {
    const root = await installed();
    write(root, SCRIBE_HEAD, "old\n");
    write(root, "scribe-output/index.json", "{}\n");
    commitAll(root, "track scribe-output");
    finished(root, { "work.txt": "w\n" });
    hook(root, "post-commit", `git rev-parse HEAD > ${SCRIBE_HEAD}`);
    write(root, SCRIBE_HEAD, "dirty\n");
    write(root, "scribe-output/index.json", '{"changed":true}\n');
    const r = status(root, "merge", "001-a.md");
    expect(r.out).not.toMatch(/REFUSED/);
    expect(r.code, r.out).toBe(0);
    expect(git(root, "log", "-1", "--format=%s", "HEAD~1")).toMatch(/^Merge task-001/);
  });
});

describe("R5 (3): a stopped rebase names an ignored file git overwrote before it stopped", () => {
  it("the ignored file git wrote when the rebase started is saved and named in the STOPPED output", async () => {
    const root = await installed();
    const wt = finished(root, { "app.txt": "branch\n" });
    write(root, "data/shared.txt", "main\n");
    git(root, "add", "-f", "data/shared.txt");
    commitAll(root, "main adds data/shared.txt");
    write(root, "app.txt", "main\n");
    commitAll(root, "main work");
    write(wt, "data/shared.txt", "mine\n");
    const r = status(root, "rebase", "001-a.md");
    expect(r.code, r.out).not.toBe(0);
    expect(r.out).toContain("rebase STOPPED");
    expect(read(wt, "data/shared.txt")).toBe("main\n");
    const dir = savedDirIn(r.out);
    expect(read(dir, "data/shared.txt")).toBe("mine\n");
    git(wt, "rebase", "--abort");
  });
});

describe("R5 (3): switch-back never loses an ignored file git overwrites", () => {
  it("an ignored local file the switch back to main would overwrite stops it and is named", async () => {
    const root = await installed();
    git(root, "branch", "feature");
    write(root, "data/shared.txt", "main\n");
    git(root, "add", "-f", "data/shared.txt");
    git(root, "commit", "-q", "-m", "main adds data/shared.txt");
    git(root, "switch", "-q", "feature");
    write(root, "data/shared.txt", "mine\n");
    const r = status(root, "switch-back");
    expect(r.code, r.out).not.toBe(0);
    expect(git(root, "branch", "--show-current")).toBe("feature");
    expect(read(root, "data/shared.txt")).toBe("mine\n");
    expect(r.out).toContain("data/shared.txt");
    expect(r.out).toContain("switch --no-overwrite-ignore main");
  });
});
