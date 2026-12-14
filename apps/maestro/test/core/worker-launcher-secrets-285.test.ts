// `285`: the launcher runs the secrets reader before docker is touched, at every launch and every resume.
// A refusal names the setting, stops the launch and never prints a value. A real git repo, a real token
// file and the real launcher script; no Docker is needed because the refusal happens before it.

import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { runScript } from "../helpers/run-script.js";
import { pinnedEnv } from "../helpers/env.js";

const LAUNCHER = fileURLToPath(
  new URL("../../../../plugins/maestro/scripts/maestro-worker-runtime.cjs", import.meta.url)
);
const SENTINEL = "SENTINEL-285-LAUNCH-9d41";
const TASK = ".claude/maestro-tasks/285-x.md";
const tmps: string[] = [];

afterEach(() => {
  for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** A real git repo with a task file, a maestro.json and a worker token under a pinned home. */
function project(settings: (base: string) => Record<string, unknown>) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-285-launch-")));
  tmps.push(base);
  const repo = path.join(base, "repo");
  const home = path.join(base, "home");
  fs.mkdirSync(path.join(repo, ".claude", "maestro-tasks"), { recursive: true });
  fs.mkdirSync(path.join(home, ".config", "maestro"), { recursive: true });
  fs.writeFileSync(path.join(home, ".config", "maestro", "worker-token"), "not-a-real-token-285\n", { mode: 0o600 });
  fs.writeFileSync(path.join(repo, TASK), "# task 285\n");
  fs.writeFileSync(
    path.join(repo, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, ...settings(base) }, null, 2)
  );
  for (const args of [
    ["init", "-q"],
    ["add", "-A"],
    ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"],
  ]) {
    const r = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
    if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${r.stderr}`);
  }
  return { base, repo, home };
}

function launch(repo: string, home: string) {
  return runScript([LAUNCHER, "run", "--name", "task-285", TASK], {
    cwd: repo,
    env: pinnedEnv(home, { MAESTRO_WORKER_RUNTIME: "docker", CLAUDE_PROJECT_DIR: repo }),
    encoding: "utf8",
  });
}

describe("launcher refusals before docker (285)", () => {
  it("a missing env file stops the launch and names the setting", () => {
    const { repo, home } = project((b) => ({ worker_env_file: path.join(b, "gone.env") }));
    const r = launch(repo, home);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("worker_env_file");
    expect(r.stderr).toContain("the worker was not started");
  });

  it("an export line stops the launch, names line 2, and the sentinel is absent from all output", () => {
    const { repo, home, base } = project(() => ({}));
    const envFile = path.join(base, "bad.env");
    fs.writeFileSync(envFile, `GOOD_285=1\nexport SECRET_285=${SENTINEL}\n`);
    fs.writeFileSync(
      path.join(repo, ".claude", "maestro.json"),
      JSON.stringify({ version: 3, worker_env_file: envFile })
    );
    const r = launch(repo, home);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("line 2");
    expect(`${r.stdout}\n${r.stderr}`).not.toContain(SENTINEL);
  });

  it("a quoted value is refused with its line number and the sentinel is absent from the output", () => {
    const { repo, home, base } = project(() => ({}));
    const envFile = path.join(base, "quoted.env");
    fs.writeFileSync(envFile, `TOKEN_285="${SENTINEL}"\n`);
    fs.writeFileSync(
      path.join(repo, ".claude", "maestro.json"),
      JSON.stringify({ version: 3, worker_env_file: envFile })
    );
    const r = launch(repo, home);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("line 1");
    expect(`${r.stdout}\n${r.stderr}`).not.toContain(SENTINEL);
  });

  it("a folder inside the repository is refused naming the setting", () => {
    const { repo, home } = project(() => ({}));
    const inRepo = path.join(repo, "creds");
    fs.mkdirSync(inRepo);
    fs.writeFileSync(
      path.join(repo, ".claude", "maestro.json"),
      JSON.stringify({ version: 3, worker_credentials: { dir: inRepo } })
    );
    const r = launch(repo, home);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("worker_credentials.dir");
  });

  it("a setting fixed after a refusal takes effect at the next launch, with no restart or rebuild", () => {
    const { repo, home, base } = project((b) => ({ worker_env_file: path.join(b, "later.env") }));
    const first = launch(repo, home);
    expect(first.stderr).toContain("worker_env_file");
    // The host now provides the file. The next launch re-reads maestro.json and the file.
    fs.writeFileSync(path.join(base, "later.env"), "AWS_REGION_285=eu-west-1\n");
    const second = launch(repo, home);
    expect(second.stderr).not.toContain("worker_env_file");
  });
});
