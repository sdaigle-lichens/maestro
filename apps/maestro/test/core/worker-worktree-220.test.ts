// 220: the Docker launcher's prepare step runs the real worker-worktree command and installs the
// dependencies right after, so the command must not tell the user to install them by hand. A host
// launch (nothing installs after it) keeps that notice. Real git repo, real installed script.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { resolve as at, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { pinnedEnv } from "../helpers/env.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";

const PLUGIN_ROOT = findUpPluginRoot(dirname(fileURLToPath(import.meta.url)))!;

let tmp: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(at(tmpdir(), "maestro-220-")));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

async function repo(): Promise<string> {
  const root = at(tmp, "repo");
  fs.mkdirSync(at(root, ".claude", "maestro-tasks"), { recursive: true });
  git(root, "init", "-q", "-b", "main");
  writeConfig(root, defaultish);
  await installRuntime(root, PLUGIN_ROOT, at(tmp, "r.sqlite"), at(tmp, "p.sqlite"), at(tmp, "h.sqlite"));
  fs.writeFileSync(at(root, "app.txt"), "main\n");
  fs.writeFileSync(at(root, "package.json"), "{}\n");
  fs.writeFileSync(at(root, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
  fs.writeFileSync(at(root, ".claude", "maestro-tasks", "001-a.md"), "# a\n\n## Blocked by\n\nNone\n");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "init");
  git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  const epic = (...a: string[]) =>
    runScript([at(root, ".claude", "scripts", "maestro-epic.cjs"), ...a], {
      cwd: root,
      env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: "sess-mgr" }),
    });
  epic("create", "e1");
  epic("link", "e1", "001-a.md");
  return root;
}

function prepare(root: string, extra: NodeJS.ProcessEnv): string {
  const script = at(root, ".claude", "scripts", "maestro-task-status.cjs");
  const res = runScript([script, "worker-worktree", "001-a.md"], {
    cwd: root,
    encoding: "utf8",
    env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: "sess-w", ...extra }),
  });
  return res.stdout;
}

describe("worker-worktree install notice (220)", () => {
  it("prints no install STOP when the launcher's own install follows", async () => {
    const root = await repo();
    const out = prepare(root, { MAESTRO_WORKER_INSTALL_FOLLOWS: "1" });
    expect(out).toContain("is ready");
    expect(out).not.toContain("STOP:");
    expect(out).not.toContain("Ask the user to run");
  });

  it("keeps the install STOP for a host launch", async () => {
    const root = await repo();
    const out = prepare(root, {});
    expect(out).toContain("STOP:");
    expect(out).toContain("! pnpm");
  });
});
