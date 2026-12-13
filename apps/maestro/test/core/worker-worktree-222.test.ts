// `222` through the REAL installed scripts: what task 244's ignored-mode `worker-worktree` left open.
//   - A link into the main checkout is never copied as is: it is re-pointed at the same place in the
//     worktree (absolute stays absolute, relative stays relative), also one an earlier run left behind.
//   - A link that leads nowhere in the worktree is reported `NOT copied` on EVERY run until the cause is gone.
//   - `agent-forks.json` and `concept-skills.json` are not copied (no worker runtime path reads them), and
//     no queue or epic record is.
//   - Re-running the prepare step is idempotent in both modes and keeps the worktree's local settings and grant.
//   - A runtime listing larger than execFileSync's 1 MiB default buffer still prepares.
//   - The Docker launcher's prepare step (run in the container) prepares an ignored-mode worktree, and the
//     worker session it starts in the main checkout adopts it.
//   - `ready` names one launch path for an ignored-mode host task: the prepared worktree.
// Real git repos under a unique temp folder; every spawn runs with a pinned HOME, never the developer's own.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";
import { IGNORED_LAUNCH_NOTE } from "../../src/core/epics.js";
import { worktreeLinkText } from "../../src/core/worktree-footprint.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplateSync } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_SCRIPTS = path.join(findUpPluginRoot(here)!, "scripts");
const INSTALLER = path.join(PLUGIN_SCRIPTS, "maestro-install.js");
const SESSION = "sess-worker-222";
const MGR = "sess-mgr-222";
const TASK = "001-a.md";
const TASK_BODY = "# a\n\n## Acceptance criteria\n\n- it works\n\n## Blocked by\n\nNone\n";

let tmp: string;
let home: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-222-")));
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
    maxBuffer: 64 * 1024 * 1024,
  }).trim();
}

function install(root: string, ...flags: string[]) {
  const r = runScript([INSTALLER, root, ...flags], { encoding: "utf8", env: pinnedEnv(home) });
  if (r.status !== 0) throw new Error(`install failed: ${r.stdout}\n${r.stderr}`);
}

function cli(
  root: string,
  projectDir: string,
  args: string[],
  sessionId = SESSION,
  script = "maestro-task-status.cjs",
  extraEnv: Record<string, string> = {}
) {
  const r = runScript([path.join(root, ".claude", "scripts", script), ...args], {
    cwd: projectDir,
    encoding: "utf8",
    env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: projectDir, CLAUDE_CODE_SESSION_ID: sessionId, ...extraEnv }),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

const prepare = (root: string, env: Record<string, string> = {}) =>
  cli(root, root, ["worker-worktree", TASK], SESSION, "maestro-task-status.cjs", env);
const wtOf = (root: string) => path.join(path.dirname(root), `${path.basename(root)}-task-001`);
const worktrees = (root: string) =>
  git(root, "worktree", "list", "--porcelain")
    .split("\n")
    .filter((l) => l.startsWith("worktree "));

/** A repo installed in ignored mode, with a tracked `docs/` folder and an ignored task file. */
function ignoredRepo(): string {
  return fromTemplateSync("ignored", path.join(tmp, "repo"), (root) => {
    git(root, "init", "-q", "-b", "main");
    install(root, "--ignore-mode", "ignored");
    fs.writeFileSync(path.join(root, "app.txt"), "main\n");
    fs.mkdirSync(path.join(root, "docs"));
    fs.writeFileSync(path.join(root, "docs", "guide.md"), "guide\n");
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), TASK_BODY);
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    cli(root, root, ["create", "e1"], MGR, "maestro-epic.cjs");
    cli(root, root, ["link", "e1", TASK], MGR, "maestro-epic.cjs");
  });
}

/** A committed-mode repo whose task file is committed (tracked mode). */
function committedRepo(): string {
  return fromTemplateSync("committed", path.join(tmp, "repo"), (root) => {
    git(root, "init", "-q", "-b", "main");
    install(root);
    fs.writeFileSync(path.join(root, "app.txt"), "main\n");
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), TASK_BODY);
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    cli(root, root, ["create", "e1"], MGR, "maestro-epic.cjs");
    cli(root, root, ["link", "e1", TASK], MGR, "maestro-epic.cjs");
  });
}

const skills = (root: string, ...p: string[]) => path.join(root, ".claude", "skills", ...p);

describe("worktreeLinkText (222)", () => {
  const main = "/r/repo";
  const wt = "/r/repo-task-001";
  it("re-points an absolute link into the main checkout, keeping it absolute", () => {
    expect(worktreeLinkText("/r/repo/docs", `${wt}/.claude/skills/d`, main, wt)).toBe(`${wt}/docs`);
    expect(worktreeLinkText("/r/repo", `${wt}/.claude/skills/d`, main, wt)).toBe(wt);
  });
  it("re-points a relative link that climbs out of the worktree into main, keeping it relative", () => {
    expect(worktreeLinkText("../../../repo/docs", `${wt}/.claude/skills/d`, main, wt)).toBe("../../docs");
  });
  it("keeps a relative link inside the checkout and any link outside the repository", () => {
    expect(worktreeLinkText("real", `${wt}/.claude/skills/d`, main, wt)).toBe("real");
    expect(worktreeLinkText("/opt/shared/skill", `${wt}/.claude/skills/d`, main, wt)).toBe("/opt/shared/skill");
    // A sibling whose name starts with the main checkout's name is not inside it.
    expect(worktreeLinkText("/r/repo-other/x", `${wt}/.claude/skills/d`, main, wt)).toBe("/r/repo-other/x");
    // A link already into the worktree is left as is.
    expect(worktreeLinkText(`${wt}/docs`, `${wt}/.claude/skills/d`, main, wt)).toBe(`${wt}/docs`);
  });
});

describe("no link from a worker worktree back into the main checkout (222)", () => {
  it("re-points an absolute link into main's .claude at the worktree's copy; an edit through it stays in the worktree", () => {
    const root = ignoredRepo();
    fs.mkdirSync(skills(root, "real"), { recursive: true });
    fs.writeFileSync(skills(root, "real", "SKILL.md"), "real\n");
    fs.symlinkSync(skills(root, "real"), skills(root, "abs"));
    const res = prepare(root);
    expect(res.stdout).toContain("is ready");
    expect(res.stdout).not.toContain("NOT copied");
    const wt = wtOf(root);
    const link = skills(wt, "abs");
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(fs.readlinkSync(link)).toBe(skills(wt, "real"));
    fs.writeFileSync(path.join(link, "SKILL.md"), "edited by the worker\n");
    expect(fs.readFileSync(skills(root, "real", "SKILL.md"), "utf8")).toBe("real\n");
    expect(git(wt, "status", "--porcelain", "-uall")).toBe("");
  });

  it("re-points an absolute link into a tracked folder of main at the worktree's checkout of it", () => {
    const root = ignoredRepo();
    fs.symlinkSync(path.join(root, "docs"), skills(root, "docs"));
    expect(prepare(root).stdout).toContain("is ready");
    const wt = wtOf(root);
    expect(fs.readlinkSync(skills(wt, "docs"))).toBe(path.join(wt, "docs"));
    expect(fs.realpathSync(skills(wt, "docs"))).toBe(path.join(wt, "docs"));
  });

  it("re-points a relative link that climbs out into main, and keeps it relative", () => {
    const root = ignoredRepo();
    const text = path.join("..", "..", "..", path.basename(root), "docs");
    fs.symlinkSync(text, skills(root, "up"));
    expect(fs.realpathSync(skills(root, "up"))).toBe(path.join(root, "docs"));
    expect(prepare(root).stdout).toContain("is ready");
    const wt = wtOf(root);
    expect(path.isAbsolute(fs.readlinkSync(skills(wt, "up")))).toBe(false);
    expect(fs.realpathSync(skills(wt, "up"))).toBe(path.join(wt, "docs"));
  });

  it("keeps a link that points outside the repository as is", () => {
    const root = ignoredRepo();
    const outside = path.join(tmp, "shared-skill");
    fs.mkdirSync(outside);
    fs.symlinkSync(outside, skills(root, "shared"));
    expect(prepare(root).stdout).toContain("is ready");
    expect(fs.readlinkSync(skills(wtOf(root), "shared"))).toBe(outside);
  });

  it("a re-run re-points a link an earlier prepare copied as is into main", () => {
    const root = ignoredRepo();
    expect(prepare(root).stdout).toContain("is ready");
    const wt = wtOf(root);
    // What a pre-222 prepare left: main's absolute link copied verbatim.
    fs.symlinkSync(path.join(root, "docs"), skills(root, "docs"));
    fs.symlinkSync(path.join(root, "docs"), skills(wt, "docs"));
    const again = prepare(root);
    expect(again.stdout).toContain("is ready");
    expect(fs.readlinkSync(skills(wt, "docs"))).toBe(path.join(wt, "docs"));
  });

  it("a link into main whose target the worktree lacks is re-pointed, reported NOT copied on every run, and never resolves into main", () => {
    const root = ignoredRepo();
    fs.appendFileSync(path.join(root, ".git", "info", "exclude"), ".agents/\n");
    fs.mkdirSync(path.join(root, ".agents", "ext"), { recursive: true });
    fs.symlinkSync(path.join(root, ".agents", "ext"), skills(root, "ext"));
    const wt = wtOf(root);
    for (let run = 0; run < 2; run++) {
      const res = prepare(root);
      expect(res.stdout).toContain("NOT copied");
      expect(res.stdout).toContain(".claude/skills/ext");
      expect(fs.readlinkSync(skills(wt, "ext"))).toBe(path.join(wt, ".agents", "ext"));
    }
    // The cause gone (the target exists in the worktree): the warning stops.
    fs.mkdirSync(path.join(wt, ".agents", "ext"), { recursive: true });
    const fixed = prepare(root);
    expect(fixed.stdout).toContain("is ready");
    expect(fixed.stdout).not.toContain("NOT copied");
  });

  it("a link inside a copied nested .claude folder keeps its relative text and does not point into main", () => {
    const root = ignoredRepo();
    const nested = path.join(root, "apps", "web", ".claude");
    fs.mkdirSync(path.join(nested, "skills", "real"), { recursive: true });
    fs.writeFileSync(path.join(nested, "skills", "real", "SKILL.md"), "nested\n");
    fs.symlinkSync("real", path.join(nested, "skills", "alias"));
    fs.symlinkSync(path.join(nested, "skills", "real"), path.join(nested, "skills", "abs"));
    fs.appendFileSync(path.join(root, ".git", "info", "exclude"), "apps/web/.claude/\n");
    expect(prepare(root).stdout).toContain("is ready");
    const wtNested = path.join(wtOf(root), "apps", "web", ".claude", "skills");
    expect(fs.readlinkSync(path.join(wtNested, "alias"))).toBe("real");
    expect(fs.readlinkSync(path.join(wtNested, "abs"))).toBe(path.join(wtNested, "real"));
    expect(fs.realpathSync(path.join(wtNested, "alias"))).toBe(path.join(wtNested, "real"));
  });
});

describe("a dangling link's warning is repeated on every run (222)", () => {
  it("a second run repeats NOT copied for a relative link whose target the worktree lacks", () => {
    const root = ignoredRepo();
    fs.appendFileSync(path.join(root, ".git", "info", "exclude"), ".agents/\n");
    fs.mkdirSync(path.join(root, ".agents", "ext"), { recursive: true });
    fs.symlinkSync("../../.agents/ext", skills(root, "ext"));
    const first = prepare(root);
    const second = prepare(root);
    for (const res of [first, second]) {
      expect(res.stdout).toContain("NOT copied");
      expect(res.stdout).toContain(".claude/skills/ext");
    }
    // `ready` is never printed without the warning on the same run.
    expect(second.stdout).toContain("is ready");
    expect(second.stdout.indexOf("NOT copied")).toBeGreaterThan(-1);
  });
});

describe("what a worker worktree never gets (222)", () => {
  it("copies neither agent-forks.json nor concept-skills.json, nor any queue or epic record", () => {
    const root = ignoredRepo();
    const m = (...p: string[]) => path.join(root, ".claude", ...p);
    fs.writeFileSync(m("agent-forks.json"), "{}\n");
    fs.writeFileSync(m("concept-skills.json"), "{}\n");
    fs.writeFileSync(m("maestro-tasks", "status.json"), '{"tasks":{}}\n');
    fs.mkdirSync(m("maestro-tasks", "claims"), { recursive: true });
    fs.writeFileSync(m("maestro-tasks", "claims", `${TASK}.json`), "{}\n");
    fs.mkdirSync(m("channels", "task-001"), { recursive: true });
    fs.writeFileSync(m("channels", "task-001", "x.md"), "{}\n");
    fs.mkdirSync(m("maestro_sessions", "s1"), { recursive: true });
    fs.writeFileSync(m("maestro_sessions", "s1", "session.json"), "{}\n");
    expect(prepare(root).stdout).toContain("is ready");
    const w = (...p: string[]) => path.join(wtOf(root), ".claude", ...p);
    expect(fs.existsSync(w("agent-forks.json"))).toBe(false);
    expect(fs.existsSync(w("concept-skills.json"))).toBe(false);
    expect(fs.existsSync(w("maestro-tasks", "status.json"))).toBe(false);
    expect(fs.existsSync(w("maestro-tasks", "claims"))).toBe(false);
    expect(fs.existsSync(w("epics"))).toBe(false);
    expect(fs.existsSync(w("channels"))).toBe(false);
    expect(fs.existsSync(w("maestro_sessions"))).toBe(false);
  });
});

describe("re-running the prepare step is idempotent (222)", () => {
  for (const [mode, make] of [
    ["ignored", ignoredRepo],
    ["tracked", committedRepo],
  ] as const) {
    it(`${mode} mode: a re-run recreates nothing and keeps the worktree's local settings and commit grant`, () => {
      const root = make();
      const first = prepare(root);
      expect(first.code, first.stdout + first.stderr).toBe(0);
      expect(first.stdout).toContain("is ready");
      const wt = wtOf(root);
      const head = git(wt, "rev-parse", "HEAD");
      const localFile = path.join(wt, ".claude", "settings.local.json");
      const local = JSON.parse(fs.readFileSync(localFile, "utf8"));
      local.myOwnKey = "kept";
      fs.writeFileSync(localFile, JSON.stringify(local, null, 2));
      const grantBefore = JSON.stringify(local.sandbox);

      const again = prepare(root);
      expect(again.code, again.stdout + again.stderr).toBe(0);
      expect(again.stdout).toContain("is ready (it already existed on its branch; nothing was recreated)");
      expect(worktrees(root)).toHaveLength(2);
      expect(git(wt, "rev-parse", "HEAD")).toBe(head);
      const after = JSON.parse(fs.readFileSync(localFile, "utf8"));
      expect(after.myOwnKey).toBe("kept");
      expect(JSON.stringify(after.sandbox)).toBe(grantBefore);
      expect(git(wt, "status", "--porcelain", "-uall")).toBe("");
      if (mode === "tracked") expect(again.stdout).not.toContain("ignored");
    });
  }
});

describe("a runtime listing over 1 MiB (222)", () => {
  it("prepares and copies every file when `git ls-files` prints more than execFileSync's 1 MiB default", () => {
    const root = ignoredRepo();
    const big = skills(root, "big");
    fs.mkdirSync(big, { recursive: true });
    const name = (i: number) => `${String(i).padStart(5, "0")}-${"x".repeat(240)}.md`;
    const count = 4800;
    for (let i = 0; i < count; i++) fs.writeFileSync(path.join(big, name(i)), "");
    const listing = execFileSync(
      "git",
      ["ls-files", "--others", "--ignored", "--exclude-standard", "-z", "--", ".claude/skills"],
      {
        cwd: root,
        maxBuffer: 64 * 1024 * 1024,
      }
    );
    expect(listing.length).toBeGreaterThan(1024 * 1024);
    const res = prepare(root);
    expect(res.code, res.stdout + res.stderr).toBe(0);
    expect(res.stdout).toContain("is ready");
    expect(res.stdout).not.toContain("NOT ready");
    expect(fs.readdirSync(skills(wtOf(root), "big"))).toHaveLength(count);
  }, 120_000);
});

describe("the Docker launcher's prepare step in an ignored-mode project (222)", () => {
  it("prepares the worktree in the container's way, and the worker session started in the main checkout adopts it", () => {
    const root = ignoredRepo();
    const wt = wtOf(root);
    // The launcher made the worktree path as the container's (empty) mount point.
    fs.mkdirSync(wt);
    const base = git(root, "rev-parse", "main");
    const containerEnv = {
      MAESTRO_WORKER_RUNTIME: "docker",
      MAESTRO_WORKER_BASE: base,
      MAESTRO_WORKER_BRANCH: "task-001",
      MAESTRO_WORKER_INSTALL_FOLLOWS: "1",
    };
    const prep = prepare(root, containerEnv);
    expect(prep.code, prep.stdout + prep.stderr).toBe(0);
    expect(prep.stdout).toContain("is ready");
    expect(prep.stdout).toContain("copied the ignored task file");
    expect(fs.readFileSync(path.join(wt, ".claude", "maestro-tasks", TASK), "utf8")).toBe(TASK_BODY);
    expect(fs.existsSync(path.join(wt, ".claude", "scripts", "maestro-task-status.cjs"))).toBe(true);

    // The worker's claude starts in the main checkout (`-w <repo>`), claims and takes the worktree over.
    const { MAESTRO_WORKER_INSTALL_FOLLOWS: _drop, ...runEnv } = containerEnv;
    const claim = cli(root, root, ["claim", TASK], SESSION, "maestro-task-status.cjs", runEnv);
    expect(claim.stdout).toContain("claimed");
    const adopt = cli(root, root, ["worktree", TASK], SESSION, "maestro-task-status.cjs", runEnv);
    expect(adopt.stdout + adopt.stderr).toContain(wt);
    expect(adopt.stdout).not.toContain("REFUSED");
    expect(worktrees(root)).toHaveLength(2);
  });
});

describe("ready names one launch path for an ignored-mode host task (222)", () => {
  it("the launch line of an ignored task says the prepared worktree is the only launch path", () => {
    const root = ignoredRepo();
    const out = cli(root, root, ["ready", "e1"], MGR, "maestro-epic.cjs");
    expect(out.code, out.stderr).toBe(0);
    const launch = out.stdout.split("\n").find((l) => l.includes("2. launch from"))!;
    expect(launch).toContain(wtOf(root));
    expect(launch).toContain(IGNORED_LAUNCH_NOTE);
    expect(launch).toContain("never from the main checkout");
  });

  it("a committed task's launch line is unchanged", () => {
    const root = committedRepo();
    const out = cli(root, root, ["ready", "e1"], MGR, "maestro-epic.cjs");
    expect(out.code, out.stderr).toBe(0);
    expect(out.stdout).toContain(`2. launch from ${wtOf(root)}: claude`);
    expect(out.stdout).not.toContain("never from the main checkout");
  });
});
