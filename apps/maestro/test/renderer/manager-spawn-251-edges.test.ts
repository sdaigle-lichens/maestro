// `251`: boundary sweep of the /maestro "Parallel workers" input. parseMaxParallelWorkers is the one check
// before Save, so every accepted form and the rejected form next to it are pinned here.

import { describe, it, expect } from "vitest";
import { parseMaxParallelWorkers } from "../../src/renderer/src/utils/manager-spawn";

describe("parseMaxParallelWorkers boundary sweep (251)", () => {
  it.each([
    ["1", 1],
    ["5", 5],
    ["007", 7],
    ["  3  ", 3],
    ["\n8\t", 8],
    ["9007199254740991", 9007199254740991],
  ])("accepts %j as %i", (text, value) => {
    expect(parseMaxParallelWorkers(text)).toEqual({ ok: true, value });
  });

  it.each([
    "0",
    "00",
    "-1",
    "+3",
    "1.0",
    "2.5",
    "1e3",
    "0x10",
    "1_000",
    "3 4",
    "",
    "   ",
    "five",
    "٣",
    "9007199254740992",
  ])("rejects %j", (text) => {
    const r = parseMaxParallelWorkers(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("Enter a whole number of 1 or more.");
  });
});
