// `250` through the REAL plugin script: maestro-epic.cjs question / answer / answer-check, spawned against a
// throwaway project exactly as a worker and its manager run them. Exit codes: answer-check is 3 while the
// question waits and 4 when no question exists. HOME pinned; session and worker variables scrubbed by pinnedEnv.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { createEpic, addWorker } from "../../src/core/epics.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { pinnedEnv } from "../helpers/env.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.resolve(here, "../../../../plugins/maestro/scripts/maestro-epic.cjs");
const SID = "sess-250-cli";
const TASK = "250-cli.md";
const BODY = "# cli\n\n## Acceptance criteria\n\n- it works\n";

let tmp: string;
let root: string;

const taskFile = () => path.join(root, ".claude", "maestro-tasks", TASK);
const inbox = () => path.join(root, ".claude", "epics", "e1", "inbox");

function run(args: string[], extra: NodeJS.ProcessEnv = {}, stdin?: string) {
  const r = spawnSync("node", [CLI, ...args], {
    cwd: root,
    encoding: "utf8",
    input: stdin,
    env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: SID, ...extra }),
  });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-250-cli-")));
  root = path.join(tmp, "p");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks", "notes"), { recursive: true });
  fs.writeFileSync(taskFile(), BODY);
  createEpic(root, "e1", { manager: "boss" });
  setTaskEpic(root, [TASK], "e1");
  addWorker(root, "e1", "w-box", TASK, undefined, {
    runtime: "docker",
    manager_approval: true,
    approvals_in_manager: false,
  });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "notes", "q.md"), "Keep the old column order?\n");
  fs.writeFileSync(path.join(root, "answer.md"), "Keep the old order.\n");
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("the question command (250)", () => {
  it("records the question as an inbox entry the manager reads, and says it is waiting", () => {
    const r = run(["question", "--task", TASK, "--file", ".claude/maestro-tasks/notes/q.md"], {
      MAESTRO_WORKER_RUNTIME: "docker",
    });

    expect(r.code).toBe(0);
    expect(r.out).toContain("question recorded");
    expect(r.out).toContain("q001");
    const files = fs.readdirSync(inbox());
    expect(files.some((f) => /^q001-250-cli\.md$/.test(f))).toBe(true);
  });

  it("without a readable question file it refuses and names the usage", () => {
    const r = run(["question", "--task", TASK, "--file", "missing.md"]);
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("does not exist");
  });
});

describe("the answer-check command and the manager's answer (250)", () => {
  it("exits 3 while the question waits, and tells the worker not to ask the user", () => {
    run(["question", "--task", TASK, "--file", ".claude/maestro-tasks/notes/q.md"]);

    const r = run(["answer-check", "--task", TASK]);

    expect(r.code).toBe(3);
    expect(r.out).toContain("WAITING");
    expect(r.out).toContain("Do not ask the user");
  });

  it("exits 4 when the task has no question", () => {
    const r = run(["answer-check", "--task", TASK]);
    expect(r.code).toBe(4);
    expect(r.out).toContain("no question recorded");
  });

  it("the manager's answer is refused from a worker container", () => {
    run(["question", "--task", TASK, "--file", ".claude/maestro-tasks/notes/q.md"]);

    const r = run(["answer", "--task", TASK, "--file", "answer.md"], { MAESTRO_WORKER_RUNTIME: "docker" });

    expect(r.code).not.toBe(0);
    expect(r.out).toContain("never from a worker container");
  });

  it("the host records the answer, which answer-check then reads, and writes it into the task file", () => {
    run(["question", "--task", TASK, "--file", ".claude/maestro-tasks/notes/q.md"]);

    const a = run(["answer", "--task", TASK, "--file", "answer.md", "--by", "boss"]);
    expect(a.code).toBe(0);
    expect(a.out).toContain("answer recorded for q001");

    const c = run(["answer-check", "--task", TASK]);
    expect(c.code).toBe(0);
    expect(c.out).toContain("ANSWERED");
    expect(c.out).toContain("Keep the old order.");
    expect(c.out).toContain("never the user's approval");
    expect(fs.readFileSync(taskFile(), "utf8")).toContain("## Manager answers");
  });

  it("answering the same question again says it was already answered and changes nothing", () => {
    run(["question", "--task", TASK, "--file", ".claude/maestro-tasks/notes/q.md"]);
    run(["answer", "--task", TASK, "--file", "answer.md"]);

    const again = run(["answer", "--task", TASK, "--file", "answer.md"]);

    expect(again.code).toBe(0);
    expect(again.out).toContain("already answered");
    expect(fs.readFileSync(taskFile(), "utf8").match(/^### q001/gm)).toHaveLength(1);
  });
});
