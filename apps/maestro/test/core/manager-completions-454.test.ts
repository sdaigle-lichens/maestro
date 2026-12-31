// `454`: the reply box's completion lists for a worker's tab and an other session's page (manager-completions.ts
// loadSessionCompletions) read the files of the chat's own linked worktree, not the main checkout's, when it has one.
// Real git: a main checkout and a linked worktree (`git worktree add`), each with its own tracked file. Real epic
// state; a fake herdr that answers the panes. Unit only.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { addWorker, createEpic, setManager } from "../../src/core/epics.js";
import type { OtherSession } from "../../src/core/contracts.js";
import type { HerdrPane, HerdrPort } from "../../src/core/herdr-client.js";
import { loadSessionCompletions } from "../../src/core/manager-completions.js";
import { managerKey } from "../../src/core/managers.js";

const SID = "5a1f0c2e-7b3d-4e8a-9c61-0d2e4f6a8b10";
const SID_HOST = "6b2a1d3f-8c4e-4f9b-8d72-1e3f5a7b9c21";
const SID_OTHER = "8d4c3f5b-0e6a-4b1d-8f94-3a5b7c9d0e43";

let tmp = "";
let main = "";
let linked = "";
let home = "";

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", ["-c", "user.name=probe", "-c", "user.email=probe@example.test", ...args], {
    cwd,
    stdio: "ignore",
  });
}
function put(dir: string, rel: string, text: string): void {
  fs.writeFileSync(path.join(dir, rel), text);
}

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-454-compl-")));
  main = path.join(tmp, "alpha");
  linked = path.join(tmp, "alpha-task-10");
  home = path.join(tmp, "home");
  fs.mkdirSync(main);
  fs.mkdirSync(home);
  git(main, "init", "-q", "-b", "main");
  put(main, "shared.md", "shared\n");
  git(main, "add", "shared.md");
  git(main, "commit", "-q", "-m", "base");
  git(main, "worktree", "add", "-q", "-b", "task-10", linked);
  // Each root gets a file the other does not have: main after the branch point, the linked worktree on its branch.
  put(main, "main-only.md", "main\n");
  git(main, "add", "main-only.md");
  git(main, "commit", "-q", "-m", "main file");
  put(linked, "wt-only.md", "linked\n");
  git(linked, "add", "wt-only.md");
  git(linked, "commit", "-q", "-m", "linked file");
  createEpic(main, "billing", { goal: "g" });
  setManager(main, "billing", "bill-mgr", SID);
  addWorker(main, "billing", "w-host", "10-x.md", "w1:p2", { runtime: "host", manager_approval: false });
  addWorker(main, "billing", "w-none", "99-z.md", "w1:p9", { runtime: "host", manager_approval: false });
});
afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const port = (panes: HerdrPane[]): HerdrPort =>
  ({
    listPanes: async () => panes,
    readPane: async () => "",
    promptAgent: async () => ({ ok: true }),
    sendKeys: async () => ({ ok: true }),
    focusPane: async () => ({ ok: true }),
  }) as HerdrPort;

const session = (worktree: string | null): OtherSession =>
  ({
    id: "s-other",
    sessionId: SID_OTHER,
    name: "other",
    projectRoot: main,
    projectName: "alpha",
    worktree,
    paneId: null,
    state: "live",
  }) as unknown as OtherSession;

const opts = (panes: HerdrPane[], sessions: OtherSession[]) => ({
  herdr: port(panes),
  otherSessions: () => sessions,
  bundledAgentsDir: null,
  homeDir: home,
});

describe("an other session's completions come from its linked worktree (454)", () => {
  it("a session that runs in a linked worktree lists that worktree's files, and not the main checkout's", async () => {
    const r = await loadSessionCompletions({ kind: "other", id: "s-other" }, opts([], [session(linked)]));
    expect(r).toMatchObject({ ok: true, projectRoot: linked });
    if (!r.ok) return;
    expect(r.completions.files).toContain("wt-only.md");
    expect(r.completions.files).not.toContain("main-only.md");
  });

  it("a session in the main checkout (no worktree) lists the main checkout's files", async () => {
    const r = await loadSessionCompletions({ kind: "other", id: "s-other" }, opts([], [session(null)]));
    expect(r).toMatchObject({ ok: true, projectRoot: main });
    if (!r.ok) return;
    expect(r.completions.files).toContain("main-only.md");
    expect(r.completions.files).not.toContain("wt-only.md");
  });

  it("a session no longer live is unknown: no completions", async () => {
    const r = await loadSessionCompletions({ kind: "other", id: "gone" }, opts([], [session(linked)]));
    expect(r).toMatchObject({ ok: false, reason: "unknown" });
  });

  it("a ref that is not a session or worker ref is unknown", async () => {
    expect(await loadSessionCompletions({ kind: "other" }, opts([], []))).toMatchObject({
      ok: false,
      reason: "unknown",
    });
    expect(await loadSessionCompletions("w1:p4", opts([], []))).toMatchObject({ ok: false, reason: "unknown" });
  });
});

describe("a worker's completions: its live pane's linked worktree, else the main checkout (454)", () => {
  const workerRef = () => ({ kind: "worker", key: managerKey(main, "billing"), worker: "w-host" });
  const hostPane = (cwd: string): HerdrPane => ({
    paneId: "w1:p2",
    agentStatus: "idle",
    title: "",
    sessionId: SID_HOST,
    cwd,
  });

  it("a host worker whose live pane sits in a linked worktree lists that worktree's files", async () => {
    const r = await loadSessionCompletions(workerRef(), opts([hostPane(linked)], []));
    expect(r).toMatchObject({ ok: true, projectRoot: linked });
    if (!r.ok) return;
    expect(r.completions.files).toContain("wt-only.md");
    expect(r.completions.files).not.toContain("main-only.md");
  });

  it("a worker with no live pane lists its task worktree's files (the worktree of its task)", async () => {
    const r = await loadSessionCompletions(workerRef(), opts([], []));
    expect(r).toMatchObject({ ok: true, projectRoot: linked });
    if (!r.ok) return;
    expect(r.completions.files).toContain("wt-only.md");
  });

  it("a worker whose task has no worktree falls back to the main checkout's files", async () => {
    const ref = { kind: "worker", key: managerKey(main, "billing"), worker: "w-none" };
    const r = await loadSessionCompletions(ref, opts([], []));
    expect(r).toMatchObject({ ok: true, projectRoot: main });
    if (!r.ok) return;
    expect(r.completions.files).toContain("main-only.md");
    expect(r.completions.files).not.toContain("wt-only.md");
  });

  it("a worker of a manager that is not known is unknown", async () => {
    const bad = { kind: "worker", key: managerKey(main, "nope"), worker: "w-host" };
    expect(await loadSessionCompletions(bad, opts([], []))).toMatchObject({ ok: false, reason: "unknown" });
  });
});
