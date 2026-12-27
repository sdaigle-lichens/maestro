// `212`: landing asks for one approval. Through the REAL installed commands (maestro-task-status.cjs,
// maestro-epic.cjs) against real git repos and worktrees under os.tmpdir(): the read-only merge-plan report,
// the steps it prints run as one line, the landing record's own commit, a merge the sandbox blocks leaving
// no stray files, and a verification run printed short. Nothing is mocked.

import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { isBookkeepingPath } from "../../src/core/landing-guards.js";
import { projectKeyFor } from "../../src/core/manager-approval.js";
import { launchesDir, writeLaunchRecord } from "../../src/core/merge-trust.js";
import { summarizeVerifyOutput } from "../../src/core/verify-command.js";
import { renderRuntime } from "../../src/core/runtime-instructions.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";
import {
  darwinScratchParents,
  makeScratchObjects,
  protectedCommandFor,
  verifiedCheckouts,
} from "../../src/core/protected-plugin.js";
import { recordInstalledPlugin } from "../helpers/protected-copy.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const TRACKER = ".claude/maestro-tasks/status.json";
const RECORD_SUBJECT = "chore: record landing of 001-a.md";

let tmp: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-212-")));
});
afterEach(() => {
  execFileSync("chmod", ["-R", "u+w", tmp]);
  fs.rmSync(tmp, { recursive: true, force: true });
});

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
function script(root: string, name: string, ...args: string[]) {
  const res = runScript([path.join(root, ".claude", "scripts", name), ...args], {
    cwd: root,
    encoding: "utf8",
    env: env(root),
  });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}
const status = (root: string, ...args: string[]) => script(root, "maestro-task-status.cjs", ...args);
const epic = (root: string, ...args: string[]) => script(root, "maestro-epic.cjs", ...args);
function bash(root: string, command: string) {
  const res = spawnSync("bash", ["-c", command], { cwd: root, encoding: "utf8", env: env(root) });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}
function write(root: string, rel: string, content: string) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
const read = (root: string, rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const exists = (root: string, rel: string) => fs.existsSync(path.join(root, rel));
const commitAll = (cwd: string, message: string) => {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", message);
};
const head = (root: string) => git(root, "rev-parse", "HEAD");
const porcelain = (root: string) => git(root, "status", "--porcelain", "--untracked-files=all");
const objects = (root: string) => git(root, "count-objects", "-v");

async function installed(): Promise<string> {
  return fromTemplate("installed", path.join(tmp, "repo"), async (root) => {
    git(root, "init", "-q", "-b", "main");
    // The identity the merge code commits with (its own `git commit`, bookkeeping and landing record), kept in the
    // repo's own config: every worktree of this fixture shares it, so it holds without a global identity.
    git(root, "config", "user.email", "t@t");
    git(root, "config", "user.name", "t");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "reports.sqlite"),
      path.join(path.dirname(root), "tags.sqlite"),
      path.join(path.dirname(root), "handoffs.sqlite")
    );
    write(root, "app.txt", "one\ntwo\nthree\n");
    write(root, "src/a.txt", "a\n");
    write(root, ".claude/maestro-tasks/001-a.md", "# A\n\n## Blocked by\n\nNone\n");
    write(root, ".claude/maestro-tasks/002-b.md", "# B\n\n## Blocked by\n\nNone\n");
    write(root, ".claude/epics/other/state.json", "{}\n");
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

interface Step {
  n: number;
  kind: string;
  blocked: boolean;
  separate: boolean;
  command: string;
}
function planOf(root: string) {
  const r = status(root, "merge-plan", "001-a.md");
  expect(r.code, r.out).toBe(0);
  const lines = r.out.split("\n");
  const steps: Step[] = lines.flatMap((l) => {
    const m = /^STEP (\d+) (\S+)( SANDBOX-BLOCKED)?( SEPARATE)?: (.*)$/.exec(l);
    return m ? [{ n: +m[1]!, kind: m[2]!, blocked: !!m[3], separate: !!m[4], command: m[5]! }] : [];
  });
  return { out: r.out, lines, verdict: lines[0]!.split(" ")[1], steps };
}
/** The one line the skill hands over: every joinable step's command, joined with &&. */
const joined = (steps: Step[]) =>
  steps
    .filter((s) => !s.separate)
    .map((s) => s.command)
    .join(" && ");

function readOnly(root: string, fn: () => void) {
  const before = {
    head: head(root),
    porcelain: porcelain(root),
    objects: objects(root),
    stash: git(root, "stash", "list"),
    refs: git(root, "for-each-ref"),
  };
  fn();
  expect({
    head: head(root),
    porcelain: porcelain(root),
    objects: objects(root),
    stash: git(root, "stash", "list"),
    refs: git(root, "for-each-ref"),
  }).toEqual(before);
}

describe("merge-plan classifies each local change and writes nothing (212)", () => {
  it("a clean checkout is READY with the merge as its only step", async () => {
    const root = await installed();
    finished(root);
    readOnly(root, () => {
      const p = planOf(root);
      expect(p.verdict).toBe("READY");
      expect(p.steps.map((s) => s.kind)).toEqual(["merge"]);
      expect(p.steps[0]!.blocked).toBe(false);
      // 289: the merge is named with its project folder (no protected copy is recorded in this HOME, so the
      // script runs from the checkout's own folder; a host merge is never sandbox-excluded).
      expect(p.steps[0]!.command).toMatch(/maestro-task-status\.cjs --project \S+ merge 001-a\.md$/);
    });
  });

  it("a differing change is set aside in a named stash and restored after the merge", async () => {
    const root = await installed();
    finished(root, { "app.txt": "ONE\ntwo\nthree\n" });
    write(root, "app.txt", "one\ntwo\nTHREE\n");
    readOnly(root, () => {
      const p = planOf(root);
      expect(p.verdict).toBe("NEEDS");
      expect(p.lines).toContain("SET-ASIDE app.txt -- different from task-001's copy");
      expect(p.lines).toContain("STASH maestro-merge-task-001");
      expect(p.steps.map((s) => s.kind)).toEqual(["set-aside", "merge", "restore-stash"]);
    });
    const p = planOf(root);
    const run = bash(root, joined(p.steps));
    expect(run.code, run.out).toBe(0);
    // Both the task's change and the local one survived: the local edit is re-applied over the merged copy.
    expect(read(root, "app.txt")).toBe("ONE\ntwo\nTHREE\n");
    expect(git(root, "stash", "list")).toBe("");
    expect(git(root, "log", "-1", "--format=%s", "HEAD")).toBe(RECORD_SUBJECT);
  });

  it("a conflict on restore keeps the stash and names it; the chain stops there", async () => {
    const root = await installed();
    finished(root, { "app.txt": "ONE\ntwo\nthree\n" });
    write(root, "app.txt", "uno\ntwo\nthree\n");
    const p = planOf(root);
    const run = bash(root, joined(p.steps));
    expect(run.code).not.toBe(0);
    expect(git(root, "stash", "list")).toContain("maestro-merge-task-001");
    // The merge itself landed; the local change is in the kept stash, not lost.
    expect(git(root, "log", "--format=%s", "-5")).toContain("Merge task-001 (001-a.md)");
    expect(git(root, "show", "stash@{0}:app.txt")).toBe("uno\ntwo\nthree");
  });

  it("a locally modified .claude/maestro.json survives the landing or is left in a named stash (n012)", async () => {
    const root = await installed();
    const cfg = JSON.parse(read(root, ".claude/maestro.json")) as Record<string, unknown>;
    finished(root, { ".claude/maestro.json": JSON.stringify({ ...cfg, from_task: true }, null, 2) + "\n" });
    write(root, ".claude/maestro.json", JSON.stringify({ ...cfg, local_edit: true }, null, 2) + "\n");
    const p = planOf(root);
    const run = bash(root, joined(p.steps));
    const kept = read(root, ".claude/maestro.json").includes("local_edit");
    const stashed = git(root, "stash", "list").includes("maestro-merge-task-001");
    expect(kept || stashed, run.out).toBe(true);
    if (stashed) expect(git(root, "show", "stash@{0}:.claude/maestro.json")).toContain("local_edit");
  });

  it("a change identical to the branch's copy is restored", async () => {
    const root = await installed();
    finished(root, { "app.txt": "same\n" });
    write(root, "app.txt", "same\n");
    readOnly(root, () => {
      const p = planOf(root);
      expect(p.lines.some((l) => l.startsWith("RESTORE app.txt"))).toBe(true);
      expect(p.steps.map((s) => s.kind)).toEqual(["restore", "merge"]);
      expect(p.steps[0]!.command).toContain("restore --source=HEAD --staged --worktree -- app.txt");
    });
    const run = bash(root, joined(planOf(root).steps));
    expect(run.code, run.out).toBe(0);
    expect(read(root, "app.txt")).toBe("same\n");
  });

  it("a file new in this checkout is committed, never restored", async () => {
    const root = await installed();
    finished(root, { "work.txt": "w\n" });
    write(root, "work.txt", "mine\n");
    git(root, "add", "work.txt");
    readOnly(root, () => {
      const p = planOf(root);
      expect(p.lines.some((l) => l.startsWith("COMMIT work.txt"))).toBe(true);
      expect(p.steps.map((s) => s.kind)).toEqual(["commit", "merge"]);
      expect(p.steps[0]!.command).toContain("add files before merging task-001");
    });
  });

  it("bookkeeping is named as the merge's own and needs no step", async () => {
    const root = await installed();
    finished(root);
    write(root, ".claude/epics/other/state.json", '{"phase":2}\n');
    write(root, "scribe-output/graph.json", "{}\n");
    readOnly(root, () => {
      const p = planOf(root);
      expect(p.verdict).toBe("READY");
      expect(p.lines.some((l) => l.startsWith("BOOKKEEPING .claude/epics/other/state.json"))).toBe(true);
      expect(p.lines.some((l) => l.startsWith("BOOKKEEPING scribe-output/graph.json"))).toBe(true);
      expect(p.steps.map((s) => s.kind)).toEqual(["merge"]);
    });
  });

  it.each(["scribe-output/graph.json", ".claude/epics/other/notes.json", ".claude/maestro-tasks/001-a.review.md"])(
    "a bookkeeping path the branch also adds (%s) is not the merge's to commit: it is classified like any other change",
    async (rel) => {
      const root = await installed();
      finished(root, { [rel]: '{"from":"branch"}\n' });
      write(root, rel, '{"from":"local"}\n');
      readOnly(root, () => {
        const p = planOf(root);
        expect(p.lines.some((l) => l.startsWith(`BOOKKEEPING ${rel}`))).toBe(false);
        expect(p.verdict).toBe("NEEDS");
      });
    }
  );

  it("a path the sandbox would block is named SANDBOX-BLOCKED on the step that writes it", async () => {
    const root = await installed();
    finished(root, { "src/a.txt": "changed\n" });
    fs.chmodSync(path.join(root, "src"), 0o555);
    const p = planOf(root);
    expect(p.steps.find((s) => s.kind === "merge")!.blocked).toBe(true);
  });

  it("an untracked file the branch also adds: identical is removed, different needs a choice and plans no restore", async () => {
    const root = await installed();
    finished(root, { "n1.txt": "same\n", "n2.txt": "theirs\n" });
    write(root, "n1.txt", "same\n");
    write(root, "n2.txt", "mine\n");
    const p = planOf(root);
    expect(p.verdict).toBe("NEEDS");
    expect(p.steps.map((s) => s.kind)).toEqual(["remove-copy", "merge"]);
    expect(p.lines.some((l) => l.startsWith("CHOOSE n2.txt"))).toBe(true);
    expect(p.lines.some((l) => l.startsWith("BLOCKER") && l.includes("n2.txt") && l.includes("choose"))).toBe(true);
  });

  it("a bookkeeping path tracked here, changed locally and by the branch, is set aside, not committed", async () => {
    const root = await installed();
    write(root, "scribe-output/graph.json", '{"v":0}\n');
    commitAll(root, "track graph");
    finished(root, { "scribe-output/graph.json": '{"v":"branch"}\n' });
    write(root, "scribe-output/graph.json", '{"v":"local"}\n');
    const p = planOf(root);
    expect(p.lines.some((l) => l.startsWith("BOOKKEEPING scribe-output/graph.json"))).toBe(false);
    expect(p.lines.some((l) => l.startsWith("SET-ASIDE scribe-output/graph.json"))).toBe(true);
    expect(p.steps.map((s) => s.kind)).toEqual(["set-aside", "merge", "restore-stash"]);
  });
});

describe("merge-plan on a branch behind the default branch (212)", () => {
  it("reports a clean one, writing no object", async () => {
    const root = await installed();
    finished(root);
    write(root, "other.txt", "o\n");
    commitAll(root, "main moves on");
    readOnly(root, () => {
      const p = planOf(root);
      expect(p.lines).toContain("BEHIND 1 main merges=clean");
      expect(p.verdict).toBe("READY");
    });
  });

  it("names the conflicting files and plans the two host rebase steps, never the merge", async () => {
    const root = await installed();
    finished(root, { "app.txt": "ONE\ntwo\nthree\n" });
    write(root, "app.txt", "uno\ntwo\nthree\n");
    commitAll(root, "main edits app");
    readOnly(root, () => {
      const p = planOf(root);
      expect(p.verdict).toBe("NEEDS");
      expect(p.lines).toContain("BEHIND 1 main merges=conflicts");
      expect(p.lines).toContain("CONFLICT app.txt");
      expect(p.steps.map((s) => s.kind)).toEqual(["rebase-start", "rebase-continue"]);
      expect(p.steps.every((s) => s.separate)).toBe(true);
      expect(p.steps[1]!.command).toContain("add -- app.txt");
      expect(p.lines.some((l) => l.startsWith("NOTE") && l.includes("The host runs the two rebase steps below"))).toBe(
        true
      );
    });
  });

  // `330`: a Docker worker's clean merge is the docker-merge sandbox exclusion, never the host-only merge the
  // manager's sandboxed session would run itself (it cannot read the user's recorded answers under HOME).
  it("a Docker worker's clean merge step is docker-merge, part of the user's line when the exclusion is absent (330)", async () => {
    const root = await installed();
    finished(root);
    writeLaunchRecord(launchesDir(tmp, env(root)), projectKeyFor(root), "001-a.md", "docker");
    readOnly(root, () => {
      const p = planOf(root);
      const merge = p.steps.find((s) => s.kind === "merge");
      expect(merge, p.out).toBeDefined();
      expect(merge!.command).toMatch(/ docker-merge '?001-a\.md'?$/);
      expect(merge!.command).not.toMatch(/ merge '?001-a\.md'?$/);
      expect(merge!.command.startsWith("! ")).toBe(false);
      expect(merge!.blocked).toBe(true);
      expect(merge!.separate).toBe(false);
      expect(p.lines.some((l) => l.startsWith("NOTE") && l.includes("is not in effect in this project"))).toBe(true);
    });
  });

  it("a Docker worker's clean merge step is the plain, separate exclusion when it is in effect (330)", async () => {
    const root = await installed();
    finished(root);
    writeLaunchRecord(launchesDir(tmp, env(root)), projectKeyFor(root), "001-a.md", "docker");
    recordInstalledPlugin(tmp);
    const exclusion = protectedCommandFor(root, "docker-merge", "", { env: env(root) }).replace(/^! /, "");
    write(root, ".claude/settings.local.json", JSON.stringify({ sandbox: { excludedCommands: [`${exclusion} *`] } }));
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "exclusion");
    readOnly(root, () => {
      const p = planOf(root);
      const merge = p.steps.find((s) => s.kind === "merge");
      expect(merge, p.out).toBeDefined();
      expect(merge!.command).toBe(`${exclusion} 001-a.md`);
      expect(merge!.blocked).toBe(false);
      expect(merge!.separate).toBe(true);
      expect(joined(p.steps)).not.toContain("docker-merge");
      const note = p.lines.find((l) => l.startsWith("NOTE") && l.includes("docker-merge sandbox exclusion"));
      expect(note).toContain("never as a `!` line");
    });
  });

  it("a host task's clean merge step stays the host merge on the user's line (330)", async () => {
    const root = await installed();
    finished(root);
    const p = planOf(root);
    const merge = p.steps.find((s) => s.kind === "merge");
    expect(merge!.command).not.toContain("docker-merge");
    expect(merge!.command).toMatch(/ merge '?001-a\.md'?$/);
    expect(merge!.separate).toBe(false);
  });

  it("merge refuses a Docker worker's task inside the sandbox and names docker-merge (330)", async () => {
    const root = await installed();
    finished(root);
    writeLaunchRecord(launchesDir(tmp, env(root)), projectKeyFor(root), "001-a.md", "docker");
    const before = head(root);
    const res = runScript([path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), "merge", "001-a.md"], {
      cwd: root,
      encoding: "utf8",
      env: { ...env(root), SANDBOX_RUNTIME: "1" },
    });
    const out = `${res.stdout ?? ""}${res.stderr ?? ""}`;
    expect(res.status, out).not.toBe(0);
    expect(out).toContain("merged by the docker-merge sandbox exclusion");
    expect(out).toMatch(/docker-merge '?001-a\.md'?/);
    expect(head(root)).toBe(before);
  });

  it("a Docker worker's conflict goes back to it through the merge turn: no rebase step (297)", async () => {
    const root = await installed();
    finished(root, { "app.txt": "ONE\ntwo\nthree\n" });
    write(root, "app.txt", "uno\ntwo\nthree\n");
    commitAll(root, "main edits app");
    writeLaunchRecord(launchesDir(tmp, env(root)), projectKeyFor(root), "001-a.md", "docker");
    readOnly(root, () => {
      const p = planOf(root);
      expect(p.verdict).toBe("NEEDS");
      expect(p.lines).toContain("CONFLICT app.txt");
      expect(p.steps).toEqual([]);
      const note = p.lines.find((l) => l.startsWith("NOTE") && l.includes("does NOT merge cleanly"));
      expect(note).toContain("do not rebase it on the host");
      expect(note).toContain("merge-turn");
    });
  });

  it("a host worker's conflict goes back to it through the merge turn: no rebase step, the note says so (315)", async () => {
    const root = await installed();
    finished(root, { "app.txt": "ONE\ntwo\nthree\n" });
    write(root, "app.txt", "uno\ntwo\nthree\n");
    commitAll(root, "main edits app");
    // The task's worker is recorded in its epic as a host worker (a recorded worker with no Docker record).
    expect(epic(root, "create", "e1").code).toBe(0);
    expect(epic(root, "link", "e1", "001-a.md").code).toBe(0);
    expect(epic(root, "add-worker", "e1", "w1", "--task", "001-a.md", "--pane", "1-2").code).toBe(0);
    readOnly(root, () => {
      const p = planOf(root);
      expect(p.verdict).toBe("NEEDS");
      expect(p.lines).toContain("CONFLICT app.txt");
      expect(p.steps.map((s) => s.kind)).not.toContain("rebase-start");
      expect(p.steps.map((s) => s.kind)).not.toContain("rebase-continue");
      expect(p.steps).toEqual([]);
      const note = p.lines.find((l) => l.startsWith("NOTE") && l.includes("does NOT merge cleanly"));
      expect(note).toContain("This is a host worker's task: do not rebase it on the host");
      expect(note).toContain("merge-turn");
      expect(p.lines.some((l) => l.includes("The host runs the two rebase steps"))).toBe(false);
    });
  });
});

describe("merge keeps its guards and points at merge-plan (212)", () => {
  it("refuses a dirty differing file, names merge-plan instead of listing steps, and commits nothing", async () => {
    const root = await installed();
    finished(root, { "app.txt": "ONE\ntwo\nthree\n" });
    write(root, "app.txt", "one\ntwo\nTHREE\n");
    const before = head(root);
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("app.txt");
    expect(r.out).toContain("merge-plan '001-a.md'");
    expect(r.out).not.toContain("stash push");
    expect(head(root)).toBe(before);
    expect(read(root, "app.txt")).toBe("one\ntwo\nTHREE\n");
  });
});

describe("the review brief is bookkeeping (212)", () => {
  it("counts the brief and its numbered revisions, not the task file", () => {
    const is = (rel: string) => isBookkeepingPath(rel, "", TRACKER);
    expect(is(".claude/maestro-tasks/001-a.review.md")).toBe(true);
    expect(is(".claude/maestro-tasks/001-a.review-2.md")).toBe(true);
    expect(is(".claude/maestro-tasks/001-a.md")).toBe(false);
    expect(is("docs/notes.review.md")).toBe(false);
  });

  it("a dirty brief goes into the bookkeeping commit before the merge", async () => {
    const root = await installed();
    finished(root);
    write(root, ".claude/maestro-tasks/001-a.review.md", "brief\n");
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(git(root, "show", "--name-only", "--format=", "HEAD~1^1")).toContain("001-a.review.md");
    expect(porcelain(root)).toBe("");
  });
});

describe("the landing record is committed on its own (212)", () => {
  it("merge leaves no bookkeeping behind: one separate commit of the tracker only", async () => {
    const root = await installed();
    finished(root);
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("committed the landing record");
    expect(git(root, "log", "-1", "--format=%s")).toBe(RECORD_SUBJECT);
    expect(git(root, "show", "--name-only", "--format=", "HEAD")).toBe(TRACKER);
    expect(git(root, "log", "-2", "--format=%s", "HEAD~1")).toContain("Merge task-001");
    expect(porcelain(root)).toBe("");
    expect(JSON.parse(read(root, TRACKER))["001-a.md"].landing.result).toBe("merged");
  });

  it("a refused merge writes no extra commit", async () => {
    const root = await installed();
    finished(root);
    git(root, "checkout", "-q", "-b", "side");
    const before = head(root);
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(head(root)).toBe(before);
  });

  it("mark-merged commits only the tracker; an unrelated staged file stays staged and out", async () => {
    const root = await installed();
    finished(root);
    git(root, "merge", "--no-ff", "-q", "-m", "hand merge", "task-001");
    write(root, "staged.txt", "s\n");
    git(root, "add", "staged.txt");
    write(root, "loose.txt", "l\n");
    const r = status(root, "mark-merged", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(git(root, "log", "-1", "--format=%s")).toBe(RECORD_SUBJECT);
    expect(git(root, "show", "--name-only", "--format=", "HEAD")).toBe(TRACKER);
    expect(porcelain(root).split("\n").sort()).toEqual(["?? loose.txt", "A  staged.txt"]);
  });

  it("a commit git refuses prints one line naming the uncommitted paths; the merge still succeeds", async () => {
    const root = await installed();
    finished(root);
    // Refuses the commit made on top of a merge commit: the landing record's.
    const hook = path.join(root, ".git", "hooks", "pre-commit");
    fs.writeFileSync(
      hook,
      "#!/bin/sh\ngit rev-parse -q --verify HEAD^2 >/dev/null && { echo refused by hook >&2; exit 1; }\nexit 0\n"
    );
    fs.chmodSync(hook, 0o755);
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(
      /could not commit the landing record \(.*\); uncommitted: .claude\/maestro-tasks\/status\.json/
    );
    expect(r.out.split("\n").filter((l) => l.includes("could not commit the landing record"))).toHaveLength(1);
    expect(r.out).toContain("merged task-001");
    expect(porcelain(root)).toBe("M " + TRACKER);
  });

  it("finish-worker commits its own epic state and nothing else", async () => {
    const root = await installed();
    expect(epic(root, "create", "e1").code).toBe(0);
    expect(epic(root, "add-worker", "e1", "w1").code).toBe(0);
    commitAll(root, "epic e1 with a worker");
    write(root, "staged.txt", "s\n");
    git(root, "add", "staged.txt");
    const r = epic(root, "finish-worker", "e1", "w1");
    expect(r.code, r.out).toBe(0);
    expect(git(root, "log", "-1", "--format=%s")).toBe("chore(epic): worker w1 finished on e1");
    expect(git(root, "show", "--name-only", "--format=", "HEAD")).toBe(".claude/epics/e1/state.json");
    expect(porcelain(root)).toBe("A  staged.txt");
  });
});

describe("a merge the sandbox blocks leaves the main checkout as it found it (212)", () => {
  it("removes the branch's new files git wrote before it failed, and says so", async () => {
    const root = await installed();
    finished(root, { "src/a.txt": "changed\n", "fresh/new1.txt": "n1\n", "aaa.txt": "n2\n" });
    fs.chmodSync(path.join(root, "src"), 0o555);
    const before = { head: head(root), porcelain: porcelain(root) };
    const r = status(root, "merge", "001-a.md");
    expect(r.code).toBe(1);
    expect(r.out).toContain("SANDBOX-BLOCKED");
    expect(exists(root, "fresh/new1.txt")).toBe(false);
    expect(exists(root, "aaa.txt")).toBe(false);
    expect({ head: head(root), porcelain: porcelain(root) }).toEqual(before);
    expect(read(root, "src/a.txt")).toBe("a\n");
  });
});

describe("merge prints the verification short and keeps the full log in a file (212)", () => {
  it("prints the counts and the VERIFY line, and the log file holds every line", async () => {
    const root = await installed();
    const cfg = JSON.parse(read(root, ".claude/maestro.json")) as Record<string, unknown>;
    const body =
      "for (let i = 0; i < 3000; i++) console.log('noisy line ' + i);" +
      "console.log(' Test Files  3 passed (3)');console.log('      Tests  41 passed (41)');console.log('   Duration  1.20s');";
    write(
      root,
      ".claude/maestro.json",
      JSON.stringify({ ...cfg, verify_command: `node -e "${body}"` }, null, 2) + "\n"
    );
    commitAll(root, "verify command");
    finished(root);
    const r = status(root, "merge", "001-a.md");
    expect(r.code, r.out).toBe(0);
    expect(r.out.split("\n").length).toBeLessThan(40);
    expect(r.out).toContain("Test Files  3 passed (3)");
    expect(r.out).toContain("Tests  41 passed (41)");
    expect(r.out).toContain("VERIFY PASSED");
    expect(r.out).not.toContain("noisy line 100");
    const log = /the full verification output \(\d+ lines\) is in (\S+)/.exec(r.out)?.[1];
    expect(log).toBeTruthy();
    const full = fs.readFileSync(log!, "utf8");
    expect(full).toContain("noisy line 2999");
    expect(full.split("\n").length).toBeGreaterThan(3000);
    fs.rmSync(log!, { force: true });
  });

  it("summarizes a failed run with its tail", () => {
    const text = Array.from({ length: 200 }, (_, i) => `line ${i}`).join("\n");
    const out = summarizeVerifyOutput(text, 1);
    expect(out.split("\n").length).toBeLessThanOrEqual(25);
    expect(out).toContain("line 199");
  });
});

// `212`: the skill text and the container template agree on rebasing and the merge sequence (in-process reads).
const LAND = "skills/land-the-task/SKILL.md";
const MANAGER = "skills/maestro-manager/SKILL.md";
// 374: the containerized landing passages moved to this reference.
const LAND_CONTAINER = "skills/land-the-task/references/containerized-worker.md";
const readPlugin = (rel: string) => fs.readFileSync(path.join(PLUGIN_ROOT, rel), "utf8");

describe("container rebase wording agrees across template, land-the-task and maestro-manager (212)", () => {
  it("the orchestrator template and land-the-task both say a container is never asked to rebase (297)", () => {
    // 374: the template's container rules print from `runtime worker` only when MAESTRO_WORKER_RUNTIME is docker.
    expect(renderRuntime("worker", true)).toMatch(/a containerized worker is never asked to rebase/);
    expect(renderRuntime("worker", false)).not.toMatch(/rebase/);
    expect(readPlugin(LAND_CONTAINER)).toMatch(/A container never rebases\./);
  });

  it("land-the-task gives the host rebase as the path", () => {
    expect(readPlugin(LAND)).toMatch(/rebase-start/);
  });

  it("maestro-manager's containerized section follows the host merge sequence, not its own", () => {
    // 412: the merge procedure moved to the manager skill's references/merging.md.
    const mgr = readPlugin("skills/maestro-manager/references/merging.md");
    const section = mgr.slice(mgr.indexOf("## Merging a worker's task"));
    expect(mgr.indexOf("## Merging a worker's task")).toBeGreaterThan(-1);
    expect(section).toMatch(/merge-plan/);
    expect(section).toMatch(/land-the-task/);
  });

  it("no skill text asks a containerized worker to rebase", () => {
    const offending = [LAND, LAND_CONTAINER, MANAGER]
      .flatMap((f) =>
        readPlugin(f)
          .split("\n")
          .map((l) => [f, l] as const)
      )
      .filter(([, l]) => /(ask|tell|have|make)\b[^.]*\bworker\b[^.]*\brebase/i.test(l))
      .filter(([, l]) => !/never|not|never asked|do not|don't/i.test(l));
    expect(offending).toEqual([]);
  });
});

describe("the merge sequence text (212)", () => {
  it("land-the-task says a plan that changed after the approval needs a new approval", () => {
    expect(readPlugin(LAND)).toMatch(/changed after the approval[\s\S]*needs a new approval/);
  });

  it("land-the-task names the stash and says a stash made for a merge is restored or named", () => {
    const land = readPlugin(LAND);
    expect(land).toMatch(/maestro-merge-<BRANCH>/);
    expect(land).toMatch(/either been restored or been named to\s+the user/);
  });

  it("land-the-task hands the user one ! line joining every remaining blocked step", () => {
    expect(readPlugin(LAND)).toMatch(/into ONE\s+line/);
    expect(readPlugin(LAND)).toMatch(/single `!` line/);
  });
});

// 289: the merge preview run the way the excluded host form runs it (`--project <main> merge-plan`, the plugin
// copy, a pinned run that makes its own scratch object folder). It must write no object into the repository and
// still report the same plan as the unpinned run. Spawned for real: the pinning is what is under test.
describe("merge-plan run pinned, as the excluded host form (289, 212)", () => {
  const PLUGIN_TASK_STATUS = path.join(PLUGIN_ROOT, "scripts", "maestro-task-status.cjs");
  let savedSpawn: string | undefined;
  beforeAll(() => {
    savedSpawn = process.env.MAESTRO_TEST_SPAWN;
    process.env.MAESTRO_TEST_SPAWN = "1";
  });
  afterAll(() => {
    if (savedSpawn === undefined) delete process.env.MAESTRO_TEST_SPAWN;
    else process.env.MAESTRO_TEST_SPAWN = savedSpawn;
  });
  const pinnedPlan = (root: string) => {
    const res = runScript([PLUGIN_TASK_STATUS, "--project", root, "merge-plan", "001-a.md"], {
      cwd: root,
      encoding: "utf8",
      env: env(root),
    });
    return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
  };
  const verdictOf = (out: string) => out.split("\n")[0]!.split(" ")[1];
  // 289: the pinned preview runs only when a scratch folder can be made where no sandboxed session can write
  // (macOS's per-user temp folder, XDG_RUNTIME_DIR). Inside the sandbox none qualifies: the preview is not run,
  // and the plan says so as a blocker. Either way no object reaches main.
  const safeScratch = (root: string) => {
    const darwin = darwinScratchParents((file, args) => {
      try {
        return execFileSync(file, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      } catch {
        return null;
      }
    });
    const made = makeScratchObjects(verifiedCheckouts(root) ?? [], env(root), darwin);
    if (made.dir) fs.rmSync(made.dir, { recursive: true, force: true });
    return made.dir !== undefined;
  };
  const NOT_RUN = /^BLOCKER the merge preview is not run: no folder outside the sandbox's writable folders/;

  it("a clean one reports READY and writes no object: count-objects -v on main is unchanged", async () => {
    const root = await installed();
    finished(root);
    write(root, "other.txt", "o\n");
    commitAll(root, "main moves on");
    const [h, c] = [head(root), objects(root)];
    const p = pinnedPlan(root);
    expect(p.code, p.out).toBe(0);
    if (safeScratch(root)) {
      expect(verdictOf(p.out)).toBe("READY");
      expect(p.out.split("\n")).toContain("BEHIND 1 main merges=clean");
    } else {
      expect(verdictOf(p.out)).toBe("NEEDS");
      expect(
        p.out.split("\n").some((l) => NOT_RUN.test(l)),
        p.out
      ).toBe(true);
      expect(p.out.split("\n")).toContain("BEHIND 1 main merges=unknown");
    }
    expect(objects(root)).toBe(c);
    expect(head(root)).toBe(h);
  });

  it("a conflicting one reports NEEDS with the conflicting file and writes no object", async () => {
    const root = await installed();
    finished(root, { "app.txt": "ONE\ntwo\nthree\n" });
    write(root, "app.txt", "uno\ntwo\nthree\n");
    commitAll(root, "main edits app");
    const c = objects(root);
    const p = pinnedPlan(root);
    expect(p.code, p.out).toBe(0);
    expect(verdictOf(p.out)).toBe("NEEDS");
    if (safeScratch(root)) expect(p.out.split("\n")).toContain("CONFLICT app.txt");
    else
      expect(
        p.out.split("\n").some((l) => NOT_RUN.test(l)),
        p.out
      ).toBe(true);
    expect(objects(root)).toBe(c);
  });

  it("the pinned plan matches the unpinned plan line for line (where a safe scratch folder can be made)", async (ctx) => {
    const root = await installed();
    if (!safeScratch(root)) ctx.skip();
    finished(root, { "app.txt": "ONE\ntwo\nthree\n" });
    write(root, "app.txt", "uno\ntwo\nthree\n");
    commitAll(root, "main edits app");
    const unpinned = planOf(root).lines;
    expect(pinnedPlan(root).out.split("\n")).toEqual(unpinned);
  });

  // 289 QA: no safe parent, forced. XDG_RUNTIME_DIR names a 0700 folder under the session's temp (refused), and a
  // `getconf` planted first on PATH never runs: the excluded run asks /usr/bin/getconf by absolute path. Inside
  // the sandbox the darwin folders cannot be written and /run/user/<uid> is absent, so the run must exit 0 with
  // NEEDS, the blocker, merges=unknown, and no object in main; unsandboxed, the darwin folder may qualify and
  // only the no-object and no-PATH-getconf checks apply.
  it("no safe parent: exit 0, NEEDS, the blocker, merges=unknown, main's objects and HEAD unchanged (289 QA)", async (ctx) => {
    if (fs.existsSync(`/run/user/${process.getuid?.()}`)) return ctx.skip();
    const realTmp = fs.realpathSync(os.tmpdir());
    const root = await installed();
    finished(root);
    write(root, "other.txt", "o\n");
    commitAll(root, "main moves on");
    const [h, c] = [head(root), objects(root)];
    const bin = fs.mkdtempSync(path.join(realTmp, "qa289-bin-"));
    const xdg = fs.mkdtempSync(path.join(realTmp, "qa289-xdg-"));
    fs.writeFileSync(path.join(bin, "getconf"), `#!/bin/sh\necho ran > "${path.join(bin, "ran")}"\nexit 1\n`, {
      mode: 0o755,
    });
    try {
      const res = runScript([PLUGIN_TASK_STATUS, "--project", root, "merge-plan", "001-a.md"], {
        cwd: root,
        encoding: "utf8",
        env: { ...env(root), XDG_RUNTIME_DIR: xdg, PATH: `${bin}:${process.env.PATH ?? ""}` },
      });
      const out = `${res.stdout ?? ""}${res.stderr ?? ""}`;
      expect(res.status, out).toBe(0);
      expect(fs.existsSync(path.join(bin, "ran"))).toBe(false);
      const lines = out.split("\n");
      if (!safeScratch(root)) {
        expect(lines[0]!.split(" ")[1]).toBe("NEEDS");
        expect(
          lines.some((l) => NOT_RUN_289.test(l)),
          out
        ).toBe(true);
        expect(lines).toContain("BEHIND 1 main merges=unknown");
      }
      expect(objects(root)).toBe(c);
      expect(head(root)).toBe(h);
      expect(fs.readdirSync(xdg)).toEqual([]);
    } finally {
      fs.rmSync(bin, { recursive: true, force: true });
      fs.rmSync(xdg, { recursive: true, force: true });
    }
  });
});

const NOT_RUN_289 = /^BLOCKER the merge preview is not run: no folder outside the sandbox's writable folders/;
