// `416` cold review round 4 (the known gap): `maestro-task-status.cjs done` prints the one-line skill-gap
// notice only for a task OUTSIDE an epic, and only while an orphan report exists. The real plugin script on a
// temp project; the epic is the status entry's `epic` field, which the done command keeps.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { GAP_EXAMPLE_TEXT } from "../helpers/skill-gaps-contract.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const scripts = path.resolve(here, "../../../../plugins/maestro/scripts");
const TASK = "002-second.md";
const BODY = "# task\n\n## Acceptance criteria\n\n- it works\n";
const GAP_BLOCK = "```json\n" + GAP_EXAMPLE_TEXT + "\n```\n";
const NOTICE = "unhandled skill-gap report";

let tmp: string;
let home: string;
let root: string;
const tasksDir = () => path.join(root, ".claude", "maestro-tasks");

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-416-done-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home);
  root = path.join(tmp, "proj");
  fs.mkdirSync(tasksDir(), { recursive: true });
  fs.writeFileSync(path.join(tasksDir(), TASK), BODY);
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** The tracker before `done`: an empty one, or the task's entry (with an `epic` when it belongs to one). */
function tracker(entry: Record<string, unknown> | null) {
  fs.writeFileSync(path.join(tasksDir(), "status.json"), JSON.stringify(entry ? { [TASK]: entry } : {}));
}
function orphanGap() {
  const f = path.join(root, ".claude", "channels", "task-777", "scribe", "gap.md");
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, GAP_BLOCK);
}
function done() {
  const res = runScript([path.join(scripts, "maestro-task-status.cjs"), "done", TASK], {
    encoding: "utf8",
    env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root }),
  });
  return { code: res.status, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

describe("done prints the skill-gap notice only outside an epic (416, cold review round 4)", () => {
  it("a task outside an epic with an orphan report: marked done, and the one notice line", () => {
    tracker(null);
    orphanGap();
    const r = done();
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain(`marked "${TASK}" done`);
    const lines = r.out.split("\n").filter((l) => l.includes(NOTICE));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/gap-reports$/);
  });

  it("a task outside an epic with no orphan report: no notice", () => {
    tracker(null);
    const r = done();
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toContain("Maestro channels:");
  });

  it("a task inside an epic with an orphan report: no notice, the epic's finish prints it instead", () => {
    tracker({ epic: "e1" });
    orphanGap();
    const r = done();
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain(`marked "${TASK}" done`);
    expect(r.out).not.toContain(NOTICE);
  });
});
