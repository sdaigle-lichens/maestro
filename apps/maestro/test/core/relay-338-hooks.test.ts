// `338`, end to end: the REAL plugin scripts run as child processes against a throwaway project (HOME
// pinned, CLAUDE_CODE_SESSION_ID set per spawn, never inherited). Covers the question gate's filing and its
// fallbacks (#2), the recording hook's RECORDED line (1c), and the CLI wiring of `reports` (#7),
// `answer-check --id` (#2) and `review-verdict --note` (3). The pane typing itself needs herdr and is
// covered in-process by relay-338.test.ts (P0, 4b).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  addWorker,
  createEpic,
  readEpicState,
  recordAnswer,
  reviewHistory,
  writeQuestion,
  writeReviewRequest,
  type WorkerLaunchSettings,
} from "../../src/core/epics.js";
import {
  escalationMarker,
  projectKeyFor,
  readApproval,
  writePendingEscalation,
} from "../../src/core/manager-approval.js";
import { workerQuestionRefusal } from "../../src/core/worker-question-gate.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { pinnedEnv } from "../helpers/env.js";
import { hookProofEnv } from "../helpers/hook-proof.js";
import { runScript } from "../helpers/run-script.js";
import { withStops } from "../helpers/stop-text.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.resolve(here, "../../../../plugins/maestro/scripts");
const HOOK = path.join(SCRIPTS, "maestro-worker-question-gate.js");
const GATE = path.join(SCRIPTS, "maestro-human-review-gate.js");
const EPIC_CLI = path.join(SCRIPTS, "maestro-epic.cjs");

const SID = "sess-338-hook";
const MANAGER_SID = "mgr-338-session";
const TASK = "338-hook.md";
const EPIC = "e1";
const MANAGER = "maestro-mgr-338";
const COMMIT = "4ff5480";
const BODY = "# hook\n\n## Acceptance criteria\n\n- it works\n";
const DOCKER: WorkerLaunchSettings = { runtime: "docker", manager_approval: true, approvals_in_manager: false };
const TWO = {
  questions: [
    { question: "Which column order?", options: [{ label: "Old", description: "keep it" }, { label: "New" }] },
    { question: "Which sort?", options: [{ label: "Asc" }, { label: "Desc" }] },
  ],
};
const COMMIT_PROMPT = {
  questions: [{ question: "Commit with this message?", options: [{ label: "Yes" }, { label: "No" }] }],
};

let tmp: string;
let root: string;
let approvals: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-338-hooks-")));
  root = path.join(tmp, "proj");
  approvals = path.join(tmp, "approvals");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), BODY);
  fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify({ version: 3, manager_approval: true }));
  createEpic(root, EPIC, { manager: MANAGER });
  setTaskEpic(root, [TASK], EPIC);
  addWorker(root, EPIC, "w-box", TASK, undefined, DOCKER);
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** Every filed approval request's text, from the epic's folder (the inbox and anything under it). */
function approvalRequestBodies(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) {
        const text = fs.readFileSync(p, "utf8");
        if (text.includes("Approval request: the ")) out.push(text);
      }
    }
  };
  walk(path.join(root, ".claude", "epics", EPIC));
  return out;
}
const approvalRequestsFiled = () => approvalRequestBodies().length;

/** A Maestro run on TASK for the worker session SID. */
function workerSession(state: object = { active_task: TASK }) {
  const sess = sessionPathsFor(path.join(root, ".claude"), SID)!;
  fs.mkdirSync(sess.dir, { recursive: true });
  fs.writeFileSync(sess.state, JSON.stringify(state));
}

const askInput = (tool_input: unknown) => ({
  cwd: root,
  session_id: SID,
  hook_event_name: "PreToolUse",
  tool_name: "AskUserQuestion",
  tool_input,
});

function questionHook(input: unknown, extraEnv: Record<string, string> = {}) {
  const r = runScript([HOOK], {
    input: JSON.stringify(input),
    encoding: "utf8",
    env: pinnedEnv(tmp, {
      CLAUDE_PROJECT_DIR: root,
      CLAUDE_CODE_SESSION_ID: SID,
      MAESTRO_WORKER_RUNTIME: "docker",
      ...extraEnv,
    }),
  });
  expect(r.status).toBe(0);
  return r.stdout.trim()
    ? (JSON.parse(r.stdout).hookSpecificOutput as { permissionDecision: string; permissionDecisionReason: string })
    : null;
}

const notesDir = () => path.join(root, ".claude", "maestro-tasks", "notes");
const notesNamed = (stem: string) =>
  fs.existsSync(notesDir()) ? fs.readdirSync(notesDir()).filter((n) => n.includes(stem)) : [];

function epicCli(args: string[], extra: Record<string, string> = {}, input?: string) {
  const r = runScript([EPIC_CLI, ...args], {
    cwd: root,
    encoding: "utf8",
    input,
    env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, MAESTRO_WORKER_RUNTIME: "host", ...extra }),
  });
  return { code: r.status ?? -1, stdout: r.stdout, stderr: r.stderr };
}

describe("#2: the question gate files a covered worker's questions and names each id (338)", () => {
  it("files both questions of a multi-question call and denies with q001 and q002 to answer-check", () => {
    workerSession();
    const out = questionHook(askInput(TWO));
    expect(out?.permissionDecision).toBe("deny");
    expect(out?.permissionDecisionReason).toContain("already filed for the manager as q001, q002");
    expect(out?.permissionDecisionReason).toContain(`answer-check --task ${TASK} --id q001`);
    expect(out?.permissionDecisionReason).toContain(`answer-check --task ${TASK} --id q002`);
    expect(notesNamed("338-hook.question-")).toHaveLength(0);
    expect(fs.existsSync(notesDir())).toBe(false);
    expect(epicCli(["answer-check", "--task", TASK, "--id", "q002"]).stdout).toContain("q002 is WAITING");
  });

  it("answer-check --id reads the named question from the CLI, not the latest one", () => {
    workerSession();
    questionHook(askInput(TWO));
    const q2 = epicCli(["answer-check", "--task", TASK, "--id", "q002"]);
    expect(q2.stdout + q2.stderr).toContain("q002 is WAITING");
    expect(q2.stdout + q2.stderr).not.toContain("q001");
    const q1 = epicCli(["answer-check", "--task", TASK, "--id", "q001"]);
    expect(q1.stdout + q1.stderr).toContain("q001 is WAITING");
    expect(q1.stdout + q1.stderr).not.toContain("q002");
  });

  it("a gateProjectConfig refusal still denies, and files nothing", () => {
    // A worktree-shaped checkout whose `.git` names another checkout's admin folder: its main cannot be confirmed.
    const other = path.join(tmp, "other");
    fs.mkdirSync(other);
    execFileSync("git", ["init", "-q"], { cwd: other });
    fs.writeFileSync(path.join(root, ".git"), `gitdir: ${path.join(other, ".git")}\n`);
    workerSession();
    const out = questionHook(askInput(TWO));
    expect(out?.permissionDecision).toBe("deny");
    expect(out?.permissionDecisionReason).toContain("Maestro: ");
    expect(out?.permissionDecisionReason).not.toContain("already filed");
    expect(notesNamed("338-hook.question-")).toHaveLength(0);
  });

  it("a filing failure falls back to today's refusal text", () => {
    // The epic's inbox cannot be created: a plain file sits where it goes.
    fs.rmSync(path.join(root, ".claude", "epics", EPIC, "inbox"), { recursive: true, force: true });
    fs.writeFileSync(path.join(root, ".claude", "epics", EPIC, "inbox"), "not a folder");
    workerSession();
    const out = questionHook(askInput(TWO));
    expect(out?.permissionDecision).toBe("deny");
    expect(out?.permissionDecisionReason).toBe(workerQuestionRefusal(TASK));
    expect(out?.permissionDecisionReason).not.toContain("already filed");
  });

  it("an approval-looking commit prompt is allowed and never filed", () => {
    workerSession();
    expect(questionHook(askInput(COMMIT_PROMPT))).toBeNull();
    expect(notesNamed("338-hook.question-")).toHaveLength(0);
  });
});

describe("1c: the recording hook's RECORDED line, and a rejection never reads as approved (338)", () => {
  const key = () => ({ project: projectKeyFor(root), epic: EPIC, task: TASK, stop: "commit" as const });
  const APPROVED = /\bapproved\b/i;

  beforeEach(() => {
    const sess = sessionPathsFor(path.join(root, ".claude"), MANAGER_SID)!;
    fs.mkdirSync(sess.dir, { recursive: true });
    fs.writeFileSync(sess.state, JSON.stringify({ session_name: MANAGER, session_name_role: "manager" }));
    writePendingEscalation(approvals, key(), COMMIT, "security-finding");
  });

  function answer(answerText: string, sid = MANAGER_SID) {
    const question = `${escalationMarker(TASK, "commit")} Approve the commit ${COMMIT} for ${TASK}?`;
    const out = runScript([GATE], {
      encoding: "utf8",
      input: JSON.stringify({
        cwd: root,
        session_id: sid,
        hook_event_name: "PostToolUse",
        tool_name: "AskUserQuestion",
        tool_input: { questions: [{ question }] },
        tool_response: { answers: { [question]: answerText } },
      }),
      env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: sid, MAESTRO_APPROVALS_DIR: approvals }),
    });
    const text: string = out.stdout.trim() ? (JSON.parse(out.stdout).hookSpecificOutput?.additionalContext ?? "") : "";
    return text;
  }

  it("an Approve prints a RECORDED (approved) line that points at approval-check and records the approval", () => {
    const text = answer("Approve");
    expect(text).toMatch(/^RECORDED \(approved\): Recorded the user's approved answer/m);
    expect(text).toContain("approval-check");
    expect(readApproval(approvals, key())).toMatchObject({ decision: "approved", commit: COMMIT });
  });

  it("a Reject prints a RECORDED (rejected) line that never starts with ACCEPTED or approved", () => {
    const text = answer("Reject");
    const recorded = text.split("\n").find((l) => l.startsWith("RECORDED (rejected):")) ?? "";
    expect(recorded).toContain("reads it as rejected");
    expect(recorded).toContain("approval-check");
    expect(recorded).not.toMatch(APPROVED);
    for (const line of text.split("\n")) expect(line).not.toMatch(/^\W*(ACCEPTED|approved)\b/i);
    expect(text).not.toContain("ACCEPTED");
  });

  it("a free-text answer records nothing and prints no RECORDED line", () => {
    const text = answer("maybe later");
    expect(text).not.toContain("RECORDED (");
    expect(readApproval(approvals, key())).toBeNull();
  });

  it("a worker session's answer is not recorded and prints no RECORDED line", () => {
    const sess = sessionPathsFor(path.join(root, ".claude"), "worker-338")!;
    fs.mkdirSync(sess.dir, { recursive: true });
    fs.writeFileSync(sess.state, JSON.stringify({ session_name: "maestro-worker338" }));
    expect(answer("Approve", "worker-338")).not.toContain("RECORDED (");
  });
});

describe("#7: reports prints a short body from the file, a long one as a count (338)", () => {
  it("a filed question prints its question text under its header; a long file is only counted", () => {
    workerSession();
    questionHook(askInput(TWO));
    const out = epicCli(["reports", EPIC]);
    expect(out.code).toBe(0);
    expect(out.stdout).toContain("--- file content ---");
    expect(out.stdout).toContain("Which column order?");
    expect(out.stdout).toContain("--- end ---");

    const long = path.join(tmp, "338-hook.long.md");
    fs.writeFileSync(long, Array.from({ length: 40 }, (_, i) => `line ${i}`).join("\n"));
    writeQuestion(root, TASK, long, undefined);
    const again = epicCli(["reports", EPIC]);
    // The inbox entry's own file is counted, not the question file: its lines are longer than 30.
    expect(again.stdout).toMatch(/q003 .*\n {4}\(\d+ lines, over the 30-line cap: read the file\)/);
  });
});

describe("3: review-verdict --note on the host (338)", () => {
  beforeEach(() => {
    const brief = path.join(root, ".claude", "maestro-tasks", "338-hook.review.md");
    fs.writeFileSync(brief, "## Goal\n\nx\n");
    writeReviewRequest(root, TASK, brief, MANAGER);
  });

  it("a redirect without --note is refused on the host and records nothing", () => {
    const r = epicCli(["review-verdict", "--task", TASK, "redirect"]);
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain("--note");
    expect(reviewHistory(readEpicState(root, EPIC)!, TASK).redirects).toBe(0);
  });

  it("a redirect with --note <file> records the note and prints it back", () => {
    const note = path.join(tmp, "note.md");
    fs.writeFileSync(note, "Cover the empty case first.");
    const r = epicCli(["review-verdict", "--task", TASK, "redirect", "--note", note]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("Manager's note: Cover the empty case first.");
    expect(reviewHistory(readEpicState(root, EPIC)!, TASK).redirects).toBe(1);
  });

  it("--note - reads the note from stdin", () => {
    const r = epicCli(["review-verdict", "--task", TASK, "redirect", "--note", "-"], {}, "From stdin.\n");
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("Manager's note: From stdin.");
  });

  it("an on-track verdict needs no note", () => {
    expect(epicCli(["review-verdict", "--task", TASK, "on-track"]).code).toBe(0);
  });
});

describe("1a / 4a: approval-request --file, and a re-request after a rejection (338)", () => {
  const key = () => ({ project: projectKeyFor(root), epic: EPIC, task: TASK, stop: "commit" as const });
  const workerEnv = (sid: string) =>
    pinnedEnv(tmp, {
      CLAUDE_PROJECT_DIR: root,
      ...hookProofEnv(root, sid),
      MAESTRO_WORKER_RUNTIME: "docker",
      MAESTRO_APPROVALS_DIR: approvals,
    });
  const worker = (args: string[]) => {
    const r = runScript([EPIC_CLI, ...args], { cwd: root, encoding: "utf8", env: workerEnv(SID) });
    return { code: r.status ?? -1, out: (r.stdout ?? "") + (r.stderr ?? "") };
  };

  it("a --file that does not exist is refused: nothing is filed", () => {
    workerSession();
    const before = fs.readdirSync(path.join(root, ".claude", "epics", EPIC)).length;
    const r = worker([
      "approval-request",
      "--task",
      TASK,
      "--stop",
      "commit",
      "--commit",
      COMMIT,
      "--file",
      "no-such.review.md",
    ]);
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("does not exist");
    expect(fs.readdirSync(path.join(root, ".claude", "epics", EPIC)).length).toBe(before);
  });

  it("after a recorded Reject, the same commit's approval-request files one request, says REJECTED and to wait, never to ask again", () => {
    workerSession();
    const sess = sessionPathsFor(path.join(root, ".claude"), MANAGER_SID)!;
    fs.mkdirSync(sess.dir, { recursive: true });
    fs.writeFileSync(sess.state, JSON.stringify({ session_name: MANAGER, session_name_role: "manager" }));
    writePendingEscalation(approvals, key(), COMMIT, "security-finding");
    const question = `${escalationMarker(TASK, "commit")} Approve the commit ${COMMIT} for ${TASK}?`;
    runScript([GATE], {
      encoding: "utf8",
      input: JSON.stringify({
        cwd: root,
        session_id: MANAGER_SID,
        hook_event_name: "PostToolUse",
        tool_name: "AskUserQuestion",
        tool_input: { questions: [{ question }] },
        tool_response: { answers: { [question]: "Reject" } },
      }),
      env: pinnedEnv(tmp, {
        CLAUDE_PROJECT_DIR: root,
        CLAUDE_CODE_SESSION_ID: MANAGER_SID,
        MAESTRO_APPROVALS_DIR: approvals,
      }),
    });
    const req = worker([
      "approval-request",
      "--task",
      TASK,
      "--stop",
      "commit",
      "--commit",
      COMMIT,
      "--from",
      "maestro-worker-338",
    ]);
    expect(req.code).toBe(0);
    const check = worker(["approval-check", "--task", TASK, "--stop", "commit", "--commit", COMMIT]);
    expect(check.out).toContain("NOT APPROVED");
    expect(check.out).toContain("rejected");
    expect(req.out).toContain("REJECTED");
    expect(req.out).not.toMatch(/\bAPPROVED\b/);
    const rejected = req.out.split("\n").find((l) => l.startsWith("REJECTED")) ?? "";
    expect(rejected).toContain("previous round's recorded decision");
    expect(rejected).toContain("wait for the [manager message] line");
    expect(rejected).toContain("do not run approval-request again");
    expect(rejected).not.toMatch(/\bask again\b|then ask\b|goes to the manager again/i);
    expect(approvalRequestsFiled()).toBe(1);
    // A second pass (the worker re-runs it anyway) files exactly one more: one per call, never a loop.
    worker([
      "approval-request",
      "--task",
      TASK,
      "--stop",
      "commit",
      "--commit",
      COMMIT,
      "--from",
      "maestro-worker-338",
    ]);
    expect(approvalRequestsFiled()).toBe(2);
  });

  it("a rejection recorded at another commit prints no REJECTED line: the request is filed as before", () => {
    workerSession();
    const sess = sessionPathsFor(path.join(root, ".claude"), MANAGER_SID)!;
    fs.mkdirSync(sess.dir, { recursive: true });
    fs.writeFileSync(sess.state, JSON.stringify({ session_name: MANAGER, session_name_role: "manager" }));
    writePendingEscalation(approvals, key(), COMMIT, "security-finding");
    const question = `${escalationMarker(TASK, "commit")} Approve the commit ${COMMIT} for ${TASK}?`;
    runScript([GATE], {
      encoding: "utf8",
      input: JSON.stringify({
        cwd: root,
        session_id: MANAGER_SID,
        hook_event_name: "PostToolUse",
        tool_name: "AskUserQuestion",
        tool_input: { questions: [{ question }] },
        tool_response: { answers: { [question]: "Reject" } },
      }),
      env: pinnedEnv(tmp, {
        CLAUDE_PROJECT_DIR: root,
        CLAUDE_CODE_SESSION_ID: MANAGER_SID,
        MAESTRO_APPROVALS_DIR: approvals,
      }),
    });
    const other = "4ff5481";
    const req = worker([
      "approval-request",
      "--task",
      TASK,
      "--stop",
      "commit",
      "--commit",
      other,
      "--from",
      "maestro-worker-338",
    ]);
    expect(req.code).toBe(0);
    expect(req.out).not.toContain("REJECTED");
    expect(req.out).not.toMatch(/\bAPPROVED\b/);
  });
});

describe("S2: approval-request --file from a task worktree stores the absolute path (338)", () => {
  it("a relative --file in a worktree-shaped project is named by its absolute worktree path in the request body", () => {
    const g = (cwd: string, ...args: string[]) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
        cwd,
        encoding: "utf8",
        env: pinnedEnv(tmp, {}),
        stdio: ["ignore", "pipe", "pipe"],
      });
    g(root, "init", "-q", "-b", "main");
    g(root, "add", "-A");
    g(root, "commit", "-q", "-m", "init");
    const wt = path.join(tmp, "proj-task-338");
    g(root, "worktree", "add", "-q", "--no-track", "-b", "task-338", wt);
    fs.mkdirSync(path.join(wt, "notes"), { recursive: true });
    fs.writeFileSync(path.join(wt, "notes", "338-hook.review.md"), "## Review\n");
    const r = runScript(
      [
        EPIC_CLI,
        "approval-request",
        "--task",
        TASK,
        "--stop",
        "commit",
        "--commit",
        COMMIT,
        "--from",
        "maestro-worker-338",
        "--file",
        "notes/338-hook.review.md",
      ],
      {
        cwd: wt,
        encoding: "utf8",
        env: pinnedEnv(tmp, {
          CLAUDE_PROJECT_DIR: wt,
          ...hookProofEnv(wt, SID),
          MAESTRO_WORKER_RUNTIME: "docker",
          MAESTRO_APPROVALS_DIR: approvals,
        }),
      }
    );
    expect((r.stdout ?? "") + (r.stderr ?? "")).toContain("approval request");
    expect(r.status).toBe(0);
    const bodies = approvalRequestBodies();
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain(`What to judge it on: ${path.join(wt, "notes", "338-hook.review.md")}`);
    expect(bodies[0]).not.toContain("What to judge it on: notes/");
  });
});

describe("#5 and O1: skill text (338)", () => {
  // 373: the approval check and blocked handling print from `stop approval` / `stop blocked`.
  const tpl = () =>
    withStops(fs.readFileSync(path.join(here, "../../../../plugins/maestro/templates/maestro/SKILL.md"), "utf8"));
  const mgr = () =>
    fs.readFileSync(path.join(here, "../../../../plugins/maestro/skills/maestro-manager/SKILL.md"), "utf8");

  it("#5: a done report needs no reply, in the worker template and the manager skill; a blocked report still waits", () => {
    expect(tpl()).toContain("A done report needs no reply: never wait for one");
    // 412: the loop's details moved to the manager skill's references/reports.md, which its event table names.
    expect(mgr()).toContain("| reports.md |");
    expect(
      fs.readFileSync(
        path.join(here, "../../../../plugins/maestro/skills/maestro-manager/references/reports.md"),
        "utf8"
      )
    ).toContain("A done report needs no reply (the worker does");
    expect(tpl()).toContain("wait for the manager's answer");
  });

  it("O1: the fresh of runs only while the task is not known to be in an epic; a known epic goes straight to the check; an earlier empty result is never reused; a refused call or non-zero exit still runs the check", () => {
    expect(tpl()).toContain("while the task is not yet known to be in an epic");
    expect(tpl()).toContain("again, right before the stop (a manager can link the task to an epic mid-run)");
    expect(tpl()).toContain("an earlier empty result is never reused");
    expect(tpl()).toContain(
      "Once an `of` in this run has printed an epic slug, skip that call and go straight to the check"
    );
    expect(tpl()).toContain('only "in an epic" is reused, never "no epic"');
    expect(tpl()).toContain("A refused call or a non-zero exit has not answered: run the check.");
  });
});

// ---- 342: no duplicate filings, empty reports refused, the S5 end-to-end runs ----
const inboxOf = () => path.join(root, ".claude", "epics", EPIC, "inbox");
const inboxTexts = (): string[] =>
  fs.existsSync(inboxOf())
    ? fs.readdirSync(inboxOf()).map((n) => fs.readFileSync(path.join(inboxOf(), n), "utf8"))
    : [];
const questionEntries = () => inboxTexts().filter((t) => t.includes("- Question key: AskUserQuestion "));
const reportEntries = () => inboxTexts().filter((t) => t.includes("# Report "));
const WPANE = "wR:p1";

/** Records the worker's herdr pane in the epic state (addWorker takes no pane). */
function setPane(pane: string) {
  const f = path.join(root, ".claude", "epics", EPIC, "state.json");
  const data = JSON.parse(fs.readFileSync(f, "utf8")) as { workers: { pane?: string }[] };
  data.workers[0]!.pane = pane;
  fs.writeFileSync(f, JSON.stringify(data));
}

/** A fake `herdr` on PATH that logs its argv: the pane runner's real spawn, with no herdr installed. */
function fakeHerdr() {
  const bin = path.join(tmp, "bin");
  const log = path.join(tmp, "herdr.log");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, "herdr"), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\n`, { mode: 0o755 });
  return {
    PATH: `${bin}${path.delimiter}${process.env.PATH ?? ""}`,
    typed: () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8") : ""),
  };
}

describe("342 gap 1: a re-ask after the hook filed and refused it files nothing new", () => {
  it("the same question asked again, in other case, spacing and header, gets the waiting ids and files nothing", () => {
    workerSession();
    questionHook(askInput(TWO));
    const again = questionHook(
      askInput({
        questions: [
          { header: "Again", question: "  WHICH column   order? ", options: [{ label: "Left" }] },
          TWO.questions[1],
        ],
      })
    );
    expect(again?.permissionDecisionReason).toContain("already filed for the manager as q001, q002");
    expect(questionEntries()).toHaveLength(2);
    expect(fs.existsSync(path.join(root, ".claude", "maestro-tasks", "notes"))).toBe(false);
  });

  it("after the manager answers q001, asking it again files a new question (q003), not a duplicate of a waiting one", () => {
    workerSession();
    questionHook(askInput(TWO));
    recordAnswer(root, TASK, "Old", { id: "q001" });
    const out = questionHook(askInput({ questions: [TWO.questions[0]] }));
    expect(out?.permissionDecisionReason).toContain("already filed for the manager as q003");
    expect(out?.permissionDecisionReason).not.toContain("q001");
    expect(questionEntries()).toHaveLength(3);
  });

  it("no question file is left in the worktree's notes folder after the hook files (M2)", () => {
    workerSession();
    questionHook(askInput(TWO));
    expect(fs.existsSync(path.join(root, ".claude", "maestro-tasks", "notes"))).toBe(false);
    const untracked = fs.readdirSync(path.join(root, ".claude", "maestro-tasks")).filter((n) => n.includes("question"));
    expect(untracked).toEqual([]);
  });
});

describe("342 gap 6: reports refuses an empty body from the CLI and writes nothing", () => {
  it("empty stdin: exit 1, stderr names the refusal, no report file", () => {
    const r = epicCli(["report", "--task", TASK], {}, "");
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("empty or whitespace only: no report written");
    expect(reportEntries()).toHaveLength(0);
  });

  it("whitespace-only stdin: refused the same way", () => {
    const r = epicCli(["report", "--task", TASK], {}, "   \n\n\t\n");
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("empty or whitespace only");
    expect(reportEntries()).toHaveLength(0);
  });

  it("an empty --file is refused too", () => {
    const empty = path.join(tmp, "empty.md");
    fs.writeFileSync(empty, "  \n");
    const r = epicCli(["report", "--task", TASK, "--file", empty]);
    expect(r.code).toBe(1);
    expect(reportEntries()).toHaveLength(0);
  });
});

describe("M1: the usage text names the flags 338 added", () => {
  it("review-verdict names --note", () => {
    expect(epicCli(["review-verdict"]).stderr).toContain("[--note <note file>]");
  });

  it("approve names --note with its decision", () => {
    const r = epicCli(["approve", "--task", TASK, "--stop", "commit", "--commit", COMMIT]);
    expect(r.stderr).toContain('--decision <approved|rejected> [--note "<text>"]');
  });

  it("approval-request names --file", () => {
    expect(epicCli(["approval-request"]).stderr).toContain("[--file <review or report file>]");
  });
});

describe("342 S5: the CLI reaches the pane runner, and a rejection never reads as an approval", () => {
  beforeEach(() => {
    setPane(WPANE);
    const brief = path.join(root, ".claude", "maestro-tasks", "338-hook.review.md");
    fs.writeFileSync(brief, "## Goal\n\nx\n");
    writeReviewRequest(root, TASK, brief, MANAGER);
  });

  const noteFile = (text: string) => {
    const f = path.join(tmp, "note.md");
    fs.writeFileSync(f, text);
    return f;
  };
  const APPROVE = ["approve", "--task", TASK, "--stop", "commit", "--commit", COMMIT];

  it("(a) review-verdict redirect --note on the host types the note into the worker's pane", () => {
    const h = fakeHerdr();
    const r = epicCli(
      ["review-verdict", "--task", TASK, "redirect", "--note", noteFile("Cover the empty case first.")],
      {
        PATH: h.PATH,
      }
    );
    expect(r.code).toBe(0);
    expect(h.typed()).toContain(`pane run ${WPANE}`);
    expect(h.typed()).toContain("Cover the empty case first.");
  });

  it("(a) approve --decision approved on the host types the decision line into the worker's pane", () => {
    const h = fakeHerdr();
    const r = epicCli([...APPROVE, "--decision", "approved", "--suite", "green", "--note", "Ship it."], {
      PATH: h.PATH,
    });
    expect(r.code).toBe(0);
    expect(h.typed()).toContain(`pane run ${WPANE}`);
    expect(h.typed()).toContain("(approved)");
  });

  it("(b) a container's confirming review-verdict prints the note the host recorded, and types nothing", () => {
    const h = fakeHerdr();
    epicCli(["review-verdict", "--task", TASK, "redirect", "--note", noteFile("Cover the empty case first.")], {
      PATH: h.PATH,
    });
    const typedByHost = h.typed();
    const c = epicCli(["review-verdict", "--task", TASK, "redirect"], {
      MAESTRO_WORKER_RUNTIME: "docker",
      PATH: h.PATH,
    });
    expect(c.code).toBe(0);
    expect(c.stdout).toContain("was already recorded");
    expect(c.stdout).toContain("Manager's note: Cover the empty case first.");
    expect(h.typed()).toBe(typedByHost);
  });

  it("(b) a container's own fresh redirect is refused: nothing is recorded and nothing is typed (462)", () => {
    const h = fakeHerdr();
    const stateFile = path.join(root, ".claude", "epics", EPIC, "state.json");
    const before = fs.readFileSync(stateFile, "utf8");
    const c = epicCli(["review-verdict", "--task", TASK, "redirect", "--note", noteFile("Tighten the test.")], {
      MAESTRO_WORKER_RUNTIME: "docker",
      PATH: h.PATH,
    });
    expect(c.code).not.toBe(0);
    expect(c.stderr).toContain("no verdict is recorded yet");
    expect(c.stdout).not.toContain("Manager's note");
    expect(fs.readFileSync(stateFile, "utf8")).toBe(before);
    expect(fs.existsSync(path.join(root, ".claude", "epics", EPIC, ".verdicts"))).toBe(false);
    expect(h.typed()).toBe("");
  });

  it("(c) a rejected approve types a line that says rejected and never approved", () => {
    const h = fakeHerdr();
    const r = epicCli([...APPROVE, "--decision", "rejected", "--note", "Fix the race."], { PATH: h.PATH });
    expect(r.code).toBe(0);
    const typed = h.typed();
    expect(typed).toContain("(rejected)");
    expect(typed).toContain("approval-check");
    expect(typed).not.toMatch(/\bapproved\b/i);
  });
});
