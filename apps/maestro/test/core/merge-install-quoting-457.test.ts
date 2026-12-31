// `457` (test agent, independent): the merge turn's install command must stay one valid shell command when the
// worktree folder has a space or a quote, as the git command of the same turn already does (handedMergeFolder).
// The printed command is run through a shell's own word splitting, and the folder must come back as one word.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { mergeTurnInstall } from "../../src/core/worker-runtime.js";
import { EPIC, TASK, git, setupEpicRepo } from "../helpers/worker-epic-189.js";

let tmp: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "merge-install-quoting-457-")));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** The words a shell makes of the command's arguments after its program name. */
function shellWords(command: string): string[] {
  const args = command.replace(/^\S+ /, "");
  return execFileSync("sh", ["-c", `set -- ${args}; printf '%s\\n' "$@"`], { encoding: "utf8" })
    .split("\n")
    .slice(0, -1);
}

describe("457: the merge turn's install command with an unusual worktree folder", () => {
  it.each([
    ["pnpm", "pnpm-lock.yaml", "--dir"],
    ["yarn", "yarn.lock", "--cwd"],
    ["npm", "package-lock.json", "--prefix"],
  ])("%s: the folder with a space is one shell word after its folder flag", (_pm, lockfile, flag) => {
    fs.writeFileSync(path.join(tmp, lockfile), "");
    const folder = "/abs/my wt/p-task-457";
    const install = mergeTurnInstall(tmp, folder);
    expect(install).not.toBeNull();
    expect(shellWords(install!.command).slice(0, 2)).toEqual([flag, folder]);
  });

  it.each([
    ["pnpm", "pnpm-lock.yaml", "--dir"],
    ["yarn", "yarn.lock", "--cwd"],
    ["npm", "package-lock.json", "--prefix"],
  ])("%s: the folder with a single quote is one shell word after its folder flag", (_pm, lockfile, flag) => {
    fs.writeFileSync(path.join(tmp, lockfile), "");
    const folder = "/abs/it's/p-task-457";
    const install = mergeTurnInstall(tmp, folder);
    expect(install).not.toBeNull();
    expect(shellWords(install!.command).slice(0, 2)).toEqual([flag, folder]);
  });
});

describe("457: the printed install step of the real merge-turn command, in a folder with a space", () => {
  it("the step's own command is one shell word after --dir, in the folder the turn was given", async () => {
    const repo = await setupEpicRepo(path.join(tmp, "my wt"));
    fs.writeFileSync(path.join(repo.root, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
    git(repo.home, repo.root, "add", "pnpm-lock.yaml");
    git(repo.home, repo.root, "commit", "-q", "-m", "lockfile");
    const state = path.join(repo.root, ".claude", "epics", EPIC, "state.json");
    const st = JSON.parse(fs.readFileSync(state, "utf8"));
    st.workers = [{ name: "w-457", task: TASK, added_at: "2026-01-01T00:00:00.000Z", runtime: "docker" }];
    fs.writeFileSync(state, JSON.stringify(st));
    const r = repo.cli(["merge-turn", TASK, "--base", "main"]);
    expect(r.status, r.stderr).toBe(0);
    const command = /: (pnpm --dir .+? install [^;]+);/.exec(r.stdout)?.[1];
    expect(command).toBeTruthy();
    expect(shellWords(command!).slice(0, 2)).toEqual(["--dir", repo.wt]);
  }, 90_000);
});
