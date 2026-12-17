// `329` through the REAL installed maestro-task-status.cjs: a fresh task worktree's prepare writes its plain files
// and reports ready (no false "is a symlink"), while a real symlink or a hard link at the grant is still refused
// and reported NOT ready. Real git repos under os.tmpdir(); nothing is mocked. The stdout of each run is fed
// through prepareNotReadyReason, so the grammar the launcher reads is the one the script prints.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { prepareNotReadyReason } from "../../src/core/worker-runtime.js";
import { defaultish } from "./fixtures/configs.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";
import { pinnedEnv } from "../helpers/env.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESSION = "sess-worker-329";
const TASK = "001-a.md";

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-329w-")));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function cli(root: string, args: string[], sessionId = SESSION) {
  const script = args[0] === "create" || args[0] === "link" ? "maestro-epic.cjs" : "maestro-task-status.cjs";
  const res = runScript([path.join(root, ".claude", "scripts", script), ...args], {
    cwd: root,
    encoding: "utf8",
    env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: sessionId }),
  });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

const prepare = (root: string) => cli(root, ["worker-worktree", TASK]);

async function repo(): Promise<string> {
  const root = path.join(tmp, "repo");
  await fromTemplate("repo-329", root, async (r) => {
    fs.mkdirSync(path.join(r, ".claude", "maestro-tasks"), { recursive: true });
    git(r, "init", "-q", "-b", "main");
    writeConfig(r, defaultish);
    await installRuntime(
      r,
      PLUGIN_ROOT,
      path.join(path.dirname(r), "r.sqlite"),
      path.join(path.dirname(r), "p.sqlite"),
      path.join(path.dirname(r), "h.sqlite")
    );
    fs.writeFileSync(path.join(r, "app.txt"), "main\n");
    fs.writeFileSync(path.join(r, ".claude", "maestro-tasks", TASK), "# a\n\n## Blocked by\n\nNone\n");
    git(r, "add", "-A");
    git(r, "commit", "-q", "-m", "init");
    git(r, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    cli(r, ["create", "e1"], "sess-mgr");
    cli(r, ["link", "e1", TASK], "sess-mgr");
  });
  return root;
}

const wtOf = (root: string) => path.join(path.dirname(root), `${path.basename(root)}-task-001`);
const grantFile = (root: string) => path.join(wtOf(root), ".claude", "settings.local.json");

function walkLinks(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) out.push(p);
    else if (e.isDirectory()) out.push(...walkLinks(p));
  }
  return out;
}

describe("prepare on a fresh task worktree writes plain files and reports ready (329)", () => {
  it("is ready, writes the commit grant as one regular file, and no link appears under the worktree's .claude", async () => {
    const root = await repo();
    const res = prepare(root);
    expect(res.out).toContain("is ready");
    expect(res.out).not.toContain("is NOT ready");
    expect(res.out).not.toContain("is a symlink");
    const st = fs.lstatSync(grantFile(root));
    expect(st.isFile()).toBe(true);
    expect(st.isSymbolicLink()).toBe(false);
    expect(st.nlink).toBe(1);
    expect(fs.readFileSync(grantFile(root), "utf8").length).toBeGreaterThan(0);
    expect(walkLinks(path.join(wtOf(root), ".claude"))).toEqual([]);
  });

  it("a re-run on the same worktree is still ready and keeps the grant a regular file", async () => {
    const root = await repo();
    expect(prepare(root).out).toContain("is ready");
    const again = prepare(root);
    expect(again.out).toContain("is ready");
    expect(again.out).not.toContain("is NOT ready");
    expect(fs.lstatSync(grantFile(root)).isFile()).toBe(true);
  });
});

describe("prepare still refuses a real link or a hard link at the grant (329)", () => {
  it("a symlink at the grant: NOT ready, the reason is the launcher's grammar, the target is unchanged", async () => {
    const root = await repo();
    expect(prepare(root).out).toContain("is ready");
    fs.rmSync(grantFile(root), { force: true });
    const outside = path.join(tmp, "outside.json");
    fs.writeFileSync(outside, "untouched\n");
    fs.symlinkSync(outside, grantFile(root));

    const res = prepare(root);
    expect(res.out).toContain("is NOT ready");
    expect(res.out).toContain(grantFile(root));
    expect(prepareNotReadyReason(res.out)).not.toBeNull();
    expect(fs.readFileSync(outside, "utf8")).toBe("untouched\n");
    expect(fs.lstatSync(grantFile(root)).isSymbolicLink()).toBe(true);
  });

  it("a hard link at the grant: NOT ready, the reason is the launcher's grammar, the other link's bytes unchanged", async () => {
    const root = await repo();
    expect(prepare(root).out).toContain("is ready");
    fs.rmSync(grantFile(root), { force: true });
    const outside = path.join(tmp, "outside.json");
    fs.writeFileSync(outside, "untouched\n");
    fs.linkSync(outside, grantFile(root));

    const res = prepare(root);
    expect(res.out).toContain("is NOT ready");
    expect(prepareNotReadyReason(res.out)).not.toBeNull();
    expect(fs.readFileSync(outside, "utf8")).toBe("untouched\n");
  });
});
