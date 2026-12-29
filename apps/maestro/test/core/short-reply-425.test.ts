// `425`: a workflow agent's final reply to the main session is at most 500 characters. Each agent type's
// filled example reply goes through the real hand-back judge (`judgeReport`: label, verdict, route) and the
// gap-line reader (`parseGapsHandled`); the default formats and agent files must ask for the short reply, state the
// three exceptions, keep the behaviour rules, and never ask for the old JSON report or the skill triage field.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { judgeReport, type JudgeReportInput } from "../../src/core/handback-judge.js";
import { checkHandoff } from "../../src/core/handoff-check.js";
import { parseGapsHandled } from "../../src/core/handoff-channels.js";
import { priorReportSeeds, seededReportDefault } from "../../src/core/report-defaults.js";
import { AGENT_STYLE, USER_STYLE } from "../../src/core/writing-style.js";
import type { MaestroConfigV3, MaestroSession } from "../../src/core/types.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "../../../..");
const PLUGIN_AGENTS = path.join(REPO, "plugins/maestro/agents");
const PROJECT_AGENTS = path.join(REPO, ".claude/agents");
const ROOT_SEEDED = ["backend", "frontend", "mobile", "infra", "test", "scribe"];
const DEFECT = "FAIL: backend code (a test exposes a defect)";
const AGENTS = [
  "backend",
  "frontend",
  "mobile",
  "infra",
  "test",
  "scribe",
  "reviewer",
  "refactor",
  "reviewer--cold-review",
];

const agentNode = (id: string, y: number) => ({ id, type: "agent", instance: id, position: { x: 0, y } });
const edge = (from: string, to: string, kind: "success" | "condition", label?: string) => ({
  from,
  to,
  kind,
  ...(label ? { label } : {}),
  sourceHandle: "bottom",
  targetHandle: "top",
});

/** One workflow holding every agent type, with the edges the reply examples are routed by. */
function config(): MaestroConfigV3 {
  const agents = ["backend", "frontend", "mobile", "infra", "test", "reviewer", "refactor", "scribe"];
  return {
    version: 3,
    agents_available: agents,
    skills_available: [],
    workflow_instances: agents.map((a) => ({ name: a, agent: a, loaded_skills: [], referenced_skills: [] })),
    workflows: [
      {
        name: "Pipeline",
        nodes: agents.map((a, i) => agentNode(a, 100 * (i + 1))),
        edges: [
          edge("backend", "test", "success"),
          edge("frontend", "test", "success"),
          edge("mobile", "test", "success"),
          edge("infra", "test", "success"),
          edge("test", "reviewer", "success"),
          edge("test", "backend", "condition", DEFECT),
          edge("reviewer", "refactor", "success"),
          edge("refactor", "scribe", "success"),
        ],
      },
    ],
    rules: [],
  } as unknown as MaestroConfigV3;
}

const state = { workflow: "Pipeline", generated_instances: [], run_id: null } as unknown as Partial<MaestroSession>;

function judge(agentType: string, message: string) {
  const input: JudgeReportInput = {
    message,
    agentType,
    cfg: config(),
    state,
    cwd: REPO,
    scope: null, // no payload check: the reply examples are judged on label, verdict and route
    since: null,
    readGlobal: () => null,
  };
  return judgeReport(input);
}

// Filled example replies, one per agent type, each at most 500 characters (the format's own shape).
const EXAMPLES: Record<string, string> = {
  backend: [
    "verdict: SUCCESS",
    "result: loaded-skills.ts added; stop hook writes loaded_skills; 3 hook cases pass.",
    "checks: pnpm exec vitest run test/core/loaded-skills-425.test.ts => 0, 18 passed / 0 failed (working tree over e9cdeeb7)",
    "not run or failed: none",
    "doubts: none",
    "HANDOFF: success",
  ].join("\n"),
  frontend: [
    "verdict: SUCCESS",
    "result: session-log cards show loaded and not-loaded skills; old logs fall back to skillsTriage.",
    "checks: just typecheck => 0; pnpm exec vitest run test/renderer/session-log.test.ts => 0, 41 passed / 0 failed",
    "not run or failed: none",
    "doubts: detail pane markup untested by unit tests (no component harness)",
    "HANDOFF: success",
  ].join("\n"),
  mobile: [
    "verdict: SUCCESS",
    "result: no mobile surface changed; reply format checked only.",
    "checks: pnpm exec vitest run test/core/report-defaults.test.ts => 0, 52 passed / 0 failed",
    "not run or failed: none",
    "doubts: none",
    "HANDOFF: success",
  ].join("\n"),
  infra: [
    "verdict: SUCCESS",
    "result: no infra file changed.",
    "checks: none run; no infra file in the diff",
    "not run or failed: none",
    "doubts: none",
    "HANDOFF: success",
  ].join("\n"),
  test: [
    "verdict: FAIL",
    "result: 1 test exposes a defect: short reply not routed.",
    "checks: pnpm exec vitest run test/core/short-reply-425.test.ts => 1, 17 passed / 1 failed (working tree over e9cdeeb7)",
    "not run or failed: none",
    "doubts: none",
    `HANDOFF: ${DEFECT}`,
  ].join("\n"),
  scribe: [
    "result: docs updated for the 500-character reply; no skill changed.",
    "checks: none",
    "not run or failed: none",
    "doubts: none",
    "SKILL_GAPS_HANDLED: a.2.md, b.3.md",
    "HANDOFF: success",
  ].join("\n"),
  reviewer: [
    "verdict: SUCCESS",
    "result: diff matches the task; reply format and loaded_skills reviewed.",
    "checks: none run by reviewer; test handoff checks read",
    "not run or failed: none",
    "doubts: none",
    "HANDOFF: success",
  ].join("\n"),
  refactor: [
    "verdict: SUCCESS",
    "result: 2 issues handed over, each with severity, fix and verify command in the handoff file.",
    "checks: rg over plugins/maestro/agents => 0, no JSON report left",
    "not run or failed: none",
    "doubts: none",
    "more: /Users/x/.claude/channels/task-425/refactor/refactor.1.md",
    "HANDOFF: success",
  ].join("\n"),
  "reviewer--cold-review": [
    "verdict: SUCCESS",
    "result: guard diff reviewed cold; no hook change in the diff.",
    "checks: none run; diff read",
    "not run or failed: none",
    "doubts: none",
    "HANDOFF: success",
  ].join("\n"),
};

describe("filled example replies, one per agent type (425)", () => {
  it.each(AGENTS)("%s: at most 500 characters", (agent) => {
    expect(EXAMPLES[agent].length, agent).toBeLessThanOrEqual(500);
  });

  it.each(AGENTS.filter((a) => a !== "scribe" && a !== "reviewer--cold-review" && a !== "refactor"))(
    "%s: its reply passes the real hand-back check, verdict and label read",
    (agent) => {
      const type = `maestro:${agent}`;
      expect(judge(type, EXAMPLES[agent])).toBeNull();
      expect(checkHandoff(EXAMPLES[agent])).toBeNull();
    }
  );

  it("refactor and the cold reviewer pass with no route to judge (their reply is the end of the run)", () => {
    expect(judge("maestro:refactor", EXAMPLES.refactor)).toBeNull();
    expect(judge("maestro:reviewer--cold-review", EXAMPLES["reviewer--cold-review"])).toBeNull();
  });

  it("test: a FAIL routed by its exact condition label is accepted", () => {
    expect(judge("maestro:test", EXAMPLES.test)).toBeNull();
    expect(checkHandoff(EXAMPLES.test)).toBeNull();
  });

  it("scribe: has no verdict line, and its SKILL_GAPS_HANDLED line is read by the gap-line reader", () => {
    expect(EXAMPLES.scribe).not.toMatch(/^verdict:/m);
    expect(judge("maestro:scribe", EXAMPLES.scribe)).toBeNull();
    expect(parseGapsHandled(EXAMPLES.scribe)).toEqual(["a.2.md", "b.3.md"]);
    expect(parseGapsHandled(EXAMPLES.backend)).toEqual([]);
  });

  it("FAIL with HANDOFF: success is refused by the hand-back check", () => {
    const bad = EXAMPLES.test.replace(`HANDOFF: ${DEFECT}`, "HANDOFF: success");
    expect(bad.length).toBeLessThanOrEqual(500);
    const issue = judge("maestro:test", bad);
    expect(issue).toMatchObject({ kind: "contradiction", verdict: "FAIL", label: "success" });
    expect(checkHandoff(bad)).toMatchObject({ kind: "contradiction" });
  });

  it("FAIL with a label the workflow does not route is refused as unrouted", () => {
    const bad = EXAMPLES.test.replace(`HANDOFF: ${DEFECT}`, "HANDOFF: tests failed");
    expect(judge("maestro:test", bad)).not.toBeNull();
  });

  it("a reply with no HANDOFF line is refused as missing", () => {
    const bad = EXAMPLES.backend.replace("HANDOFF: success", "");
    expect(judge("maestro:backend", bad)).toMatchObject({ kind: "missing" });
  });

  it("blocked: the one label for a setup problem is accepted and named as blocked, not as a defect", () => {
    const blocked = EXAMPLES.backend
      .replace("verdict: SUCCESS", "verdict: BLOCKED")
      .replace("HANDOFF: success", "HANDOFF: blocked");
    expect(judge("maestro:backend", blocked)).toMatchObject({ kind: "blocked", label: "blocked" });
  });
});

describe("the default formats ask for the short reply (425)", () => {
  it.each(ROOT_SEEDED)(
    "%s: the seeded format asks for at most 500 characters, plain text, resumed runs too",
    (agent) => {
      const body = seededReportDefault(agent) ?? "";
      expect(body, agent).toMatch(/at most 500 characters/);
      expect(body, agent).toMatch(/resumed runs too/);
      expect(body, agent).toMatch(/plain-text reply/);
    }
  );

  it.each(ROOT_SEEDED)("%s: no JSON report and no skill triage field", (agent) => {
    const body = seededReportDefault(agent) ?? "";
    expect(body, agent).not.toContain("skillsTriage");
    expect(body, agent).not.toMatch(/"verdict"\s*:/);
    expect(body, agent).not.toMatch(/Always return a JSON report/);
  });

  // `430`: doubts, failures and failed or skipped checks no longer count; the two other exceptions stay.
  it("the builder formats state the uncounted lines and that the denied-write rule still holds", () => {
    for (const agent of ["backend", "frontend", "mobile", "infra", "test"]) {
      const body = seededReportDefault(agent) ?? "";
      expect(body, agent).toMatch(/at most 500 characters plus doubts, failures, failed or skipped checks/);
      expect(body, agent).toMatch(/one short line each, only when it could change a decision/);
      expect(body, agent).toMatch(/a failed or skipped check is always named/);
      expect(body, agent).toMatch(/Two other cases may pass 500 characters/);
      expect(body, agent).toMatch(/refused handoff-file write/);
      expect(body, agent).toMatch(/`blocked`/);
      expect(body, agent).not.toMatch(/Only three cases may pass 500 characters/);
    }
  });

  // `433`: the full suite left to the landing is not mentioned in the reply at all.
  it("the full suite left to the landing is never mentioned in the reply", () => {
    const body = seededReportDefault("test") ?? "";
    expect(body).toMatch(/never mention the full suite left to the landing/);
    expect(body).not.toMatch(/The full suite left to the landing is no check/);
  });

  it.each(["reviewer", "refactor", "reviewer--cold-review"])(
    "%s: the agent file asks for the short reply and no JSON report",
    (agent) => {
      const file =
        agent === "reviewer--cold-review"
          ? path.join(PROJECT_AGENTS, "reviewer--cold-review.md")
          : path.join(PLUGIN_AGENTS, `${agent}.md`);
      const text = fs.readFileSync(file, "utf8");
      expect(text).toMatch(/500 characters/);
      expect(text).not.toContain("skillsTriage");
      expect(text).not.toMatch(/"verdict"\s*:/);
    }
  );

  it.each([
    ...["backend", "frontend", "infra", "mobile", "refactor", "reviewer", "scribe", "test"].map((a) =>
      path.join(PLUGIN_AGENTS, `${a}.md`)
    ),
    ...["test", "scribe", "reviewer--cold-review"].map((a) => path.join(PROJECT_AGENTS, `${a}.md`)),
  ])("%s: no skill triage field and no JSON report left in an agent file", (file) => {
    const text = fs.readFileSync(file, "utf8");
    expect(text).not.toContain("skillsTriage");
    expect(text).not.toMatch(/"verdict"\s*:/);
    expect(text).not.toMatch(/Refactoring Report/);
  });
});

describe("the behaviour rules of part 3 are still in a format or agent file (425)", () => {
  const corpus = [
    ...ROOT_SEEDED.map((a) => seededReportDefault(a) ?? ""),
    ...["backend", "frontend", "infra", "mobile", "refactor", "reviewer", "scribe", "test"].map((a) =>
      fs.readFileSync(path.join(PLUGIN_AGENTS, `${a}.md`), "utf8")
    ),
    ...["test", "scribe", "reviewer--cold-review"].map((a) =>
      fs.readFileSync(path.join(PROJECT_AGENTS, `${a}.md`), "utf8")
    ),
  ].join("\n");

  it.each([
    ["what counts as a FAIL", /FAIL only for a defect/],
    ["planning tests from the criteria before the hints", /acceptance criteria/],
    ["hints never add a framework", /never makes you add a test framework/],
    ["running the project's own static check", /static check/],
    ["the skill-gap note", /skill_gaps/],
    ["verdict and HANDOFF agreeing", /must agree/],
    ["the scribe's HANDOFF label choice", /HANDOFF: success/],
  ])("%s", (_name, re) => {
    expect(corpus).toMatch(re);
  });
});

describe("the shared style line (425)", () => {
  it("AGENT_STYLE is at most 400 characters, states the 500-character limit, and keeps 'Required formats win'", () => {
    expect(AGENT_STYLE.length).toBeLessThanOrEqual(400);
    expect(AGENT_STYLE).toContain("Subagent final reply: at most 500 characters plus these."); // `430`
    expect(AGENT_STYLE).toContain("Required formats win.");
  });

  it("the limit is stated for a subagent's final reply only, not the main session's prompts", () => {
    expect(AGENT_STYLE).not.toMatch(/main session/i);
    expect(USER_STYLE).not.toMatch(/500 characters/);
  });

  it("the orchestrator template holds the same AGENT_STYLE line as the code, once", () => {
    const tpl = fs.readFileSync(path.join(REPO, "plugins/maestro/templates/maestro/SKILL.md"), "utf8");
    expect(tpl.split(AGENT_STYLE).length - 1).toBe(1);
  });
});

// `430`: the JSON-era body fell off the two kept priors. `433`: the pre-`428` one did too; the pre-`430` and
// pre-`433` reply formats stay.
describe("the superseded formats are kept as priors (425, 430, 433)", () => {
  it.each(ROOT_SEEDED)("%s: the kept priors are the reply formats before 430 and before 433", (agent) => {
    const priors = priorReportSeeds(agent);
    expect(
      priors.some((p) => p.includes("skillsTriage")),
      agent
    ).toBe(false);
    expect(priors[0], agent).toMatch(/Only three cases may pass 500 characters/);
    expect(priors.at(-1), agent).toMatch(/at most 500 characters plus doubts, failures, failed or skipped checks/);
    expect(priors.at(-1), agent).toMatch(/The full suite left to the landing is no check/);
    expect(priors).not.toContain(seededReportDefault(agent));
  });
});

describe("the orchestrator text does not grow (425)", () => {
  // Characters (JS length) at e9cdeeb7, the base of this round.
  it("the plugin template is no longer than at e9cdeeb7 (13,984 characters)", () => {
    const size = fs.readFileSync(path.join(REPO, "plugins/maestro/templates/maestro/SKILL.md"), "utf8").length;
    expect(size).toBeLessThanOrEqual(13984);
  });

  it("the rendered .claude/skills/maestro/SKILL.md is no longer than at e9cdeeb7 (14,620 characters)", () => {
    const size = fs.readFileSync(path.join(REPO, ".claude/skills/maestro/SKILL.md"), "utf8").length;
    expect(size).toBeLessThanOrEqual(14620);
  });
});

describe("the plugin version (425)", () => {
  it("is a patch bump over 0.16.175", () => {
    const v = JSON.parse(fs.readFileSync(path.join(REPO, "plugins/maestro/.claude-plugin/plugin.json"), "utf8"))
      .version as string;
    const [maj, min, pat] = v.split(".").map(Number);
    expect([maj, min]).toEqual([0, 16]);
    expect(pat).toBeGreaterThanOrEqual(176);
  });
});
