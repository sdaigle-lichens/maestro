// `311`: the `worker-worktree` notice under the GUARDRAILS_PNPM_STORE opt-in. The epic manager reads this
// output and decides whether to run the sandboxed install itself, so the precondition text must be
// there, and the launcher, Docker and no-opt-in cases must keep their own text. Real git repo, real
// installed script; nothing here mocks the CLI.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { resolve as at, dirname, basename } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { pinnedEnv } from "../helpers/env.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";

const PLUGIN_ROOT = findUpPluginRoot(dirname(fileURLToPath(import.meta.url)))!;
const OPT_IN = { GUARDRAILS_PNPM_STORE: "/home/u/.local/share/pnpm/store" };
const SANDBOXED = "XDG_RUNTIME_DIR=$TMPDIR ELECTRON_SKIP_BINARY_DOWNLOAD=1 pnpm --dir";
const PRECONDITION = "run it yourself only if your own sandbox can write";

let tmp: string;
let saved: string | undefined;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(at(tmpdir(), "maestro-311-wt-")));
  // The session that runs these tests may export the opt-in itself; each test sets what it means.
  saved = process.env.GUARDRAILS_PNPM_STORE;
  delete process.env.GUARDRAILS_PNPM_STORE;
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  if (saved === undefined) delete process.env.GUARDRAILS_PNPM_STORE;
  else process.env.GUARDRAILS_PNPM_STORE = saved;
});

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

/** Runs the real `worker-worktree` command; `extra` is what the test sets, everything else is pinned. */
function prepare(root: string, extra: NodeJS.ProcessEnv): string {
  const script = at(root, ".claude", "scripts", "maestro-task-status.cjs");
  const res = runScript([script, "worker-worktree", "001-a.md"], {
    cwd: root,
    encoding: "utf8",
    env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: "sess-w", ...extra }),
  });
  return res.stdout;
}

function wtOf(root: string): string {
  return at(dirname(root), `${basename(root)}-task-001`);
}

describe("worker-worktree notice under GUARDRAILS_PNPM_STORE (311)", () => {
  it("host launch with the opt-in: the sandboxed command, the write-scope precondition and the ! fallback", async () => {
    const root = await repo();
    const wt = wtOf(root);
    const out = prepare(root, OPT_IN);
    expect(out).toContain(`worktree: ${wt}`);
    expect(out).toContain("STOP: the worktree");
    expect(out).toContain(`${PRECONDITION} ${wt}`);
    expect(out).toContain("<repo>-task-NNN");
    expect(out).toContain("ask the user to run the `!` command below instead");
    expect(out).toContain(`${SANDBOXED} "${wt}" install --frozen-lockfile`);
    expect(out).toContain('--store-dir "$GUARDRAILS_PNPM_STORE" --config.side-effects-cache-readonly=true');
    expect(out).not.toContain(OPT_IN.GUARDRAILS_PNPM_STORE); // the store path is never printed
    expect(out).toContain(`\n  ! pnpm --dir "${wt}" install\n`);
    expect(out).not.toContain("Installing is the user's step");
    // `323`: the macOS cause sentence follows the `!` fallback, and the printed command is still one copy.
    expect(out).toContain("Known cause on macOS: ERR_PNPM_INVALID_NODE_VERSION");
    expect(out.endsWith("remove that folder from the PATH Claude Code starts with.\n")).toBe(true);
    expect(out.indexOf(`\n  ! pnpm --dir "${wt}" install\n`)).toBeLessThan(out.indexOf("Known cause on macOS"));
    expect(out.split(`${SANDBOXED} "${wt}" install --frozen-lockfile`)).toHaveLength(2);
    // The script installs nothing, and neither does the worktree or main gain a node_modules.
    expect(fs.existsSync(at(wt, "node_modules"))).toBe(false);
    expect(fs.existsSync(at(root, "node_modules"))).toBe(false);
  });

  it("launcher install follows (INSTALL_FOLLOWS=1) with the opt-in: only the launcher line, no notice", async () => {
    const root = await repo();
    const out = prepare(root, { ...OPT_IN, MAESTRO_WORKER_INSTALL_FOLLOWS: "1" });
    expect(out).toContain("dependencies: the launcher installs them in the worker container next");
    expect(out).not.toContain("STOP");
    expect(out).not.toContain("XDG_RUNTIME_DIR");
    expect(out).not.toContain("GUARDRAILS_PNPM_STORE");
    expect(out).not.toContain(PRECONDITION);
    expect(out).not.toContain("! pnpm");
    expect(fs.existsSync(at(wtOf(root), "node_modules"))).toBe(false);
  });

  it("Docker runtime with the opt-in and no launcher line: today's host text, never the sandboxed command", async () => {
    const root = await repo();
    const wt = wtOf(root);
    const out = prepare(root, { ...OPT_IN, MAESTRO_WORKER_RUNTIME: "docker" });
    expect(out).toContain("STOP: the worktree");
    expect(out).toContain(`Ask the user to run this (pnpm, from pnpm-lock.yaml):\n  ! pnpm --dir "${wt}" install`);
    expect(out).not.toContain("XDG_RUNTIME_DIR");
    expect(out).not.toContain(PRECONDITION);
    expect(out).not.toContain("GUARDRAILS_PNPM_STORE");
    expect(out).not.toContain("Known cause on macOS"); // `323`: the cause is for the opt-in notice only
    expect(fs.existsSync(at(wt, "node_modules"))).toBe(false);
  });

  it("no opt-in: today's host text, with no sandboxed command and no precondition", async () => {
    const root = await repo();
    const wt = wtOf(root);
    const out = prepare(root, {});
    expect(out).toContain(`Ask the user to run this (pnpm, from pnpm-lock.yaml):\n  ! pnpm --dir "${wt}" install`);
    expect(out).toContain("Installing is the user's step");
    expect(out).not.toContain("XDG_RUNTIME_DIR");
    expect(out).not.toContain(PRECONDITION);
    expect(fs.existsSync(at(wt, "node_modules"))).toBe(false);
  });

  it("an ambient GUARDRAILS_PNPM_STORE in the caller's env does not leak into a spawned CLI that does not ask for it", async () => {
    const root = await repo();
    process.env.GUARDRAILS_PNPM_STORE = OPT_IN.GUARDRAILS_PNPM_STORE; // as the session's own env would set it
    const out = prepare(root, {});
    expect(out).not.toContain("XDG_RUNTIME_DIR");
    expect(out).not.toContain(PRECONDITION);
    expect(out).not.toContain("Known cause on macOS"); // `323`
    expect(out).toContain("Installing is the user's step");
  });
});
