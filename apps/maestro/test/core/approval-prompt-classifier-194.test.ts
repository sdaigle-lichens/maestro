// `194`, review round 3: classifyApprovalPrompt decides which AskUserQuestion is a worker's commit or
// merge approval prompt, the only questions the review gate holds back. The real prompts the skills
// tell a worker to write must be caught; a question that merely mentions a merge or a commit must
// not, since the worker would then be unable to ask it at all.

import { describe, it, expect } from "vitest";

import { classifyApprovalPrompt } from "../../src/core/manager-approval.js";

const ask = (question: string, labels: string[]) => ({
  questions: [{ question, options: labels.map((label) => ({ label })) }],
});

describe("the real commit and merge prompts are caught (194, round 3)", () => {
  it.each([
    ["Commit with this message?", ["Yes", "No"], "commit"],
    ["Merge 194-foo.md into main?", ["Yes", "No"], "merge"],
    ["Merge task-194 into main?", ["Yes", "No"], "merge"],
    ["Merge feat/194 into main?", ["Yes", "No"], "merge"],
    ["Commit this change?", ["Yes", "No"], "commit"],
    ["OK to merge?", ["Yes", "No"], "merge"],
    ["Approve the commit?", ["Yes", "No"], "commit"],
    ["Commit the work now?", ["Yes", "No"], "commit"],
  ])("question %j with %j is a %s prompt", (question, labels, kind) => {
    expect(classifyApprovalPrompt(ask(question, labels))).toBe(kind);
  });

  // The skill's shape is `Merge <BRANCH> into <DEFAULT>?`, whatever the branch is called.
  it.each([
    "Merge feat/194 into main?",
    "Merge my-branch into main?",
    "Merge develop into main?",
    "Merge release/2.0 into main?",
    "Merge fix_login into main?",
  ])("probe, a branch with any name: %j is a merge prompt", (question) => {
    expect(classifyApprovalPrompt(ask(question, ["Yes", "No"]))).toBe("merge");
  });

  it.each([
    [["Merge now", "Not yet"], "merge"],
    [["Yes, commit", "No"], "commit"],
    [["Commit and report", "Keep working"], "commit"],
  ])("an option that says to act on the work, beside a declining one: %j", (labels, kind) => {
    expect(classifyApprovalPrompt(ask("What now?", labels))).toBe(kind);
  });

  it("merge wins over commit when both are offered", () => {
    expect(classifyApprovalPrompt(ask("Commit and merge?", ["Yes", "No"]))).toBe("merge");
  });
});

describe("questions that only mention a merge or a commit are not held back (194, round 3)", () => {
  it.each([
    ["Should the loader merge the two config objects?", ["Yes", "No"]],
    ["Which strategy for the settings arrays?", ["Merge them", "Replace them"]],
    ["The worktree has ignored files only it holds. What now?", ["Commit them", "Delete them", "Accept the loss"]],
    ["How should the conflict in config.ts be resolved?", ["Merge both sides", "Keep ours"]],
    ["Approve adding a pre-commit hook to the project?", ["Approve", "Reject"]],
    ["Should we use the committee for the review?", ["Yes", "No"]],
    ["Use mergesort or quicksort for the list?", ["Yes", "No"]],
    ["Which approach?", ["Rewrite", "Patch"]],
    ["Commit the form layout to the design file?", ["Yes", "No"]],
  ])("question %j with %j is not a prompt", (question, labels) => {
    expect(classifyApprovalPrompt(ask(question, labels))).toBeNull();
  });

  it("an option that says to merge the work with no declining option is not a prompt", () => {
    expect(classifyApprovalPrompt(ask("What now?", ["Merge now", "Commit now"]))).toBeNull();
  });
});

describe("a marked escalation question is never a worker's prompt (194, round 3)", () => {
  it("the manager's marked commit question is excluded", () => {
    const marked = "[approval-escalation:194-foo.md:commit] Commit with this message?";
    expect(classifyApprovalPrompt(ask(marked, ["Yes", "No"]))).toBeNull();
  });
});

describe("other shapes the gate may see (194, round 3)", () => {
  it("a question with no questions array classifies as null", () => {
    expect(classifyApprovalPrompt({})).toBeNull();
    expect(classifyApprovalPrompt(null)).toBeNull();
  });

  it("string option labels are read as well as object labels", () => {
    expect(
      classifyApprovalPrompt({ questions: [{ question: "Commit with this message?", options: ["Yes", "No"] }] })
    ).toBe("commit");
  });
});
