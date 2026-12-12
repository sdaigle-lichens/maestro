// `236`: the read behind the app's Epics tab. In-process against a temp project; nothing is spawned.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { listEpicOverviews, parseEpicGoal } from "../../src/core/epic-overview.js";
import { createEpic, writeNote } from "../../src/core/epics.js";

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-236-"));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const epicFile = (slug: string, file: string) => path.join(root, ".claude", "epics", slug, file);

/** Every file under the epics folder with its content, to prove a read changes nothing. */
function snapshot(): Record<string, string> {
  const dir = path.join(root, ".claude", "epics");
  return Object.fromEntries(
    fs
      .readdirSync(dir, { recursive: true, encoding: "utf8" })
      .filter((f) => fs.statSync(path.join(dir, f)).isFile())
      .map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")])
  );
}

describe("parseEpicGoal", () => {
  it("returns the Goal section only, with its paragraphs and sub-headings", () => {
    expect(parseEpicGoal("# Epic: a\n\n## Goal\n\nOne.\n\n### Why\n\nTwo.\n\n## Scope\n\nNot this.\n")).toBe(
      "One.\n\n### Why\n\nTwo."
    );
  });

  it("reads a Goal that ends the file, and CRLF line endings", () => {
    expect(parseEpicGoal("## Goal\r\n\r\nShip it.\r\n")).toBe("Ship it.");
  });

  it("is null for a missing, empty or still-placeholder goal", () => {
    expect(parseEpicGoal("# Epic: a\n\n## Scope\n\nx\n")).toBeNull();
    expect(parseEpicGoal("## Goal\n\n## Scope\n\nx\n")).toBeNull();
    expect(parseEpicGoal("## Goal\n\n_State the goal of this epic._\n\n## Scope\n")).toBeNull();
  });
});

describe("listEpicOverviews", () => {
  it("lists each epic with its goal, manager and unacknowledged count, and writes nothing", () => {
    createEpic(root, "beta", { goal: "Second goal", manager: "beta-manager" });
    createEpic(root, "alpha");
    writeNote(root, "beta", "a note", { fromEpic: "alpha" });
    const before = snapshot();

    expect(listEpicOverviews(root)).toEqual([
      { slug: "alpha", goal: null, manager: null, unacknowledged: 0 },
      { slug: "beta", goal: "Second goal", manager: "beta-manager", unacknowledged: 1 },
    ]);
    expect(snapshot()).toEqual(before);
  });

  it("keeps an epic whose EPIC.md is gone, and skips one whose state is unreadable", () => {
    createEpic(root, "no-doc", { goal: "x" });
    fs.rmSync(epicFile("no-doc", "EPIC.md"));
    createEpic(root, "broken", { goal: "y" });
    fs.writeFileSync(epicFile("broken", "state.json"), "{ not json");

    expect(listEpicOverviews(root)).toEqual([{ slug: "no-doc", goal: null, manager: null, unacknowledged: 0 }]);
  });

  it("is empty with no epics folder and with no project open", () => {
    expect(listEpicOverviews(root)).toEqual([]);
    expect(listEpicOverviews("")).toEqual([]);
  });
});
