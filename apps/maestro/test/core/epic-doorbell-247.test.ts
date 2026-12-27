// `247`: the doorbell is the manager's wake-up, and only a received test event proves it works. `watch` is
// the fallback for a session it does not reach. The server side (the test event itself) is covered in
// epic-doorbell-246.test.ts; this file covers the words the manager and the workers act on.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { deliveryWords, watchEndLine } from "../../src/core/epics.js";

// `412` moved the opening, doorbell and watch procedures from SKILL.md to references/opening.md; the words are unchanged.
const skill = fs
  .readFileSync(
    path.resolve(__dirname, "../../../../plugins/maestro/skills/maestro-manager/references/opening.md"),
    "utf8"
  )
  .replace(/\s+/g, " ");

/** The text from one heading (or phrase) up to the next one given, or to the end of the file when none is given. */
function section(from: string, to?: string): string {
  const start = skill.indexOf(from);
  expect(start, from).toBeGreaterThan(-1);
  const end = to === undefined ? skill.length : skill.indexOf(to, start + from.length);
  expect(end, to ?? "end of file").toBeGreaterThan(start);
  return skill.slice(start, end);
}

describe("manager skill: the doorbell replaces the armed watch (247)", () => {
  const doorbell = section("### The doorbell channel", "### How a worker reaches you");
  const fallback = section("### The fallback: `watch`");

  it("opening an epic rings the doorbell and arms no watch", () => {
    const opening = section("Read the unacknowledged reports", "5. Run **Spawning workers**");
    expect(opening).toContain("The doorbell channel");
    expect(opening).not.toMatch(/\barm\b|Monitor|`watch`/);
  });

  it("counts only a received test event as proof, never the flag", () => {
    expect(doorbell).toContain("`ON` is never proof");
    expect(doorbell).toContain('kind="test"');
    expect(doorbell).toContain("Do not arm `watch` in this session");
  });

  it("a session the doorbell does not reach arms and re-arms the fallback, and says why", () => {
    expect(doorbell).toContain("Tell the user once, with the reason you can see");
    expect(doorbell).toMatch(/`OFF`:\*\* every event is dropped\. Arm the fallback now/);
    expect(fallback).toContain("no channel flag, no `watch_epic` tool, or a test event that never arrived");
    expect(fallback).toContain("**Arm it** with the `Monitor` tool");
    expect(fallback).toContain("**Re-arm it** when it exits");
  });

  it("never records a silent doorbell as an organization block", () => {
    expect(doorbell).toContain("A silent doorbell alone is NOT an organization block");
    expect(doorbell).not.toContain("while the doorbell stayed silent");
  });
});

describe("worker and watcher words (247)", () => {
  const report = { id: "r001", epic: "e1", file: "/p/r001.md", manager: "boss" };

  it("a host worker keeps SendMessage, named as the second path behind the saved file", () => {
    const text = deliveryWords("report", report, { task: "001-a.md" }, false);
    expect(text).toContain('Now message the manager session "boss" (SendMessage)');
    expect(text).toContain("the saved report file is the real delivery");
    expect(text).toContain("this message is the second path in case that doorbell is off");
  });

  it("a containerized worker is still told to send nothing", () => {
    const text = deliveryWords("report", report, { task: "001-a.md" }, true);
    expect(text).toContain("No message is needed");
    expect(text).not.toContain("second path");
  });

  it("the watcher's end line asks for a re-arm only where the doorbell does not deliver", () => {
    const line = watchEndLine("e1", 0, 30);
    expect(line).toContain("If the doorbell's test event reached this session, do not re-arm.");
    expect(line).toContain("Otherwise: Re-arm `watch e1` under Monitor");
  });
});
