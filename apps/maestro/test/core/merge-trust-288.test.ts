// `288`: a Docker worker's merge trusts the tests it ran in its container and runs no project command on the
// host. The pure decisions (planTrust, classifyHostRun, decideFailure, resolveMergeRuntime) in-process; the
// merge itself through the REAL installed commands against real git repos and worktrees. Nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import {
  classifyHostRun,
  decideFailure,
  hookFilesFromSettings,
  isStampOnlyChange,
  launchesDir,
  movedOutsideBookkeeping,
  planHostVerify,
  isBookkeepingMove,
  planTrust,
  resolveMergeRuntime,
  writeLaunchRecord,
  type TestRecord,
} from "../../src/core/merge-trust.js";
import { recordTestRecord, mergeTurnOf } from "../../src/core/epics.js";
import { recordLoneTestRecord } from "../../src/core/lone-test-record.js";
import { approveStop, escalateStop, projectKeyFor, recordUserAnswer } from "../../src/core/manager-approval.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

// ------------------------------------------------------------------------------- the pure decisions

const REC: TestRecord = { commit: "a".repeat(40), base: "b".repeat(40), result: "green", at: "" };
const plan = (over: Partial<Parameters<typeof planTrust>[0]> = {}) =>
  planTrust({
    runtime: "docker",
    record: REC,
    branchTip: REC.commit,
    movedOutside: [],
    hostRunPaths: [],
    userApproved: false,
    steps: { test: "TEST", askUser: "ASK" },
    ...over,
  });

describe("planTrust (288)", () => {
  it("a host worker is unchanged, a valid record is git-only", () => {
    expect(plan({ runtime: "host", record: null })).toEqual({ kind: "host" });
    expect(plan()).toEqual({ kind: "git-only" });
  });
  it("refuses with the next step for a missing, red, other-commit or moved-default-branch record", () => {
    for (const over of [
      { record: null },
      { record: { ...REC, result: "red" as const } },
      { branchTip: "c".repeat(40) },
      { movedOutside: ["src/a.ts"] },
      { movedOutside: null },
    ]) {
      expect(plan(over)).toMatchObject({ kind: "refuse", next: "TEST" });
    }
  });
  it("host-run files need the user's answer for the commit", () => {
    expect(plan({ hostRunPaths: [".claude/rules/r.md"] })).toMatchObject({ kind: "needs-user", next: "ASK" });
    expect(plan({ hostRunPaths: [".claude/rules/r.md"], userApproved: true })).toEqual({ kind: "git-only" });
  });
});

describe("resolveMergeRuntime: a missing launch record never turns a host merge into a Docker one (288)", () => {
  const none = { kind: "none" } as const;
  it("a docker launch record is Docker whatever the worker-writable files say", () => {
    for (const recordedRuntime of ["host", undefined, "docker"])
      expect(resolveMergeRuntime({ launch: { kind: "record", runtime: "docker" }, recordedRuntime }).runtime).toBe(
        "docker"
      );
  });
  it("no launch record but the epic's worker record says docker (a worker launched before the record) is Docker", () => {
    expect(resolveMergeRuntime({ launch: none, recordedRuntime: "docker" }).runtime).toBe("docker");
  });
  it("neither says docker is today's host merge: a host worker, no runtime recorded, no epic and no worker record", () => {
    expect(resolveMergeRuntime({ launch: none, recordedRuntime: "host" }).runtime).toBe("host");
    expect(resolveMergeRuntime({ launch: none, recordedRuntime: undefined }).runtime).toBe("host");
    expect(resolveMergeRuntime({ launch: none, recordedRuntime: null }).runtime).toBe("host");
    expect(
      resolveMergeRuntime({ launch: { kind: "record", runtime: "host" }, recordedRuntime: undefined }).runtime
    ).toBe("host");
  });
  it("a launch record that exists but cannot be read is neither: it refuses and says why", () => {
    const r = resolveMergeRuntime({ launch: { kind: "unreadable" }, recordedRuntime: "host" });
    expect(r.runtime).toBe("unreadable");
    expect(r.why).toContain("could not be read");
  });
});

describe("classifyHostRun and bookkeeping (288)", () => {
  it("names every listed kind of host-run file, and not ordinary source", () => {
    const hit = [
      ".claude/settings.json",
      ".claude/settings.local.json",
      ".claude/scripts/x.cjs",
      ".claude/hooks/h.mjs",
      ".claude/skills/s/SKILL.md",
      ".claude/agents/a.md",
      ".claude/rules/r.md",
      ".claude/maestro.json",
      ".mcp.json",
      "CLAUDE.md",
      ".githooks/pre-commit",
      "plugins/p/scripts/run.js",
      "tools/guard.js",
    ];
    expect(classifyHostRun([...hit, "src/app.ts", "README.md"], ["tools/guard.js"])).toEqual(hit);
  });
  it("reads the files a registered hook runs out of settings", () => {
    const settings = JSON.stringify({
      hooks: { PreToolUse: [{ hooks: [{ command: 'node "$CLAUDE_PROJECT_DIR/tools/guard.js" --x' }] }] },
    });
    expect(hookFilesFromSettings([settings])).toEqual(["tools/guard.js"]);
  });
  it("bookkeeping moves are the listed paths and stamp-only skill changes", () => {
    const stamp = (v: string) => `---\nname: s\nmetadata:\n  version: "${v}"\n  last-update: ${v}\n---\nbody\n`;
    expect(isStampOnlyChange(stamp("1"), stamp("2"))).toBe(true);
    expect(isStampOnlyChange(stamp("1"), stamp("1").replace("body", "other"))).toBe(false);
    const moved = [
      ".claude/maestro-tasks/status.json",
      ".claude/maestro-tasks/001-a.md",
      ".claude/maestro-tasks/001-a.review-2.md",
      ".claude/epics/e/state.json",
      "scribe-output/x/y.md",
      ".claude/skills/s/SKILL.md",
      "src/a.ts",
    ];
    expect(movedOutsideBookkeeping(moved, () => true)).toEqual(["src/a.ts"]);
    expect(movedOutsideBookkeeping(moved, () => false)).toEqual([".claude/skills/s/SKILL.md", "src/a.ts"]);
  });

  it("a change confined to .claude/managed-tasks/ is bookkeeping, exactly as .claude/epics/ is (235)", () => {
    const managed = [".claude/managed-tasks/235-lone/state.json", ".claude/managed-tasks/235-lone/notes/a.md"];
    const epics = [".claude/epics/e/state.json", ".claude/epics/e/notes/a.md"];
    for (const rel of [...managed, ...epics]) expect(isBookkeepingMove(rel)).toBe(true);
    expect(movedOutsideBookkeeping([...managed, ...epics], () => true)).toEqual([]);
    expect(movedOutsideBookkeeping([...managed, "src/a.ts"], () => true)).toEqual(["src/a.ts"]);
    // A sibling folder that only shares the prefix is not the managed-tasks folder.
    expect(isBookkeepingMove(".claude/managed-tasks-old/state.json")).toBe(false);
    expect(movedOutsideBookkeeping([".claude/managed-tasks-old/state.json"], () => true)).toEqual([
      ".claude/managed-tasks-old/state.json",
    ]);
  });
});

describe("decideFailure: the failure table (288)", () => {
  it("the first worker-caused failure goes to the worker, the first temporary one is rerun", () => {
    expect(decideFailure("worker-broke", 0).route).toBe("worker");
    expect(decideFailure("temporary", 0).route).toBe("rerun");
  });
  it("the second red suite goes to the user, whatever the first was", () => {
    for (const kind of ["worker-broke", "temporary"] as const) expect(decideFailure(kind, 1).route).toBe("user");
  });
  it("a failure already on the default branch, a weakened test, a security finding and any push go to the user at once", () => {
    for (const kind of ["preexisting", "weakens", "security", "push"] as const)
      expect(decideFailure(kind, 0).route).toBe("user");
    expect(decideFailure("preexisting", 0).text).toContain("ticket");
  });
});

// ---------------------------------------------------------------------- the real merge, real git

let tmp: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-288-")));
  fs.rmSync(TRACES(), { recursive: true, force: true });
  fs.mkdirSync(TRACES(), { recursive: true });
});
afterEach(() => {
  execFileSync("chmod", ["-R", "u+w", tmp]);
  fs.rmSync(tmp, { recursive: true, force: true });
});

// One folder for the whole file (HOME is per file, see setup-isolation), emptied before every test: the
// committed config and the git hooks name it, so a per-test path would make every template unique.
const TRACES = () => path.join(os.homedir(), "traces-288");
const trace = (name: string) => fs.existsSync(path.join(TRACES(), name));
const LAUNCHES = () => path.join(tmp, "launches");
const APPROVALS = () => path.join(tmp, "approvals");
const KEYS = () => path.join(tmp, "keys");

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}
function envFor(root: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return pinnedEnv(tmp, {
    CLAUDE_PROJECT_DIR: root,
    MAESTRO_LAUNCHES_DIR: LAUNCHES(),
    MAESTRO_APPROVALS_DIR: APPROVALS(),
    ...extra,
  });
}
function script(root: string, name: string, args: string[], extra: NodeJS.ProcessEnv = {}, cwd = root) {
  if (args[0] === "merge") {
    fs.rmSync(TRACES(), { recursive: true, force: true });
    fs.mkdirSync(TRACES(), { recursive: true });
  }
  const res = runScript([path.join(root, ".claude", "scripts", name), ...args], {
    cwd,
    encoding: "utf8",
    env: envFor(root, extra),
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
const read = (root: string, rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const commitAll = (cwd: string, message: string) => {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", message);
};
const head = (root: string) => git(root, "rev-parse", "HEAD");
const snapshot = (root: string) => ({
  head: head(root),
  porcelain: git(root, "status", "--porcelain", "--untracked-files=all")
    .split("\n")
    .filter((l) => !l.endsWith(".claude/maestro-tasks/status.json"))
    .join("\n"),
  refs: git(root, "for-each-ref"),
});
const nodeWrite = (name: string) => `node -e "require('fs').writeFileSync('${path.join(TRACES(), name)}','x')"`;

/**
 * A repo whose project carries a verify_command, a landing.regenerate rule, a post-merge hook and an
 * fsmonitor, each leaving a trace file outside the repo when it runs.
 */
async function repo(): Promise<string> {
  return fromTemplate("repo", path.join(tmp, "repo"), async (root) => {
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, {
      ...defaultish,
      verify_command: nodeWrite("verify"),
      landing: { regenerate: [{ paths: ["scribe-output/**"], command: nodeWrite("regenerate") }] },
    } as never);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "reports.sqlite"),
      path.join(path.dirname(root), "tags.sqlite"),
      path.join(path.dirname(root), "handoffs.sqlite")
    );
    write(root, "src/a.txt", "a\n");
    write(root, ".claude/maestro-tasks/001-a.md", "# A\n\n## Blocked by\n\nNone\n");
    write(root, ".claude/maestro-tasks/002-b.md", "# B\n\n## Blocked by\n\nNone\n");
    expect(status(root, "sync").code).toBe(0);
    expect(epic(root, "create", "e1").code).toBe(0);
    expect(epic(root, "link", "e1", "001-a.md", "002-b.md").code).toBe(0);
    commitAll(root, "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    for (const hook of ["post-merge", "post-commit", "pre-merge-commit", "commit-msg", "post-checkout"]) {
      const file = path.join(root, ".git", "hooks", hook);
      fs.writeFileSync(file, `#!/bin/sh\n${nodeWrite("hook-" + hook)}\n`, { mode: 0o755 });
    }
    const fsm = path.join(path.dirname(root), "fsmonitor.sh");
    fs.writeFileSync(fsm, `#!/bin/sh\n${nodeWrite("fsmonitor")}\n`, { mode: 0o755 });
    git(root, "config", "core.fsmonitor", fsm);
  });
}

/** Task 001 committed on task-001 in its own worktree and marked done; its worker recorded as docker. */
function dockerTask(
  root: string,
  files: Record<string, string> = { "work.txt": "w\n" },
  launch: "docker" | "none" = "docker"
) {
  const wt = path.join(tmp, "wt-001");
  git(root, "worktree", "add", "-q", "-b", "task-001", wt, "main");
  for (const [rel, content] of Object.entries(files)) write(wt, rel, content);
  commitAll(wt, "work");
  expect(status(root, "done", "001-a.md").code).toBe(0);
  expect(epic(root, "add-worker", "e1", "w1", "--task", "001-a.md").code).toBe(0);
  if (launch === "docker") writeLaunchRecord(launchesDir(tmp, envFor(root)), projectKeyFor(root), "001-a.md", "docker");
  return { wt, tip: git(root, "rev-parse", "task-001"), base: git(root, "rev-parse", "main") };
}
const record = (root: string, tip: string, base: string, result: "green" | "red" = "green") =>
  recordTestRecord(root, "e1", "001-a.md", { commit: tip, base, result, at: new Date().toISOString() });
const noTraces = () =>
  [
    "verify",
    "regenerate",
    "fsmonitor",
    "hook-post-merge",
    "hook-post-commit",
    "hook-pre-merge-commit",
    "hook-commit-msg",
  ].filter(trace);
const setRuntimeInState = (root: string, runtime: string | null) => {
  const file = path.join(root, ".claude", "epics", "e1", "state.json");
  const s = JSON.parse(fs.readFileSync(file, "utf8")) as { workers: { runtime?: string }[] };
  for (const w of s.workers) {
    if (runtime === null) delete w.runtime;
    else w.runtime = runtime;
  }
  fs.writeFileSync(file, JSON.stringify(s, null, 2) + "\n");
};

describe("a Docker worker's merge runs only git (288)", () => {
  it("a valid passing record merges with no project command and no git hook, and the tree is the tested tree plus bookkeeping", async () => {
    const root = await repo();
    const { tip, base } = dockerTask(root);
    record(root, tip, base);
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(noTraces()).toEqual([]);
    expect(r.out).toContain("no project command was run on the host");
    expect(git(root, "log", "--format=%s", "-6")).toContain("Merge task-001 (001-a.md)");
    const changed = git(root, "diff", "--name-only", tip, "HEAD").split("\n").filter(Boolean);
    expect(changed.filter((p) => !p.startsWith(".claude/maestro-tasks/") && !p.startsWith(".claude/epics/"))).toEqual(
      []
    );
    expect(read(root, "work.txt")).toBe("w\n");
  });

  it("control: a host worker's merge runs the verification and the hooks as before", async () => {
    const root = await repo();
    const { tip } = dockerTask(root, undefined, "none");
    setRuntimeInState(root, "host");
    void tip;
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(trace("verify")).toBe(true);
    expect(trace("hook-post-merge") || trace("hook-post-commit")).toBe(true);
  });

  it("a task in no epic and with no launch record is a host merge", async () => {
    const root = await repo();
    const wt = path.join(tmp, "wt-002");
    git(root, "worktree", "add", "-q", "-b", "task-002", wt, "main");
    write(wt, "other.txt", "o\n");
    commitAll(wt, "work");
    expect(epic(root, "unlink", "002-b.md").code).toBe(0);
    expect(status(root, "done", "002-b.md").code).toBe(0);
    const r = status(root, "merge", "002-b.md");
    expect(r.code, r.out).toBe(0);
    expect(trace("verify")).toBe(true);
  });

  const refusals: [string, (root: string, tip: string, base: string, wt: string) => void][] = [
    ["a missing record", () => {}],
    ["a red record", (root, tip, base) => record(root, tip, base, "red")],
    [
      "a record for another commit",
      (root, tip, base, wt) => {
        record(root, tip, base);
        write(wt, "more.txt", "m\n");
        commitAll(wt, "more");
      },
    ],
    [
      "a default branch that moved outside the bookkeeping paths",
      (root, tip, base) => {
        record(root, tip, base);
        write(root, "src/a.txt", "changed on main\n");
        commitAll(root, "main moves");
      },
    ],
  ];
  it.each(refusals)("refuses %s, changing nothing, and prints the next step", async (_name, arrange) => {
    const root = await repo();
    const { tip, base, wt } = dockerTask(root);
    arrange(root, tip, base, wt);
    const before = snapshot(root);
    const r = status(root, "merge", "001-a.md");
    const leftTraces = noTraces();
    expect(r.code).toBe(1);
    expect(r.out).toContain("merge REFUSED");
    expect(r.out).toContain("Next:");
    expect(r.out).toContain("merge-turn 001-a.md");
    expect(snapshot(root)).toEqual(before);
    expect(git(root, "rev-parse", "--verify", "task-001")).toBeTruthy();
    expect(leftTraces).toEqual([]);
  });

  it("a default branch that RENAMED a source file into a bookkeeping path is refused: the deleted source is not hidden", async () => {
    const root = await repo();
    write(root, "src/moved.txt", "content long enough to be detected as a rename\nsecond line\nthird line\n");
    commitAll(root, "source");
    const { tip, base } = dockerTask(root);
    record(root, tip, base);
    fs.mkdirSync(path.join(root, ".claude", "epics", "x"), { recursive: true });
    git(root, "mv", "src/moved.txt", ".claude/epics/x/moved.txt");
    commitAll(root, "main renames source into bookkeeping");
    const before = snapshot(root);
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("Next:");
    expect(r.out).toContain("src/moved.txt");
    expect(snapshot(root)).toEqual(before);
  });

  it("a default branch that moved only in bookkeeping still merges", async () => {
    const root = await repo();
    const { tip, base } = dockerTask(root);
    record(root, tip, base);
    write(root, "scribe-output/notes.md", "notes\n");
    commitAll(root, "scribe output");
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(noTraces()).toEqual([]);
  });

  it("a conflict that would need landing.regenerate goes back to the worker with the merge undone and nothing run", async () => {
    const root = await repo();
    write(root, "scribe-output/gen.md", "base\n");
    commitAll(root, "gen");
    const { wt, tip, base } = dockerTask(root, { "scribe-output/gen.md": "from the branch\n" });
    void wt;
    record(root, tip, base);
    write(root, "scribe-output/gen.md", "from main\n");
    commitAll(root, "scribe on main");
    const before = snapshot(root);
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("CONFLICT");
    expect(r.out).toContain("goes back to the worker");
    expect(trace("regenerate")).toBe(false);
    expect(snapshot(root)).toEqual(before);
    expect(fs.existsSync(path.join(root, ".git", "MERGE_HEAD"))).toBe(false);
  });

  describe("the choice of path holds when the worker edits everything it can write", () => {
    it("an epic state that says host does not make a task with a docker launch record a host merge", async () => {
      const root = await repo();
      const { tip, base } = dockerTask(root);
      setRuntimeInState(root, "host");
      record(root, tip, base);
      const r = status(root, "merge", "001-a.md");
      expect(r.code, r.out).toBe(0);
      expect(noTraces()).toEqual([]);
      expect(r.out).toContain("only git runs");
    });
    it("a docker task in no epic is refused with a next step the user can follow to get it merged", async () => {
      const root = await repo();
      const { tip, base } = dockerTask(root);
      epic(root, "unlink", "001-a.md");
      fs.rmSync(path.join(root, ".claude", "epics", "e1", "state.json"));
      const refused = status(root, "merge", "001-a.md");
      expect(refused.code).toBe(1);
      expect(refused.out).toContain("no test record");
      expect(refused.out).toContain("is in no epic");
      expect(refused.out).toContain("maestro-epic.cjs link <epic> 001-a.md");
      expect(noTraces()).toEqual([]);
      // The steps it names work: an epic, the link, the worker's recorded run, the landing again.
      expect(epic(root, "create", "e2").code).toBe(0);
      expect(epic(root, "link", "e2", "001-a.md").code).toBe(0);
      recordTestRecord(root, "e2", "001-a.md", { commit: tip, base, result: "green", at: new Date().toISOString() });
      const merged = status(root, "merge", "001-a.md");
      expect(merged.code, merged.out).toBe(0);
      expect(noTraces()).toEqual([]);
    });
    it("no launch record but the epic's worker record says docker (launched before this change) is a git-only merge", async () => {
      const root = await repo();
      const { tip, base } = dockerTask(root, undefined, "none");
      setRuntimeInState(root, "docker");
      record(root, tip, base);
      const r = status(root, "merge", "001-a.md");
      expect(r.code, r.out).toBe(0);
      expect(noTraces()).toEqual([]);
      expect(r.out).toContain("only git runs");
    });
    it("no launch record and no docker worker recorded is today's host merge, unchanged", async () => {
      const root = await repo();
      dockerTask(root, undefined, "none");
      setRuntimeInState(root, null);
      const r = status(root, "merge", "001-a.md");
      expect(r.code, r.out).toBe(0);
      expect(trace("verify")).toBe(true);
      expect(r.out).not.toContain("only git runs");
    });
    it("a launch record that exists but cannot be read refuses, says why, and changes nothing", async () => {
      const root = await repo();
      const { tip, base } = dockerTask(root);
      record(root, tip, base);
      const file = path.join(LAUNCHES(), projectKeyFor(root), "001-a.json");
      expect(fs.existsSync(file)).toBe(true);
      fs.chmodSync(file, 0o000);
      const before = snapshot(root);
      const r = status(root, "merge", "001-a.md");
      fs.chmodSync(file, 0o600);
      expect(r.code).toBe(1);
      expect(r.out).toContain("could not be read");
      expect(r.out).toContain("Next:");
      expect(snapshot(root)).toEqual(before);
    });
    it("a launch folder that cannot be read refuses the same way", async () => {
      const root = await repo();
      const { tip, base } = dockerTask(root, undefined, "none");
      record(root, tip, base);
      const dir = path.join(LAUNCHES(), projectKeyFor(root));
      fs.mkdirSync(dir, { recursive: true });
      fs.chmodSync(dir, 0o000);
      const r = status(root, "merge", "001-a.md");
      fs.chmodSync(dir, 0o700);
      expect(r.code).toBe(1);
      expect(r.out).toContain("could not be read");
    });
  });
});

describe("host-run files need the user's recorded answer for that commit (288)", () => {
  const SETTINGS = JSON.stringify({ hooks: { PreToolUse: [{ hooks: [{ command: "node tools/guard.js" }] }] } }) + "\n";
  const kinds: [string, string][] = [
    ["settings", ".claude/settings.json"],
    ["a runtime script", ".claude/scripts/extra.cjs"],
    ["a hook", ".claude/hooks/extra.mjs"],
    ["a skill", ".claude/skills/extra/SKILL.md"],
    ["an agent", ".claude/agents/extra.md"],
    ["a rule", ".claude/rules/extra.md"],
    ["maestro.json", ".claude/maestro.json"],
    ["the MCP config", ".mcp.json"],
    ["CLAUDE.md", "CLAUDE.md"],
    ["a tracked git hooks folder", ".githooks/pre-commit"],
    ["plugin source", "plugins/p/scripts/run.js"],
    ["a file a registered hook runs", "tools/guard.js"],
  ];
  it.each(kinds)("a branch changing %s is refused without the answer and merges with it", async (_name, rel) => {
    const root = await repo();
    write(root, ".claude/settings.json", SETTINGS);
    write(root, "tools/guard.js", "// guard\n");
    commitAll(root, "hooks");
    const content =
      rel === ".claude/maestro.json" ? read(root, rel).replace(/}\s*$/, ', "x": 1}\n') : `changed ${rel}\n`;
    const { tip, base } = dockerTask(root, {
      [rel]: rel.endsWith(".json") && rel !== ".claude/maestro.json" ? "{}\n" : content,
    });
    record(root, tip, base);
    const before = snapshot(root);
    const refused = status(root, "merge", "001-a.md");
    expect(refused.code).toBe(1);
    expect(refused.out).toContain("run in host sessions");
    expect(refused.out).toContain("host-run-change");
    expect(snapshot(root)).toEqual(before);

    const key = { project: projectKeyFor(root), epic: "e1", task: "001-a.md" };
    const asked = escalateStop(APPROVALS(), { ...key, stop: "merge", commit: tip, reason: "host-run-change" });
    expect(asked.ok).toBe(true);
    // The manager's own record never counts.
    const answered = recordUserAnswer(APPROVALS(), {
      project: key.project,
      epic: key.epic,
      keysDir: KEYS(),
      answer: {
        task: "001-a.md",
        stop: "merge",
        decision: "approved",
        answer: "Approve",
        question: `Approve the merge at commit ${tip}?`,
      },
    });
    expect(answered.ok).toBe(true);
    const merged = status(root, "merge", "001-a.md");
    expect(merged.code, merged.out).toBe(0);
    expect(noTraces()).toEqual([]);
  });

  it("a branch that renames a host-run file away is still asked about: the deletion is not hidden by rename detection", async () => {
    const root = await repo();
    write(
      root,
      ".claude/rules/r.md",
      "a rule that is long enough to be detected as a rename\nsecond line\nthird line\n"
    );
    commitAll(root, "rule");
    const { wt, tip, base } = dockerTask(root);
    void tip;
    git(wt, "mv", ".claude/rules/r.md", "notes-r.md");
    commitAll(wt, "move the rule out");
    record(root, git(root, "rev-parse", "task-001"), base);
    const before = snapshot(root);
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("host-run-change");
    expect(r.out).toContain(".claude/rules/r.md");
    expect(snapshot(root)).toEqual(before);
  });

  it("the report does not decide: a branch with ordinary source files needs no answer", async () => {
    const root = await repo();
    const { tip, base } = dockerTask(root, { "src/new.ts": "export {};\n" });
    record(root, tip, base);
    expect(status(root, "merge", "001-a.md").code).toBe(0);
  });
});

describe("the merge turn and the test record (288)", () => {
  it("one worker at a time: a second task is refused until the first is released", async () => {
    const root = await repo();
    const main = git(root, "rev-parse", "HEAD");
    expect(epic(root, "add-worker", "e1", "w1", "--task", "001-a.md").code).toBe(0);
    expect(epic(root, "add-worker", "e1", "w2", "--task", "002-b.md").code).toBe(0);
    const first = epic(root, "merge-turn", "001-a.md", "--base", main);
    expect(first.code, first.out).toBe(0);
    expect(first.out).toContain(main);
    expect(mergeTurnOf(root, "e1")).toMatchObject({ task: "001-a.md", base: main });
    const second = epic(root, "merge-turn", "002-b.md", "--base", main);
    expect(second.code).toBe(1);
    expect(second.out).toContain("001-a.md holds the merge turn");
    expect(epic(root, "merge-turn", "001-a.md", "--release").code).toBe(0);
    expect(epic(root, "merge-turn", "002-b.md", "--base", main).code).toBe(0);
  });

  it("tested refuses a branch that lacks the handed-over commit and records a run that has it", async () => {
    const root = await repo();
    const wt = path.join(tmp, "wt-001");
    git(root, "worktree", "add", "-q", "-b", "task-001", wt, "main");
    write(wt, "work.txt", "w\n");
    commitAll(wt, "work");
    expect(epic(root, "add-worker", "e1", "w1", "--task", "001-a.md").code).toBe(0);
    write(root, "src/later.txt", "later\n");
    commitAll(root, "main moves");
    const later = git(root, "rev-parse", "main");
    const noTurn = script(
      wt,
      "maestro-task-status.cjs",
      ["tested", "001-a.md"],
      { MAESTRO_WORKER_RUNTIME: "docker" },
      wt
    );
    expect(noTurn.out).toContain("you do not have the merge turn");
    // `298`: naming the base does not replace the turn in a container.
    const turnless = script(
      wt,
      "maestro-task-status.cjs",
      ["tested", "001-a.md", "--base", later],
      { MAESTRO_WORKER_RUNTIME: "docker" },
      wt
    );
    expect(turnless.code).toBe(1);
    expect(turnless.out).toContain("you do not have the merge turn");
    expect(trace("verify")).toBe(false);
    expect(epic(root, "merge-turn", "001-a.md", "--base", later).code).toBe(0);
    const lacking = script(
      wt,
      "maestro-task-status.cjs",
      ["tested", "001-a.md", "--base", later],
      { MAESTRO_WORKER_RUNTIME: "docker" },
      wt
    );
    expect(lacking.code, lacking.out).toBe(1);
    expect(lacking.out).toContain("does not contain");
    git(wt, "merge", "-q", "--no-edit", later);
    const ok = script(
      wt,
      "maestro-task-status.cjs",
      ["tested", "001-a.md", "--base", later],
      { MAESTRO_WORKER_RUNTIME: "docker" },
      wt
    );
    expect(ok.code, ok.out).toBe(0);
    expect(ok.out).toContain("recorded GREEN");
    expect(trace("verify")).toBe(true);
    const state = JSON.parse(read(root, ".claude/epics/e1/state.json")) as { tested: Record<string, TestRecord> };
    expect(state.tested["001-a.md"]).toMatchObject({
      commit: git(wt, "rev-parse", "HEAD"),
      base: later,
      result: "green",
    });
  });
});

describe("a host worker's merge skips a verification already recorded on the same code (298)", () => {
  const SKIP = "VERIFY SKIPPED";
  /** A host worker's finished task, optionally with its `tested` run done from the main checkout's session. */
  async function hostTask() {
    const root = await repo();
    const task = dockerTask(root, undefined, "none");
    setRuntimeInState(root, "host");
    return { root, ...task };
  }
  const tested = (root: string, base: string) => status(root, "tested", "001-a.md", "--base", base);
  const clearTraces = () => {
    fs.rmSync(TRACES(), { recursive: true, force: true });
    fs.mkdirSync(TRACES(), { recursive: true });
  };

  it("planHostVerify skips only on a green record with nothing else different", () => {
    const yes = planHostVerify(REC, []);
    expect(yes.skip).toBe(true);
    if (yes.skip) expect(yes.line).toContain(REC.commit);
    expect(planHostVerify(null, []).skip).toBe(false);
    expect(planHostVerify({ ...REC, result: "red" }, []).skip).toBe(false);
    expect(planHostVerify(REC, ["src/a.ts"]).skip).toBe(false);
    expect(planHostVerify(REC, null).skip).toBe(false);
  });

  it("tested records a host worker's run with no merge turn, on the task branch, and the merge then skips its own", async () => {
    const { root, tip, base } = await hostTask();
    clearTraces();
    const run = tested(root, base);
    expect(run.code, run.out).toBe(0);
    expect(run.out).toContain("recorded GREEN");
    expect(trace("verify")).toBe(true);
    expect(mergeTurnOf(root, "e1")).toBeNull();
    const state = JSON.parse(read(root, ".claude/epics/e1/state.json")) as { tested: Record<string, TestRecord> };
    expect(state.tested["001-a.md"]).toMatchObject({ commit: tip, base, result: "green" });
    // Bookkeeping that moves on the default branch meanwhile does not void the record.
    write(root, "scribe-output/notes.md", "notes\n");
    commitAll(root, "scribe output");
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain(SKIP);
    expect(r.out).toContain(tip);
    expect(trace("verify")).toBe(false);
    // The record never turns a host merge into a git-only one.
    expect(r.out).not.toContain("only git runs");
    expect(trace("hook-post-merge") || trace("hook-post-commit")).toBe(true);
  });

  it("tested on a host refuses without a base, or with one that is not on the default branch", async () => {
    const { root, tip } = await hostTask();
    const none = status(root, "tested", "001-a.md");
    expect(none.code).toBe(1);
    expect(none.out).toContain("--base");
    const own = tested(root, tip);
    expect(own.code).toBe(1);
    expect(own.out).toContain("is not a commit of the default branch");
  });

  const runs: [string, (t: { root: string; wt: string; tip: string; base: string }) => void][] = [
    ["no record", () => {}],
    ["a red record", ({ root, tip, base }) => record(root, tip, base, "red")],
    [
      "a default branch that moved in code",
      ({ root, tip, base }) => {
        record(root, tip, base);
        write(root, "src/a.txt", "changed on main\n");
        commitAll(root, "main moves");
      },
    ],
    [
      "a commit made after the recorded run",
      ({ root, wt, tip, base }) => {
        record(root, tip, base);
        write(wt, "more.txt", "m\n");
        commitAll(wt, "more");
      },
    ],
    ["a recorded commit git does not know", ({ root, base }) => record(root, "c".repeat(40), base)],
    [
      "a task in no epic",
      ({ root, tip, base }) => {
        record(root, tip, base);
        expect(epic(root, "unlink", "001-a.md").code).toBe(0);
        const file = path.join(root, ".claude", "epics", "e1", "state.json");
        const s = JSON.parse(fs.readFileSync(file, "utf8")) as { workers: unknown[] };
        fs.writeFileSync(file, JSON.stringify({ ...s, workers: [] }));
      },
    ],
  ];
  it.each(runs)("%s runs the verification after the merge", async (_name, arrange) => {
    const t = await hostTask();
    arrange(t);
    const r = status(t.root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toContain(SKIP);
    expect(r.out).toContain("VERIFY PASSED");
    expect(trace("verify")).toBe(true);
  });
});

describe("failure routing keeps its count per task and never makes a red suite approvable (288)", () => {
  const failed = (root: string, kind: string) => epic(root, "suite-failed", "--task", "001-a.md", "--kind", kind);
  it("the first worker-caused failure goes to the worker, the second red suite to the user, across new commits", async () => {
    const root = await repo();
    expect(failed(root, "worker-broke").out).toContain("goes to: WORKER");
    write(root, "src/fix.txt", "fix\n");
    commitAll(root, "a new commit");
    const second = failed(root, "worker-broke");
    expect(second.out).toContain("red suite number 2");
    expect(second.out).toContain("goes to: USER");
  });
  it("the first temporary failure is rerun, the next one goes to the user", async () => {
    const root = await repo();
    expect(failed(root, "temporary").out).toContain("goes to: RERUN");
    expect(failed(root, "temporary").out).toContain("goes to: USER");
  });
  it("a failure already on the default branch goes to the user with a proposed ticket", async () => {
    const root = await repo();
    const r = failed(root, "preexisting");
    expect(r.out).toContain("goes to: USER");
    expect(r.out).toContain("ticket");
  });
  it("approve still refuses a non-green suite, whatever the attempt count", async () => {
    const root = await repo();
    failed(root, "worker-broke");
    const KEY = { project: "p", epic: "e1", task: "001-a.md" };
    const r = approveStop(APPROVALS(), {
      ...KEY,
      stop: "merge",
      commit: "d".repeat(40),
      decision: "approved",
      facts: { suite: "red" },
    });
    expect(r).toMatchObject({ ok: false, code: "escalation", reasons: ["suite-not-green"] });
    const none = approveStop(APPROVALS(), {
      ...KEY,
      stop: "merge",
      commit: "d".repeat(40),
      decision: "approved",
      facts: {},
    });
    expect(none).toMatchObject({ ok: false, code: "escalation" });
  });
});

// ------------------------------------------------------------------------------- a task in no epic (420)

describe("a task in no epic records its run, and its merge skips the run only on the same code (420)", () => {
  const SKIP = "VERIFY SKIPPED";
  const LONE = "002-b.md";
  const loneRecord = (root: string) => path.join(root, ".claude", "maestro-tasks", "tested", "002-b.md.json");
  const loneTested = (root: string, base: string, extra: NodeJS.ProcessEnv = {}) =>
    script(root, "maestro-task-status.cjs", ["tested", LONE, "--base", base], extra);

  /** Task 002 unlinked from its epic (committed on main), then committed on task-002 in the main checkout. */
  function loneOnMain(root: string) {
    expect(epic(root, "unlink", LONE).code).toBe(0);
    commitAll(root, "unlink 002");
    git(root, "checkout", "-q", "-b", "task-002");
    write(root, "lone.txt", "l\n");
    commitAll(root, "lone work");
    return { tip: head(root), base: git(root, "rev-parse", "main") };
  }
  /** Task 002 unlinked from its epic, then committed on task-002 in its own worktree and marked done. */
  function loneInWorktree(root: string) {
    expect(epic(root, "unlink", LONE).code).toBe(0);
    commitAll(root, "unlink 002");
    const wt = path.join(tmp, "wt-lone");
    git(root, "worktree", "add", "-q", "-b", "task-002", wt, "main");
    write(wt, "lone.txt", "l\n");
    commitAll(wt, "lone work");
    expect(status(root, "done", LONE).code).toBe(0);
    return { wt, tip: git(root, "rev-parse", "task-002"), base: git(root, "rev-parse", "main") };
  }

  it("main checkout: tested records the run git-ignored and leaves the tracked state alone; the merge after switching back prints VERIFY SKIPPED", async () => {
    const root = await repo();
    const { tip, base } = loneOnMain(root);
    const stateBefore = read(root, ".claude/maestro-tasks/status.json");
    const run = loneTested(root, base);
    expect(run.code, run.out).toBe(0);
    expect(run.out).toContain("recorded GREEN");
    expect(run.out).toContain("the task is in no epic");
    expect(trace("verify")).toBe(true);
    expect(JSON.parse(fs.readFileSync(loneRecord(root), "utf8"))).toMatchObject({ commit: tip, base, result: "green" });
    expect(read(root, ".claude/maestro-tasks/status.json")).toBe(stateBefore);
    expect(git(root, "status", "--porcelain")).not.toContain("tested");
    git(root, "checkout", "-q", "main");
    expect(status(root, "done", LONE).code).toBe(0);
    fs.rmSync(TRACES(), { recursive: true, force: true });
    fs.mkdirSync(TRACES(), { recursive: true });
    const r = status(root, "merge", LONE);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain(SKIP);
    expect(r.out).toContain(tip);
    expect(trace("verify")).toBe(false);
  });

  it("worktree: tested records the run and the merge skips the suite; bookkeeping moved on main since does not void it", async () => {
    const root = await repo();
    const { tip, base } = loneInWorktree(root);
    const run = loneTested(root, base);
    expect(run.code, run.out).toBe(0);
    expect(run.out).toContain("recorded GREEN");
    expect(trace("verify")).toBe(true);
    write(root, "scribe-output/notes.md", "notes\n");
    commitAll(root, "scribe output");
    fs.rmSync(TRACES(), { recursive: true, force: true });
    fs.mkdirSync(TRACES(), { recursive: true });
    const r = status(root, "merge", LONE);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain(SKIP);
    expect(r.out).toContain(tip);
    expect(trace("verify")).toBe(false);
    expect(r.out).not.toContain("only git runs");
  });

  it("a red record runs the suite after the merge", async () => {
    const root = await repo();
    const { tip, base } = loneInWorktree(root);
    recordLoneTestRecord(root, LONE, { commit: tip, base, result: "red", at: new Date().toISOString() });
    fs.rmSync(TRACES(), { recursive: true, force: true });
    fs.mkdirSync(TRACES(), { recursive: true });
    const r = status(root, "merge", LONE);
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toContain(SKIP);
    expect(trace("verify")).toBe(true);
  });

  it("a moved default branch (code, not bookkeeping) since the green record runs the suite after the merge", async () => {
    const root = await repo();
    const { base } = loneInWorktree(root);
    expect(loneTested(root, base).code).toBe(0);
    write(root, "src/moved.txt", "m\n");
    commitAll(root, "code on main");
    fs.rmSync(TRACES(), { recursive: true, force: true });
    fs.mkdirSync(TRACES(), { recursive: true });
    const r = status(root, "merge", LONE);
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toContain(SKIP);
    expect(trace("verify")).toBe(true);
  });

  it("a missing record, and a record file that is not a record, run the suite after the merge", async () => {
    const root = await repo();
    loneInWorktree(root);
    fs.rmSync(TRACES(), { recursive: true, force: true });
    fs.mkdirSync(TRACES(), { recursive: true });
    const missing = status(root, "merge", LONE);
    expect(missing.code, missing.out).toBe(0);
    expect(missing.out).not.toContain(SKIP);
    expect(trace("verify")).toBe(true);
  });

  it("a corrupt record file never skips the suite", async () => {
    const root = await repo();
    const { tip, base } = loneInWorktree(root);
    recordLoneTestRecord(root, LONE, { commit: tip, base, result: "green", at: new Date().toISOString() });
    fs.writeFileSync(loneRecord(root), "{ not json");
    fs.rmSync(TRACES(), { recursive: true, force: true });
    fs.mkdirSync(TRACES(), { recursive: true });
    const r = status(root, "merge", LONE);
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toContain(SKIP);
    expect(trace("verify")).toBe(true);
  });

  it("a Docker task in no epic is still refused with a green lone record, and nothing runs", async () => {
    const root = await repo();
    const { tip, base } = loneInWorktree(root);
    writeLaunchRecord(launchesDir(tmp, envFor(root)), projectKeyFor(root), LONE, "docker");
    recordLoneTestRecord(root, LONE, { commit: tip, base, result: "green", at: new Date().toISOString() });
    const r = status(root, "merge", LONE);
    expect(r.code).toBe(1);
    expect(r.out).toContain("is in no epic");
    expect(r.out).not.toContain(SKIP);
    expect(noTraces()).toEqual([]);
  });

  it("a container refuses to record a run for a task in no epic, and writes no record", async () => {
    const root = await repo();
    const { base } = loneInWorktree(root);
    const run = loneTested(root, base, { MAESTRO_WORKER_RUNTIME: "docker" });
    expect(run.code).toBe(1);
    expect(run.out).toContain("belongs to no epic");
    expect(trace("verify")).toBe(false);
    expect(fs.existsSync(loneRecord(root))).toBe(false);
  });
});
