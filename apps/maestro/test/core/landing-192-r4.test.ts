// Task 192, after the second review: a never-commit file is moved only when git needs it out of the
// way, a saved copy outlives every offered next step that could destroy the other one, and a file git
// removes because a parent directory became a file is saved. Real temp git repositories and the
// installed CLI run as child processes; nothing is mocked.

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
const BUILD = "cat src/*.txt > gen/out.txt";

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-192-r4-")));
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

const LANDING = { never_commit_paths: [HEADFILE], regenerate: [{ paths: ["gen/**"], command: BUILD }] };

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
    write(root, ".gitignore", `${read0(root, ".gitignore")}data/\n`);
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

function read0(root: string, rel: string): string {
  return fs.existsSync(path.join(root, rel)) ? read(root, rel) : "";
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

/** The directory the output names as holding the saved copy. */
function savedDir(out: string): string {
  const m = /saved in (\S*maestro-held\S*?)[,;.]?\s/.exec(out);
  expect(m, out).not.toBeNull();
  return m![1]!;
}

/** A rebase of task-001 in its worktree that stops on a real conflict, over a dirty never-commit file. */
async function stoppedRebase(prepare: (wt: string) => void = (wt) => write(wt, HEADFILE, "local\n")) {
  const root = await installed();
  const wt = finished(root, { "app.txt": "branch\n" });
  write(root, "app.txt", "main\n");
  commitAll(root, "main work");
  prepare(wt);
  const r = status(root, "rebase", "001-a.md");
  expect(r.code, r.out).not.toBe(0);
  return { root, wt, r };
}

describe("R4: a stopped rebase keeps the saved copy of a never-commit file", () => {
  it("rebase --abort after the stop loses nothing and the output said where the copy is", async () => {
    const { wt, r } = await stoppedRebase();
    const dir = savedDir(r.out);
    git(wt, "rebase", "--abort");
    expect(read(dir, HEADFILE)).toBe("local\n");
    expect(r.out).not.toContain("back in the checkout");
  });

  it("rebase --continue is not refused over the never-commit file, and the copy stays", async () => {
    const { wt, r } = await stoppedRebase();
    write(wt, "app.txt", "resolved\n");
    git(wt, "add", "app.txt");
    git(wt, "-c", "core.editor=true", "rebase", "--continue");
    expect(read(savedDir(r.out), HEADFILE)).toBe("local\n");
  });

  it("the saved copy survives removal of the worktree, and an earlier one does not block", async () => {
    const { root, wt, r } = await stoppedRebase();
    const dir = savedDir(r.out);
    git(wt, "rebase", "--abort");
    write(wt, HEADFILE, "second\n");
    const again = status(root, "rebase", "001-a.md");
    expect(again.out).toContain("rebase STOPPED");
    const second = savedDir(again.out);
    expect(second).not.toBe(dir);
    git(wt, "rebase", "--abort");
    git(root, "worktree", "remove", "--force", wt);
    expect(read(dir, HEADFILE)).toBe("local\n");
    expect(read(second, HEADFILE)).toBe("second\n");
  });

  it("a staged version that differs from the file is saved too", async () => {
    const { wt, r } = await stoppedRebase((checkout) => {
      write(checkout, HEADFILE, "staged\n");
      git(checkout, "add", HEADFILE);
      write(checkout, HEADFILE, "local\n");
    });
    const dir = savedDir(r.out);
    git(wt, "rebase", "--abort");
    expect(read(dir, HEADFILE)).toBe("local\n");
    expect(read(`${dir}.staged`, HEADFILE)).toBe("staged\n");
  });
});

describe("R4: a never-commit file git does not need moved is not rewritten", () => {
  function hook(root: string, body: string) {
    const file = path.join(root, ".git", "hooks", "post-merge");
    fs.writeFileSync(file, `#!/bin/sh\n${body}\n`);
    fs.chmodSync(file, 0o755);
  }

  it("what a post-merge hook writes stays, for a file the branch does not change", async () => {
    const root = await installed();
    finished(root, { "work.txt": "w\n" });
    write(root, HEADFILE, "local\n");
    hook(root, `echo hook > ${HEADFILE}`);
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(root, HEADFILE)).toBe("hook\n");
    expect(fs.existsSync(path.join(root, ".git", "maestro-held"))).toBe(false);
  });

  it.each([
    ["succeeds", BUILD, 0],
    ["fails", "exit 1", 1],
  ])("a regenerate command that %s and rewrites it leaves the user's copy", async (_, tail, code) => {
    const root = await installed({
      ...LANDING,
      regenerate: [{ paths: ["gen/**"], command: `echo cmd > ${HEADFILE}; ${tail}` }],
    });
    finished(root, { "src/b.txt": "b\n", "gen/out.txt": "a\nb\n" });
    write(root, "src/c.txt", "c\n");
    write(root, "gen/out.txt", "a\nc\n");
    git(root, "add", "src/c.txt", "gen/out.txt");
    git(root, "commit", "-q", "-m", "main work");
    write(root, HEADFILE, "local\n");
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(code);
    expect(read(root, HEADFILE)).toBe("local\n");
    expect(git(root, "show", `HEAD:${HEADFILE}`)).toBe("committed");
  });
});

describe("R4: files git removes because an ignored directory became a file", () => {
  it("a merge saves them and names them", async () => {
    const root = await installed();
    finished(root, { data: "a file\n" });
    write(root, "data/deep/notes", "mine\n");
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("data/deep/notes");
    const dir = /saved in (\S*maestro-overwritten\S*)/.exec(r.out)![1]!;
    expect(read(dir, "data/deep/notes")).toBe("mine\n");
  });

  it("a rebase saves them and names them", async () => {
    const root = await installed();
    const wt = finished(root, { "work.txt": "w\n" });
    write(root, "data", "a file\n");
    git(root, "add", "-f", "data");
    git(root, "commit", "-q", "-m", "main adds data");
    write(wt, "data/notes", "mine\n");
    const r = status(root, "rebase", "001-a.md");
    expect(r.code, r.out).toBe(0);
    const dir = /saved in (\S*maestro-overwritten\S*)/.exec(r.out)![1]!;
    expect(read(dir, "data/notes")).toBe("mine\n");
  });

  it("a directory that was not copied is named as gone", async () => {
    const root = await installed();
    finished(root, { data: "a file\n" });
    write(root, "data/node_modules/pkg/i.js", "x\n");
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("data/node_modules/");
    expect(r.out).toContain("were not copied");
  });
});
