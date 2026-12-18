// `357`: the hand-back label of a background task-notification. The report is the body of its
// <result> element only; the shared label normaliser also drops a trailing closing tag (a defence).
// Pure unit tests over the real modules; the hook-level cases live in handback-357-hooks.test.ts.

import { describe, it, expect } from "vitest";

import { lastHandoffLabel, normalizeHandoffLabel } from "../../src/core/handoff-label.js";
import { parseReportEnvelopes } from "../../src/core/next-action.js";
import { p035TaskNotification } from "./fixtures/p035-task-notification.js";

const PARTIAL = "PARTIAL: a test file or test run the backend could not write or make";

describe("357: normalizeHandoffLabel drops a trailing closing tag (defence)", () => {
  it.each([
    ["success</result>", "success"],
    [`${PARTIAL}</result>`, PARTIAL],
    ["success.</result>", "success"],
    ["success</result>  ", "success"],
    ["success</result>\n", "success"],
    ["x</result></b>", "x"],
    ["tests failed", "tests failed"],
  ])("%j reads as %j", (raw, want) => {
    expect(normalizeHandoffLabel(raw)).toBe(want);
  });

  it.each(["a < b", "<draft> needed", "x</a> and more", "a < b</result> c"])(
    "a label that really contains < elsewhere is unchanged: %j",
    (raw) => {
      expect(normalizeHandoffLabel(raw)).toBe(raw);
    }
  );

  it("lastHandoffLabel reads a stuck closing tag off the last HANDOFF line", () => {
    expect(lastHandoffLabel("done\nHANDOFF: success</result>")).toBe("success");
    expect(lastHandoffLabel(`done\nHANDOFF: ${PARTIAL}</result>`)).toBe(PARTIAL);
  });
});

describe("357: a task-notification's report is its <result> body only", () => {
  it("success: the report routes on success, not success</result>, and is not cut", () => {
    const envs = parseReportEnvelopes(p035TaskNotification("b1", "success"));
    expect(envs.map((e) => [e.agentId, e.cut])).toEqual([["b1", false]]);
    expect(envs[0].text.endsWith("HANDOFF: success")).toBe(true);
    expect(lastHandoffLabel(envs[0].text)).toBe("success");
  });

  it("PARTIAL: the exact condition label is read, the closing tag removed", () => {
    const envs = parseReportEnvelopes(p035TaskNotification("b1", PARTIAL));
    expect(lastHandoffLabel(envs[0].text)).toBe(PARTIAL);
  });

  it("a HANDOFF line in the summary is never the hand-back", () => {
    const envs = parseReportEnvelopes(p035TaskNotification("b1", "success"));
    expect(envs[0].text).not.toContain("tests failed");
    expect(lastHandoffLabel(envs[0].text)).toBe("success");
  });

  it("a literal <result> inside the summary does not make the summary's HANDOFF line win", () => {
    const n =
      "<task-notification><task-id>b1</task-id><summary>see <result>HANDOFF: tests failed</summary>" +
      "<result>Done.\nHANDOFF: success</result></task-notification>";
    const envs = parseReportEnvelopes(n);
    expect(lastHandoffLabel(envs[0].text)).toBe("success");
  });

  it("a notification with no <result> element has no report", () => {
    const envs = parseReportEnvelopes(
      "<task-notification><task-id>b1</task-id><summary>HANDOFF: success</summary></task-notification>"
    );
    expect(envs[0].text).toBe("");
    expect(lastHandoffLabel(envs[0].text)).toBeNull();
  });

  it("an unclosed <result> is cut, not settled", () => {
    const envs = parseReportEnvelopes(
      "<task-notification><task-id>b1</task-id><result>Done.\nHANDOFF: success</task-notification>"
    );
    expect(envs[0].cut).toBe(true);
  });

  it("r090: a later investigation report whose result has no HANDOFF line does not read the old quoted label", () => {
    const n =
      "<task-notification><task-id>i1</task-id>" +
      "<summary>re-read of an older report: HANDOFF: PARTIAL: old label</summary>" +
      "<result>Investigation only: no hand-back in this report.</result></task-notification>";
    const envs = parseReportEnvelopes(n);
    expect(envs[0].text).not.toContain("HANDOFF");
    expect(lastHandoffLabel(envs[0].text)).toBeNull();
  });
});
