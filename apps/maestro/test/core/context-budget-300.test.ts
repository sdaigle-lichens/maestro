// `300`: the budget math behind a SubagentStart's additionalContext, through its own interface
// (fitContext, contextBudget). Real files under os.tmpdir(); no mocks.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  fitContext,
  contextBudget,
  CONTEXT_BUDGET,
  CONTEXT_BUDGET_ENV,
  CONTEXT_BUDGET_MARGIN,
  CONTEXT_SEPARATOR,
  HOOK_OUTPUT_CAP,
  spillPointer,
  type ContextPart,
} from "../../src/core/context-budget.js";

let tmp: string;
let spillDir: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-300-budget-")));
  spillDir = path.join(tmp, "spill");
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const part = (id: string, text: string, tier: ContextPart["tier"], extra: Partial<ContextPart> = {}): ContextPart => ({
  id,
  text,
  tier,
  ...extra,
});

describe("contextBudget", () => {
  it("is 8,500 characters: the 10,000 cap less a 1,500 margin", () => {
    expect(HOOK_OUTPUT_CAP).toBe(10_000);
    expect(CONTEXT_BUDGET_MARGIN).toBe(1_500);
    expect(CONTEXT_BUDGET).toBe(8_500);
    expect(contextBudget({})).toBe(8_500);
  });

  it("is lowered by a positive integer MAESTRO_CONTEXT_BUDGET below the default", () => {
    expect(contextBudget({ [CONTEXT_BUDGET_ENV]: "3000" })).toBe(3000);
    expect(contextBudget({ [CONTEXT_BUDGET_ENV]: " 500 " })).toBe(500);
  });

  it.each([
    ["a higher value", "9000"],
    ["the cap itself", "10000"],
    ["zero", "0"],
    ["a negative value", "-5"],
    ["a non-numeric value", "lots"],
    ["a fraction", "12.5"],
    ["an empty string", ""],
  ])("ignores %s", (_label, raw) => {
    expect(contextBudget({ [CONTEXT_BUDGET_ENV]: raw })).toBe(8_500);
  });
});

describe("fitContext", () => {
  it("returns exactly the plain join when everything fits (small contexts unchanged)", () => {
    const parts = [
      part("a", "first block", "required"),
      part("b", "second block", "spillable", { label: "B" }),
      part("c", "third", "inline-preferred", { label: "C" }),
    ];
    const r = fitContext(parts, { budget: 8_500, spillDir, separator: CONTEXT_SEPARATOR });
    expect(r.text).toBe(parts.map((p) => p.text).join(CONTEXT_SEPARATOR));
    expect(r.spilled).toEqual([]);
    expect(r.overBudget).toBe(false);
    expect(fs.existsSync(spillDir)).toBe(false);
  });

  it("moves spillable parts largest first and leaves a pointer with the absolute file", () => {
    const small = part("small", "s".repeat(200), "spillable", { label: "Small" });
    const big = part("big", "B".repeat(3_000), "spillable", { label: "Big" });
    const req = part("req", "R".repeat(100), "required");
    const r = fitContext([small, big, req], { budget: 1_000, spillDir, separator: CONTEXT_SEPARATOR });
    expect(r.spilled.map((s) => s.id)).toEqual(["big"]);
    const file = path.join(spillDir, "big.md");
    expect(r.spilled[0].path).toBe(file);
    expect(fs.readFileSync(file, "utf8")).toBe(`${"B".repeat(3_000)}\n`);
    expect(r.text).toContain(spillPointer("Big", file));
    expect(r.text).toContain("R".repeat(100));
    expect(r.text.length).toBeLessThanOrEqual(1_000);
    expect(r.overBudget).toBe(false);
  });

  it("never moves a required part, and reports overBudget when required parts alone do not fit", () => {
    const req = part("req", "R".repeat(2_000), "required");
    const r = fitContext([req, part("s", "x".repeat(500), "spillable")], {
      budget: 1_000,
      spillDir,
      separator: CONTEXT_SEPARATOR,
    });
    expect(r.text).toContain("R".repeat(2_000));
    expect(r.spilled.map((s) => s.id)).toEqual(["s"]);
    expect(r.overBudget).toBe(true);
  });

  it("moves inline-preferred parts only after every spillable part has moved", () => {
    const spill = part("spill", "S".repeat(400), "spillable", { label: "S" });
    const pref = part("pref", "P".repeat(900), "inline-preferred", { label: "P" });
    // Budget fits once `spill` is gone, even though `pref` is larger than `spill`. `317`: the budget is
    // measured from the pointer `spill` leaves, whose length grows with the temp folder's path (macOS's
    // /var/folders/... is 33 characters longer than /tmp/...); a fixed 1,150 did not fit there.
    const budget =
      pref.text.length + CONTEXT_SEPARATOR.length + spillPointer("S", path.join(spillDir, "spill.md")).length;
    expect(budget).toBeLessThan(spill.text.length + CONTEXT_SEPARATOR.length + pref.text.length);
    const r = fitContext([spill, pref], { budget, spillDir, separator: CONTEXT_SEPARATOR });
    expect(r.spilled.map((s) => s.id)).toEqual(["spill"]);
    expect(r.text).toContain("P".repeat(900));
  });

  it("moves an inline-preferred part when the spillable parts are not enough", () => {
    const pref = part("pref", "P".repeat(3_000), "inline-preferred", { label: "P" });
    const r = fitContext([part("req", "R".repeat(50), "required"), pref], {
      budget: 1_000,
      spillDir,
      separator: CONTEXT_SEPARATOR,
    });
    expect(r.spilled.map((s) => s.id)).toEqual(["pref"]);
    expect(r.overBudget).toBe(false);
  });

  it("uses a part's replacement text instead of writing a file (no spill file)", () => {
    const lane = "x".repeat(3_000);
    const pointer = "Delivered by path: /main/.claude/channels/task-1/test/backend.1.md";
    const r = fitContext([part("delivered", lane, "inline-preferred", { replacement: pointer })], {
      budget: 1_000,
      spillDir,
      separator: CONTEXT_SEPARATOR,
    });
    expect(r.text).toBe(pointer);
    expect(r.spilled).toEqual([{ id: "delivered", path: null }]);
    expect(fs.existsSync(spillDir)).toBe(false);
  });

  it("leaves a part inline when its moved form is no shorter than the part itself", () => {
    const tiny = part("tiny", "t", "spillable", { label: "The tiny block" });
    const r = fitContext([tiny], { budget: 0, spillDir, separator: CONTEXT_SEPARATOR });
    expect(r.spilled).toEqual([]);
    expect(r.text).toBe("t");
    expect(r.overBudget).toBe(true);
  });

  it("keeps the `keep` text inline before the pointer when a part moves", () => {
    const shapes = part("payload-shapes", '{\n  "x": 1\n}\n'.repeat(400), "spillable", {
      label: "The payload shapes",
      keep: "Payload files: .claude/channels/task-1/test/backend.1.md",
    });
    const r = fitContext([shapes], { budget: 500, spillDir, separator: CONTEXT_SEPARATOR });
    expect(r.text.startsWith("Payload files: .claude/channels/task-1/test/backend.1.md\n\n")).toBe(true);
    expect(r.text).toContain("The payload shapes was moved");
  });

  it("names the moved file with a sanitized id, never a path from the caller", () => {
    const r = fitContext([part("a/../b c", "Z".repeat(2_000), "spillable", { label: "X" })], {
      budget: 300,
      spillDir,
      separator: CONTEXT_SEPARATOR,
    });
    expect(r.spilled[0].path).toBe(path.join(spillDir, "a____b_c.md"));
  });

  it("is never truncating: every moved part's full text is recoverable", () => {
    const body = Array.from({ length: 300 }, (_, i) => `line ${i}`).join("\n");
    const r = fitContext([part("report", body, "spillable", { label: "Report" })], {
      budget: 200,
      spillDir,
      separator: CONTEXT_SEPARATOR,
    });
    expect(fs.readFileSync(r.spilled[0].path!, "utf8")).toBe(`${body}\n`);
  });
});
