// `221`: two escalations asked in one AskUserQuestion call. Each marked question gets the answer
// the user gave to THAT question; an answer that cannot be paired to its question is no answer.

import { describe, it, expect } from "vitest";

import { parseEscalationAnswer, parseEscalationAnswers } from "../../src/core/manager-approval.js";

const A = "001-first.md";
const B = "002-second.md";
const qa = `Approve the commit for ${A}? approval-escalation:${A}:commit`;
const qb = `Approve the merge for ${B}? approval-escalation:${B}:merge`;
const input = (...questions: string[]) => ({
  questions: questions.map((question) => ({ question, options: [{ label: "Approve" }, { label: "Reject" }] })),
});

describe("two marked questions in one call (221)", () => {
  it("returns one answer per question, each paired with its own text", () => {
    const answers = parseEscalationAnswers(input(qa, qb), { answers: { [qa]: "Approve", [qb]: "Reject - not yet" } });

    expect(answers).toHaveLength(2);
    expect(answers[0]).toMatchObject({ task: A, stop: "commit", decision: "approved" });
    expect(answers[1]).toMatchObject({ task: B, stop: "merge", decision: "rejected" });
  });

  it("reads the second answer even when the user answered it first", () => {
    const answers = parseEscalationAnswers(input(qa, qb), { answers: { [qb]: "Approve", [qa]: "Reject" } });

    expect(answers.map((a) => [a.task, a.decision])).toEqual([
      [A, "rejected"],
      [B, "approved"],
    ]);
  });

  it("reads an answer that cannot be paired to its question as no decision, never another's", () => {
    const answers = parseEscalationAnswers(input(qa, qb), "Approve");

    expect(answers.map((a) => a.decision)).toEqual([null, null]);
  });

  it("keeps parseEscalationAnswer as the first question's answer", () => {
    const first = parseEscalationAnswer(input(qa, qb), { answers: { [qa]: "Approve", [qb]: "Reject" } });

    expect(first).toMatchObject({ task: A, decision: "approved" });
  });

  it("is empty for a call with no marked question", () => {
    expect(parseEscalationAnswers(input("Commit with this message?"), { answers: {} })).toEqual([]);
  });
});
