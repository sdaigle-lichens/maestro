// `403`: the text output of `show` and `ready` folds settled tasks (done, landed `merged`, not flagged unmerged,
// no live session, no active worker) into one count line naming --all; done tasks with no landing record get a
// count line of their own; `show` counts finished workers. --json and the commands' decisions are unchanged.
// In-process on the real epics.ts views, plus one run of the real maestro-epic.cjs for the flag and --json.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  addWorker,
  createEpic,
  finishWorker,
  foldFactsFor,
  formatEpic,
  formatReady,
  openTaskScope,
  readyTasks,
  showEpic,
} from "../../src/core/epics.js";
import { claimTask } from "../../src/core/claims.js";
import { tasksDirFor } from "../../src/core/tasks.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const LIVE_SESSION = "0b8c2f4e-1111-4222-8333-444455556666";
const MERGED = { result: "merged", sha: "abc1234", at: "2026-12-01T00:00:00Z" };

let tmp: string;
let root: string;
let home: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-403-")));
  root = path.join(tmp, "p");
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  writeConfig(root, { ...defaultish, worker_runtime: "host" } as never);
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

type Entry = { status: string; blockedBy?: string[]; epic?: string; unmerged?: true; landing?: object };

/** Writes the task files and the tracker; every task gets an empty `blockedBy` unless given one. */
function tracker(entries: Record<string, Entry>) {
  const dir = tasksDirFor(root);
  for (const name of Object.keys(entries))
    fs.writeFileSync(path.join(dir, name), `# ${name}\n\n## Acceptance criteria\n\n- [ ] a\n\n## Blocked by\n\nNone\n`);
  const map = Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, { blockedBy: [], ...v }]));
  fs.writeFileSync(path.join(dir, "status.json"), JSON.stringify(map, null, 2));
}

/** A live claim of `task` by a session whose log was just written. */
function liveClaim(task: string, name = "e1-live") {
  const paths = sessionPathsFor(path.join(root, ".claude"), LIVE_SESSION)!;
  fs.mkdirSync(paths.dir, { recursive: true });
  fs.writeFileSync(paths.log, "");
  expect(claimTask(root, tasksDirFor(root), task, LIVE_SESSION, Date.now(), name).outcome).toBe("claimed");
}

/** An epic with `merged` settled tasks and one task of each kind that must keep its row. */
function mixedEpic(merged = 3) {
  const entries: Record<string, Entry> = {};
  for (let i = 0; i < merged; i += 1)
    entries[`${String(500 + i).padStart(3, "0")}-merged.md`] = { status: "done", epic: "e1", landing: MERGED };
  Object.assign(entries, {
    "101-worker.md": { status: "done", epic: "e1", landing: MERGED },
    "102-unmerged.md": { status: "done", epic: "e1", unmerged: true },
    "103-refused.md": { status: "done", epic: "e1", landing: { result: "refused", reason: "tests red", at: "x" } },
    "104-pr.md": {
      status: "done",
      epic: "e1",
      landing: { result: "pr-opened", url: "https://example.test/pr/1", head: "task-104", at: "x" },
    },
    "105-running.md": { status: "in-progress", epic: "e1" },
    "106-ready.md": { status: "ready", epic: "e1" },
    "107-nolanding.md": { status: "done", epic: "e1" },
    "108-nolanding.md": { status: "done", epic: "e1" },
    "109-live-done.md": { status: "done", epic: "e1", landing: MERGED },
  });
  tracker(entries);
  createEpic(root, "e1");
  addWorker(root, "e1", "e1-101", "101-worker.md", undefined, { runtime: "host", manager_approval: false });
  addWorker(root, "e1", "e1-old", "500-merged.md", undefined, { runtime: "host", manager_approval: false });
  finishWorker(root, "e1", "e1-old", home);
  liveClaim("105-running.md");
  return entries;
}

describe("show folds settled tasks (403)", () => {
  it("keeps the row of every task that is not settled, and counts the settled ones on one line naming --all", () => {
    mixedEpic(3);
    const view = showEpic(root, "e1", home);
    const text = formatEpic(view, foldFactsFor(root, "e1"));
    for (const t of ["102-unmerged.md", "103-refused.md", "104-pr.md", "105-running.md", "106-ready.md"])
      expect(text).toContain(`    ${t}  [`);
    // a done task with an active worker keeps its row and its runtime line
    expect(text).toMatch(
      / {4}101-worker\.md {2}\[done\]\n {6}worker runtime: host \(recorded at launch\)\n {6}landing: merged/
    );
    expect(text).toContain("landing: refused");
    expect(text).toContain("landing: pr-opened https://example.test/pr/1");
    expect(text).toContain("running in session");
    expect(text).not.toContain("500-merged.md");
    expect(text).toContain("    4 done and merged task(s) not listed (run with --all to list them)");
  });

  it("counts done tasks with no landing record on their own line, never as merged", () => {
    mixedEpic(3);
    const text = formatEpic(showEpic(root, "e1", home), foldFactsFor(root, "e1"));
    expect(text).not.toContain("107-nolanding.md");
    expect(text).not.toContain("108-nolanding.md");
    expect(text).toContain(
      "    2 done task(s) with no landing record (none recorded as merged) not listed (run with --all to list them)"
    );
    expect(text).toContain("4 done and merged task(s)");
  });

  it("a done task with a live session keeps its row", () => {
    mixedEpic(1);
    fs.rmSync(path.join(tasksDirFor(root), ".claims"), { recursive: true, force: true });
    liveClaim("109-live-done.md");
    const text = formatEpic(showEpic(root, "e1", home), foldFactsFor(root, "e1"));
    expect(text).toContain("    109-live-done.md  [done] — running in session");
  });

  it("prints the finished workers as a count, and their names without fold (--all)", () => {
    mixedEpic(2);
    const view = showEpic(root, "e1", home);
    expect(formatEpic(view, foldFactsFor(root, "e1"))).toContain(
      "  finished:  1 worker(s) (session stopped; run with --all to list their names)"
    );
    const all = formatEpic(view);
    expect(all).toContain("  finished:  e1-old (session stopped)");
    for (const t of Object.keys(mixedEntries(2))) expect(all).toContain(`    ${t}  [`);
    expect(all).not.toContain("not listed");
  });

  it("a lone-task scope always prints its task's row", () => {
    tracker({ "300-lone.md": { status: "done", landing: MERGED } });
    openTaskScope(root, "300", { manager: "mgr" });
    const view = showEpic(root, "task:300", home);
    expect(formatEpic(view, foldFactsFor(root, "task:300"))).toContain("    300-lone.md  [done]");
    const ready = readyTasks(root, "task:300", undefined, home);
    expect(formatReady(ready, foldFactsFor(root, "task:300"))).toContain("    300-lone.md  merged");
  });
});

/** The task names `mixedEpic(n)` writes, without writing them. */
function mixedEntries(n: number): Record<string, unknown> {
  const names = [
    ...Array.from({ length: n }, (_, i) => `${500 + i}-merged.md`),
    "101-worker.md",
    "102-unmerged.md",
    "103-refused.md",
    "104-pr.md",
    "105-running.md",
    "106-ready.md",
    "107-nolanding.md",
    "108-nolanding.md",
    "109-live-done.md",
  ];
  return Object.fromEntries(names.map((k) => [k, true]));
}

describe("ready folds settled landing results (403)", () => {
  it("keeps pr-opened, refused and a held merged result; counts the settled merged ones naming --all", () => {
    mixedEpic(3);
    const view = readyTasks(root, "e1", undefined, home);
    const text = formatReady(view, foldFactsFor(root, "e1"));
    expect(text).toContain("    103-refused.md  refused");
    expect(text).toContain("    104-pr.md  pr-opened https://example.test/pr/1");
    expect(text).toContain("    101-worker.md  merged");
    expect(text).toContain("105-running.md  running in session");
    expect(text).toContain("106-ready.md  worker");
    expect(text).not.toContain("500-merged.md");
    expect(text).not.toContain("109-live-done.md");
    expect(text).toContain("    4 merged result(s) not listed (run with --all to list them)");
    // without fold (--all) every result prints as before
    const all = formatReady(view);
    for (const t of ["500-merged.md", "501-merged.md", "502-merged.md", "109-live-done.md"]) expect(all).toContain(t);
    expect(all).not.toContain("not listed");
  });
});

describe("maestro-epic.cjs show and ready (403)", () => {
  const run = (...args: string[]) =>
    runScript([path.join(PLUGIN_ROOT, "scripts", "maestro-epic.cjs"), ...args], {
      cwd: root,
      env: { ...pinnedEnv(home), CLAUDE_PROJECT_DIR: root },
      input: "",
    });

  it("--json is identical with and without --all, --all prints every row, and the default folds", () => {
    mixedEpic(3);
    for (const cmd of ["show", "ready"]) {
      const json = run(cmd, "e1", "--json");
      expect(json.status).toBe(0);
      expect(run(cmd, "e1", "--json", "--all").stdout).toBe(json.stdout);
      expect(run(cmd, "e1", "--all", "--json").stdout).toBe(json.stdout);
      const folded = run(cmd, "e1");
      const all = run(cmd, "e1", "--all");
      expect(folded.status).toBe(0);
      expect(all.status).toBe(0);
      expect(folded.stdout).toContain("not listed (run with --all to list them)");
      expect(folded.stdout).not.toContain("500-merged.md");
      expect(all.stdout).toContain("500-merged.md");
      expect(all.stdout).not.toContain("not listed");
    }
  });

  it("on an epic of 60 merged tasks the default text is far smaller than --all (bytes logged for the report)", () => {
    mixedEpic(60);
    for (let i = 0; i < 20; i += 1) {
      addWorker(root, "e1", `e1-w${i}`, `${510 + i}-merged.md`, undefined, {
        runtime: "host",
        manager_approval: false,
      });
      finishWorker(root, "e1", `e1-w${i}`, home);
    }
    const bytes: Record<string, number> = {};
    for (const cmd of ["show", "ready"]) {
      bytes[`${cmd} --all`] = Buffer.byteLength(run(cmd, "e1", "--all").stdout);
      bytes[cmd] = Buffer.byteLength(run(cmd, "e1").stdout);
      expect(bytes[cmd]).toBeLessThan(bytes[`${cmd} --all`]! / 2);
    }
    console.info(`403 bytes: ${JSON.stringify(bytes)}`);
  });

  it("the usage text names --all for show and ready", () => {
    const r = run("nope");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("show <slug> [--all] [--json]");
    expect(r.stderr).toContain("ready <slug> [--cap <n>] [--all] [--json]");
  });
});

describe("fold gaps the reviewer listed (403)", () => {
  it("a done task with no landing record and an active worker keeps its row, not the no-landing count", () => {
    tracker({
      "201-nl-worker.md": { status: "done", epic: "e1" },
      "202-nl-live.md": { status: "done", epic: "e1" },
      "203-nl-plain.md": { status: "done", epic: "e1" },
    });
    createEpic(root, "e1");
    addWorker(root, "e1", "e1-201", "201-nl-worker.md", undefined, { runtime: "host", manager_approval: false });
    liveClaim("202-nl-live.md");
    const text = formatEpic(showEpic(root, "e1", home), foldFactsFor(root, "e1"));
    expect(text).toMatch(/ {4}201-nl-worker\.md {2}\[done\]\n {6}worker runtime: host/);
    expect(text).toContain("    202-nl-live.md  [done] — running in session");
    expect(text).not.toContain("203-nl-plain.md  [");
    expect(text).toContain(
      "    1 done task(s) with no landing record (none recorded as merged) not listed (run with --all to list them)"
    );
  });

  it("a done task with a merged landing and unmerged: true keeps its row", () => {
    tracker({
      "210-um.md": { status: "done", epic: "e1", unmerged: true, landing: MERGED },
      "211-m.md": { status: "done", epic: "e1", landing: MERGED },
    });
    createEpic(root, "e1");
    const text = formatEpic(showEpic(root, "e1", home), foldFactsFor(root, "e1"));
    expect(text).toContain("    210-um.md  [done]");
    expect(text).not.toContain("211-m.md  [");
    expect(text).toContain("    1 done and merged task(s) not listed (run with --all to list them)");
  });

  it("ready keeps a merged landing of a task with a live session listed", () => {
    tracker({
      "220-live.md": { status: "done", epic: "e1", landing: MERGED },
      "221-m.md": { status: "done", epic: "e1", landing: MERGED },
    });
    createEpic(root, "e1");
    liveClaim("220-live.md");
    const text = formatReady(readyTasks(root, "e1", undefined, home), foldFactsFor(root, "e1"));
    expect(text).toContain("    220-live.md  merged");
    expect(text).not.toContain("221-m.md");
    expect(text).toContain("    1 merged result(s) not listed (run with --all to list them)");
  });

  it("a task scope's finished worker prints as a count under fold, and the cjs task scope keeps its row", () => {
    tracker({ "300-lone.md": { status: "done", landing: MERGED } });
    openTaskScope(root, "300", { manager: "mgr" });
    addWorker(root, "task:300", "t300-w", "300-lone.md", undefined, { runtime: "host", manager_approval: false });
    finishWorker(root, "task:300", "t300-w", home);
    const text = formatEpic(showEpic(root, "task:300", home), foldFactsFor(root, "task:300"));
    expect(text).toContain("  finished:  1 worker(s) (session stopped; run with --all to list their names)");
    expect(text).toContain("    300-lone.md  [done]");
    const run = (...args: string[]) =>
      runScript([path.join(PLUGIN_ROOT, "scripts", "maestro-epic.cjs"), ...args], {
        cwd: root,
        env: { ...pinnedEnv(home), CLAUDE_PROJECT_DIR: root },
        input: "",
      });
    const show = run("show", "task:300");
    expect(show.status).toBe(0);
    expect(show.stdout).toContain("    300-lone.md  [done]");
    expect(show.stdout).toContain("finished:  1 worker(s)");
    const ready = run("ready", "task:300");
    expect(ready.stdout).toContain("300-lone.md  merged");
  });
});
