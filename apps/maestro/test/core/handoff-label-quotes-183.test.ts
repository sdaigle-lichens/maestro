import { describe, it, expect } from "vitest";

import { checkPayload, checkRoute } from "../../src/core/handoff-check.js";
import { handbackHandoff, lastHandoffLabel, normalizeHandoffLabel } from "../../src/core/handoff-label.js";
import { defaultV3Config } from "../../src/core/seed.js";
import { SCRIBE_TEST_FOLLOWUP_LABEL } from "../../src/core/scribe-test-label.js";

describe("183: a HANDOFF label is read without surrounding quotes and trailing punctuation", () => {
  it.each([
    ['HANDOFF: success"', "success"],
    ['"HANDOFF: success"', "success"],
    ["HANDOFF: success.", "success"],
    ["HANDOFF: success!", "success"],
    ["HANDOFF: success,", "success"],
    ["HANDOFF: success;", "success"],
    ["HANDOFF: success:", "success"],
    ["HANDOFF: “success”", "success"],
    ["HANDOFF: ‘success’", "success"],
    ["HANDOFF: 'success'.", "success"],
    ["**HANDOFF: success.**", "success"],
    ["`HANDOFF: success`", "success"],
  ])("%s reads as %s", (msg, label) => {
    expect(lastHandoffLabel(msg)).toBe(label);
  });

  it("a condition label keeps its inner text, punctuation and quotes included", () => {
    expect(lastHandoffLabel('HANDOFF: "FAIL: a test exposes a defect".')).toBe("FAIL: a test exposes a defect");
    expect(lastHandoffLabel("HANDOFF: it's: fine, really!")).toBe("it's: fine, really");
  });

  it("a label that is only quotes or punctuation is no label", () => {
    expect(lastHandoffLabel('HANDOFF: ""')).toBeNull();
    expect(lastHandoffLabel("HANDOFF: .")).toBeNull();
  });

  it("normalizeHandoffLabel is idempotent", () => {
    expect(normalizeHandoffLabel(normalizeHandoffLabel('"success".'))).toBe("success");
  });

  it("is not flagged unrouted, and its payload route is found, whichever way it is quoted", () => {
    for (const msg of ['HANDOFF: success"', '"HANDOFF: success"', "HANDOFF: success."]) {
      expect(checkRoute(msg, [{ label: "FAIL: a test" }], "default")).toBeNull();
    }
    const route = { label: "FAIL: a test", receiver: "test", channelFile: "x" };
    expect(checkPayload('HANDOFF: "FAIL: a test".', [route], () => false)?.kind).toBe("missing_payload");
    expect(checkRoute('HANDOFF: "FAIL: a test".', [route], "default")).toBeNull();
    expect(checkRoute('HANDOFF: "nope".', [route], "default")?.kind).toBe("unrouted");
  });

  it("a hand-back tool call with a quoted label is recovered and read the same way", () => {
    const line = JSON.stringify({
      type: "assistant",
      message: {
        content: [{ type: "tool_use", name: "SubagentHandback", input: { message: 'report\n"HANDOFF: success"' } }],
      },
    });
    expect(lastHandoffLabel(handbackHandoff(line))).toBe("success");
    const send = JSON.stringify({
      type: "assistant",
      message: { content: [{ type: "tool_use", name: "SendMessage", input: { message: '"HANDOFF: success"' } }] },
    });
    expect(lastHandoffLabel(handbackHandoff(send))).toBe("success");
  });
});

describe("183: scribe routes test edits it cannot make to @test", () => {
  const edge = (w: { edges: { from: string; to: string; label?: string }[] }) =>
    w.edges.filter((e) => e.from === "scribe" && e.to === "test" && e.label === SCRIBE_TEST_FOLLOWUP_LABEL);

  it("every seeded workflow with both scribe and test has the route; others do not", () => {
    for (const impl of [["backend"], ["backend", "frontend"]]) {
      const cfg = defaultV3Config(impl);
      for (const w of cfg.workflows) {
        const ids = w.nodes.map((n) => n.id);
        const both = ids.includes("scribe") && ids.includes("test");
        expect(edge(w).length, `${w.name} (${impl.join("+")})`).toBe(both ? 1 : 0);
      }
      expect(cfg.workflows.some((w) => edge(w).length === 1)).toBe(true);
    }
  });

  it("a workflow with the route keeps test's own success path, so the test result continues normally", () => {
    for (const impl of [["backend"], ["backend", "frontend"]]) {
      for (const w of defaultV3Config(impl).workflows) {
        if (edge(w).length === 0) continue;
        expect(
          w.edges.some((e) => e.from === "test" && e.kind === "success"),
          `${w.name} (${impl.join("+")})`
        ).toBe(true);
      }
    }
  });

  it("the infra-only seed has no test step and so no route", () => {
    for (const w of defaultV3Config(["infra"]).workflows) expect(edge(w)).toHaveLength(0);
  });

  it("the route is a condition edge, so scribe ending with that label is routed, not unrouted", () => {
    const w = defaultV3Config(["backend"]).workflows.find((x) => x.name === "default")!;
    const routes = w.edges
      .filter((e) => e.from === "scribe" && e.kind === "condition")
      .map((e) => ({ label: e.label! }));
    expect(checkRoute(`HANDOFF: ${SCRIBE_TEST_FOLLOWUP_LABEL}`, routes, "default")).toBeNull();
    // `239`: the bare word is a near miss of the one `PARTIAL: …` edge the scribe has, and still
    // unrouted in a workflow without that edge (a project that has not taken the drift offer).
    expect(checkRoute("HANDOFF: partial", routes, "default")?.kind).toBe("near_miss");
    const without = routes.filter((r) => !r.label.startsWith("PARTIAL"));
    expect(checkRoute("HANDOFF: partial", without, "default")?.kind).toBe("unrouted");
  });

  it("this repo's own workflows with scribe and test carry the route", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const url = await import("node:url");
    const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), "../../../..");
    const cfg = JSON.parse(fs.readFileSync(path.join(root, ".claude/maestro.json"), "utf8"));
    for (const w of cfg.workflows) {
      const ids = w.nodes.map((n: { id: string }) => n.id);
      const both = ids.includes("scribe") && ids.includes("test");
      expect(edge(w).length, w.name).toBe(both ? 1 : 0);
    }
  });
});
