import fs from "node:fs";
import { describe, it, expect } from "vitest";

import { checkPayload, checkRoute, routedEdgeLabel } from "../../src/core/handoff-check.js";
import { handoffRoutes, routesFrom } from "../../src/core/handoff-routes.js";
import { resolveHandoffRoute } from "../../src/core/handoff-route.js";
import { expectedLoopbackPayloads } from "../../src/core/resume-delivery.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";

const R = (label: string, receiver: string | null = null) => ({ label, receiver });

// An agent's outgoing edges, shaped like the repo's Backend workflow for `test`.
const TEST_ROUTES = [
  R("success", "reviewer"),
  R("FAIL: backend code (a test exposes a defect)", "backend"),
  R(
    "FAIL: same defectClass as the previous two backend rounds of this run; refactor reports whether the defects come from the design",
    "refactor"
  ),
];

const msg = (label: string, verdict?: string) => (verdict ? `{"verdict": "${verdict}"}\n` : "") + `HANDOFF: ${label}`;

describe("198: resolveHandoffRoute", () => {
  it("an exact label (case-insensitive, quotes and trailing dot stripped) is exact", () => {
    const res = resolveHandoffRoute("fail: BACKEND code (a test exposes a defect).", TEST_ROUTES);
    expect(res.kind).toBe("exact");
    expect(res.kind === "exact" && res.route.receiver).toBe("backend");
  });

  it("success is exact and is never a near-miss target", () => {
    expect(resolveHandoffRoute("success", TEST_ROUTES).kind).toBe("exact");
    expect(resolveHandoffRoute("reviewer", [R("success", "reviewer")]).kind).toBe("none");
    expect(resolveHandoffRoute("FAIL: reviewer", TEST_ROUTES, "FAIL").kind).toBe("none");
  });

  it("a unique prefix of one edge is a near-miss, reporting what was written", () => {
    const res = resolveHandoffRoute("FAIL: backend code", TEST_ROUTES);
    expect(res).toMatchObject({ kind: "near", written: "FAIL: backend code" });
    expect(res.kind === "near" && res.route.label).toBe("FAIL: backend code (a test exposes a defect)");
  });

  it("a unique receiver name is a near-miss even when the text is not a prefix", () => {
    const res = resolveHandoffRoute("FAIL: found a defect, sending it back to refactor", TEST_ROUTES);
    expect(res.kind === "near" && res.route.receiver).toBe("refactor");
  });

  it("a word prefix needs a word boundary: `FAIL: back` is not a prefix of `backend`", () => {
    expect(resolveHandoffRoute("FAIL: back", [R("FAIL: backend code", "x")]).kind).toBe("none");
  });

  it("two edges that fit are ambiguous and listed", () => {
    const routes = [
      R("success", "reviewer"),
      R("FAIL: backend code (style)", "backend"),
      R("FAIL: backend code (security)", "backend"),
    ];
    const res = resolveHandoffRoute("FAIL: backend code", routes);
    expect(res.kind).toBe("ambiguous");
    expect(res.kind === "ambiguous" && res.candidates.map((r) => r.label)).toEqual([
      "FAIL: backend code (style)",
      "FAIL: backend code (security)",
    ]);
  });

  it("a label that fits nothing, or has no text after the verdict, is none", () => {
    expect(resolveHandoffRoute("FAIL: the moon is full", TEST_ROUTES).kind).toBe("none");
    expect(resolveHandoffRoute("FAIL", TEST_ROUTES).kind).toBe("none");
  });

  it("FAIL never crosses to a non-FAIL edge, nor the reverse", () => {
    const routes = [
      R("success", "reviewer"),
      R("backend code is ready", "backend"),
      R("FAIL: backend code", "backend"),
    ];
    // A FAIL label whose text only fits the non-FAIL edge.
    expect(resolveHandoffRoute("FAIL: backend code is", [R("backend code is ready", "backend")]).kind).toBe("none");
    // A non-FAIL label whose text only fits the FAIL edge.
    expect(resolveHandoffRoute("backend code", [R("FAIL: backend code (defect)", "backend")]).kind).toBe("none");
    expect(resolveHandoffRoute("SUCCESS: backend code", [R("FAIL: backend code (defect)", "backend")]).kind).toBe(
      "none"
    );
    // With both present each label sees only its own class.
    const fail = resolveHandoffRoute("FAIL: backend", [...routes, R("FAIL: backend code (defect)", "backend")]);
    expect(fail.kind === "ambiguous" && fail.candidates.every((r) => r.label.startsWith("FAIL"))).toBe(true);
    const ok = resolveHandoffRoute("backend code", routes);
    expect(ok.kind === "near" && ok.route.label).toBe("backend code is ready");
  });

  it("a label with no verdict prefix takes the report verdict as its class", () => {
    const routes = [R("FAIL: backend code (defect)", "backend")];
    expect(resolveHandoffRoute("backend code", routes, "FAIL").kind).toBe("near");
    expect(resolveHandoffRoute("backend code", routes, "SUCCESS").kind).toBe("none");
    expect(resolveHandoffRoute("backend code", routes).kind).toBe("none");
  });

  it("a FAIL label wins over a SUCCESS verdict in the report", () => {
    expect(resolveHandoffRoute("FAIL: backend code", TEST_ROUTES, "SUCCESS").kind).toBe("near");
  });
});

describe("198: checkRoute", () => {
  it("an exact label is no issue, as before", () => {
    expect(checkRoute(msg("FAIL: backend code (a test exposes a defect)"), TEST_ROUTES, "Backend")).toBeNull();
    expect(checkRoute(msg("success"), TEST_ROUTES, "Backend")).toBeNull();
  });

  it("a unique near-miss is a non-blocking near_miss carrying the label written and the edge chosen", () => {
    const issue = checkRoute(msg("FAIL: backend code", "FAIL"), TEST_ROUTES, "Backend");
    expect(issue).toMatchObject({
      kind: "near_miss",
      label: "FAIL: backend code",
      edge: "FAIL: backend code (a test exposes a defect)",
    });
  });

  it("an ambiguous near-miss stays unrouted and lists the candidate edges", () => {
    const routes = [R("FAIL: backend code (style)", "backend"), R("FAIL: backend code (security)", "backend")];
    const issue = checkRoute(msg("FAIL: backend code"), routes, "Backend");
    expect(issue?.kind).toBe("unrouted");
    expect(issue?.candidates).toEqual(routes.map((r) => r.label));
    expect(issue?.message).toContain("FAIL: backend code (security)");
  });

  it("no fit stays unrouted with the workflow's conditions listed", () => {
    const issue = checkRoute(msg("partial"), TEST_ROUTES, "Backend");
    expect(issue?.kind).toBe("unrouted");
    expect(issue?.candidates).toBeUndefined();
    expect(issue?.message).toContain("FAIL: backend code (a test exposes a defect)");
  });

  it("blocked is still blocked, never a near-miss", () => {
    expect(checkRoute(msg("blocked"), [R("blocked on setup", "x")], "Backend")?.kind).toBe("blocked");
  });
});

describe("198: the 197 case, the test agent in the Backend workflow", () => {
  const cfg = JSON.parse(
    fs.readFileSync(new URL("../../../../.claude/maestro.json", import.meta.url), "utf8")
  ) as MaestroConfigV3;
  const backend = cfg.workflows.filter((w) => w.name === "Backend");
  const routes = routesFrom(handoffRoutes(backend, cfg.workflow_instances), "test");
  const FULL = "FAIL: backend code (a test exposes a defect)";

  it("the real workflow has the test -> backend edge", () => {
    expect(backend).toHaveLength(1);
    expect(routes.find((r) => r.label === FULL)?.receiver).toBe("backend");
  });

  it("`HANDOFF: FAIL: backend code` routes back to backend with no manual step", () => {
    const m = msg("FAIL: backend code", "FAIL");
    expect(routedEdgeLabel(m, routes)).toBe(FULL);
    const issue = checkRoute(m, routes, "Backend");
    expect(issue).toMatchObject({ kind: "near_miss", label: "FAIL: backend code", edge: FULL });
  });

  it("the payload is judged against the real label: unwritten is flagged, written is not", () => {
    const m = msg("FAIL: backend code", "FAIL");
    const payload = [{ label: FULL, receiver: "backend", channelFile: ".claude/channels/s/backend/test.1.md" }];
    // Without the route list the written text matches no payload route, so nothing is checked (the old gap).
    expect(checkPayload(m, payload, () => false)).toBeNull();
    const flagged = checkPayload(m, payload, () => false, routes);
    expect(flagged).toMatchObject({ kind: "missing_payload", receivers: ["backend"] });
    expect(checkPayload(m, payload, () => true, routes)).toBeNull();
  });

  it("the loop-back expects the payload of the resolved edge", () => {
    const payload = [
      { sender: "test", receiver: "backend", label: FULL, channelFile: ".claude/channels/s/backend/test.1.md" },
    ];
    const latest = { agentType: "test", agentId: "a1", label: "FAIL: backend code" };
    expect(expectedLoopbackPayloads(latest, payload as never, "backend", routes)).toHaveLength(1);
    expect(expectedLoopbackPayloads(latest, payload as never, "backend")).toHaveLength(0);
  });

  it("the test agent's routes exclude the reviewer's FAIL: backend code (style...) edge", () => {
    const labels = routes.map((r) => r.label);
    expect(labels).not.toContain("FAIL: backend code (style, data layer, error handling, security, or persistence)");
    expect(labels.every((l) => !/style/.test(l))).toBe(true);
    // The sender filter is what keeps the 197 label unambiguous: with the reviewer's edge in the pool it is not.
    const reviewerRoutes = routesFrom(handoffRoutes(backend, cfg.workflow_instances), "reviewer");
    expect(reviewerRoutes.some((r) => r.label.startsWith("FAIL: backend code (style"))).toBe(true);
    expect(resolveHandoffRoute("FAIL: backend code", [...routes, ...reviewerRoutes]).kind).toBe("ambiguous");
    expect(resolveHandoffRoute("FAIL: backend code", routes).kind).toBe("near");
  });

  it("every real outgoing label of each Backend agent routes exactly (routing as before for exact labels)", () => {
    for (const sender of ["backend", "test", "reviewer", "refactor", "scribe"]) {
      const own = routesFrom(handoffRoutes(backend, cfg.workflow_instances), sender);
      for (const r of own) {
        expect(resolveHandoffRoute(r.label, own).kind, `${sender}: ${r.label}`).toBe("exact");
      }
    }
  });

  it("the Tests workflow's reviewer edge is the one with 'a simple backend code fix' (not the test agent)", () => {
    const tests = cfg.workflows.filter((w) => w.name === "Tests");
    const reviewerTests = routesFrom(handoffRoutes(tests, cfg.workflow_instances), "reviewer");
    const simple = "FAIL: a simple backend code fix found while testing";
    expect(reviewerTests.map((r) => r.label)).toContain(simple);
    expect(resolveHandoffRoute("FAIL: a simple backend code fix", reviewerTests)).toMatchObject({
      kind: "near",
      route: { label: simple },
    });
  });
});

describe("198: edge cases beyond the builder's tests", () => {
  it("two edges each fitted by a receiver name in one label are ambiguous", () => {
    const routes = [R("FAIL: backend code (defect)", "backend"), R("FAIL: rework the design", "refactor")];
    const res = resolveHandoffRoute("FAIL: found a backend defect, refactor the design", routes);
    expect(res.kind).toBe("ambiguous");
  });

  it("a prefix fitting one edge and a receiver fitting another edge is ambiguous, not guessed", () => {
    // "FAIL: backend code" is a prefix of the first edge's text; "backend" names the second edge's receiver.
    const routes = [
      R("FAIL: backend code (a test exposes a defect)", "refactor"),
      R("FAIL: rework the backend", "backend"),
    ];
    expect(resolveHandoffRoute("FAIL: backend code", routes).kind).toBe("ambiguous");
  });

  it("a prefix must stop at a word boundary, and a receiver must be a whole word", () => {
    // Mid-word prefix with no receiver named: no fit.
    expect(resolveHandoffRoute("FAIL: backend cod", [R("FAIL: backend code (defect)", "x")]).kind).toBe("none");
    // The receiver `backend` is not named inside `backendx`.
    expect(resolveHandoffRoute("FAIL: backendx", [R("FAIL: backend code", "backend")]).kind).toBe("none");
  });

  it("FAILED and Failure are FAIL-class verdict prefixes", () => {
    expect(resolveHandoffRoute("FAILED: backend code", TEST_ROUTES).kind).toBe("near");
    expect(resolveHandoffRoute("Failure: backend code", TEST_ROUTES).kind).toBe("near");
  });

  it("SUCCESS-class labels never reach a FAIL edge, and FAIL labels never reach the success edge", () => {
    const routes = [R("success", "reviewer"), R("FAIL: a test", "test")];
    expect(resolveHandoffRoute("FAIL: success", routes).kind).toBe("none");
    expect(resolveHandoffRoute("PASS: reviewer", routes).kind).toBe("none");
    expect(resolveHandoffRoute("PASS: reviewer", routes, "FAIL").kind).toBe("none");
    expect(resolveHandoffRoute("success", routes).kind).toBe("exact");
  });

  it("a non-FAIL near-miss in checkRoute is unrouted when only FAIL edges exist", () => {
    const issue = checkRoute(msg("SUCCESS: reviewer"), [R("success", "reviewer"), R("FAIL: a test", "test")], "x");
    expect(issue?.kind).toBe("unrouted");
  });

  it("a near-miss with a payload route is judged against the resolved edge, not the written text", () => {
    const m = msg("FAIL: backend code", "FAIL");
    const refactorPayload = [
      {
        label:
          "FAIL: same defectClass as the previous two backend rounds of this run; refactor reports whether the defects come from the design",
        receiver: "refactor",
        channelFile: "c/refactor/test.1.md",
      },
    ];
    // The resolved edge (test -> backend) carries no payload here, so the refactor edge is not expected.
    expect(checkPayload(m, refactorPayload, () => false, TEST_ROUTES)).toBeNull();
  });

  it("a near-miss with the payload unwritten names the resolved edge's receiver and files", () => {
    const m = msg("FAIL: backend code", "FAIL");
    const payload = [
      {
        label: "FAIL: backend code (a test exposes a defect)",
        receiver: "backend",
        channelFile: "c/backend/test.1.md",
      },
    ];
    const issue = checkPayload(m, payload, () => false, TEST_ROUTES);
    expect(issue).toMatchObject({ kind: "missing_payload", receivers: ["backend"], files: ["c/backend/test.1.md"] });
  });

  it("a label that fits no edge leaves the payload check silent even when a payload edge exists", () => {
    const m = msg("FAIL: a test", "FAIL");
    const payload = [
      { label: "FAIL: backend code (a test exposes a defect)", receiver: "backend", channelFile: "c/b.md" },
    ];
    expect(checkPayload(m, payload, () => false, TEST_ROUTES)).toBeNull();
  });
});
