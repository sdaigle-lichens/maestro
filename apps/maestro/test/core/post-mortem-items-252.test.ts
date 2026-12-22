// `252`: post-mortem items are recorded without asking (worker and manager), carry source, date,
// description, evidence and status, and a review lists only the unreviewed ones, grouped, counted and
// sorted; a recorded decision keeps an item out of the next review. Real plugin script, real epic files.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

import { STAMP_DIR } from "../../src/core/shared-stamp.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const CLI = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-epic.cjs");
const EPIC = "e252";
const T1 = "301-a.md";
const T2 = "302-b.md";

let tmp: string;
let root: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-252-")));
  root = path.join(tmp, "proj");
  const tasks = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(path.join(tasks, "claims"), { recursive: true });
  fs.writeFileSync(
    path.join(tasks, "status.json"),
    JSON.stringify({
      [T1]: { status: "ready", epic: EPIC },
      [T2]: { status: "ready", epic: EPIC },
      "303-c.md": { status: "ready" },
    })
  );
  const epicDir = path.join(root, ".claude", "epics", EPIC);
  fs.mkdirSync(epicDir, { recursive: true });
  fs.writeFileSync(
    path.join(epicDir, "state.json"),
    JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: null, workers: [], log: [] })
  );
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function cliEnv(extra: Record<string, string> = {}) {
  const env = pinnedEnv(tmp, {});
  env.CLAUDE_PROJECT_DIR = root;
  delete env.MAESTRO_WORKER_RUNTIME;
  return { ...env, ...extra };
}

function cli(args: string[], extra: Record<string, string> = {}) {
  return runScript([CLI, ...args], { cwd: root, encoding: "utf8", env: cliEnv(extra) });
}

function cliAsync(args: string[]): Promise<number | null> {
  return new Promise((resolve) => {
    const child = spawn("node", [CLI, ...args], { cwd: root, env: cliEnv(), stdio: "ignore" });
    child.on("close", resolve);
  });
}

const stored = () =>
  (
    JSON.parse(fs.readFileSync(path.join(root, ".claude", "epics", EPIC, "post-mortem.json"), "utf8")) as {
      items: Record<string, unknown>[];
    }
  ).items;

const add = (task: string, description: string, extra: string[] = []) =>
  cli([
    "post-mortem-add",
    "--task",
    task,
    "--description",
    description,
    "--evidence",
    "log line 4",
    "--from",
    "w",
    ...extra,
  ]);

describe("post-mortem items (252)", () => {
  it("a worker's item carries source, date, description, evidence and status unreviewed", () => {
    const r = add(T1, "typecheck ran twice");
    expect(r.status).toBe(0);
    const [item] = stored();
    expect(item).toMatchObject({
      id: "p001",
      description: "typecheck ran twice",
      evidence: "log line 4",
      status: "unreviewed",
      priority: "normal",
      source: { kind: "worker", task: T1 },
    });
    expect(String(item.at)).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("the manager records its own item by slug, and a task in no epic is refused", () => {
    expect(cli(["post-mortem-add", EPIC, "--description", "merge blocked", "--evidence", "sandbox error"]).status).toBe(
      0
    );
    expect(stored()[0]).toMatchObject({ source: { kind: "manager" }, status: "unreviewed" });
    const none = add("303-c.md", "x");
    expect(none.status).not.toBe(0);
    expect(none.stderr).toContain("belongs to no epic");
    expect(none.stderr).toContain("nothing was recorded");
    expect(stored()).toHaveLength(1);
  });

  it("refuses an item without evidence or with a bad priority, writing nothing", () => {
    expect(cli(["post-mortem-add", EPIC, "--description", "d", "--evidence", " "]).status).not.toBe(0);
    expect(add(T1, "d", ["--priority", "urgent"]).status).not.toBe(0);
    expect(fs.existsSync(path.join(root, ".claude", "epics", EPIC, "post-mortem.json"))).toBe(false);
  });

  it("review lists only unreviewed items, groups repeats with a count and sorts by priority", () => {
    add(T1, "a stray write", ["--topic", "stray write", "--priority", "low"]);
    add(T2, "stray write again", ["--topic", "Stray  write"]);
    add(T1, "slow tests", ["--priority", "high"]);
    add(T1, "one-off", []);
    const out = cli(["post-mortem-review", EPIC]).stdout;
    expect(out).toContain("4 unreviewed post-mortem item(s) in 3 group(s)");
    const order = ["slow tests", "stray write (x2", "one-off"].map((s) => out.indexOf(s));
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(out).toContain("(x2; 301, 302)");
    // `371`: one short line per item, no evidence; the full item is one named command away
    expect(out).not.toContain("log line 4");
    expect(out).toContain(`post-mortem-show ${EPIC} <id>`);
  });

  it("a recorded decision keeps the item out of the next review, and a decided id is refused", () => {
    add(T1, "slow tests");
    add(T2, "other");
    expect(cli(["post-mortem-decide", EPIC, "drop", "p001", "--note", "known"]).status).toBe(0);
    expect(stored()[0]).toMatchObject({ status: "drop", decision_note: "known" });
    const out = cli(["post-mortem-review", EPIC]).stdout;
    expect(out).not.toContain("slow tests");
    expect(out).toContain("other");
    const again = cli(["post-mortem-decide", EPIC, "fix", "p002", "p001"]);
    expect(again.status).not.toBe(0);
    expect(stored()[1].status).toBe("unreviewed");
    expect(cli(["post-mortem-decide", EPIC, "later", "p002"]).status).not.toBe(0);
  });

  it("an epic with nothing unreviewed says so", () => {
    expect(cli(["post-mortem-review", EPIC]).stdout).toContain("no unreviewed post-mortem items");
  });

  it("sessions recording at the same time lose no item and share no id", async () => {
    const codes = await Promise.all(
      Array.from({ length: 12 }, (_, n) =>
        cliAsync(["post-mortem-add", "--task", n % 3 ? T1 : T2, "--description", `problem ${n}`, "--evidence", "log"])
      )
    );
    expect(codes.every((c) => c === 0)).toBe(true);
    const items = stored();
    expect(items).toHaveLength(12);
    expect(new Set(items.map((i) => i.id)).size).toBe(12);
    expect(new Set(items.map((i) => i.description)).size).toBe(12);
  });

  it("a concurrent decision and new records keep every item", async () => {
    add(T1, "first");
    const codes = await Promise.all([
      cliAsync(["post-mortem-decide", EPIC, "drop", "p001"]),
      ...Array.from({ length: 5 }, (_, n) =>
        cliAsync(["post-mortem-add", EPIC, "--description", `m${n}`, "--evidence", "e"])
      ),
    ]);
    expect(codes.every((c) => c === 0)).toBe(true);
    const items = stored();
    expect(items).toHaveLength(6);
    expect(items.find((i) => i.id === "p001")?.status).toBe("drop");
  });

  it("a container add after the host's add keeps the host's newer item and appends its own (391)", () => {
    add(T1, "first");
    const file = path.join(root, ".claude", "epics", EPIC, "post-mortem.json");
    const seen = fs.readFileSync(file, "utf8");
    expect(add(T1, "host-later").status).toBe(0); // the host's write, stamped by rename
    fs.writeFileSync(file, seen); // the container still shows the older content
    const docker = { MAESTRO_WORKER_RUNTIME: "docker" };

    const r = cli(["post-mortem-add", "--task", T1, "--description", "mine", "--evidence", "e"], docker);

    expect(r.status, r.stderr).toBe(0);
    expect(stored().map((i) => i.description)).toEqual(expect.arrayContaining(["first", "host-later", "mine"]));
  });

  it("a container whose post-mortem stamp is forged is refused and writes nothing, and review refuses too (391)", () => {
    add(T1, "first");
    const file = path.join(root, ".claude", "epics", EPIC, "post-mortem.json");
    const seen = fs.readFileSync(file, "utf8");
    expect(add(T1, "host-later").status).toBe(0); // the host's write, stamped by rename
    fs.writeFileSync(file, seen); // the container's view is now stale
    const stampDir = path.join(path.dirname(file), STAMP_DIR);
    const stamp = fs.readdirSync(stampDir).find((n) => n.startsWith("post-mortem.json."))!;
    fs.writeFileSync(path.join(stampDir, stamp), "forged\n");
    const before = fs.readFileSync(file, "utf8");
    const docker = { MAESTRO_WORKER_RUNTIME: "docker" };

    const r = cli(["post-mortem-add", "--task", T1, "--description", "mine", "--evidence", "e"], docker);

    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("out of date in this container");
    expect(cli(["post-mortem-decide", EPIC, "drop", "p001"], docker).status).not.toBe(0);
    expect(cli(["post-mortem-review", EPIC], docker).stderr).toContain("out of date in this container");
    expect(fs.readFileSync(file, "utf8")).toBe(before);
    // the host writes on and stamps: the container's view is current again
    expect(add(T1, "host").status).toBe(0);
    expect(cli(["post-mortem-review", EPIC], docker).status).toBe(0);
  });

  it("an unreadable store is refused, never read as empty and overwritten", () => {
    const file = path.join(root, ".claude", "epics", EPIC, "post-mortem.json");
    fs.writeFileSync(file, "{ not json");
    expect(cli(["post-mortem-add", EPIC, "--description", "d", "--evidence", "e"]).status).not.toBe(0);
    expect(fs.readFileSync(file, "utf8")).toBe("{ not json");
  });

  it("a fresh epic lock held past the wait is refused, and the item is not written", () => {
    // a lock dir made now is not stale (15 s), so the writer waits its 5 s budget and gives up
    const dir = path.join(root, ".claude", "epics", EPIC);
    fs.mkdirSync(path.join(dir, ".lock"));
    const r = cli(["post-mortem-add", EPIC, "--description", "blocked", "--evidence", "e"]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("locked by another writer");
    expect(fs.existsSync(path.join(dir, "post-mortem.json"))).toBe(false);
    fs.rmSync(path.join(dir, ".lock"), { recursive: true, force: true });
  }, 30000);

  it("a store whose items field is not a list is refused too, and an unknown epic records nothing", () => {
    const file = path.join(root, ".claude", "epics", EPIC, "post-mortem.json");
    fs.writeFileSync(file, JSON.stringify({ items: "not a list" }));
    const before = fs.readFileSync(file, "utf8");
    expect(cli(["post-mortem-add", EPIC, "--description", "d", "--evidence", "e"]).status).not.toBe(0);
    expect(cli(["post-mortem-decide", EPIC, "drop", "p001"]).status).not.toBe(0);
    expect(fs.readFileSync(file, "utf8")).toBe(before);
    const unknown = cli(["post-mortem-add", "no-such-epic", "--description", "d", "--evidence", "e"]);
    expect(unknown.status).not.toBe(0);
    expect(fs.existsSync(path.join(root, ".claude", "epics", "no-such-epic"))).toBe(false);
  });
});
