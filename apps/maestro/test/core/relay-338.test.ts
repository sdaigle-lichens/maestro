// `338`: the worker-to-manager relay changes, judged in-process. Each typed line and each filed question
// is checked for what the receiving session reads: the pane checks of deliverToWorker (P0), the typed
// verdict and approval lines (1c, 3, 4b), the approval-request body (1a), the question filing (#2),
// the `reports` body (#7). No herdr, no container: the pane runner is an injected fake. The hook and
// CLI wiring of the same changes is in relay-338-hooks.test.ts.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  addWorker,
  approvalRequestBody,
  createEpic,
  formatInboxEntryWithBody,
  INBOX_BODY_MAX_CHARS,
  INBOX_BODY_MAX_LINES,
  questionStatus,
  readEpicState,
  recordReviewVerdict,
  reviewHistory,
  writeReviewRequest,
  type WorkerLaunchSettings,
} from "../../src/core/epics.js";
import { askedQuestions, checkWorkerQuestion, filedQuestionsReason } from "../../src/core/worker-question-gate.js";
import { fileWorkerQuestions } from "../../src/core/worker-question-filing.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import {
  approvalDecisionMessage,
  deliverToWorker,
  deliveryReport,
  sendToWorker,
  verdictMessage,
  type PaneRunner,
} from "../../src/core/worker-delivery.js";

const TASK = "338-relay.md";
const OTHER_TASK = "339-other.md";
const BODY = "# relay\n\n## Acceptance criteria\n\n- it works\n";
const PANE = "wR:p1";
const DOCKER: WorkerLaunchSettings = { runtime: "docker", manager_approval: true, approvals_in_manager: false };
const HOST: WorkerLaunchSettings = { runtime: "host", manager_approval: false, approvals_in_manager: true };
const TWO_QUESTIONS = {
  questions: [
    {
      header: "Order",
      question: "Which column order?",
      options: [
        { label: "Old", description: "keep the current order" },
        { label: "New", description: "reorder the columns" },
      ],
    },
    { question: "Which sort?", options: [{ label: "Asc" }, { label: "Desc" }] },
  ],
};

let tmp: string;
let root: string;
let state: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-338-relay-")));
  root = path.join(tmp, "proj");
  state = path.join(root, ".claude", "epics", "e1", "state.json");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), BODY);
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", OTHER_TASK), BODY);
  createEpic(root, "e1", { manager: "boss" });
  setTaskEpic(root, [TASK], "e1");
  setTaskEpic(root, [OTHER_TASK], "e1");
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

type WorkerRow = { name: string; pane?: string; finished_at?: string };

/** Edits state.json's workers directly (addWorker refuses a malformed pane, and a finished mark has no API). */
function editWorkers(fn: (workers: WorkerRow[]) => void) {
  const data = JSON.parse(fs.readFileSync(state, "utf8")) as { workers: WorkerRow[] };
  fn(data.workers);
  fs.writeFileSync(state, JSON.stringify(data));
}

function fakeRunner() {
  const calls: Array<{ pane: string; line: string }> = [];
  const runner: PaneRunner = (pane, line) => {
    calls.push({ pane, line });
    return { ok: true };
  };
  return { runner, calls };
}

const NO_ENV: Record<string, string | undefined> = {};

describe("P0: deliverToWorker refuses the same panes sendToWorker refuses (338)", () => {
  beforeEach(() => {
    addWorker(root, "e1", "w-box", TASK, undefined, DOCKER);
    editWorkers((w) => (w[0]!.pane = PANE));
  });

  it("delivers to a normal Docker worker's pane, once, with the typed line", () => {
    const { runner, calls } = fakeRunner();
    const r = deliverToWorker(root, TASK, "hello", runner, NO_ENV);
    expect(r.status).toBe("delivered");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.pane).toBe(PANE);
    expect(calls[0]!.line).toContain("hello");
  });

  it("refuses a finished worker's pane: nothing typed, and the report says so", () => {
    editWorkers((w) => (w[0]!.finished_at = "2026-12-18T00:00:00.000Z"));
    const { runner, calls } = fakeRunner();
    const r = deliverToWorker(root, TASK, "hello", runner, NO_ENV);
    expect(r).toMatchObject({ status: "failed", reason: "finished" });
    expect(calls).toHaveLength(0);
    expect(deliveryReport(r, TASK)).toContain("NOT delivered to the worker of " + TASK);
    expect(deliveryReport(r, TASK)).toContain("Nothing was typed.");
  });

  it("refuses this session's own pane (the manager's pane): reason own-pane, nothing typed", () => {
    const { runner, calls } = fakeRunner();
    const r = deliverToWorker(root, TASK, "hello", runner, { HERDR_PANE_ID: PANE });
    expect(r).toMatchObject({ status: "failed", reason: "own-pane" });
    expect(calls).toHaveLength(0);
    // The result itself carries no pane field, as its doc says.
    expect(r).not.toHaveProperty("pane");
  });

  it("refuses a pane recorded for another unfinished worker: reason shared-pane, nothing typed", () => {
    addWorker(root, "e1", "w-other", OTHER_TASK, undefined, DOCKER);
    editWorkers((w) => (w[1]!.pane = PANE));
    const { runner, calls } = fakeRunner();
    const r = deliverToWorker(root, TASK, "hello", runner, NO_ENV);
    expect(r).toMatchObject({ status: "failed", reason: "shared-pane" });
    expect(calls).toHaveLength(0);
  });

  it("a finished other worker on the same pane does not block delivery", () => {
    addWorker(root, "e1", "w-other", OTHER_TASK, undefined, DOCKER);
    editWorkers((w) => {
      w[1]!.pane = PANE;
      w[1]!.finished_at = "2026-12-18T00:00:00.000Z";
    });
    const { runner, calls } = fakeRunner();
    expect(deliverToWorker(root, TASK, "hello", runner, NO_ENV).status).toBe("delivered");
    expect(calls).toHaveLength(1);
  });

  it("agrees with sendToWorker on the own-pane and finished refusals", () => {
    const { runner } = fakeRunner();
    const viaSend = sendToWorker(root, TASK, "hello", runner, { HERDR_PANE_ID: PANE });
    const viaDeliver = deliverToWorker(root, TASK, "hello", runner, { HERDR_PANE_ID: PANE });
    expect(viaSend).toMatchObject({ status: "not-sent", reason: "own-pane" });
    expect(viaDeliver).toMatchObject({ status: "failed", reason: "own-pane" });
  });

  it("the hand-off line names no refused pane: the report carries the detail, not the id", () => {
    const { runner } = fakeRunner();
    const r = deliverToWorker(root, TASK, "hello", runner, { HERDR_PANE_ID: PANE });
    // deliverToWorker's doc: "with no pane in the result, so the hand-off never names that pane".
    expect(deliveryReport(r, TASK)).not.toContain(PANE);
  });

  it("the shared-pane hand-off line names no refused pane either", () => {
    addWorker(root, "e1", "w-other", OTHER_TASK, undefined, DOCKER);
    editWorkers((w) => (w[1]!.pane = PANE));
    const { runner } = fakeRunner();
    const r = deliverToWorker(root, TASK, "hello", runner, NO_ENV);
    expect(deliveryReport(r, TASK)).not.toContain(PANE);
  });

  it("the shared-pane hand-off names neither the other worker nor its task, and says nothing was typed", () => {
    addWorker(root, "e1", "w-other", OTHER_TASK, undefined, DOCKER);
    editWorkers((w) => (w[1]!.pane = PANE));
    const { runner, calls } = fakeRunner();
    const r = deliverToWorker(root, TASK, "hello", runner, NO_ENV);
    const report = deliveryReport(r, TASK);
    expect(report).toContain("Nothing was typed, and the recorded pane is not the worker's");
    expect(report).not.toContain("w-other");
    expect(report).not.toContain(OTHER_TASK);
    expect(calls).toHaveLength(0);
  });

  it("a host worker has no pane to type into: skipped, runner never called", () => {
    editWorkers((w) => (w[0]!.pane = undefined));
    const hostTask = "340-host.md";
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", hostTask), BODY);
    setTaskEpic(root, [hostTask], "e1");
    addWorker(root, "e1", "w-host", hostTask, undefined, HOST);
    const { runner, calls } = fakeRunner();
    expect(deliverToWorker(root, hostTask, "hello", runner, NO_ENV).status).toBe("skipped");
    expect(calls).toHaveLength(0);
  });
});

describe("1c / 4b / 3: the typed lines name approval-check and never call a rejection approved (338)", () => {
  const TASK_ID = "338-relay.md";
  const APPROVED = /\bapproved\b/i;

  it("approve types the decision and points at approval-check, with the record as the approval", () => {
    const line = approvalDecisionMessage(TASK_ID, "commit", "abc1234", "approve");
    expect(line).toContain('approval-check --task 338-relay.md --stop "commit" --commit abc1234');
    expect(line).toContain("(approve)");
    expect(line).not.toMatch(APPROVED);
  });

  it("a rejection types 'rejected' and still points at approval-check, never 'approved'", () => {
    const line = approvalDecisionMessage(TASK_ID, "commit", "abc1234", "rejected");
    expect(line).toContain("(rejected)");
    expect(line).toContain("approval-check");
    expect(line).not.toMatch(APPROVED);
  });

  it("the approval-request body with --file names the file and never says approved, for a rejection too", () => {
    const body = approvalRequestBody({
      task: TASK_ID,
      stop: "commit",
      commit: "abc1234",
      userAnswers: false,
      file: "338-relay.review.md",
    });
    expect(body).toContain("What to judge it on: 338-relay.review.md");
    expect(body).not.toMatch(APPROVED);
    const userBody = approvalRequestBody({
      task: TASK_ID,
      stop: "commit",
      commit: "abc1234",
      userAnswers: true,
      file: "338-relay.report.md",
    });
    expect(userBody).toContain("What to judge it on: 338-relay.report.md");
    expect(userBody).toContain("RECORDED (");
    expect(userBody).not.toContain("ACCEPTED");
    expect(userBody).not.toMatch(APPROVED);
  });

  it("the approval-request body without --file keeps today's text (no evidence line)", () => {
    const body = approvalRequestBody({ task: TASK_ID, stop: "commit", commit: "abc1234", userAnswers: false });
    expect(body).not.toContain("What to judge it on");
    expect(body.startsWith('Approval request: the "commit" stop of 338-relay.md at commit abc1234.')).toBe(true);
  });

  it("the verdict line carries the manager's note, and a redirect line never says approved", () => {
    const line = verdictMessage(TASK_ID, "m001", 1, "redirect", "redirect", false, "Tighten the acceptance criteria.");
    expect(line).toContain("Manager's note (review-verdict prints it too): Tighten the acceptance criteria.");
    expect(line).toContain("review-verdict --task 338-relay.md redirect");
    expect(line).not.toMatch(APPROVED);
  });

  it("the verdict line without a note keeps today's text", () => {
    const line = verdictMessage(TASK_ID, "m001", 1, "on-track", "on-track", false);
    expect(line).not.toContain("Manager's note");
  });
});

describe("review-verdict --note: required for redirect and escalate, and recorded with the verdict (338)", () => {
  beforeEach(() => {
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "338-relay.review.md"), "## Goal\n\nx\n");
    writeReviewRequest(root, TASK, path.join(root, ".claude", "maestro-tasks", "338-relay.review.md"), "boss");
  });

  it("a redirect with no note is refused and records nothing", () => {
    expect(() => recordReviewVerdict(root, TASK, "redirect", "boss", { requireNote: true })).toThrow(/--note/);
    const st = readEpicState(root, "e1")!;
    expect(reviewHistory(st, TASK).redirects).toBe(0);
  });

  it("an escalate with a blank note is refused too", () => {
    expect(() => recordReviewVerdict(root, TASK, "escalate", "boss", { requireNote: true, note: "   " })).toThrow(
      /--note/
    );
  });

  it("an on-track verdict needs no note", () => {
    const v = recordReviewVerdict(root, TASK, "on-track", "boss", { requireNote: true });
    expect(v.verdict).toBe("on-track");
    expect(v.note).toBeUndefined();
  });

  it("a redirect with a note records the note on the verdict and returns it", () => {
    const v = recordReviewVerdict(root, TASK, "redirect", "boss", { requireNote: true, note: "Cover the empty case." });
    expect(v.note).toBe("Cover the empty case.");
    const again = recordReviewVerdict(root, TASK, "redirect", "boss", { requireNote: true });
    expect(again.already).toBe(true);
    expect(again.note).toBe("Cover the empty case.");
  });
});

describe("#2: a covered worker's questions are filed one by one, each with its own id (338)", () => {
  beforeEach(() => {
    addWorker(root, "e1", "w-box", TASK, undefined, DOCKER);
  });

  it("files every question of a multi-question call under its own id, oldest first", () => {
    const ids = fileWorkerQuestions(root, TASK, TWO_QUESTIONS, undefined, 1);
    expect(ids).toEqual(["q001", "q002"]);
    const notes = fs.readdirSync(path.join(root, ".claude", "maestro-tasks", "notes"));
    expect(notes.filter((n) => n.includes("question-1-")).sort()).toHaveLength(2);
  });

  it("the file keeps each option's label and description for the manager to relay", () => {
    fileWorkerQuestions(root, TASK, TWO_QUESTIONS, undefined, 2);
    const first = fs.readFileSync(
      path.join(root, ".claude", "maestro-tasks", "notes", "338-relay.question-2-1.md"),
      "utf8"
    );
    expect(first).toContain("# Order");
    expect(first).toContain("Which column order?");
    expect(first).toContain("- Old: keep the current order");
    expect(first).toContain("- New: reorder the columns");
    expect(first).not.toContain("Which sort?");
  });

  it("answer-check --id reads the named question, not the latest one", () => {
    fileWorkerQuestions(root, TASK, TWO_QUESTIONS, undefined, 3);
    const q2 = questionStatus(root, TASK, "q002");
    expect(q2).toMatchObject({ id: "q002", answer: null });
    expect(q2!.question).toContain("Which sort?");
    const q1 = questionStatus(root, TASK, "q001");
    expect(q1!.question).toContain("Which column order?");
    expect(questionStatus(root, TASK, "q009")).toBeNull();
  });

  it("the denial names each id and its answer-check command", () => {
    const reason = filedQuestionsReason(TASK, ["q001", "q002"]);
    expect(reason).toContain("already filed for the manager as q001, q002");
    expect(reason).toContain(`answer-check --task ${TASK} --id q001`);
    expect(reason).toContain(`answer-check --task ${TASK} --id q002`);
  });

  it("a task in no epic files nothing it can answer: the filing throws (the hook falls back)", () => {
    expect(() => fileWorkerQuestions(root, "341-loose.md", TWO_QUESTIONS, undefined, 4)).toThrow(/no epic/);
  });

  it("an empty call throws: there is nothing to file", () => {
    expect(() => fileWorkerQuestions(root, TASK, { questions: [] }, undefined, 5)).toThrow();
  });

  it("a blocked notes folder throws, so the hook can fall back to the refusal text", () => {
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "notes"), "not a folder");
    expect(() => fileWorkerQuestions(root, TASK, TWO_QUESTIONS, undefined, 6)).toThrow();
  });

  it("drops a question with no text, and reads a missing description as absent", () => {
    const out = askedQuestions({ questions: [{ question: "  " }, { question: "Ok?", options: [{ label: "Yes" }] }] });
    expect(out).toHaveLength(1);
    expect(out[0]!.options[0]).toEqual({ label: "Yes" });
  });

  it("an approval-looking commit prompt is allowed by the gate check, so it is never filed", () => {
    const verdict = checkWorkerQuestion({
      covered: true,
      task: TASK,
      toolInput: { questions: [{ question: "Commit with this message?", options: [{ label: "Yes" }] }] },
      plan: undefined,
    });
    expect(verdict.allow).toBe(true);
  });
});

describe("#7: reports prints a short entry's body from its file, never from the event (338)", () => {
  const entry = (file: string) =>
    ({ id: "m001", kind: "report", task: TASK, path: file }) as unknown as Parameters<
      typeof formatInboxEntryWithBody
    >[0];

  it("prints a short file between the content markers", () => {
    const file = path.join(tmp, "short.md");
    fs.writeFileSync(file, "Done: the relay is built.\nTests pass.\n");
    const out = formatInboxEntryWithBody(entry(file));
    expect(out).toContain("    --- file content ---");
    expect(out).toContain("    Done: the relay is built.");
    expect(out).toContain("    Tests pass.");
    expect(out).toContain("    --- end ---");
  });

  it(`a file of ${INBOX_BODY_MAX_LINES} lines prints; one line more is only counted`, () => {
    const fits = path.join(tmp, "fits.md");
    fs.writeFileSync(fits, Array.from({ length: INBOX_BODY_MAX_LINES }, (_, i) => `line ${i}`).join("\n"));
    expect(formatInboxEntryWithBody(entry(fits))).toContain("--- file content ---");
    const long = path.join(tmp, "long.md");
    fs.writeFileSync(long, Array.from({ length: INBOX_BODY_MAX_LINES + 1 }, (_, i) => `line ${i}`).join("\n"));
    const out = formatInboxEntryWithBody(entry(long));
    expect(out).toContain(`(${INBOX_BODY_MAX_LINES + 1} lines: read the file)`);
    expect(out).not.toContain("--- file content ---");
  });

  it(`a file over ${INBOX_BODY_MAX_CHARS} characters is only counted, even in few lines`, () => {
    const big = path.join(tmp, "big.md");
    fs.writeFileSync(big, "x".repeat(INBOX_BODY_MAX_CHARS + 1));
    const out = formatInboxEntryWithBody(entry(big));
    expect(out).toContain("read the file");
    expect(out).not.toContain("--- file content ---");
  });

  it("a missing file prints that it is unreadable, with its path", () => {
    const gone = path.join(tmp, "gone.md");
    const out = formatInboxEntryWithBody(entry(gone));
    expect(out).toContain(`(file unreadable: read ${gone})`);
  });
});
