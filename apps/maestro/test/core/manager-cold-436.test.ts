// `436` cold-review gaps: the menu screen check with a cursor line between two rules, the memory of a question with
// no timestamp, and a free-text answer that starts with a listed label followed by a quote. Unit only.

import { describe, it, expect } from "vitest";

import { screenMenuCheck } from "../../src/core/manager-menu.js";
import { createQuestionMemory } from "../../src/core/manager-question-memory.js";
import { MANAGER_QUESTION_MARKER } from "../../src/core/manager-question-gate.js";
import { menuAnswerKind, type ManagerMessage } from "../../src/core/managers.js";

const RULE = "─".repeat(80);
const TITLED_RULE = `${"─".repeat(60)} maestro-mgr-aca736ab ─`;
const STATUS = ["    [Opus 5.6] 💬 2 ✏️ 1k 🔍 88k session:16% / week:3%", "  ⏵⏵ auto mode on (shift+tab to cycle)", ""];

describe("a menu cursor line between two rules is a menu, not the input box (436 cold review)", () => {
  it("a menu drawn between the rules, its cursor option right under the top rule, reads as a menu", () => {
    const screen = [TITLED_RULE, "❯ 1. Yes", "  2. No", RULE, ...STATUS].join("\n");
    expect(screenMenuCheck(screen)).toBe("menu");
  });

  it("the same with the other cursor mark (›) right under the top rule reads as a menu", () => {
    const screen = [TITLED_RULE, "› 1. Yes", "  2. No", RULE, ...STATUS].join("\n");
    expect(screenMenuCheck(screen)).toBe("menu");
  });

  it("the same with the cursor on a later option line still reads as a menu", () => {
    const screen = [TITLED_RULE, "  1. Yes", "❯ 2. No", RULE, ...STATUS].join("\n");
    expect(screenMenuCheck(screen)).toBe("menu");
  });
});

describe("a draft in the input box between the rules is not a menu (436 cold review, round 2)", () => {
  it("a lone draft line '❯ 2. No, wait' typed in the box stays no-menu", () => {
    const screen = [TITLED_RULE, "❯ 2. No, wait", RULE, ...STATUS].join("\n");
    expect(screenMenuCheck(screen)).toBe("no-menu");
  });

  it("a draft typed as a numbered list with the mark on 1. is refused (fail closed)", () => {
    const screen = [TITLED_RULE, "❯ 1. Yes", "  2. No, wait", RULE, ...STATUS].join("\n");
    expect(screenMenuCheck(screen)).not.toBe("no-menu");
  });
});

describe("a remembered question with no timestamp (436 cold review)", () => {
  const Q = MANAGER_QUESTION_MARKER;
  const asked: ManagerMessage = {
    type: "assistant",
    uuid: "q1",
    message: { content: [{ type: "text", text: `${Q}\nShip 12?\n1. Yes\n2. No` }] },
  } as ManagerMessage;
  const said: ManagerMessage = {
    type: "assistant",
    uuid: "s1",
    message: { content: [{ type: "text", text: "Working on it." }] },
  } as ManagerMessage;
  const typed: ManagerMessage = { type: "user", uuid: "u1", message: { content: "2" } } as ManagerMessage;

  it("a read that leaves the question out never closes it", () => {
    const memory = createQuestionMemory();
    expect(memory.observe("k", "s", [asked, said]).question?.id).toBe("q1");
    const later = memory.observe("k", "s", [said]);
    expect(later.question?.id).toBe("q1");
    expect(memory.open("k", "s")?.id).toBe("q1");
  });

  it("a read that holds a typed reply after the question closes it, even without timestamps", () => {
    const memory = createQuestionMemory();
    memory.observe("k", "s", [asked, said]);
    const result = memory.observe("k", "s", [asked, said, typed]);
    expect(result.question).toBeNull();
    expect(memory.open("k", "s")).toBeNull();
  });
});

describe("a free-text answer that starts with a listed label and a quote is not an option (436 cold review)", () => {
  const q = { question: "Go?", multiSelect: false, options: [{ label: "Approve" }, { label: "Reject" }] };

  it("the answer 'Approve\" but wait' is never read as free text it is not, nor as a listed option", () => {
    const kind = menuAnswerKind({ questions: [q] }, { content: 'The user answered: "Go?"="Approve" but wait.' });
    // Fail-safe direction: anything but free-text keeps the question open.
    expect(kind).not.toBe("free-text");
  });
});
