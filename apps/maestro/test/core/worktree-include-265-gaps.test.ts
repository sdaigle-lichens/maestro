// `265` gaps: the real installed maestro-task-status.cjs against real git repos, for the .worktreeinclude
// cases the first 265 file does not reach: directory entries, globs, negation, a tracked path matched by a
// glob, unparseable settings.local.json (main and worktree), node_modules, and the worktree / freeform-check
// paths. HOME is pinned for every spawn; nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const INSTALLER = path.join(findUpPluginRoot(here)!, "scripts", "maestro-install.js");
const WORKER = "sess-worker-265g";
const MGR = "sess-mgr-265g";
const A = "sess-a-265g";
const B = "sess-b-265g";
const TASK = "001-a.md";
const TASK_BODY = "# a\n\n## Acceptance criteria\n\n- it works\n\n## Blocked by\n\nNone\n";
const SETTINGS = ".claude/settings.local.json";

let tmp: string;
let home: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-265g-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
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

function cli(root: string, args: string[], sessionId: string, script = "maestro-task-status.cjs") {
  const r = runScript([path.join(root, ".claude", "scripts", script), ...args], {
    cwd: root,
    encoding: "utf8",
    env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: sessionId }),
  });
  return { code: r.status ?? -1, out: (r.stdout ?? "") + (r.stderr ?? "") };
}

const put = (root: string, rel: string, body: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), body);
};

/**
 * A committed repo. `ignored` paths are git-excluded (info/exclude), `tracked` ones are committed.
 * The Maestro install is committed; the task is queued but not epic-linked (so `worktree` works).
 */
function repo(opts: { include: string; ignored?: Record<string, string>; tracked?: Record<string, string> }): string {
  const root = path.join(tmp, "repo");
  fs.mkdirSync(root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  const inst = runScript([INSTALLER, root], { encoding: "utf8", env: pinnedEnv(home) });
  if (inst.status !== 0) throw new Error(`install failed: ${inst.stdout}\n${inst.stderr}`);
  put(root, "app.txt", "main\n");
  put(root, ".claude/maestro-tasks/" + TASK, TASK_BODY);
  put(root, ".claude/maestro-tasks/002-b.md", TASK_BODY);
  const ign = Object.keys(opts.ignored ?? {});
  if (ign.length) fs.appendFileSync(path.join(root, ".git", "info", "exclude"), ign.join("\n") + "\n");
  for (const [rel, body] of Object.entries(opts.ignored ?? {})) put(root, rel, body);
  for (const [rel, body] of Object.entries(opts.tracked ?? {})) put(root, rel, body);
  put(root, ".worktreeinclude", opts.include);
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "init");
  git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  return root;
}

function liveSession(root: string, id: string) {
  const dir = path.join(root, ".claude", "maestro_sessions", id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "log.jsonl"), '{"kind":"tool_call"}\n');
}

/** A worker-worktree fixture: the task is linked to epic e1 (as the manager does), then prepared. */
function prepareWorker(root: string) {
  cli(root, ["create", "e1"], MGR, "maestro-epic.cjs");
  cli(root, ["link", "e1", TASK], MGR, "maestro-epic.cjs");
  return cli(root, ["worker-worktree", TASK], WORKER);
}

const wtOf = (root: string, n = "001") => path.join(path.dirname(root), `${path.basename(root)}-task-${n}`);

describe(".worktreeinclude gaps (265)", () => {
  it("a directory entry copies every ignored file under it, and names each", () => {
    const root = repo({
      include: ".claude/rules/\n",
      ignored: { ".claude/rules/a.md": "a\n", ".claude/rules/sub/b.md": "b\n" },
    });
    const res = prepareWorker(root);
    expect(res.code, res.out).toBe(0);
    expect(fs.readFileSync(path.join(wtOf(root), ".claude/rules/a.md"), "utf8")).toBe("a\n");
    expect(fs.readFileSync(path.join(wtOf(root), ".claude/rules/sub/b.md"), "utf8")).toBe("b\n");
    expect(res.out).toContain(".claude/rules/a.md");
    expect(res.out).toContain(".claude/rules/sub/b.md");
  });

  it("a literal entry without a trailing slash names a directory and copies its contents", () => {
    const root = repo({ include: ".claude/rules\n", ignored: { ".claude/rules/a.md": "a\n" } });
    const res = prepareWorker(root);
    expect(res.code, res.out).toBe(0);
    expect(fs.readFileSync(path.join(wtOf(root), ".claude/rules/a.md"), "utf8")).toBe("a\n");
  });

  it("a glob copies only the matching ignored files", () => {
    const root = repo({
      include: ".claude/hooks/*.mjs\n",
      ignored: { ".claude/hooks/guardrails.mjs": "g\n", ".claude/hooks/notes.txt": "n\n" },
    });
    const res = prepareWorker(root);
    expect(res.code, res.out).toBe(0);
    expect(fs.existsSync(path.join(wtOf(root), ".claude/hooks/guardrails.mjs"))).toBe(true);
    expect(fs.existsSync(path.join(wtOf(root), ".claude/hooks/notes.txt"))).toBe(false);
  });

  it("negation: a `!` line keeps the excluded file out of the copy", () => {
    const root = repo({
      include: ".claude/rules/*\n!.claude/rules/private.md\n",
      ignored: { ".claude/rules/public.md": "p\n", ".claude/rules/private.md": "secret\n" },
    });
    const res = prepareWorker(root);
    expect(res.code, res.out).toBe(0);
    expect(fs.existsSync(path.join(wtOf(root), ".claude/rules/public.md"))).toBe(true);
    expect(fs.existsSync(path.join(wtOf(root), ".claude/rules/private.md"))).toBe(false);
  });

  it("gitignore rule: a `!` line cannot re-include a file under a listed folder (git decides, copy matches)", () => {
    const root = repo({
      include: ".claude/rules/\n!.claude/rules/private.md\n",
      ignored: { ".claude/rules/public.md": "p\n", ".claude/rules/private.md": "secret\n" },
    });
    const res = prepareWorker(root);
    expect(res.code, res.out).toBe(0);
    expect(fs.existsSync(path.join(wtOf(root), ".claude/rules/private.md"))).toBe(true);
  });

  it("a folder entry that holds a TRACKED file never copies it and the output says so", () => {
    const root = repo({
      include: ".claude/rules/\n",
      ignored: { ".claude/rules/a.md": "a\n" },
      tracked: { ".claude/rules/tracked.md": "t\n" },
    });
    const res = prepareWorker(root);
    expect(res.code, res.out).toBe(0);
    expect(fs.existsSync(path.join(wtOf(root), ".claude/rules/a.md"))).toBe(true);
    expect(res.out).toContain(".claude/rules/tracked.md (tracked");
  });

  it("a glob that matches a TRACKED file never copies it and the output says so", () => {
    const root = repo({
      include: ".claude/hooks/*.mjs\n",
      ignored: { ".claude/hooks/guardrails.mjs": "g\n" },
      tracked: { ".claude/hooks/tracked.mjs": "t\n" },
    });
    const res = prepareWorker(root);
    expect(res.code, res.out).toBe(0);
    expect(fs.existsSync(path.join(wtOf(root), ".claude/hooks/guardrails.mjs"))).toBe(true);
    expect(res.out).toContain(".claude/hooks/tracked.mjs (tracked");
  });

  it("node_modules under a listed folder is never copied", () => {
    const root = repo({
      include: "vendor/\n**/node_modules/\n",
      ignored: { "vendor/keep.txt": "k\n", "vendor/node_modules/x.js": "x\n" },
    });
    const res = prepareWorker(root);
    expect(res.code, res.out).toBe(0);
    expect(fs.existsSync(path.join(wtOf(root), "vendor/keep.txt"))).toBe(true);
    expect(fs.existsSync(path.join(wtOf(root), "vendor/node_modules/x.js"))).toBe(false);
  });

  it("an unparseable MAIN settings.local.json is left alone with a reason; the worker still starts", () => {
    const root = repo({ include: `${SETTINGS}\n`, ignored: { [SETTINGS]: "{ not json" } });
    const res = prepareWorker(root);
    expect(res.code, res.out).toBe(0);
    expect(res.out).toContain(`${SETTINGS} (not readable JSON in the main checkout, left alone)`);
  });

  it("an unparseable WORKTREE settings.local.json is never replaced, even on a re-run", () => {
    const root = repo({
      include: `${SETTINGS}\n`,
      ignored: { [SETTINGS]: JSON.stringify({ own: 1 }) },
    });
    expect(prepareWorker(root).code).toBe(0);
    const wtSettings = path.join(wtOf(root), SETTINGS);
    fs.writeFileSync(wtSettings, "{ broken");
    const again = prepareWorker(root);
    expect(again.code, again.out).toBe(0);
    expect(fs.readFileSync(wtSettings, "utf8")).toBe("{ broken");
    expect(again.out).toContain("not readable JSON, left alone");
  });

  it("worktree (the non-prepare path) applies the same copy to its own new worktree", () => {
    const root = repo({
      include: ".claude/rules/guardrails.md\n",
      ignored: { ".claude/rules/guardrails.md": "rules\n" },
    });
    liveSession(root, A);
    expect(cli(root, ["claim", "001-a.md"], A).out).toContain("claimed");
    liveSession(root, B);
    expect(cli(root, ["claim", "002-b.md"], B).out).toContain("claimed");
    const res = cli(root, ["worktree", "002-b.md"], B);
    expect(res.code, res.out).toBe(0);
    const wt = wtOf(root, "002");
    expect(fs.readFileSync(path.join(wt, ".claude/rules/guardrails.md"), "utf8")).toBe("rules\n");
    expect(res.out).toContain("copied 1 git-ignored path(s) listed in .worktreeinclude");
  });

  it("freeform-check applies the same copy to a freeform worktree", () => {
    const root = repo({
      include: ".claude/rules/guardrails.md\n",
      ignored: { ".claude/rules/guardrails.md": "rules\n" },
    });
    liveSession(root, A);
    expect(cli(root, ["claim", "001-a.md"], A).out).toContain("claimed");
    liveSession(root, B);
    const res = cli(root, ["freeform-check"], B);
    expect(res.code, res.out).toBe(0);
    const wt = res.out.match(/worktree: (\S+)/)?.[1] ?? "";
    expect(wt, res.out).not.toBe("");
    expect(fs.readFileSync(path.join(wt, ".claude/rules/guardrails.md"), "utf8")).toBe("rules\n");
  });
});
