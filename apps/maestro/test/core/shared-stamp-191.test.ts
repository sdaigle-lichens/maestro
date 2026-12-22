// `191`: a containerized worker must not act on, or overwrite, a status.json / state.json that the
// host changed after the container started. Docker Desktop can keep showing the old content of a
// file the host replaced by rename; the stamps (shared-stamp.ts) are what tell the two apart.
// The stale view is built exactly as the container sees it: the stamps describe the host's newer
// content while the file still holds the old text. Real files and the real scripts; nothing mocked.
// The live check (a real container over a real bind mount) is the user's; see the task report.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { addWorker, createEpic, epicOfTask, readEpicState, showEpic, taskStatusOf } from "../../src/core/epics.js";
import {
  STAMP_DIR,
  isFreshShared,
  stampExisting,
  stampName,
  stampSharedFiles,
  writeStamped,
} from "../../src/core/shared-stamp.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const scripts = path.resolve(here, "../../../../plugins/maestro/scripts");
const requireCjs = createRequire(import.meta.url);
const tasksLib = requireCjs(path.join(scripts, "lib", "maestro-tasks.cjs")) as {
  sync: (root: string) => unknown;
  markDone: (root: string, file: string, opts?: { unmerged?: boolean }) => unknown;
  statusPath: (root: string) => string;
  stampName: (file: string, text: string) => string;
  writeStatus: (root: string, map: Record<string, unknown>) => unknown;
};

const TASK = "001-first.md";
const BODY = "# first\n\n## Acceptance criteria\n\n- it works\n";

let tmp: string;
let home: string;
let root: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-191-stamp-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home);
  root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), BODY);
  fs.writeFileSync(
    path.join(root, ".claude", "maestro-tasks", "002-second.md"),
    `${BODY}\n## Blocked by\n\n\`${TASK}\`\n`
  );
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const statusFile = () => tasksLib.statusPath(root);
const inboxDir = () => `${root}/.claude/epics/e1/inbox`;
const stateFile = () => path.join(root, ".claude", "epics", "e1", "state.json");

/** Runs `change` as the host would, then puts the file back to what the container still shows. */
function goStale(file: string, change: () => void): string {
  const seen = fs.readFileSync(file, "utf8");
  change();
  const host = fs.readFileSync(file, "utf8");
  expect(host).not.toBe(seen);
  fs.writeFileSync(file, seen);
  return host;
}

function run(script: string, args: string[], container: boolean) {
  const res = runScript([path.join(scripts, script), ...args], {
    encoding: "utf8",
    env: pinnedEnv(home, {
      CLAUDE_PROJECT_DIR: root,
      ...(container ? { MAESTRO_WORKER_RUNTIME: "docker" } : {}),
    }),
  });
  return { code: res.status, out: `${res.stdout}${res.stderr}` };
}

const STALE = "out of date in this container";

describe("the stamp primitives (191)", () => {
  it("names a stamp the same in the app and in the hand-written plugin twin", () => {
    for (const text of ["", "{}\n", '{"a": 1}\n', "unicode é\n"]) {
      expect(tasksLib.stampName("/x/status.json", text)).toBe(stampName("/x/status.json", text));
    }
  });

  it("a stamped write is fresh, an older text is stale, and only the newest stamp is kept", () => {
    const f = path.join(tmp, "f.json");
    writeStamped(f, "one\n");
    writeStamped(f, "two\n");

    expect(isFreshShared(f)).toBe(true);
    fs.writeFileSync(f, "one\n");
    expect(isFreshShared(f)).toBe(false);
    const stamps = fs.readdirSync(path.join(tmp, STAMP_DIR)).filter((n) => n !== ".gitignore");
    expect(stamps).toEqual([stampName(f, "two\n")]);
    expect(fs.readFileSync(path.join(tmp, STAMP_DIR, ".gitignore"), "utf8")).toBe("*\n");
  });

  it("a file nothing ever stamped is fresh, and stampExisting adopts what is there", () => {
    const f = path.join(tmp, "g.json");
    fs.writeFileSync(f, "plain\n");
    expect(isFreshShared(f)).toBe(true);

    stampExisting(f);
    fs.writeFileSync(f, "changed by hand\n");

    expect(isFreshShared(f)).toBe(false);
  });

  it("the launcher's stampSharedFiles stamps the tracker and each epic's state", () => {
    tasksLib.sync(root);
    createEpic(root, "e1");
    fs.rmSync(path.join(root, ".claude", "maestro-tasks", STAMP_DIR), { recursive: true, force: true });
    fs.rmSync(path.join(root, ".claude", "epics", "e1", STAMP_DIR), { recursive: true, force: true });

    const done = stampSharedFiles(root);

    // `200`: the task bodies are stamped too, after the tracker and the epic states
    expect(done.slice(0, 2)).toEqual([statusFile(), stateFile()]);
    expect(done.slice(2).map((f) => path.basename(f))).toEqual([TASK, "002-second.md"]);
    fs.writeFileSync(statusFile(), "{}\n");
    expect(isFreshShared(statusFile())).toBe(false);
  });
});

describe("maestro-task-status.cjs in a container with a stale tracker (191)", () => {
  let hostText: string;

  beforeEach(() => {
    tasksLib.sync(root);
    hostText = goStale(statusFile(), () => tasksLib.markDone(root, TASK, { unmerged: true }));
  });

  for (const args of [["sync"], ["mark-merged", TASK]]) {
    it(`${args[0]} refuses, names the way out, and leaves the file alone`, () => {
      const staleText = fs.readFileSync(statusFile(), "utf8");

      const r = run("maestro-task-status.cjs", args, true);

      expect(r.code).toBe(1);
      expect(r.out).toContain(STALE);
      expect(r.out).toContain("--resume");
      expect(fs.readFileSync(statusFile(), "utf8")).toBe(staleText);
      expect(staleText).not.toBe(hostText);
    });
  }

  it("done succeeds from the stamp's copy and keeps the host's tracker (391)", () => {
    const r = run("maestro-task-status.cjs", ["done", TASK], true);

    expect(r.out).not.toContain(STALE);
    expect(r.code, r.out).toBe(0);
    expect(JSON.parse(fs.readFileSync(statusFile(), "utf8"))[TASK].status).toBe("done");
  });

  it("land-result refuses too", () => {
    const git = (...a: string[]) =>
      spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: root, encoding: "utf8" });
    git("init", "-q", "-b", "main");
    git("add", "-A");
    git("commit", "-q", "-m", "c0");
    const head = git("rev-parse", "HEAD").stdout.trim();
    const r = run(
      "maestro-task-status.cjs",
      ["land-result", TASK, "pr-opened", "https://x/pr/1", "--head", head],
      true
    );

    expect(r.out).toContain(STALE);
    expect(r.code).toBe(1);
  });

  it("the same commands on the host are not blocked by it", () => {
    const r = run("maestro-task-status.cjs", ["sync"], false);

    expect(r.code).toBe(0);
    expect(r.out).not.toContain(STALE);
  });

  it("a current tracker lets a container command through and keeps it current", () => {
    fs.writeFileSync(statusFile(), hostText);

    const r = run("maestro-task-status.cjs", ["sync"], true);

    expect(r.code).toBe(0);
    expect(isFreshShared(statusFile())).toBe(true);
  });
});

describe("maestro-task-status.cjs in a container with a stale task file (191)", () => {
  it("refuses when the file's blockers differ from the host's tracker, and writes nothing", () => {
    tasksLib.sync(root);
    const before = fs.readFileSync(statusFile(), "utf8");
    // A host that never stamped the body (an older host): only the `## Blocked by` comparison can notice.
    const stamps = path.join(root, ".claude", "maestro-tasks", STAMP_DIR);
    for (const n of fs.readdirSync(stamps)) if (n.startsWith("002-second.md.")) fs.rmSync(path.join(stamps, n));
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "002-second.md"), BODY);

    const r = run("maestro-task-status.cjs", ["done", "002-second.md"], true);

    expect(r.code).toBe(1);
    expect(r.out).toContain("002-second.md lists different blockers than the host's tracker");
    expect(fs.readFileSync(statusFile(), "utf8")).toBe(before);
  });

  it("the same edit on the host is a normal sync", () => {
    tasksLib.sync(root);
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "002-second.md"), BODY);

    expect(run("maestro-task-status.cjs", ["sync"], false).code).toBe(0);
  });
});

describe("maestro-epic.cjs in a container with a stale state.json (191)", () => {
  let body: string;
  let hostState: string;

  beforeEach(() => {
    tasksLib.sync(root);
    createEpic(root, "e1");
    setTaskEpic(root, [TASK], "e1");
    body = path.join(tmp, "body.md");
    fs.writeFileSync(body, "progress\n");
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "001-first.review.md"), "review\n");
    addWorker(root, "e1", "w0", TASK);
    hostState = goStale(stateFile(), () => addWorker(root, "e1", "w-host", "002-second.md"));
  });

  const cases: [string, string[]][] = [
    ["add-worker", ["add-worker", "e1", "w2"]],
    ["remove-worker", ["remove-worker", "e1", "w0"]],
    ["finish-worker", ["finish-worker", "e1", "w0"]],
    ["set-manager", ["set-manager", "e1", "boss"]],
  ];

  for (const [name, args] of cases) {
    it(`${name} refuses and leaves the file and the inbox alone`, () => {
      const staleText = fs.readFileSync(stateFile(), "utf8");
      const inbox = path.join(root, ".claude", "epics", "e1", "inbox");

      const r = run(
        "maestro-epic.cjs",
        args.map((a) => (a === "BODY" ? body : a)),
        true
      );

      expect(r.code).toBe(1);
      expect(r.out).toContain(STALE);
      expect(fs.readFileSync(stateFile(), "utf8")).toBe(staleText);
      expect(fs.existsSync(inbox) ? fs.readdirSync(inbox).filter((f) => f.endsWith(".md")) : []).toEqual([]);
    });
  }

  it.each([
    ["report", ["report", "--task", TASK, "--file", "BODY", "--from", "w1"]],
    [
      "review-request",
      ["review-request", "--task", TASK, "--file", ".claude/maestro-tasks/001-first.review.md", "--from", "w1"],
    ],
  ])("%s writes only its new inbox file, never the stale state.json (221)", (_name, args) => {
    const staleText = fs.readFileSync(stateFile(), "utf8");

    const r = run(
      "maestro-epic.cjs",
      args.map((a) => (a === "BODY" ? body : a)),
      true
    );

    expect(r.code, r.out).toBe(0);
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(staleText);
    expect(fs.readdirSync(inboxDir()).filter((f) => f.endsWith(".md"))).toHaveLength(1);
  });

  it("the same report on the host goes through and does not lose the host's worker", () => {
    fs.writeFileSync(stateFile(), hostState); // on the host the file is what the host wrote
    const r = run("maestro-epic.cjs", ["report", "--task", TASK, "--file", body, "--from", "w1"], false);

    expect(r.code).toBe(0);
    expect(readEpicState(root, "e1")?.workers.map((w) => w.name)).toContain("w-host");
  });
});

describe("maestro-epic.cjs reads of a stale tracker in a container (191)", () => {
  beforeEach(() => {
    tasksLib.sync(root);
    createEpic(root, "e1");
    setTaskEpic(root, [TASK], "e1");
    goStale(statusFile(), () => tasksLib.markDone(root, TASK));
  });

  it("a stale tracker never judges a done report: one with no commit is still refused (221)", () => {
    const body = path.join(tmp, "body.md");
    fs.writeFileSync(body, "Status: done\n");

    const r = run("maestro-epic.cjs", ["report", "--task", TASK, "--file", body], true);

    expect(r.code).toBe(1);
    expect(r.out).not.toContain(STALE);
  });

  it("the epic and status lookups read the stamp's copy in a container (391)", () => {
    process.env.MAESTRO_WORKER_RUNTIME = "docker";
    try {
      expect(epicOfTask(root, TASK)).toBe("e1"); // 221: a routing read is loose
      expect(taskStatusOf(root, TASK)).toBe("done"); // 391: the host's copy, not a refusal
      expect(() => showEpic(root, "e1", home)).not.toThrow();
    } finally {
      delete process.env.MAESTRO_WORKER_RUNTIME;
    }
    expect(epicOfTask(root, TASK)).toBe("e1");
  });
});
