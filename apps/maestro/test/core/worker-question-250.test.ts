// `250`: a covered Docker worker's non-approval question goes to its epic manager as a file. This covers
// the epic store (epics.ts: writeQuestion, recordAnswer, questionStatus, questionsGoToManager) and the
// pure gate rule (worker-question-gate.ts). Real epic files under os.tmpdir(); nothing mocked.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  acknowledgeReport,
  addWorker,
  createEpic,
  markManagerUnreachable,
  questionStatus,
  questionsGoToManager,
  readEpicState,
  recordAnswer,
  unacknowledgedReports,
  writeQuestion,
  type WorkerLaunchSettings,
} from "../../src/core/epics.js";
import { classifyApprovalPrompt, escalationMarker } from "../../src/core/manager-approval.js";
import { writeStamped } from "../../src/core/shared-stamp.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { checkWorkerQuestion, workerQuestionRefusal } from "../../src/core/worker-question-gate.js";

const TASK = "250-ask.md";
const BODY = "# ask\n\n## Acceptance criteria\n\n- it works\n";
const QUESTION = "Keep the old column order?\n\nI would otherwise keep it.";
const DOCKER_ON: WorkerLaunchSettings = { runtime: "docker", manager_approval: true, approvals_in_manager: false };
type Cfg = Parameters<typeof questionsGoToManager>[2];
const CFG_ON = { version: 3, manager_approval: true } as unknown as Cfg;
const CFG_OFF = { version: 3, manager_approval: false } as unknown as Cfg;
type Plan = Parameters<typeof checkWorkerQuestion>[0]["plan"];

let tmp: string;
let root: string;
let qCount = 0;

const tasksDir = () => path.join(root, ".claude", "maestro-tasks");
const epicDir = () => path.join(root, ".claude", "epics", "e1");
const stateFile = () => path.join(epicDir(), "state.json");
const taskFile = () => path.join(tasksDir(), TASK);

/** A question file the worker wrote, relative to the project root (the way the CLI receives it). */
function questionFile(text = QUESTION): string {
  qCount += 1;
  const rel = path.join(".claude", "maestro-tasks", "notes", `q${qCount}.md`);
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
  return rel;
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-250-q-")));
  root = path.join(tmp, "proj");
  qCount = 0;
  fs.mkdirSync(tasksDir(), { recursive: true });
  fs.writeFileSync(taskFile(), BODY);
  createEpic(root, "e1", { manager: "boss" });
  setTaskEpic(root, [TASK], "e1");
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("writing a question to the manager (250)", () => {
  it("returns null for a task that belongs to no epic", () => {
    fs.writeFileSync(path.join(tasksDir(), "251-loose.md"), BODY);
    expect(writeQuestion(root, "251-loose.md", questionFile())).toBeNull();
  });

  it("refuses a question file that is missing or empty", () => {
    expect(() => writeQuestion(root, TASK, ".claude/maestro-tasks/notes/none.md")).toThrow(/does not exist/);
    expect(() => writeQuestion(root, TASK, questionFile("   \n"))).toThrow(/is empty/);
  });

  it("logs one question entry and copies the text into a q-numbered inbox file", () => {
    const rel = questionFile();
    const r = writeQuestion(root, TASK, rel, "worker-a");

    expect(r).toMatchObject({ epic: "e1", id: "q001", task: TASK, manager: "boss", already: false });
    expect(r?.file.startsWith(epicDir())).toBe(true);
    expect(fs.readFileSync(r!.file, "utf8")).toContain(QUESTION);
    expect(readEpicState(root, "e1")?.log).toContainEqual(
      expect.objectContaining({ kind: "question", id: "q001", task: TASK, source: rel, from: "worker-a" })
    );
  });

  it("the same question file again while it waits is a re-send, not a second question", () => {
    const rel = questionFile();
    writeQuestion(root, TASK, rel);
    const again = writeQuestion(root, TASK, rel);

    expect(again).toMatchObject({ id: "q001", already: true });
    const questions = readEpicState(root, "e1")!.log.filter((e) => e.kind === "question");
    expect(questions).toHaveLength(1);
  });

  it("a different question file is a new question with the next id", () => {
    writeQuestion(root, TASK, questionFile());
    expect(writeQuestion(root, TASK, questionFile("A second question?"))).toMatchObject({ id: "q002", already: false });
  });

  it("a container with a stale state.json writes the inbox file alone, and leaves state.json as it was", () => {
    writeQuestion(root, TASK, questionFile());
    const seen = fs.readFileSync(stateFile(), "utf8");
    writeStamped(stateFile(), seen.replace(/\}\s*$/, `, "hostNote": 1 }\n`)); // the host's rename
    fs.writeFileSync(stateFile(), seen); // the container still shows the old content
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "docker");

    const r = writeQuestion(root, TASK, questionFile("Stale container question?"));

    expect(r).toMatchObject({ id: "q002", already: false });
    expect(fs.existsSync(r!.file)).toBe(true);
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(seen);
  });
});

describe("the manager's answer (250)", () => {
  it("questionStatus is null before any question and has no answer while the question waits", () => {
    expect(questionStatus(root, TASK)).toBeNull();
    writeQuestion(root, TASK, questionFile());

    expect(questionStatus(root, TASK)).toMatchObject({ id: "q001", task: TASK, answer: null, question: QUESTION });
  });

  it("the host records the answer, writes it into the task file, and the status shows it", () => {
    writeQuestion(root, TASK, questionFile());

    const r = recordAnswer(root, TASK, "Keep the old order.", { by: "boss" });

    expect(r).toMatchObject({ id: "q001", already: false, inTaskFile: true, text: "Keep the old order." });
    const task = fs.readFileSync(taskFile(), "utf8");
    expect(task).toContain("## Manager answers");
    expect(task).toContain("### q001");
    expect(task).toContain("> Keep the old order.");
    expect(questionStatus(root, TASK)?.answer).toBe("Keep the old order.");
  });

  it("answering again keeps the first answer and writes its section once", () => {
    writeQuestion(root, TASK, questionFile());
    recordAnswer(root, TASK, "Keep the old order.");

    const again = recordAnswer(root, TASK, "A different answer.");

    expect(again).toMatchObject({ id: "q001", already: true, text: "Keep the old order." });
    const task = fs.readFileSync(taskFile(), "utf8");
    expect(task.match(/^### q001/gm)).toHaveLength(1);
    expect(task).not.toContain("A different answer.");
  });

  it("--id names the question; without it the latest unanswered one is answered", () => {
    writeQuestion(root, TASK, questionFile());
    writeQuestion(root, TASK, questionFile("Second?"));

    expect(recordAnswer(root, TASK, "First answer.", { id: "q001" }).id).toBe("q001");
    expect(recordAnswer(root, TASK, "Second answer.").id).toBe("q002");
  });

  it("an unknown id, an empty answer and a task with no question are refused", () => {
    expect(() => recordAnswer(root, TASK, "x")).toThrow(/has no question/);
    writeQuestion(root, TASK, questionFile());
    expect(() => recordAnswer(root, TASK, "x", { id: "q999" })).toThrow(/no question "q999"/);
    expect(() => recordAnswer(root, TASK, "   ")).toThrow(/is empty/);
  });

  it("a worker container cannot record an answer", () => {
    writeQuestion(root, TASK, questionFile());
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "docker");

    expect(() => recordAnswer(root, TASK, "Keep the old order.")).toThrow(/never from a worker container/);
    expect(questionStatus(root, TASK)?.answer).toBeNull();
  });
});

describe("a question in the epic's inbox (250)", () => {
  it("is listed as unacknowledged, and ack refuses it: an answer is what settles it", () => {
    writeQuestion(root, TASK, questionFile());
    const state = readEpicState(root, "e1")!;

    expect(unacknowledgedReports(state, epicDir())).toContainEqual(
      expect.objectContaining({ kind: "question", id: "q001", task: TASK })
    );
    expect(() => acknowledgeReport(root, "e1", "q001", "boss")).toThrow(/answer --task/);
  });
});

describe("which workers send their questions to the manager (250)", () => {
  it("a host worker keeps asking the user, even under manager_approval", () => {
    addWorker(root, "e1", "w-host", TASK, undefined, { runtime: "host", manager_approval: true });
    expect(questionsGoToManager(root, TASK, CFG_ON, false)).toBe(false);
  });

  it("a containerized worker under manager_approval sends its questions to the manager", () => {
    addWorker(root, "e1", "w-box", TASK, undefined, DOCKER_ON);
    expect(questionsGoToManager(root, TASK, CFG_OFF, true)).toBe(true);
  });

  it("a containerized worker that manager_approval does not cover keeps asking the user", () => {
    addWorker(root, "e1", "w-box", TASK, undefined, { ...DOCKER_ON, manager_approval: false });
    expect(questionsGoToManager(root, TASK, CFG_ON, true)).toBe(false);
  });

  it("once the manager is unreachable and the user was escalated to, the user answers", () => {
    addWorker(root, "e1", "w-box", TASK, undefined, DOCKER_ON);
    markManagerUnreachable(root, "e1", TASK, true);
    expect(questionsGoToManager(root, TASK, CFG_ON, true)).toBe(false);
  });
});

describe("the refusal rule for a covered worker's AskUserQuestion (250)", () => {
  const ask = (question: string) => ({
    questions: [{ question, options: [{ label: "A" }, { label: "B" }] }],
  });

  it("allows every question when the worker is not covered", () => {
    expect(
      checkWorkerQuestion({ covered: false, task: TASK, toolInput: ask("Which column order?"), plan: null })
    ).toEqual({ allow: true });
  });

  it("refuses a plain clarifying question, and the refusal names both manager commands and the question file", () => {
    const v = checkWorkerQuestion({ covered: true, task: TASK, toolInput: ask("Which column order?"), plan: null });

    expect(v.allow).toBe(false);
    if (v.allow) return;
    expect(v.reason).toBe(workerQuestionRefusal(TASK));
    expect(v.reason).toContain(`maestro-epic.cjs question --task ${TASK} --file`);
    expect(v.reason).toContain(`answer-check --task ${TASK}`);
    expect(v.reason).toContain("250-ask.question.md");
    expect(v.reason).toContain("[manager message]");
  });

  it("allows a human review stop that is the current plan step", () => {
    const plan = { steps: [{ label: "human review", status: "pending" }] } as unknown as Plan;
    expect(checkWorkerQuestion({ covered: true, task: TASK, toolInput: ask("Which column order?"), plan })).toEqual({
      allow: true,
    });
  });

  it("allows a commit prompt, a merge prompt and a marked escalation", () => {
    const commit = {
      questions: [{ question: "Commit with this message?", options: [{ label: "Yes" }, { label: "No" }] }],
    };
    const merge = {
      questions: [{ question: "Merge 250-ask.md into main?", options: [{ label: "Yes" }, { label: "No" }] }],
    };
    const marked = ask(`${escalationMarker(TASK, "commit")} Commit the work?`);
    for (const toolInput of [commit, merge, marked]) {
      expect(checkWorkerQuestion({ covered: true, task: TASK, toolInput, plan: null })).toEqual({ allow: true });
    }
  });

  it("refuses a design-approval question asked outside a review step, and it is not a commit or merge approval", () => {
    const design = {
      questions: [{ question: "Approve this design?", options: [{ label: "Approve" }, { label: "Reject" }] }],
    };
    const plan = { steps: [{ label: "implement", status: "in_progress" }] } as unknown as Plan;

    expect(classifyApprovalPrompt(design)).toBeNull();
    const v = checkWorkerQuestion({ covered: true, task: TASK, toolInput: design, plan });
    expect(v.allow).toBe(false);
    if (v.allow) return;
    expect(v.reason).toBe(workerQuestionRefusal(TASK));
    expect(checkWorkerQuestion({ covered: true, task: TASK, toolInput: design, plan: null }).allow).toBe(false);
  });
});
