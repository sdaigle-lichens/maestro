// `238`: the host merge of a finished worker's task. (1) A refusal whose cause is on the host or in the
// main checkout does not message the worker; a refusal the worker must fix does, with the exact paths; the
// manager's own output names the paths either way. (2) The merge keeps the task worktree and branch while the
// worker is still recorded in the epic, and `finish-worker` removes them. Real temp git repositories; the
// installed .claude/scripts/*.cjs run as child processes; `herdr` is a logging stub first on PATH.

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
import { recordTestRecord } from "../../src/core/epics.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const TASK = "001-a.md";
const PANE = "1-2";

let tmp: string;
let herdrLog: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-238-")));
  herdrLog = path.join(tmp, "herdr.log");
  const bin = path.join(tmp, "bin");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, "herdr"), `#!/bin/sh\necho "$@" >> '${herdrLog}'\n`);
  fs.chmodSync(path.join(bin, "herdr"), 0o755);
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function script(root: string, name: string, args: string[]) {
  const env: NodeJS.ProcessEnv = {
    ...pinnedEnv(tmp),
    CLAUDE_PROJECT_DIR: root,
    PATH: `${path.join(tmp, "bin")}${path.delimiter}${process.env.PATH}`,
  };
  delete env.MAESTRO_WORKER_RUNTIME;
  delete env.CLAUDE_CODE_SESSION_ID;
  const res = runScript([path.join(root, ".claude", "scripts", name), ...args], {
    cwd: root,
    encoding: "utf8",
    env,
  });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}
const status = (root: string, ...args: string[]) => script(root, "maestro-task-status.cjs", args);
const epic = (root: string, ...args: string[]) => script(root, "maestro-epic.cjs", args);

function write(root: string, rel: string, content: string) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
const heard = () => (fs.existsSync(herdrLog) ? fs.readFileSync(herdrLog, "utf8") : "");

/** An installed repo, a docker worker recorded in epic e1 for task 001 (pane 1-2), and its finished worktree. */
async function setup(opts: { recordWorker?: boolean; runtime?: "docker" | "host" } = {}) {
  const root = await fromTemplate(JSON.stringify(opts), path.join(tmp, "repo"), async (root) => {
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "reports.sqlite"),
      path.join(path.dirname(root), "tags.sqlite"),
      path.join(path.dirname(root), "handoffs.sqlite")
    );
    const cfg = JSON.parse(fs.readFileSync(path.join(root, ".claude/maestro.json"), "utf8"));
    write(root, ".claude/maestro.json", JSON.stringify({ ...cfg, worker_runtime: opts.runtime ?? "docker" }, null, 2));
    write(root, "app.txt", "app\n");
    write(root, ".claude/maestro-tasks/001-a.md", "# A\n\n## Blocked by\n\nNone\n");
    expect(status(root, "sync").code).toBe(0);
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    expect(epic(root, "create", "e1").code).toBe(0);
    expect(epic(root, "link", "e1", TASK).code).toBe(0);
    if (opts.recordWorker !== false)
      expect(epic(root, "add-worker", "e1", "w1", "--task", TASK, "--pane", PANE).code).toBe(0);
  });
  const wt = path.join(tmp, "wt-001");
  git(root, "worktree", "add", "-q", "-b", "task-001", wt, "main");
  write(wt, "feature.txt", "feature\n");
  git(wt, "add", "feature.txt");
  git(wt, "commit", "-q", "-m", "work");
  const done = status(root, "done", TASK);
  expect(done.code, done.out).toBe(0);
  return { root, wt };
}

describe("a refused merge messages the worker only for what it can fix (238)", () => {
  it("a main-checkout cause: no message to the worker, the manager's output names the path and says so", async () => {
    const { root } = await setup();
    write(root, "app.txt", "changed by the manager\n");

    const r = status(root, "merge", TASK);

    expect(r.code).toBe(1);
    expect(r.out).toContain("merge REFUSED");
    expect(r.out).toContain("app.txt");
    expect(r.out).toContain("the worker was NOT messaged");
    expect(heard()).toBe("");
  });

  it("an uncommitted path in the worktree: the worker is messaged with the exact path, and the manager's output names it", async () => {
    const { root, wt } = await setup();
    write(wt, "left-over.txt", "forgotten\n");

    const r = status(root, "merge", TASK);

    expect(r.code).toBe(1);
    expect(r.out).toContain("left-over.txt");
    expect(r.out).not.toContain("the worker was NOT messaged");
    const sent = heard();
    expect(sent).toContain(`pane run ${PANE}`);
    expect(sent).toContain("Merge outcome for 001-a.md: refused");
    expect(sent).toContain("left-over.txt");
  });
});

describe("the merge keeps the worktree for a recorded worker; finish-worker removes it (238)", () => {
  it("keeps the worktree and branch while the worker is recorded, then finish-worker removes both", async () => {
    // A host worker: these cases are about cleanup, and a Docker merge now needs a test record (288).
    const { root, wt } = await setup({ runtime: "host" });

    const merged = status(root, "merge", TASK);

    expect(merged.code, merged.out).toBe(0);
    expect(merged.out).toContain(`kept worktree ${wt} and branch task-001`);
    expect(fs.existsSync(wt)).toBe(true);
    expect(git(root, "branch", "--list", "task-001")).toContain("task-001");

    const finished = epic(root, "finish-worker", "e1", "w1");

    expect(finished.code, finished.out).toBe(0);
    expect(finished.out).toContain(`removed worktree ${wt}`);
    expect(fs.existsSync(wt)).toBe(false);
    expect(git(root, "branch", "--list", "task-001")).toBe("");
  });

  it("a task with no worker recorded is cleaned up by the merge as before", async () => {
    const { root, wt } = await setup({ recordWorker: false });

    const merged = status(root, "merge", TASK);

    expect(merged.code, merged.out).toBe(0);
    expect(merged.out).toContain(`removed worktree ${wt} and branch task-001`);
    expect(fs.existsSync(wt)).toBe(false);
  });

  it("finish-worker keeps a worktree with changes in it and names the command to remove it", async () => {
    const { root, wt } = await setup({ runtime: "host" });
    expect(status(root, "merge", TASK).code).toBe(0);
    write(wt, "scratch.txt", "unsaved\n");

    const finished = epic(root, "finish-worker", "e1", "w1");

    expect(finished.code).toBe(0);
    expect(finished.out).toContain("could not remove worktree");
    expect(fs.existsSync(wt)).toBe(true);
  });
});

describe("more refusal and cleanup cases (238)", () => {
  it("a staged file in the main checkout is a host cause: no message to the worker, and the output names the file", async () => {
    const { root } = await setup();
    write(root, "staged.txt", "staged\n");
    git(root, "add", "staged.txt");

    const r = status(root, "merge", TASK);

    expect(r.code).toBe(1);
    expect(r.out).toContain("staged.txt");
    expect(r.out).toContain("the worker was NOT messaged");
    expect(heard()).toBe("");
  });

  it("a merge conflict is the worker's to fix: the worker is messaged with the conflicting path", async () => {
    const { root, wt } = await setup();
    write(wt, "app.txt", "branch version\n");
    git(wt, "add", "app.txt");
    git(wt, "commit", "-q", "-m", "branch edit");
    write(root, "app.txt", "main version\n");
    git(root, "add", "app.txt");
    git(root, "commit", "-q", "-m", "main edit");
    // A Docker worker's merge needs a green record for this branch tip on the default branch as it is now (288),
    // so the merge reaches the conflict instead of refusing for a missing record.
    recordTestRecord(root, "e1", TASK, {
      commit: git(root, "rev-parse", "task-001"),
      base: git(root, "rev-parse", "main"),
      result: "green",
      at: new Date().toISOString(),
    });

    const r = status(root, "merge", TASK);

    expect(r.code).toBe(1);
    expect(r.out).toContain("app.txt");
    expect(r.out).not.toContain("the worker was NOT messaged");
    const sent = heard();
    expect(sent).toContain("Merge outcome for 001-a.md: refused");
    expect(sent).toContain("app.txt");
  });

  it("mark-merged keeps the worktree while the worker is recorded, and finish-worker removes it", async () => {
    const { root, wt } = await setup({ runtime: "host" });
    git(root, "merge", "-q", "--no-edit", "task-001"); // a hand merge: the branch is in main's history

    const marked = status(root, "mark-merged", TASK);

    expect(marked.code, marked.out).toBe(0);
    expect(marked.out).toContain(`kept worktree ${wt}`);
    expect(fs.existsSync(wt)).toBe(true);

    const finished = epic(root, "finish-worker", "e1", "w1");

    expect(finished.code, finished.out).toBe(0);
    expect(fs.existsSync(wt)).toBe(false);
  });
});
