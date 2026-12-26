// `189` fixture: an installed project whose task 189-x.md is linked to epic containerized-workers and has
// a real task worktree (sibling `<root>-task-189`, branch task-189) one commit ahead of main. Manager
// approval is on in maestro.json (committed, so the worktree has it too); approvals go to a temp
// directory via MAESTRO_APPROVALS_DIR. HOME is pinned to the temp dir. Nothing mocked.

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "../core/fixtures/configs.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { pinnedEnv } from "./env.js";
import { hookProofEnv } from "./hook-proof.js";
import { runScript, type RunResult } from "./run-script.js";

export const TASK = "189-x.md";
export const EPIC = "containerized-workers";
export const CONTAINER = { MAESTRO_WORKER_RUNTIME: "docker" };

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const IDENTITY = ["-c", "user.name=t", "-c", "user.email=t@t"];

export function git(home: string, cwd: string, ...args: string[]): string {
  return execFileSync("git", [...IDENTITY, ...args], {
    cwd,
    encoding: "utf8",
    env: pinnedEnv(home, {}),
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

export interface EpicRepo {
  home: string;
  root: string;
  wt: string;
  approvals: string;
  /** The main checkout's HEAD (the init commit). */
  mainHead: string;
  /** The task worktree's HEAD (the init commit plus one task commit). */
  taskHead: string;
  /** The installed epic CLI (.claude/scripts/maestro-epic.cjs) run from the main root. */
  cli: (args: string[], extra?: Record<string, string>) => RunResult;
}

export async function setupEpicRepo(tmp: string): Promise<EpicRepo> {
  const home = path.join(tmp, "home");
  const root = path.join(tmp, "p");
  const wt = path.join(tmp, "p-task-189");
  const approvals = path.join(tmp, "approvals");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(root, { recursive: true });
  git(home, root, "init", "-q", "-b", "main");

  writeConfig(root, defaultish);
  const cfgPath = path.join(root, ".claude", "maestro.json");
  const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  cfg.manager_approval = true;
  fs.writeFileSync(cfgPath, JSON.stringify(cfg));

  await installRuntime(
    root,
    PLUGIN_ROOT,
    path.join(tmp, "r.sqlite"),
    path.join(tmp, "p.sqlite"),
    path.join(tmp, "h.sqlite")
  );
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), "# 189 test task\n");
  setTaskEpic(root, [TASK], EPIC);

  const cli = (args: string[], extra: Record<string, string> = {}) => {
    const proof = extra.MAESTRO_WORKER_RUNTIME ? hookProofEnv(root) : {};
    const env = pinnedEnv(home, { CLAUDE_PROJECT_DIR: root, MAESTRO_APPROVALS_DIR: approvals, ...proof, ...extra });
    if (!("MAESTRO_WORKER_RUNTIME" in extra)) delete env.MAESTRO_WORKER_RUNTIME;
    // pinnedEnv does not clear MAESTRO_WORKER_BASE: a launch value must never leak into a host run.
    if (!("MAESTRO_WORKER_BASE" in extra)) delete env.MAESTRO_WORKER_BASE;
    return runScript([path.join(root, ".claude", "scripts", "maestro-epic.cjs"), ...args], {
      encoding: "utf8",
      env,
      cwd: root,
    });
  };
  const created = cli(["create", EPIC]);
  if (created.status !== 0) throw new Error(`epic create failed: ${created.stderr}`);

  git(home, root, "add", "-A");
  git(home, root, "commit", "-q", "-m", "init");
  const mainHead = git(home, root, "rev-parse", "HEAD");

  git(home, root, "worktree", "add", "-q", "--no-track", "-b", "task-189", wt);
  fs.writeFileSync(path.join(wt, "task.txt"), "task work\n");
  git(home, wt, "add", "-A");
  git(home, wt, "commit", "-q", "-m", "task work");
  const taskHead = git(home, wt, "rev-parse", "HEAD");

  return { home, root, wt, approvals, mainHead, taskHead, cli };
}
