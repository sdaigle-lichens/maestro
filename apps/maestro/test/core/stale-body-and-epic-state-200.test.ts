// `200`: a containerized worker notices ANY stale task body (not only a changed `## Blocked by`), and an
// epic's state.json rewritten by git is re-stamped after a host git command. The scripts run for real
// (node, real files); MAESTRO_WORKER_RUNTIME=docker is the container, no env is the host. The stale view is
// a file replaced by rename on the host that the container still shows at its old content (see
// shared-stamp-191.test.ts).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { createEpic } from "../../src/core/epics.js";
import {
  assertFreshTaskBodies,
  stampSharedFiles,
  stampTaskBodies,
  taskBodyFiles,
} from "../../src/core/shared-stamp.js";
import { appendPostMortem, setTaskEpic } from "../../src/core/tasks.js";
import { pinnedEnv } from "../helpers/env.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const scripts = path.resolve(here, "../../../../plugins/maestro/scripts");
const requireCjs = createRequire(import.meta.url);
const tasksLib = requireCjs(path.join(scripts, "lib", "maestro-tasks.cjs")) as {
  markDone: (root: string, file: string) => unknown;
  statusPath: (root: string) => string;
  taskBodyFiles: (dir: string) => string[];
  stampSharedFiles: (root: string) => void;
};

const TASK = "001-first.md";
const OTHER = "002-second.md";
const BODY = "# first\n\n## Acceptance criteria\n\n- it works\n";
const DIRECTION = "\n## Manager direction\n\n- hold until 198 merges\n";
const STALE = "out of date in this container";

let tmp: string;
let home: string;
let root: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-200-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home);
  root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), BODY);
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", OTHER), BODY);
  tasksLib.markDone(root, TASK);
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const tasksDir = () => path.join(root, ".claude", "maestro-tasks");
const taskFile = (name = TASK) => path.join(tasksDir(), name);
const stateFile = (slug = "e1") => path.join(root, ".claude", "epics", slug, "state.json");

function run(script: string, args: string[], container: boolean) {
  const res = spawnSync("node", [path.join(scripts, script), ...args], {
    encoding: "utf8",
    env: pinnedEnv(home, {
      CLAUDE_PROJECT_DIR: root,
      ...(container ? { MAESTRO_WORKER_RUNTIME: "docker" } : {}),
    }),
  });
  return { code: res.status, out: `${res.stdout}${res.stderr}` };
}

describe("a stale task body in a containerized worker (200)", () => {
  it("a body the host changed after the container started is refused, with ## Blocked by unchanged", () => {
    expect(run("maestro-task-status.cjs", ["sync"], false).code).toBe(0); // the host's stamp of the body
    const seen = fs.readFileSync(taskFile(), "utf8");
    // The host adds a manager direction by rename and syncs; the container still shows `seen`.
    fs.writeFileSync(taskFile(), seen + DIRECTION);
    expect(run("maestro-task-status.cjs", ["sync"], false).code).toBe(0);
    fs.writeFileSync(taskFile(), seen);
    const status = fs.readFileSync(tasksLib.statusPath(root), "utf8");

    const r = run("maestro-task-status.cjs", ["sync"], true);

    expect(r.code).toBe(1);
    expect(r.out).toContain(STALE);
    expect(r.out).toContain(TASK);
    expect(fs.readFileSync(tasksLib.statusPath(root), "utf8")).toBe(status);
  });

  it("a hand edit the host never stamped is refused in a container, and accepted once the host syncs", () => {
    expect(run("maestro-task-status.cjs", ["sync"], false).code).toBe(0);
    fs.appendFileSync(taskFile(), DIRECTION); // in place, by hand: no stamp, the container sees it

    const refused = run("maestro-task-status.cjs", ["sync"], true);
    expect(refused.code).toBe(1);
    expect(refused.out).toContain(STALE);

    expect(run("maestro-task-status.cjs", ["sync"], false).code).toBe(0); // the host stamps the edit
    expect(run("maestro-task-status.cjs", ["sync"], true).code).toBe(0);
  });

  it("an unchanged body, or one never stamped, is not refused", () => {
    expect(run("maestro-task-status.cjs", ["sync"], true).code).toBe(0); // no stamp yet: nothing to compare
    expect(run("maestro-task-status.cjs", ["sync"], false).code).toBe(0);
    expect(run("maestro-task-status.cjs", ["sync"], true).code).toBe(0);
  });

  it("the app's epic link refuses the same way", () => {
    createEpic(root, "e1");
    stampTaskBodies(tasksDir());
    fs.appendFileSync(taskFile(), DIRECTION);

    expect(() => assertFreshTaskBodies(tasksDir(), true)).toThrow(STALE);
    expect(() => assertFreshTaskBodies(tasksDir(), false)).not.toThrow();
    expect(() => setTaskEpic(root, [TASK], "e1")).not.toThrow(); // host
  });

  it("stamps only tasks: a worker's side file and a review file stay writable", () => {
    fs.writeFileSync(path.join(tasksDir(), "001-first-timings.md"), "notes\n");
    fs.writeFileSync(path.join(tasksDir(), "001-first.review.md"), "review\n");

    const files = taskBodyFiles(tasksDir()).map((f) => path.basename(f));

    expect(files).toEqual([TASK, OTHER]);
    expect(tasksLib.taskBodyFiles(tasksDir()).map((f) => path.basename(f))).toEqual(files);
    stampTaskBodies(tasksDir());
    fs.appendFileSync(path.join(tasksDir(), "001-first-timings.md"), "more\n");
    expect(() => assertFreshTaskBodies(tasksDir(), true)).not.toThrow();
  });

  it("the stamp helper's twin names the same stamp as the app's", () => {
    stampSharedFiles(root);
    const before = fs.readdirSync(path.join(tasksDir(), ".stamps")).sort();
    tasksLib.stampSharedFiles(root);

    expect(fs.readdirSync(path.join(tasksDir(), ".stamps")).sort()).toEqual(before);
  });
});

describe("an epic's state.json rewritten by git (200)", () => {
  beforeEach(() => {
    createEpic(root, "e1");
    setTaskEpic(root, [TASK], "e1");
  });

  it("is re-stamped when a host git command finishes, so a stale container refuses it", () => {
    const seen = fs.readFileSync(stateFile(), "utf8");
    // git replaces the file with another version (a merge, a rebase, a checkout): no stamp is written
    fs.writeFileSync(stateFile(), seen.replace(/\}\s*$/, `, "gitRewrote": true }\n`));
    expect(run("maestro-epic.cjs", ["show", "e1"], true).out).toContain(STALE); // unstamped rewrite, seen in place

    // a host git command (mark-merged is one of the commands that stamp on exit)
    expect(run("maestro-task-status.cjs", ["mark-merged", TASK], false).code).toBe(0);
    fs.writeFileSync(stateFile(), seen); // the container still shows the content before git's rewrite

    const r = run("maestro-epic.cjs", ["show", "e1"], true);

    expect(r.code).toBe(1);
    expect(r.out).toContain(STALE);
  });

  it("is current again, not refused, after the stamp matches what the file holds", () => {
    const seen = fs.readFileSync(stateFile(), "utf8");
    fs.writeFileSync(stateFile(), seen.replace(/\}\s*$/, `, "gitRewrote": true }\n`));
    expect(run("maestro-task-status.cjs", ["mark-merged", TASK], false).code).toBe(0);

    expect(run("maestro-epic.cjs", ["show", "e1"], true).out).not.toContain(STALE);
  });
});

describe("a container's own Maestro write of a task file (200)", () => {
  const bullets = () => {
    const f = path.join(tmp, "pm.md");
    fs.writeFileSync(f, "- **Problem:** slow\n  **Fix:** none\n");
    return f;
  };

  it("post-mortem in a container re-stamps the file, so the next container command is not refused", () => {
    expect(run("maestro-task-status.cjs", ["sync"], false).code).toBe(0);

    const w = run("maestro-task-status.cjs", ["post-mortem", TASK, "--file", bullets()], true);

    expect(w.code, w.out).toBe(0);
    const text = fs.readFileSync(taskFile(), "utf8");
    expect(text).toContain("## Post-Mortem\n\n- **Problem:** slow");
    const next = run("maestro-task-status.cjs", ["sync"], true);
    expect(next.code, next.out).toBe(0);
    expect(next.out).not.toContain(STALE);
  });

  it("adds to an existing section that is not last, keeping what follows", () => {
    fs.writeFileSync(taskFile(), `${BODY}\n## Post-Mortem\n\n- first\n\n## Notes\n\nkeep\n`);
    expect(run("maestro-task-status.cjs", ["sync"], false).code).toBe(0);

    expect(run("maestro-task-status.cjs", ["post-mortem", TASK, "--file", bullets()], true).code).toBe(0);

    expect(fs.readFileSync(taskFile(), "utf8")).toMatch(
      /- first\n- \*\*Problem:\*\* slow\n {2}\*\*Fix:\*\* none\n\n## Notes\n\nkeep\n/
    );
  });

  it("the app's appendPostMortem writes the same text as the script", () => {
    const script = path.join(tmp, "script-copy");
    fs.cpSync(root, script, { recursive: true });
    expect(run("maestro-task-status.cjs", ["post-mortem", TASK, "--file", bullets()], false).code).toBe(0);

    expect(appendPostMortem(script, TASK, fs.readFileSync(bullets(), "utf8"))).toBe(true);

    expect(fs.readFileSync(path.join(script, ".claude", "maestro-tasks", TASK), "utf8")).toBe(
      fs.readFileSync(taskFile(), "utf8")
    );
  });

  it("an edit made inside the container by anything else is still refused", () => {
    expect(run("maestro-task-status.cjs", ["sync"], false).code).toBe(0);
    expect(run("maestro-task-status.cjs", ["post-mortem", TASK, "--file", bullets()], true).code).toBe(0);
    fs.appendFileSync(taskFile(), "\nedited by hand in the container\n");

    const r = run("maestro-task-status.cjs", ["sync"], true);

    expect(r.code).toBe(1);
    expect(r.out).toContain(STALE);
  });

  it("a stale view is refused before anything is appended", () => {
    expect(run("maestro-task-status.cjs", ["sync"], false).code).toBe(0);
    fs.appendFileSync(taskFile(), "\nhost edit\n");

    const r = run("maestro-task-status.cjs", ["post-mortem", TASK, "--file", bullets()], true);

    expect(r.code).toBe(1);
    expect(r.out).toContain(STALE);
    expect(fs.readFileSync(taskFile(), "utf8")).not.toContain("## Post-Mortem");
  });

  it("an unknown task is reported, not created", () => {
    const r = run("maestro-task-status.cjs", ["post-mortem", "009-none.md", "--file", bullets()], false);

    expect(r.code).toBe(1);
    expect(r.out).toContain("no task file");
  });
});

describe("other containerized commands and writers (200)", () => {
  beforeEach(() => {
    createEpic(root, "e1");
    setTaskEpic(root, [TASK], "e1");
  });

  it("done in a container refuses a body the host changed, with ## Blocked by unchanged", () => {
    expect(run("maestro-task-status.cjs", ["sync"], false).code).toBe(0);
    const seen = fs.readFileSync(taskFile(), "utf8");
    fs.writeFileSync(taskFile(), seen + DIRECTION);
    expect(run("maestro-task-status.cjs", ["sync"], false).code).toBe(0); // host stamps the direction
    fs.writeFileSync(taskFile(), seen); // the container still shows the older content
    const status = fs.readFileSync(tasksLib.statusPath(root), "utf8");

    const r = run("maestro-task-status.cjs", ["done", TASK], true);

    expect(r.code).toBe(1);
    expect(r.out).toContain(STALE);
    expect(fs.readFileSync(tasksLib.statusPath(root), "utf8")).toBe(status);
  });

  const slices = () => {
    const f = path.join(tmp, "slices.json");
    fs.writeFileSync(
      f,
      JSON.stringify([
        { title: "New thing", whatToBuild: "build it", acceptanceCriteria: ["it is built"], blockedBy: [] },
      ])
    );
    return f;
  };

  it("maestro-write-tasks in a container writes a new task and is not refused afterwards", () => {
    expect(run("maestro-task-status.cjs", ["sync"], false).code).toBe(0);

    const w = run("maestro-write-tasks.cjs", [slices()], true);

    expect(w.code, w.out).toBe(0);
    expect(fs.readdirSync(tasksDir()).some((n) => /^003-new-thing\.md$/.test(n))).toBe(true);
    const next = run("maestro-task-status.cjs", ["sync"], true);
    expect(next.code, next.out).toBe(0);
    expect(next.out).not.toContain(STALE);
  });

  it("maestro-write-tasks in a container refuses a stale body and writes no task file", () => {
    expect(run("maestro-task-status.cjs", ["sync"], false).code).toBe(0);
    fs.appendFileSync(taskFile(), DIRECTION); // a hand edit the host never stamped

    const w = run("maestro-write-tasks.cjs", [slices()], true);

    expect(w.code).not.toBe(0);
    expect(w.out).toContain(STALE);
    expect(fs.readdirSync(tasksDir()).some((n) => /^003-new-thing\.md$/.test(n))).toBe(false);
  });

  it.each(["merge", "switch-back", "rebase", "mark-merged", "land-result"])(
    "a host %s re-stamps an epic state.json that git rewrote",
    (command) => {
      const seen = fs.readFileSync(stateFile(), "utf8");
      fs.writeFileSync(stateFile(), seen.replace(/\}\s*$/, `, "gitRewrote": true }\n`));
      // the command may fail outside a real merge: the stamp runs on exit either way
      run("maestro-task-status.cjs", [command, TASK], false);
      fs.writeFileSync(stateFile(), seen); // the container's older view

      expect(run("maestro-epic.cjs", ["add-worker", "e1", "w9"], true).out).toContain(STALE);
    }
  );
});
