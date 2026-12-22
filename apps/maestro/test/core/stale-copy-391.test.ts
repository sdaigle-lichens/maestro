// 391: a containerized worker's own done, post-mortem-add and approval-request --unreachable read the
// host's latest text through the one stamp's copy, instead of refusing. Every case here has the host replace the
// file by rename (a stamped write), then puts the container's old view back, so the view is genuinely stale.
// The tracker and post-mortem cases run the real scripts; the unreachable marker runs in-process. The fail-closed
// cases (forged, empty legacy, two stamps, oversize, hard link, symlink) refuse and write nothing.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { createEpic, markManagerUnreachable, updateState } from "../../src/core/epics.js";
import { STAMP_DIR, isFreshShared } from "../../src/core/shared-stamp.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const scripts = path.resolve(here, "../../../../plugins/maestro/scripts");
const requireCjs = createRequire(import.meta.url);
const tasksLib = requireCjs(path.join(scripts, "lib", "maestro-tasks.cjs")) as {
  markDone: (root: string, file: string, opts?: { unmerged?: boolean }) => unknown;
  sync: (root: string) => unknown;
  statusPath: (root: string) => string;
};

const TASK = "001-first.md";
const OTHER = "002-second.md";
const NEW = "003-new.md";
const EPIC = "e391";
const BODY = "# task\n\n## Acceptance criteria\n\n- it works\n";
const DIRECTION = "\n## Manager direction\n\n- hold until 198 merges\n";
const STALE = "out of date in this container";
const SIXTEEN_MIB = 16 * 1024 * 1024;

let tmp: string;
let home: string;
let root: string;

const tasksDir = () => path.join(root, ".claude", "maestro-tasks");
const taskFile = (name: string) => path.join(tasksDir(), name);
const statusFile = () => tasksLib.statusPath(root);
const epicDir = () => path.join(root, ".claude", "epics", EPIC);
const stateFile = () => path.join(epicDir(), "state.json");
const pmFile = () => path.join(epicDir(), "post-mortem.json");
const read = (file: string) => fs.readFileSync(file, "utf8");

/** The stamp files of file, as full paths. */
function stampsOf(file: string): string[] {
  const dir = path.join(path.dirname(file), STAMP_DIR);
  return fs
    .readdirSync(dir)
    .filter((n) => n.startsWith(path.basename(file) + "."))
    .map((n) => path.join(dir, n));
}

/** The host changes file with host (a stamped write), then the container's old view of it is put back. */
function staleAfter(file: string, host: () => void): string {
  const seen = read(file);
  host();
  expect(read(file)).not.toBe(seen);
  fs.writeFileSync(file, seen);
  return seen;
}

/** How the one stamp of a file is corrupted in each fail-closed case; the file's view stays stale. */
const MANGLES: [string, (stamp: string) => void][] = [
  ["a forged copy (its hash is not its name)", (s) => fs.writeFileSync(s, "forged\n")],
  ["an empty legacy stamp (written before 391)", (s) => fs.writeFileSync(s, "")],
  ["two stamps", (s) => fs.copyFileSync(s, s + ".0123456789abcdef0123")],
  ["a copy over 16 MiB", (s) => fs.writeFileSync(s, Buffer.alloc(SIXTEEN_MIB + 1, 0x61))],
  ["a hard-linked stamp", (s) => fs.linkSync(s, path.join(tmp, "elsewhere-link"))],
  [
    "a symlinked stamp",
    (s) => {
      fs.unlinkSync(s);
      fs.symlinkSync(path.join(tmp, "elsewhere"), s);
    },
  ],
];

function env(docker: boolean) {
  const e = pinnedEnv(home, { CLAUDE_PROJECT_DIR: root });
  if (docker) e.MAESTRO_WORKER_RUNTIME = "docker";
  else delete e.MAESTRO_WORKER_RUNTIME;
  return e;
}

function script(name: string, args: string[], docker = false) {
  const r = runScript([path.join(scripts, name), ...args], { encoding: "utf8", cwd: root, env: env(docker) });
  return { code: r.status, out: r.stdout + r.stderr, stderr: r.stderr };
}
const tracker = (args: string[], docker = false) => script("maestro-task-status.cjs", args, docker);
const epicCli = (args: string[], docker = false) => script("maestro-epic.cjs", args, docker);

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-391-copy-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home);
  root = path.join(tmp, "proj");
  fs.mkdirSync(tasksDir(), { recursive: true });
  fs.writeFileSync(taskFile(TASK), BODY);
  fs.writeFileSync(taskFile(OTHER), BODY);
  fs.writeFileSync(path.join(tmp, "elsewhere"), "elsewhere\n");
  createEpic(root, EPIC, { manager: "maestro-mgr-391" });
  setTaskEpic(root, [TASK, OTHER], EPIC);
  tasksLib.sync(root);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("done in a container after the host changed the tracker or a task file (391)", () => {
  it("after the host's sync adds a task, done succeeds and keeps the host's new entry", () => {
    staleAfter(statusFile(), () => {
      fs.writeFileSync(taskFile(NEW), BODY);
      expect(tracker(["sync"]).code).toBe(0);
    });

    const r = tracker(["done", TASK], true);

    expect(r.out).not.toContain(STALE);
    expect(r.code, r.out).toBe(0);
    const st = JSON.parse(read(statusFile())) as Record<string, { status: string }>;
    expect(st[NEW]).toBeDefined();
    expect(st[TASK].status).toBe("done");
  });

  it("after the host's mark-merged of a sibling, done succeeds and keeps the merge", () => {
    tasksLib.markDone(root, OTHER, { unmerged: true });
    let hostText = "";
    staleAfter(statusFile(), () => {
      expect(tracker(["mark-merged", OTHER]).code).toBe(0);
      hostText = read(statusFile());
    });

    const r = tracker(["done", TASK], true);

    expect(r.out).not.toContain(STALE);
    expect(r.code, r.out).toBe(0);
    expect((JSON.parse(read(statusFile())) as Record<string, unknown>)[OTHER]).toEqual(
      (JSON.parse(hostText) as Record<string, unknown>)[OTHER]
    );
  });

  it("after the host's land-result of a sibling, done succeeds and keeps the landing", () => {
    const git = (...a: string[]) =>
      spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-C", root, ...a], { encoding: "utf8" });
    git("init", "-q", "-b", "main");
    git("add", "-A");
    git("commit", "-q", "-m", "c0");
    const head = git("rev-parse", "HEAD").stdout.trim();
    tasksLib.markDone(root, OTHER, { unmerged: true });
    let hostText = "";
    staleAfter(statusFile(), () => {
      expect(tracker(["land-result", OTHER, "pr-opened", "https://x/pr/1", "--head", head]).code).toBe(0);
      hostText = read(statusFile());
    });

    const r = tracker(["done", TASK], true);

    expect(r.out).not.toContain(STALE);
    expect(r.code, r.out).toBe(0);
    expect((JSON.parse(read(statusFile())) as Record<string, unknown>)[OTHER]).toEqual(
      (JSON.parse(hostText) as Record<string, unknown>)[OTHER]
    );
  });

  it("after the host's manager direction lands in the task file, done succeeds from the copy", () => {
    staleAfter(taskFile(TASK), () => {
      fs.writeFileSync(taskFile(TASK), read(taskFile(TASK)) + DIRECTION);
      expect(tracker(["sync"]).code).toBe(0);
    });

    const r = tracker(["done", TASK], true);

    expect(r.out).not.toContain(STALE);
    expect(r.code, r.out).toBe(0);
  });

  it("a resumed worker (a fresh view) still reads the manager's direction from the task file", () => {
    fs.writeFileSync(taskFile(TASK), read(taskFile(TASK)) + DIRECTION);
    expect(tracker(["sync"]).code).toBe(0);

    expect(isFreshShared(taskFile(TASK))).toBe(true);
    expect(read(taskFile(TASK))).toContain("hold until 198 merges");
    const r = tracker(["done", TASK], true);

    expect(r.code, r.out).toBe(0);
    expect(read(taskFile(TASK))).toContain("hold until 198 merges");
  });

  it.each(MANGLES)("with %s, done exits 1 and leaves status.json and the task file as they were", (_, mangle) => {
    staleAfter(statusFile(), () => {
      fs.writeFileSync(taskFile(NEW), BODY);
      expect(tracker(["sync"]).code).toBe(0);
    });
    expect(stampsOf(statusFile())).toHaveLength(1);
    mangle(stampsOf(statusFile())[0]!);
    const status = read(statusFile());
    const body = read(taskFile(TASK));

    const r = tracker(["done", TASK], true);

    expect(r.code).toBe(1);
    expect(read(statusFile())).toBe(status);
    expect(read(taskFile(TASK))).toBe(body);
  });
});

describe("post-mortem-add in a container after the host changed post-mortem.json (391)", () => {
  const pmAdd = (desc: string, docker: boolean) =>
    epicCli(["post-mortem-add", "--task", TASK, "--description", desc, "--evidence", "e"], docker);
  const descriptions = () =>
    (JSON.parse(read(pmFile())) as { items: { description: string }[] }).items.map((i) => i.description);

  beforeEach(() => {
    expect(pmAdd("first", false).code).toBe(0);
  });

  it("keeps the host's newer item and appends its own", () => {
    staleAfter(pmFile(), () => expect(pmAdd("host-later", false).code).toBe(0));

    const r = pmAdd("mine", true);

    expect(r.out).not.toContain(STALE);
    expect(r.code, r.out).toBe(0);
    expect(descriptions()).toEqual(expect.arrayContaining(["first", "host-later", "mine"]));
  });

  it.each(MANGLES)("with %s, post-mortem-add exits 1 and writes nothing", (_, mangle) => {
    staleAfter(pmFile(), () => expect(pmAdd("host-later", false).code).toBe(0));
    expect(stampsOf(pmFile())).toHaveLength(1);
    mangle(stampsOf(pmFile())[0]!);
    const before = read(pmFile());

    const r = pmAdd("mine", true);

    expect(r.code).toBe(1);
    expect(read(pmFile())).toBe(before);
  });
});

describe("approval-request --unreachable's marker in a container (391)", () => {
  const OTHER_MARK = { [OTHER]: { manager: "maestro-mgr-391", at: "2026-01-01T00:00:00.000Z" } };
  const hostMarks = () =>
    updateState(root, EPIC, (s) => {
      s.unreachable = OTHER_MARK;
    });
  const marks = () => (JSON.parse(read(stateFile())) as { unreachable?: Record<string, unknown> }).unreachable ?? {};

  it("keeps the host's newer state, adds the marker, and other writers still refuse the stale view", () => {
    const seen = staleAfter(stateFile(), hostMarks);
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "docker");

    expect(() => updateState(root, EPIC, () => undefined)).toThrow(STALE);
    expect(() => markManagerUnreachable(root, EPIC, TASK)).not.toThrow();
    vi.unstubAllEnvs();

    expect(read(stateFile())).not.toBe(seen);
    expect(Object.keys(marks()).sort()).toEqual([OTHER, TASK].sort());
  });

  it.each(MANGLES)("with %s, the marker is refused and state.json is left as it was", (_, mangle) => {
    staleAfter(stateFile(), hostMarks);
    expect(stampsOf(stateFile())).toHaveLength(1);
    mangle(stampsOf(stateFile())[0]!);
    const view = read(stateFile());
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "docker");

    expect(() => markManagerUnreachable(root, EPIC, TASK)).toThrow();
    vi.unstubAllEnvs();

    expect(read(stateFile())).toBe(view);
  });
});
