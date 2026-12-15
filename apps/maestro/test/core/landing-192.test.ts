// `192`: landing a done task, through the REAL installed commands (maestro-task-status.cjs,
// maestro-epic.cjs) against real git repos and worktrees under os.tmpdir(): auto-commit paths, the
// lock wait, regenerating conflicted generated files, and the landing record. HOME pinned and the
// session id always deleted, as in the other CLI tests. Nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig, readConfig } from "../../src/core/config.js";
import { globToRegExp, resolveLandingSettings, waitForLocks } from "../../src/core/landing.js";
import { mergeTaskTrackers } from "../../src/core/landing-guards.js";
import { seedMissingSkillLists } from "../../src/core/seed.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript, runScriptOrThrow } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const AUTO_SUBJECT = "chore: commit generated files left in the main checkout before a task merge";
const BUILD = "cat src/*.txt > gen/out.txt";
const PR = "https://example.test/pr/7";

// The repository's own .claude/maestro.json: the code-graph landing settings (task 192 round 7).
function repoLanding(): Record<string, unknown> {
  const cfg = JSON.parse(fs.readFileSync(new URL("../../../../.claude/maestro.json", import.meta.url), "utf8"));
  return cfg.landing;
}

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-192-")));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function env(root: string): NodeJS.ProcessEnv {
  const e: NodeJS.ProcessEnv = {
    ...pinnedEnv(tmp),
    CLAUDE_PROJECT_DIR: root,
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@t",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@t",
  };
  delete e.MAESTRO_WORKER_RUNTIME;
  delete e.CLAUDE_CODE_SESSION_ID;
  return e;
}

function run(root: string, script: string, args: string[]) {
  const res = runScript([path.join(root, ".claude", "scripts", script), ...args], {
    cwd: root,
    encoding: "utf8",
    env: env(root),
  });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}
const status = (root: string, ...args: string[]) => run(root, "maestro-task-status.cjs", args);
const epic = (root: string, ...args: string[]) => run(root, "maestro-epic.cjs", args);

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

type Tracker = Record<string, { status: string; unmerged?: boolean; landing?: Record<string, string> }>;
const tracker = (root: string): Tracker => JSON.parse(read(root, ".claude/maestro-tasks/status.json"));

const LANDING = {
  auto_commit_paths: ["notes/**"],
  lock_files: [".lock/refresh"],
  lock_timeout_seconds: 20,
  regenerate: [{ paths: ["gen/**"], command: BUILD }],
};

/** An installed project on `main` with 001 (no blocker) and 002 (blocked by 001), all committed. */
async function installed(landing: object = LANDING): Promise<string> {
  return fromTemplate(JSON.stringify(landing), path.join(tmp, "repo"), async (root) => {
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "reports.sqlite"),
      path.join(path.dirname(root), "tags.sqlite"),
      path.join(path.dirname(root), "handoffs.sqlite")
    );
    const cfg = JSON.parse(read(root, ".claude/maestro.json"));
    write(root, ".claude/maestro.json", JSON.stringify({ ...cfg, landing }, null, 2));
    write(root, "app.txt", "app\n");
    write(root, "notes/n.md", "note\n");
    write(root, "src/a.txt", "a\n");
    write(root, "gen/out.txt", "a\n");
    write(root, ".claude/maestro-tasks/001-a.md", "# A\n\n## Blocked by\n\nNone\n");
    write(root, ".claude/maestro-tasks/002-b.md", "# B\n\n## Blocked by\n\n- `001-a.md`\n");
    expect(status(root, "sync").code).toBe(0);
    commitAll(root, "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
}

/** Task 001 committed on task-001 in its own worktree, then marked done from the main checkout. */
function finished(root: string, files: Record<string, string> = { "work.txt": "w\n" }): string {
  const wt = path.join(tmp, "wt-001");
  git(root, "worktree", "add", "-q", "-b", "task-001", wt, "main");
  for (const [rel, content] of Object.entries(files)) write(wt, rel, content);
  commitAll(wt, "work");
  const done = status(root, "done", "001-a.md");
  expect(done.code, done.out).toBe(0);
  return wt;
}

/** Both sides add their own source and rebuild gen/out.txt, so only the generated file conflicts. */
function generatedConflict(root: string, extra: Record<string, string> = {}): string {
  const wt = finished(root, { "src/b.txt": "b\n", "gen/out.txt": "a\nb\n", ...extra });
  write(root, "src/c.txt", "c\n");
  write(root, "gen/out.txt", "a\nc\n");
  for (const rel of Object.keys(extra)) write(root, rel, "main side\n");
  git(root, "add", "src", "gen", ...Object.keys(extra));
  git(root, "commit", "-q", "-m", "main work");
  return wt;
}

const head = (root: string) => git(root, "rev-parse", "HEAD");

// `209`: the tracker a claim or `done` left modified is committed first, as its own bookkeeping
// commit; this is the commit below it (or `sha` itself when there is none).
const belowBookkeeping = (root: string, sha: string) =>
  git(root, "log", "-1", "--format=%s", sha).startsWith("chore: bookkeeping before merging")
    ? git(root, "rev-parse", `${sha}^`)
    : sha;
const dirty = (root: string) => git(root, "status", "--porcelain", "--untracked-files=no", "--", ".", ":!.claude");

describe("merge: auto-commit paths", () => {
  it("commits only those paths, as one separate chore commit, then merges", async () => {
    const root = await installed();
    finished(root);
    write(root, "notes/n.md", "changed by a tool\n");
    const before = head(root);

    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    const chore = git(root, "rev-parse", "HEAD~1^1");
    expect(git(root, "log", "-1", "--format=%s", chore)).toBe(AUTO_SUBJECT);
    expect(belowBookkeeping(root, git(root, "rev-parse", `${chore}^`))).toBe(before);
    expect(git(root, "show", "--name-only", "--format=", chore)).toBe("notes/n.md");
    expect(read(root, "work.txt")).toBe("w\n");
    expect(dirty(root)).toBe("");
    expect(tracker(root)["001-a.md"]!.landing).toMatchObject({
      result: "merged",
      sha: git(root, "rev-parse", "HEAD~1"),
    });
  });

  it("refuses any other tracked change, lists it, makes no commit and records the refusal", async () => {
    const root = await installed();
    finished(root);
    write(root, "notes/n.md", "changed by a tool\n");
    write(root, "app.txt", "user edit\n");
    const before = head(root);

    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("app.txt");
    expect(head(root)).toBe(before);
    expect(read(root, "notes/n.md")).toBe("changed by a tool\n");
    expect(tracker(root)["001-a.md"]!.landing!.result).toBe("refused");
    expect(tracker(root)["001-a.md"]!.landing!.reason).toBeTruthy();
  });

  it("makes no commit when a later precondition refuses", async () => {
    const root = await installed();
    const wt = finished(root);
    write(wt, "uncommitted.txt", "x\n");
    write(root, "notes/n.md", "changed by a tool\n");
    const before = head(root);

    expect(status(root, "merge", "001-a.md").code).toBe(1);
    expect(head(root)).toBe(before);
    expect(dirty(root)).toContain("notes/n.md");
  });

  it("takes the chore commit back when the merge then conflicts", async () => {
    const root = await installed();
    finished(root, { "app.txt": "branch\n" });
    write(root, "app.txt", "main\n");
    commitAll(root, "main edit");
    write(root, "notes/n.md", "changed by a tool\n");
    const before = head(root);

    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(1);
    expect(r.out).toContain("CONFLICT");
    expect(head(root)).toBe(before);
    expect(read(root, "notes/n.md")).toBe("changed by a tool\n");
  });
});

describe("merge: waiting for a lock", () => {
  it("says what it waits for and proceeds once the lock is released", async () => {
    const root = await installed();
    finished(root);
    write(root, ".lock/refresh", "");
    const lock = path.join(root, ".lock", "refresh");
    // Released once the merge says it waits, not after a fixed time: on a loaded machine the merge can
    // take longer than any such time to reach its lock check, and would then find nothing to wait for.
    const proc = spawn(
      "node",
      [path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), "merge", "001-a.md"],
      { cwd: root, env: env(root), stdio: ["ignore", "pipe", "pipe"] }
    );
    const r = { code: -1, out: "" };
    for (const stream of [proc.stdout, proc.stderr])
      stream.on("data", (d: Buffer) => {
        r.out += d.toString();
        if (r.out.includes("waiting up to")) fs.rmSync(lock, { force: true });
      });
    r.code = await new Promise<number>((resolve) => proc.once("close", (code) => resolve(code ?? -1)));
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/waiting up to 20s/);
    expect(r.out).toContain(lock);
    expect(fs.existsSync(path.join(root, "work.txt"))).toBe(true);
  });

  it("refuses after the timeout, naming the lock, and changes nothing", async () => {
    // 0 s: the deadline has passed before the first check, so the refusal comes with no real wait.
    const root = await installed({ ...LANDING, lock_timeout_seconds: 0 });
    finished(root);
    write(root, ".lock/refresh", "");
    write(root, "notes/n.md", "changed by a tool\n");
    const before = head(root);

    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain(path.join(root, ".lock", "refresh"));
    expect(head(root)).toBe(before);
    expect(tracker(root)["001-a.md"]!.landing!.result).toBe("refused");
  });

  it("names the holder from code-graph's JSON lock, and is unchanged for anything else", () => {
    const run = (read: (() => string | undefined) | undefined) => {
      const lines: string[] = [];
      let clock = 0;
      waitForLocks({
        files: ["/l"],
        timeoutSeconds: 0,
        exists: () => true,
        read,
        now: () => clock++,
        sleep: () => {},
        log: (l) => lines.push(l),
      });
      return lines[0]!;
    };
    const plain = "waiting up to 0s for 1 lock file(s) to be released: /l";
    const lock = (o: object) =>
      JSON.stringify({
        token: "t",
        kind: "unattended update",
        startedAt: "2026-12-06T10:00:00Z",
        pid: 42,
        concepts: [],
        ...o,
      });
    expect(run(() => lock({ concepts: ["a", "b"] }))).toBe(
      plain + " (/l held by unattended update, pid 42, started 2026-12-06T10:00:00Z, concepts: a, b)"
    );
    expect(run(() => lock({}))).toBe(plain + " (/l held by unattended update, pid 42, started 2026-12-06T10:00:00Z)");
    expect(run(() => "0123abcd-bare-token")).toBe(plain);
    expect(run(undefined)).toBe(plain);
    expect(run(() => "{ not json")).toBe(plain);
    expect(run(() => "")).toBe(plain);
    expect(
      run(() => {
        throw new Error("gone");
      })
    ).toBe(plain);
  });

  it("gives up exactly at the deadline", () => {
    let clock = 0;
    const slept: number[] = [];
    const r = waitForLocks({
      files: ["/l"],
      timeoutSeconds: 2.5,
      exists: () => true,
      now: () => clock,
      sleep: (ms) => {
        slept.push(ms);
        clock += ms;
      },
      log: () => {},
    });
    expect(r).toEqual({ ok: false, held: ["/l"] });
    expect(slept).toEqual([1000, 1000, 500]);
  });
});

describe("rebase", () => {
  it("rebuilds a conflict confined to generated paths and finishes the rebase", async () => {
    const root = await installed();
    const wt = generatedConflict(root);

    const r = status(root, "rebase", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(wt, "gen/out.txt")).toBe("a\nb\nc\n");
    expect(git(wt, "branch", "--show-current")).toBe("task-001");
    expect(git(wt, "status", "--porcelain", "--untracked-files=no")).toBe("");
    git(wt, "merge-base", "--is-ancestor", "main", "HEAD");
  });

  it("stops on any other conflict, lists the files and leaves the rebase in progress", async () => {
    const root = await installed();
    const wt = generatedConflict(root, { "app.txt": "branch side\n" });

    const r = status(root, "rebase", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("rebase STOPPED");
    expect(r.out).toContain("app.txt");
    expect(git(wt, "diff", "--name-only", "--diff-filter=U").split("\n")).toEqual(["app.txt", "gen/out.txt"]);
    // A second call does not start over on top of the stopped one.
    expect(status(root, "rebase", "001-a.md").out).toContain("already stopped");
  });

  it("stops when the regenerate command fails", async () => {
    const root = await installed({ ...LANDING, regenerate: [{ paths: ["gen/**"], command: "exit 3" }] });
    generatedConflict(root);

    const r = status(root, "rebase", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("rebase STOPPED");
    expect(r.out).toContain("gen/out.txt");
  });
});

describe("merge: conflicts on generated paths", () => {
  it("regenerates them and completes the merge", async () => {
    const root = await installed();
    generatedConflict(root);

    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(read(root, "gen/out.txt")).toBe("a\nb\nc\n");
    expect(git(root, "rev-list", "--parents", "-n", "1", "HEAD~1").split(" ")).toHaveLength(3);
    expect(dirty(root)).toBe("");
  });

  it("aborts when another file conflicts too, leaving the branch tip and worktree", async () => {
    const root = await installed();
    const wt = generatedConflict(root, { "app.txt": "branch side\n" });
    const before = head(root);

    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("app.txt");
    expect(head(root)).toBe(before);
    expect(dirty(root)).toBe("");
    expect(fs.existsSync(wt)).toBe(true);
    expect(tracker(root)["001-a.md"]!.landing!.result).toBe("refused");
  });
});

describe("land-result and mark-merged", () => {
  async function prOpened() {
    const root = await installed();
    const wt = finished(root);
    const prHead = git(wt, "rev-parse", "HEAD");
    const r = status(root, "land-result", "001-a.md", "pr-opened", PR, "--head", prHead.slice(0, 10));
    expect(r.code, r.out).toBe(0);
    return { root, wt, prHead };
  }

  it("records the pull request, keeps dependents waiting outside an epic, and survives a sync", async () => {
    const { root, prHead } = await prOpened();
    expect(status(root, "sync").code).toBe(0);
    const t = tracker(root);
    expect(t["001-a.md"]!.landing).toMatchObject({ result: "pr-opened", url: PR, head: prHead });
    expect(t["002-b.md"]!.status).toBe("blocked");
  });

  it("is printed by epic show and ready, with what the dependent waits on", async () => {
    const { root } = await prOpened();
    expect(epic(root, "create", "e").code).toBe(0);
    expect(epic(root, "link", "e", "001-a.md", "002-b.md").code).toBe(0);
    for (const command of ["show", "ready"]) {
      const out = epic(root, command, "e").out;
      expect(out, command).toContain("pr-opened");
      expect(out, command).toContain(`waiting on merge: PR ${PR} open`);
    }
  });

  it("mark-merged refuses until the PR head is on the local default branch", async () => {
    const { root } = await prOpened();
    const r = status(root, "mark-merged", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain(PR);
    expect(tracker(root)["001-a.md"]!.landing!.result).toBe("pr-opened");

    git(root, "stash", "-q");
    git(root, "merge", "-q", "--no-ff", "-m", "pr", "task-001");
    git(root, "stash", "pop", "-q");
    const ok = status(root, "mark-merged", "001-a.md");
    expect(ok.code, ok.out).toBe(0);
    expect(tracker(root)["001-a.md"]!.landing!.result).toBe("merged");
    expect(tracker(root)["002-b.md"]!.status).toBe("ready");
  });

  it("accepts --merged-as for a squashed PR only when that commit is on the default branch", async () => {
    const { root, wt } = await prOpened();
    write(wt, "later.txt", "x\n");
    commitAll(wt, "not on main");
    const offBranch = git(wt, "rev-parse", "HEAD");
    write(root, "work.txt", "w\n");
    git(root, "add", "work.txt");
    git(root, "commit", "-q", "-m", "squashed");
    const squashed = head(root);

    expect(status(root, "mark-merged", "001-a.md").code).toBe(1);
    for (const bad of [offBranch, "main", "0000000000", ""]) {
      expect(status(root, "mark-merged", "001-a.md", "--merged-as", bad).code, bad).toBe(1);
    }
    expect(tracker(root)["001-a.md"]!.landing!.result).toBe("pr-opened");
    const ok = status(root, "mark-merged", "001-a.md", "--merged-as", squashed);
    expect(ok.code, ok.out).toBe(0);
    expect(tracker(root)["001-a.md"]!.landing).toMatchObject({ result: "merged", sha: squashed });
  });

  it("rejects a bad URL, head or task state and writes nothing", async () => {
    const root = await installed();
    const wt = finished(root);
    const sha = git(wt, "rev-parse", "HEAD");
    const before = read(root, ".claude/maestro-tasks/status.json");
    for (const args of [
      ["001-a.md", "merged", PR, "--head", sha],
      ["001-a.md", "pr-opened", "not-a-url", "--head", sha],
      ["001-a.md", "pr-opened", PR],
      ["001-a.md", "pr-opened", PR, "--head", "main"],
      ["001-a.md", "pr-opened", PR, "--head", "0000000000"],
      ["002-b.md", "pr-opened", PR, "--head", sha],
    ]) {
      expect(status(root, "land-result", ...args).code, args.join(" ")).toBe(1);
    }
    expect(read(root, ".claude/maestro-tasks/status.json")).toBe(before);
  });
});

describe("tracker merge", () => {
  it("keeps the newest landing record", () => {
    const entry = (result: string, at: string) => ({
      "001-a.md": { status: "done", blockedBy: [], landing: { result, reason: "r", sha: "abcdef1", at } },
    });
    const older = entry("refused", "2026-01-01T00:00:00.000Z");
    const newer = entry("merged", "2026-02-01T00:00:00.000Z");
    const base = { "001-a.md": { status: "done", blockedBy: [] } };
    for (const [ours, theirs] of [
      [older, newer],
      [newer, older],
    ] as const) {
      expect(JSON.stringify(mergeTaskTrackers(base, ours, theirs))).toContain("2026-02-01");
      expect(JSON.stringify(mergeTaskTrackers(base, ours, theirs))).not.toContain("2026-01-01");
    }
  });
});

describe("landing settings", () => {
  it("drops unusable values instead of failing", () => {
    expect(resolveLandingSettings(null)).toEqual({
      autoCommitPaths: [],
      neverCommitPaths: [],
      lockFiles: [],
      lockTimeoutSeconds: 90,
      regenerate: [],
      worktreeTeardown: null,
    });
    expect(
      resolveLandingSettings({
        landing: {
          auto_commit_paths: ["a/**", "/abs", "../up", 3, ""],
          lock_files: "x",
          lock_timeout_seconds: -1,
          regenerate: [{ paths: ["g"] }, { command: "c" }, { paths: ["./g"], command: " c " }],
        },
      })
    ).toEqual({
      autoCommitPaths: ["a/**"],
      neverCommitPaths: [],
      lockFiles: [],
      lockTimeoutSeconds: 90,
      regenerate: [{ paths: ["g"], command: "c" }],
      worktreeTeardown: null,
    });
  });

  it.each([
    ["gen/**", "gen/a/b.json", true],
    ["gen/**", "generated/a.json", false],
    ["gen/*.json", "gen/a/b.json", false],
    ["a/**/S.md", "a/S.md", true],
    ["a/*/S.md", "a/b/S.md", true],
    ["a/*/S.md", "a/S.md", false],
    ["a.b", "axb", false],
  ])("glob %s against %s is %s", (glob, file, expected) => {
    expect(globToRegExp(glob).test(file)).toBe(expected);
  });
});

describe("the landing_skill setting", () => {
  const BUILT_IN = "maestro:land-the-task";
  const seed = (cfg: object) => seedMissingSkillLists({ ...defaultish, ...cfg });

  it("moves a listed built-in landing skill out of the end skills, once", () => {
    const first = seed({ start_skills: {}, end_skills: { maestro: ["x", BUILT_IN] } });
    expect(first.changed).toBe(true);
    expect(first.seeded.landingSkillMigrated).toBe(BUILT_IN);
    expect(first.config.landing_skill).toBe(BUILT_IN);
    expect(first.config.end_skills?.maestro).toEqual(["x"]);
    expect(seedMissingSkillLists(first.config).changed).toBe(false);
  });

  it("gives an existing project that never listed it no landing skill", () => {
    const r = seed({ start_skills: {}, end_skills: { maestro: ["x"] } });
    expect(r.changed).toBe(false);
    expect(r.config).not.toHaveProperty("landing_skill");
  });

  it("survives a config write, explicit none included, and leaves the landing block alone", () => {
    const root = path.join(tmp, "slice");
    fs.mkdirSync(root, { recursive: true });
    writeConfig(root, defaultish);
    const cfg = JSON.parse(read(root, ".claude/maestro.json"));
    write(root, ".claude/maestro.json", JSON.stringify({ ...cfg, landing_skill: null, landing: LANDING }));
    writeConfig(root, readConfig(root)!);
    const after = JSON.parse(read(root, ".claude/maestro.json"));
    expect(after.landing_skill).toBeNull();
    expect(after.landing).toEqual(LANDING);
  });

  it.each([
    [{ landing_skill: "my:land", end_skills: { maestro: ["x"] } }, ["x", "my:land"]],
    [{ end_skills: { maestro: [BUILT_IN, "x"] } }, ["x", BUILT_IN]],
  ])("is printed once, after the other end skills (%j)", (cfg, order) => {
    const root = path.join(tmp, "end");
    write(root, ".claude/maestro.json", JSON.stringify({ version: 3, ...cfg }));
    const script = path.join(PLUGIN_ROOT, "scripts", "maestro-end-skills.cjs");
    const out = runScriptOrThrow([script], { encoding: "utf8", env: env(root) });
    const at = order.map((id) => out.indexOf(id));
    expect(at[0]).toBeGreaterThanOrEqual(0);
    expect(at[1]).toBeGreaterThan(at[0]!);
    expect(out.split(order[1]!)).toHaveLength(2);
  });
});

describe("this repo's landing settings name the code-graph paths", () => {
  it("auto-commits the code-graph output and config", () => {
    const paths = repoLanding().auto_commit_paths as string[];
    expect(paths).toContain("scribe-output/**");
    expect(paths).toContain("scribe.config.json");
  });

  it("never commits the head file, and it is also covered by the auto-commit glob (so it must be the never-commit one)", () => {
    expect(repoLanding().never_commit_paths).toEqual(["scribe-output/.update-skills.head"]);
    const auto = repoLanding().auto_commit_paths as string[];
    expect(auto.some((glob) => glob === "scribe-output/**")).toBe(true);
  });

  it("waits on the refresh lock with a bounded timeout", () => {
    expect(repoLanding().lock_files).toEqual(["scribe-output/.refresh-skills.lock"]);
    expect(repoLanding().lock_timeout_seconds).toBeGreaterThan(0);
  });

  it("regenerates the AST output with a non-empty command", () => {
    const rules = repoLanding().regenerate as Array<{ paths: string[]; command: string }>;
    const rule = rules.find((r) => r.paths.includes("scribe-output/*.ast.json"));
    expect(rule, "a regenerate rule for scribe-output/*.ast.json").toBeDefined();
    expect(rule!.command.trim().length).toBeGreaterThan(0);
  });
});
