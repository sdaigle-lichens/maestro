// `346`: scripts/guard-diff-check.mjs, run for real as a child process. Fixture repositories are built in
// temp dirs with execFileSync git (the repo pattern), so each case checks the one word on stdout, the
// `guarded:` lines on stderr, and the fail-closed reason.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(here, "../../../../scripts/guard-diff-check.mjs");
const LIST_REL = ".claude/skills/guard-design/guarded-files.txt";
const REAL_LIST = fs.readFileSync(path.resolve(here, "../../../../", LIST_REL), "utf8");

let dir: string;
let home: string;

beforeEach(() => {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "gdc346-")));
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "gdc346-home-")));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(home, { recursive: true, force: true });
});

function git(args: string[], cwd = dir): string {
  return execFileSync("git", args, { cwd, env: pinnedEnv(home), encoding: "utf8" });
}

function write(rel: string, text = "x\n", root = dir) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
}

/** A repository on main with one fixture commit holding the given guarded list. */
function repo(list: string = REAL_LIST, branch = "main") {
  git(["init", "-q", "-b", branch]);
  write(LIST_REL, list);
  write("README.md", "base\n");
  git(["add", "-A"]);
  git(["commit", "-q", "-m", "fixture base"]);
}

function fixtureCommit(msg: string) {
  git(["add", "-A"]);
  git(["commit", "-q", "-m", msg]);
}

interface Check {
  edge: string;
  hits: string[];
  stderr: string;
  status: number | null;
}

function check(args: string[] = [], cwd = dir): Check {
  const r = runScript([SCRIPT, ...args], { cwd, env: pinnedEnv(home), encoding: "utf8" });
  const hits = r.stderr
    .split("\n")
    .filter((l) => l.startsWith("guarded: "))
    .map((l) => l.slice("guarded: ".length));
  return { edge: r.stdout, hits, stderr: r.stderr, status: r.status };
}

describe("guard-diff-check.mjs on a diff (346)", () => {
  it("counts every guard surface the list names, uncommitted or untracked, and not the unguarded files beside them", () => {
    repo();
    const guarded = [
      "apps/maestro/src/core/approval-guard.ts",
      "apps/maestro/src/core/fork-template.ts",
      "apps/maestro/src/core/manager-approval.ts",
      "apps/maestro/src/core/human-review-gate.ts",
      "apps/maestro/src/core/worker-question-filing.ts",
      "plugins/maestro/scripts/maestro-channel-write-guard.js",
      "plugins/maestro/scripts/maestro-review-gate.cjs",
    ];
    const unguarded = [
      "apps/maestro/src/core/seed.ts",
      "plugins/maestro/scripts/maestro-workflow-drift.cjs",
      "plugins/maestro/scripts/lib/maestro-session.cjs",
      "scripts/other.mjs",
    ];
    for (const f of [...guarded, ...unguarded]) write(f);
    const out = check();
    expect(out.edge).toBe("cold-review\n");
    expect(out.hits.sort()).toEqual([...guarded].sort());
    expect(out.status).toBe(0);
  });

  it("the real list covers every guard and gate module and plugin gate script the review named (fails open if one is missing)", () => {
    repo();
    const named = [
      "apps/maestro/src/core/worker-question-gate.ts",
      "apps/maestro/src/core/manager-question-gate.ts",
      "apps/maestro/src/core/rebase-guard.ts",
      "apps/maestro/src/core/landing-guards.ts",
      "apps/maestro/src/core/gate-project.ts",
      "apps/maestro/src/core/hook-delivery.ts",
      "plugins/maestro/scripts/maestro-step1-gates.cjs",
      "plugins/maestro/scripts/maestro-step4-gate.cjs",
      "plugins/maestro/scripts/maestro-epic.cjs",
      "apps/maestro/src/core/protected-plugin.ts",
      "apps/maestro/src/core/hook-arbitration.ts",
      "apps/maestro/src/core/worker-runtime.ts",
      "apps/maestro/src/core/worker-image-inputs.ts",
      "apps/maestro/src/core/worktree-footprint.ts",
      "apps/maestro/src/core/installed-plugins.ts",
      "apps/maestro/src/core/user-settings-files.ts",
      "plugins/maestro/scripts/maestro-advance-branch.cjs",
      "plugins/maestro/scripts/maestro-sandbox-allow.cjs",
      "plugins/maestro/scripts/maestro-task-status.cjs",
      "plugins/maestro/scripts/maestro-worker-runtime.cjs",
    ];
    for (const f of named) {
      git(["checkout", "-q", "-B", "probe", "main"]);
      write(f);
      const out = check();
      expect(out.edge, f).toBe("cold-review\n");
      expect(out.hits, f).toEqual([f]);
      fs.rmSync(path.join(dir, f));
    }
  });

  it("a diff touching the code-built plan (plan.ts) selects the cold review, as do the other plan writers (352)", () => {
    repo();
    const planWriters = [
      "apps/maestro/src/core/plan.ts",
      "apps/maestro/src/core/next-action.ts",
      "apps/maestro/src/core/handback-judge.ts",
      "apps/maestro/src/core/success-path.ts",
      "plugins/maestro/scripts/maestro-next-action.js",
      "plugins/maestro/scripts/maestro-set-session-workflow.cjs",
    ];
    for (const f of planWriters) {
      git(["checkout", "-q", "-B", "probe", "main"]);
      write(f, "changed\n");
      const out = check();
      expect(out.edge, f).toBe("cold-review\n");
      expect(out.hits, f).toEqual([f]);
      expect(out.status, f).toBe(0);
      fs.rmSync(path.join(dir, f));
    }
    git(["checkout", "-q", "-B", "committed", "main"]);
    write("apps/maestro/src/core/plan.ts", "changed\n");
    fixtureCommit("plan change");
    const committed = check(["main..HEAD"]);
    expect(committed.edge).toBe("cold-review\n");
    expect(committed.hits).toEqual(["apps/maestro/src/core/plan.ts"]);
  });

  it("prints skip, with nothing on stderr, when only unguarded files changed", () => {
    repo();
    write("apps/maestro/src/core/seed.ts", "changed\n");
    write("plugins/maestro/scripts/maestro-workflow-drift.cjs");
    const out = check();
    expect(out.edge).toBe("skip\n");
    expect(out.stderr).toBe("");
    expect(out.status).toBe(0);
  });

  it("a guarded change committed on a branch is found by a base..HEAD range and by the no-argument fork point", () => {
    repo();
    git(["checkout", "-q", "-b", "feature"]);
    write("apps/maestro/src/core/repl-code.ts", "changed\n");
    fixtureCommit("guard change");
    expect(check(["main..HEAD"]).edge).toBe("cold-review\n");
    const noArg = check();
    expect(noArg.edge).toBe("cold-review\n");
    expect(noArg.hits).toEqual(["apps/maestro/src/core/repl-code.ts"]);
  });

  it("a committed unguarded change on the branch is skipped by both forms", () => {
    repo();
    git(["checkout", "-q", "-b", "feature"]);
    write("apps/maestro/src/core/seed.ts", "changed\n");
    fixtureCommit("unguarded change");
    expect(check(["main..HEAD"]).edge).toBe("skip\n");
    expect(check().edge).toBe("skip\n");
  });

  it("a staged rename counts both sides: a guard moved out of its path, and an unguarded file moved onto one", () => {
    repo();
    write("apps/maestro/src/core/approval-guard.ts");
    write("apps/maestro/src/core/seed.ts");
    fixtureCommit("add files");
    git(["mv", "apps/maestro/src/core/approval-guard.ts", "apps/maestro/src/core/moved.ts"]);
    git(["mv", "apps/maestro/src/core/seed.ts", "apps/maestro/src/core/repl-code.ts"]);
    const out = check();
    expect(out.edge).toBe("cold-review\n");
    expect(out.hits.sort()).toEqual(["apps/maestro/src/core/approval-guard.ts", "apps/maestro/src/core/repl-code.ts"]);
  });

  it("the list's * stays inside one path segment, ** crosses segments, and # lines are comments", () => {
    repo(["# docs/**/note.md", "docs/**/guard*.md", "src/*.ts", ""].join("\n"));
    for (const f of ["docs/a/b/guard-1.md", "docs/a/note.md", "docs/guard-top.md", "src/a.ts", "src/d/b.ts"]) write(f);
    const out = check();
    expect(out.edge).toBe("cold-review\n");
    expect(out.hits.sort()).toEqual(["docs/a/b/guard-1.md", "src/a.ts"]);
  });
});

describe("guard-diff-check.mjs fails closed (346)", () => {
  beforeEach(() => {
    if (!fs.existsSync(path.join(dir, ".git"))) git(["init", "-q", "-b", "main"]);
    write(LIST_REL, "apps/maestro/src/core/approval-guard.ts\n");
    write("apps/maestro/src/core/seed.ts", "changed\n");
  });

  it("a missing guarded list prints cold-review with the reason, even for an unguarded change", () => {
    fs.rmSync(path.join(dir, LIST_REL));
    const out = check();
    expect(out.edge).toBe("cold-review\n");
    expect(out.stderr).toContain("failing closed");
    expect(out.status).toBe(0);
  });

  it("a list with no path in it prints cold-review, and says the list lists no file", () => {
    write(LIST_REL, "# only a comment\n\n");
    const out = check();
    expect(out.edge).toBe("cold-review\n");
    expect(out.stderr).toContain("lists no file");
  });

  it("an unknown revision prints cold-review, never skip", () => {
    const out = check(["no-such-rev..HEAD"]);
    expect(out.edge).toBe("cold-review\n");
    expect(out.stderr).toContain("failing closed");
  });

  it("with no argument and no main or master branch to take the fork point from, prints cold-review", () => {
    const out = check();
    expect(out.edge).toBe("cold-review\n");
    expect(out.stderr).toContain("no main or master branch");
  });

  it("a malformed or option-like range, or more than one argument, prints cold-review and writes no file", () => {
    const pwned = path.join(dir, "pwned.txt");
    for (const args of [[`--output=${pwned}..HEAD`], ["HEAD"], ["..HEAD"], ["main..HEAD", "main..HEAD"]]) {
      const out = check(args);
      expect(out.edge, JSON.stringify(args)).toBe("cold-review\n");
    }
    expect(fs.existsSync(pwned)).toBe(false);
  });

  it("run outside any repository prints cold-review", () => {
    const outside = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "gdc346-out-")));
    try {
      const out = check([], outside);
      expect(out.edge).toBe("cold-review\n");
      expect(out.stderr).toContain("failing closed");
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});
