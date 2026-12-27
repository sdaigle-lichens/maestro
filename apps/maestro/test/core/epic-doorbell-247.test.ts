// `247`, `413`: the doorbell is the manager's wake-up; the channel server decides whether it is taken as working
// (flag ON, no recorded block, first call) or must be proven by a test event. `watch` is the fallback for a
// session it does not reach. The server side (the test event itself) is covered in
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

  it("follows the server's result: taken as working with no timer, or proven by its test event (413)", () => {
    expect(doorbell).toContain("follow the result of `watch_epic`");
    expect(doorbell).toContain("**The doorbell is taken as working**");
    expect(doorbell).toContain("arm no timer and no `watch`; end your turn");
    expect(doorbell).toContain("The flag does not prove that events arrive");
    expect(doorbell).toContain("**A `Test event:` line**");
    expect(doorbell).toContain('kind="test"');
    expect(doorbell).toContain("Do not arm `watch` in this session");
    expect(doorbell).not.toContain("`ON` is never proof");
    expect(doorbell).not.toContain("counts as working only once its test event");
  });

  it("a session the doorbell does not reach arms and re-arms the fallback, and says why", () => {
    expect(doorbell).toContain("Tell the user once, with the reason you can see");
    expect(doorbell).toMatch(/`OFF`:\*\* every event is dropped\. Arm the fallback now/);
    expect(fallback).toContain(
      "no channel flag, no `watch_epic` tool, a test event that never arrived, or an organization block you recorded in this session"
    );
    expect(fallback).toContain(
      "already recorded when you called `watch_epic` is tested first (step 2 above): arm this only if that test event never arrives"
    );
    expect(fallback).toContain("**Arm it** with the `Monitor` tool");
    expect(fallback).toContain("**Re-arm it** when it exits");
  });

  it("records a block on the startup notice or the user's word, then arms the fallback; never for a silent doorbell", () => {
    expect(doorbell).toContain('"blocked by org policy');
    expect(doorbell).toContain("or the user tells you the organization blocks channels");
    expect(doorbell).toMatch(/never write that file by hand\), then arm the fallback/);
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

  it("the watcher's end line asks for a re-arm only where the doorbell does not work (413)", () => {
    const line = watchEndLine("e1", 0, 30);
    expect(line).toContain(
      "If the doorbell works in this session (watch_epic took it as working, or its test event arrived), do not re-arm."
    );
    expect(line).not.toContain("If the doorbell's test event reached this session");
    expect(line).toContain("Otherwise: Re-arm `watch e1` under Monitor");
  });
});
