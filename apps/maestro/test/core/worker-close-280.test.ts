// `280`: closing a merged Docker worker's recorded herdr pane (closeWorkerPane, closeReport, herdrPaneCloser).
// Real epic state, a real tracker file and real launch records, all under a temporary project and HOME.
// The closer is injected, except in the herdrPaneCloser block, which runs against a fake `herdr` script put
// first on PATH. The real herdr is never run, and no pane is closed, created or typed into.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  addWorker,
  createEpic,
  epicDirFor,
  finishWorker,
  readEpicState,
  type WorkerLaunchSettings,
} from "../../src/core/epics.js";
import { projectKeyFor } from "../../src/core/manager-approval.js";
import { launchRecordFile, writeLaunchRecord } from "../../src/core/merge-trust.js";
import {
  closeReport,
  closeWorkerPane,
  herdrPaneCloser,
  type CloseResult,
  type PaneCloser,
} from "../../src/core/worker-delivery.js";

const PANE = "w9:p47";
const OWN = "w9:p1";
const DOCKER: WorkerLaunchSettings = { runtime: "docker", manager_approval: false };
const HOST: WorkerLaunchSettings = { runtime: "host", manager_approval: false };
const TASKS = ["001-x.md", "002-a.md", "003-b.md", "004-c.md"];

let tmp: string;
let root: string;
let home: string;
let launches: string;
let env: Record<string, string | undefined>;

const tasksDir = () => path.join(root, ".claude", "maestro-tasks");

function writeTracker(entries: Record<string, unknown>): void {
  fs.mkdirSync(tasksDir(), { recursive: true });
  fs.writeFileSync(path.join(tasksDir(), "status.json"), JSON.stringify(entries, null, 2));
}

const MERGED = { result: "merged", sha: "abc123def456", at: "2026-12-12T10:00:00.000Z" };

/** A tracker where every fixture task is merged and verified. */
function mergedTracker(): Record<string, unknown> {
  return Object.fromEntries(TASKS.map((t) => [t, { status: "done", landing: MERGED }]));
}

/** Edits an epic's state.json by hand: a fixture only, for the values addWorker refuses (a bad pane). */
function editState(slug: string, edit: (state: { workers: Array<Record<string, unknown>> }) => void): void {
  const file = path.join(epicDirFor(root, slug)!, "state.json");
  const state = JSON.parse(fs.readFileSync(file, "utf8")) as { workers: Array<Record<string, unknown>> };
  edit(state);
  fs.writeFileSync(file, JSON.stringify(state, null, 2));
}

function worker(slug: string, name: string) {
  return readEpicState(root, slug)!.workers.find((w) => w.name === name)!;
}

/** A closer that records each pane it is asked to close and answers with `answer`. */
function fakeCloser(answer: { ok: boolean; answered?: boolean; error?: string } = { ok: true }) {
  const calls: string[] = [];
  const closer: PaneCloser = (pane) => {
    calls.push(pane);
    return answer;
  };
  return { closer, calls };
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-280-close-")));
  root = path.join(tmp, "proj");
  home = path.join(tmp, "home");
  launches = path.join(tmp, "launches");
  fs.mkdirSync(root, { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  env = { HERDR_ENV: "1", HERDR_PANE_ID: OWN, HOME: home, MAESTRO_LAUNCHES_DIR: launches };
  writeTracker(mergedTracker());
  createEpic(root, "e1");
  addWorker(root, "e1", "w1", TASKS[0], PANE, DOCKER);
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("closeWorkerPane (280)", () => {
  it("closes the recorded pane by its id, once, and changes no record", () => {
    const { closer, calls } = fakeCloser();
    const before = JSON.stringify(readEpicState(root, "e1"));

    const r = closeWorkerPane(root, "e1", "w1", closer, env);

    expect(r).toEqual({ status: "closed", pane: PANE });
    expect(calls).toEqual([PANE]);
    expect(JSON.stringify(readEpicState(root, "e1"))).toBe(before);
    expect(worker("e1", "w1").pane).toBe(PANE);
    expect(worker("e1", "w1").finished_at).toBeUndefined();
  });

  // `330`: herdr's ids are letters and digits, not digits only (`wR:p3F`, `wR:p3M`).
  it.each(["wR:p3F", "wR:p3M", "w1:p2", "wAb9:pZ0z"])("closes a recorded pane in herdr's real form %s", (pane) => {
    addWorker(root, "e1", "w6", TASKS[1], pane, DOCKER);
    const { closer, calls } = fakeCloser();

    const r = closeWorkerPane(root, "e1", "w6", closer, env);

    expect(r).toEqual({ status: "closed", pane });
    expect(calls).toEqual([pane]);
  });

  it("refuses an empty or whitespace-only recorded pane without calling the closer (330)", () => {
    for (const pane of ["", "   "]) {
      addWorker(root, "e1", "w7", TASKS[1], undefined, DOCKER);
      editState("e1", (s) => {
        for (const w of s.workers) if (w.name === "w7") w.pane = pane;
      });
      const { closer, calls } = fakeCloser();
      const r = closeWorkerPane(root, "e1", "w7", closer, env);
      expect(r).toMatchObject({ status: "not-closed", reason: "no-pane" });
      expect(calls).toEqual([]);
    }
  });

  it("finish-worker after the close drops the pane and marks the worker finished", () => {
    closeWorkerPane(root, "e1", "w1", fakeCloser().closer, env);
    finishWorker(root, "e1", "w1");

    expect(worker("e1", "w1").finished_at).toBeTruthy();
    expect(worker("e1", "w1").pane).toBeUndefined();
  });

  it("never closes a host worker, nor a worker recorded with no runtime", () => {
    addWorker(root, "e1", "host1", TASKS[1], "w9:p48", HOST);
    addWorker(root, "e1", "bare", TASKS[2], "w9:p49", undefined);
    editState("e1", (s) => {
      for (const w of s.workers) if (w.name === "bare") delete w.runtime;
    });
    for (const name of ["host1", "bare"]) {
      const { closer, calls } = fakeCloser();
      const r = closeWorkerPane(root, "e1", name, closer, env);
      expect(r).toMatchObject({ status: "not-closed", reason: "host-worker" });
      expect(calls).toEqual([]);
    }
  });

  it("refuses a worker whose host launch record says its task ran on the host, whatever the epic says", () => {
    writeLaunchRecord(launches, projectKeyFor(root), TASKS[0], "host");
    const { closer, calls } = fakeCloser();

    const r = closeWorkerPane(root, "e1", "w1", closer, env);

    expect(r).toMatchObject({ status: "not-closed", reason: "host-worker" });
    expect(calls).toEqual([]);
  });

  it("refuses when the host launch record cannot be read: a fact that cannot be read never passes a gate", () => {
    fs.mkdirSync(path.dirname(launchRecordFile(launches, projectKeyFor(root), TASKS[0])), { recursive: true });
    fs.writeFileSync(launchRecordFile(launches, projectKeyFor(root), TASKS[0]), "{ not json");
    const { closer, calls } = fakeCloser();

    const r = closeWorkerPane(root, "e1", "w1", closer, env);

    expect(r).toMatchObject({ status: "not-closed", reason: "unreadable-launch" });
    expect(calls).toEqual([]);
  });

  // `327`: an unreadable record is refused whether the file or its folder is the unreadable part. Root reads
  // any file whatever its mode, so these two need a non-root user.
  const isRoot = typeof process.getuid === "function" && process.getuid() === 0;

  it.skipIf(isRoot)(
    "refuses when the host launch record file exists but cannot be read (chmod 000), without calling the closer",
    () => {
      const file = launchRecordFile(launches, projectKeyFor(root), TASKS[0]);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ version: 1, task: TASKS[0], runtime: "docker" }));
      fs.chmodSync(file, 0o000);
      const { closer, calls } = fakeCloser();
      try {
        const r = closeWorkerPane(root, "e1", "w1", closer, env);
        expect(r).toMatchObject({ status: "not-closed", reason: "unreadable-launch" });
        expect(calls).toEqual([]);
      } finally {
        fs.chmodSync(file, 0o600);
      }
    }
  );

  it.skipIf(isRoot)(
    "refuses when the launches folder itself cannot be read (chmod 000), without calling the closer",
    () => {
      const dir = path.dirname(launchRecordFile(launches, projectKeyFor(root), TASKS[0]));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, path.basename(launchRecordFile(launches, projectKeyFor(root), TASKS[0]))),
        JSON.stringify({ runtime: "docker" })
      );
      fs.chmodSync(dir, 0o000);
      const { closer, calls } = fakeCloser();
      try {
        const r = closeWorkerPane(root, "e1", "w1", closer, env);
        expect(r).toMatchObject({ status: "not-closed", reason: "unreadable-launch" });
        expect(calls).toEqual([]);
      } finally {
        fs.chmodSync(dir, 0o755);
      }
    }
  );

  it("refuses when the tracker's status.json cannot be read, without calling the closer", () => {
    fs.writeFileSync(path.join(tasksDir(), "status.json"), "{ not json");
    const { closer, calls } = fakeCloser();

    const r = closeWorkerPane(root, "e1", "w1", closer, env);

    expect(r).toMatchObject({ status: "not-closed", reason: "not-merged" });
    expect(calls).toEqual([]);
  });

  it("refuses when the epic's state.json cannot be read, without calling the closer", () => {
    fs.writeFileSync(path.join(epicDirFor(root, "e1")!, "state.json"), "{ not json");
    const { closer, calls } = fakeCloser();

    let outcome: "threw" | CloseResult["status"] = "closed";
    try {
      outcome = closeWorkerPane(root, "e1", "w1", closer, env).status;
    } catch {
      outcome = "threw";
    }

    expect(outcome === "threw" || outcome === "not-closed").toBe(true);
    expect(calls).toEqual([]);
  });

  it("refuses a finished worker without calling the closer", () => {
    finishWorker(root, "e1", "w1");
    const { closer, calls } = fakeCloser();

    const r = closeWorkerPane(root, "e1", "w1", closer, env);

    expect(r).toMatchObject({ status: "not-closed", reason: "already-finished" });
    expect(calls).toEqual([]);
  });

  it.each([
    ["no landing record", () => ({ status: "done" })],
    ["a refused landing", () => ({ status: "done", landing: { result: "refused", reason: "x", at: "t" } })],
    [
      "a pr-opened landing",
      () => ({ status: "done", landing: { result: "pr-opened", url: "https://x/1", head: "h", at: "t" } }),
    ],
    ["a merged landing marked unmerged", () => ({ status: "done", unmerged: true, landing: MERGED })],
  ])("refuses a task that is not recorded as merged (%s)", (_label, entry) => {
    writeTracker({ ...mergedTracker(), [TASKS[0]]: entry() });
    const { closer, calls } = fakeCloser();

    const r = closeWorkerPane(root, "e1", "w1", closer, env);

    expect(r).toMatchObject({ status: "not-closed", reason: "not-merged" });
    expect(calls).toEqual([]);
  });

  it("refuses a worker with no task recorded, as not merged", () => {
    addWorker(root, "e1", "w2", undefined, "w9:p50", DOCKER);
    const { closer, calls } = fakeCloser();

    const r = closeWorkerPane(root, "e1", "w2", closer, env);

    expect(r).toMatchObject({ status: "not-closed", reason: "not-merged" });
    expect(calls).toEqual([]);
  });

  it("refuses a Docker worker with no pane recorded", () => {
    addWorker(root, "e1", "w3", TASKS[1], undefined, DOCKER);
    const { closer, calls } = fakeCloser();

    const r = closeWorkerPane(root, "e1", "w3", closer, env);

    expect(r).toMatchObject({ status: "not-closed", reason: "no-pane" });
    expect(calls).toEqual([]);
  });

  it("refuses a recorded pane that is not a herdr pane id, without calling the closer", () => {
    addWorker(root, "e1", "w4", TASKS[2], "w9:p51", DOCKER);
    editState("e1", (s) => {
      for (const w of s.workers) if (w.name === "w4") w.pane = "focused";
    });
    const { closer, calls } = fakeCloser();

    const r = closeWorkerPane(root, "e1", "w4", closer, env);

    expect(r).toMatchObject({ status: "not-closed", reason: "invalid-pane" });
    expect(calls).toEqual([]);
  });

  // Same class as "focused": a word that is not a pane id but would still reach `herdr pane close`.
  // `330`: also every near-miss of the widened `w<id>:p<id>` form (letters and digits only, one colon).
  it.each([
    "focused",
    "all",
    "1",
    "w9",
    "1-2",
    "wR",
    "wR:",
    ":p3F",
    "wR:p",
    "w:p3F",
    "wR:p3F:p1",
    "wR:x3F",
    "xR:p3F",
    "wR:p3-F",
    "wR:p3_F",
    "wR:p3.F",
    "WR:p3F",
    "wR:P3F",
  ])("refuses a recorded pane %s that is not shaped like a herdr pane id (w<id>:p<id>)", (pane) => {
    addWorker(root, "e1", "w5", TASKS[2], undefined, DOCKER);
    editState("e1", (s) => {
      for (const w of s.workers) if (w.name === "w5") w.pane = pane;
    });
    const { closer, calls } = fakeCloser();

    const r = closeWorkerPane(root, "e1", "w5", closer, env);

    expect(r).toMatchObject({ status: "not-closed", reason: "invalid-pane" });
    expect(calls).toEqual([]);
  });

  it.each([
    ["HERDR_ENV unset", { HERDR_ENV: undefined }],
    ["HERDR_ENV 0", { HERDR_ENV: "0" }],
  ])("refuses when this session is not inside herdr (%s)", (_label, change) => {
    const { closer, calls } = fakeCloser();

    const r = closeWorkerPane(root, "e1", "w1", closer, { ...env, ...change });

    expect(r).toMatchObject({ status: "not-closed", reason: "not-in-herdr" });
    expect(calls).toEqual([]);
  });

  it("refuses the manager's own pane", () => {
    const { closer, calls } = fakeCloser();

    const r = closeWorkerPane(root, "e1", "w1", closer, { ...env, HERDR_PANE_ID: PANE });

    expect(r).toMatchObject({ status: "not-closed", reason: "own-pane" });
    expect(calls).toEqual([]);
  });

  it("refuses a pane another unfinished worker is recorded on, in another epic", () => {
    createEpic(root, "e2");
    addWorker(root, "e2", "other", TASKS[3], PANE, DOCKER);
    const { closer, calls } = fakeCloser();

    const r = closeWorkerPane(root, "e1", "w1", closer, env);

    expect(r).toMatchObject({ status: "not-closed", reason: "shared-pane" });
    expect(r.status === "not-closed" && r.detail).toContain("other");
    expect(calls).toEqual([]);
  });

  it("a finished worker on the same pane does not block the close", () => {
    createEpic(root, "e2");
    addWorker(root, "e2", "old", TASKS[3], PANE, DOCKER);
    finishWorker(root, "e2", "old");
    const { closer, calls } = fakeCloser();

    expect(closeWorkerPane(root, "e1", "w1", closer, env)).toEqual({ status: "closed", pane: PANE });
    expect(calls).toEqual([PANE]);
  });

  it("reports a refusal from herdr itself as refused, not unreachable", () => {
    const { closer } = fakeCloser({ ok: false, answered: true, error: "pane_not_found: no such pane" });

    const r = closeWorkerPane(root, "e1", "w1", closer, env);

    expect(r).toMatchObject({ status: "not-closed", reason: "refused", pane: PANE });
  });

  it("reports a herdr that could not be reached as unreachable, with the pane", () => {
    const { closer } = fakeCloser({ ok: false, answered: false, error: "spawnSync herdr ENOENT" });

    const r = closeWorkerPane(root, "e1", "w1", closer, env);

    expect(r).toMatchObject({ status: "not-closed", reason: "unreachable", pane: PANE });
  });

  it("throws for an unknown epic or an unknown worker", () => {
    expect(() => closeWorkerPane(root, "nope", "w1", fakeCloser().closer, env)).toThrow(/no epic "nope"/);
    expect(() => closeWorkerPane(root, "e1", "ghost", fakeCloser().closer, env)).toThrow(/no worker "ghost"/);
  });
});

describe("herdrPaneCloser against a fake herdr on PATH (280)", () => {
  let savedPath: string | undefined;
  let bin: string;
  const log = () => path.join(tmp, "herdr-argv.log");

  /** Writes a fake `herdr` that answers the way the probe in notes/280-herdr-close.md recorded it. */
  function fakeHerdr(body: string): void {
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(bin, "herdr"), `#!/bin/sh\necho "$@" >> '${log()}'\n${body}\n`, { mode: 0o755 });
  }

  beforeEach(() => {
    savedPath = process.env.PATH;
    bin = path.join(tmp, "bin");
  });

  afterEach(() => {
    process.env.PATH = savedPath;
  });

  it("runs `herdr pane close <recorded pane>` and reports the close", () => {
    fakeHerdr(`echo '{"id":"cli:pane:close","result":{"type":"ok"}}'\nexit 0`);
    process.env.PATH = bin;

    const r = closeWorkerPane(root, "e1", "w1", herdrPaneCloser, env);

    expect(r).toEqual({ status: "closed", pane: PANE });
    expect(fs.readFileSync(log(), "utf8").trim()).toBe(`pane close ${PANE}`);
  });

  it("a JSON error on stderr with exit 1 is a refusal, with herdr's code", () => {
    fakeHerdr(`echo '{"error":{"code":"pane_not_found","message":"no such pane"}}' >&2\nexit 1`);
    process.env.PATH = bin;

    const r = closeWorkerPane(root, "e1", "w1", herdrPaneCloser, env);

    expect(r).toMatchObject({ status: "not-closed", reason: "refused", pane: PANE });
    expect(r.status === "not-closed" && r.detail).toContain("pane_not_found");
  });

  it("a usage error (exit 2) is a refusal, not unreachable", () => {
    fakeHerdr(`echo 'usage: herdr pane close <pane>' >&2\nexit 2`);
    process.env.PATH = bin;

    expect(closeWorkerPane(root, "e1", "w1", herdrPaneCloser, env)).toMatchObject({ reason: "refused" });
  });

  it("a non-JSON failure (exit 1) is unreachable, not a refusal", () => {
    fakeHerdr(`echo 'connection refused' >&2\nexit 1`);
    process.env.PATH = bin;

    expect(closeWorkerPane(root, "e1", "w1", herdrPaneCloser, env)).toMatchObject({ reason: "unreachable" });
  });

  it("no herdr binary on PATH is unreachable", () => {
    fs.mkdirSync(bin, { recursive: true });
    process.env.PATH = bin;

    expect(closeWorkerPane(root, "e1", "w1", herdrPaneCloser, env)).toMatchObject({
      reason: "unreachable",
      pane: PANE,
    });
  });
});

describe("closeReport (280)", () => {
  const finish = "node .claude/scripts/maestro-epic.cjs finish-worker 'e1' 'w1'";
  const prune = "node .claude/scripts/maestro-worker-runtime.cjs prune";
  const bangLines = (text: string) => text.split("\n").filter((l) => l.startsWith("!"));

  it("closed: names the next steps and prints no `!` line", () => {
    const text = closeReport({ status: "closed", pane: PANE }, "e1", "w1");

    expect(text).toContain(`Closed herdr pane ${PANE}`);
    expect(text).toContain(finish);
    expect(text).toContain(prune);
    expect(bangLines(text)).toEqual([]);
  });

  it("unreachable: one `!` line joining the close, finish-worker and prune with &&, and no retry", () => {
    const result: CloseResult = { status: "not-closed", reason: "unreachable", detail: "x", pane: PANE };
    const text = closeReport(result, "e1", "w1");
    const lines = bangLines(text);

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(
      /^! herdr pane close 'w9:p47' && node \.claude\/scripts\/maestro-epic\.cjs finish-worker /
    );
    expect(lines[0]).toContain(` && ${prune}`);
    expect(text).toContain("Do not retry");
  });

  it("refused: says the missing pane proves nothing and asks the user, with no `!` line", () => {
    const text = closeReport(
      { status: "not-closed", reason: "refused", detail: "pane_not_found: gone", pane: PANE },
      "e1",
      "w1"
    );

    expect(text).toContain("NOT closed");
    expect(text).toContain("no proof that the session stopped");
    expect(text).toContain("ask them to stop the session");
    expect(bangLines(text)).toEqual([]);
  });

  it("a host worker is asked for, with no close command and no `!` line", () => {
    const text = closeReport({ status: "not-closed", reason: "host-worker", detail: "not Docker" }, "e1", "w1");

    expect(text).toContain("NOT closed");
    expect(text).toContain("ask them to stop the session");
    expect(bangLines(text)).toEqual([]);
  });

  // `327`: an unreadable launch record names the fix (/maestro-update) before the bare "stop the session" advice.
  it("unreadable-launch: names /maestro-update and the launches folder as the fix, prints no `!` line", () => {
    const text = closeReport(
      { status: "not-closed", reason: "unreadable-launch", detail: "x", pane: PANE },
      "e1",
      "w1"
    );

    expect(text).toContain("NOT closed");
    expect(text).toContain("/maestro-update");
    expect(text).toContain("~/.config/maestro/launches");
    expect(text).toContain("sandbox.filesystem.allowRead");
    expect(text.indexOf("/maestro-update")).toBeLessThan(text.indexOf("stop the session"));
    expect(bangLines(text)).toEqual([]);
  });

  it("an already-finished worker is only pruned", () => {
    const text = closeReport({ status: "not-closed", reason: "already-finished", detail: "x" }, "e1", "w1");

    expect(text).toContain(prune);
    expect(text).not.toContain("finish-worker");
  });
});
