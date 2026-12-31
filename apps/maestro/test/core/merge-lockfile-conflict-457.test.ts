// `457` (test agent, independent): the merge turn's lockfile check after a CONFLICTED merge, on real git repositories.
// The worker resolves the conflict and runs `git commit`, which records the merge commit; its first parent (HEAD~1)
// is the branch tip from before the merge, so the printed check (`git -C <wt> diff --name-only HEAD~1 HEAD -- <lockfile>`)
// names the lockfile when the resolution differs from the branch's own one, and prints nothing when it kept it.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { EPIC, TASK, git, setupEpicRepo, type EpicRepo } from "../helpers/worker-epic-189.js";
import { pinnedEnv } from "../helpers/env.js";

let tmp: string;
let repo: EpicRepo;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "merge-lockfile-conflict-457-")));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

/**
 * Both sides add pnpm-lock.yaml from the same base, with different content: the merge conflicts (add/add). The
 * turn is read before the merge, as a worker reads it. Then the merge is resolved with `resolved` and committed.
 */
async function conflictedMergeResolvedWith(resolved: string): Promise<string> {
  repo = await setupEpicRepo(tmp);
  const LOCK = path.join("pnpm-lock.yaml");
  // The task branch's own lockfile.
  fs.writeFileSync(path.join(repo.wt, LOCK), "lockfileVersion: 'branch'\n");
  git(repo.home, repo.wt, "add", LOCK);
  git(repo.home, repo.wt, "commit", "-q", "-m", "branch lockfile");
  // The handed side: main's lockfile, a different one.
  fs.writeFileSync(path.join(repo.root, LOCK), "lockfileVersion: 'main'\n");
  git(repo.home, repo.root, "add", LOCK);
  git(repo.home, repo.root, "commit", "-q", "-m", "main lockfile");
  const base = git(repo.home, repo.root, "rev-parse", "HEAD");
  const state = path.join(repo.root, ".claude", "epics", EPIC, "state.json");
  const st = JSON.parse(fs.readFileSync(state, "utf8"));
  st.workers = [{ name: "w-457", task: TASK, added_at: "2026-01-01T00:00:00.000Z", runtime: "docker" }];
  fs.writeFileSync(state, JSON.stringify(st));

  const r = repo.cli(["merge-turn", TASK, "--base", "main"]);
  expect(r.status, r.stderr).toBe(0);
  const turn = r.stdout;

  expect(() => git(repo.home, repo.wt, "merge", "--no-edit", base)).toThrow();
  expect(git(repo.home, repo.wt, "diff", "--name-only", "--diff-filter=U")).toBe(LOCK);
  fs.writeFileSync(path.join(repo.wt, LOCK), resolved);
  git(repo.home, repo.wt, "add", LOCK);
  git(repo.home, repo.wt, "commit", "-q", "--no-edit");
  expect(git(repo.home, repo.wt, "rev-parse", "HEAD^2")).toBe(base);

  const command = /\((git -C \S+ diff --name-only HEAD~1 HEAD -- \S+) prints its name\)/.exec(turn)?.[1];
  expect(command).toBeTruthy();
  return execFileSync("sh", ["-c", command!], { encoding: "utf8", env: pinnedEnv(repo.home, {}) }).trim();
}

describe("457: the lockfile check after a conflicted merge, on real git", () => {
  it("the handed side's lockfile is taken: the check names it", async () => {
    expect(await conflictedMergeResolvedWith("lockfileVersion: 'main'\n")).toBe("pnpm-lock.yaml");
  }, 90_000);

  it("the branch's own lockfile is kept: the check prints nothing", async () => {
    expect(await conflictedMergeResolvedWith("lockfileVersion: 'branch'\n")).toBe("");
  }, 90_000);

  it("a regenerated lockfile: the check names it", async () => {
    expect(await conflictedMergeResolvedWith("lockfileVersion: 'regenerated'\n")).toBe("pnpm-lock.yaml");
  }, 90_000);
});
