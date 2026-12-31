// `453`: the wording that makes a finished reply understood the first time. Unfinished work is not
// "blocked"; an ambiguous, unrouted, blocked or ASK message sends the epic worker to its manager first;
// the routing text says when a reopened build step may be skipped; a builder builds the ticket as written;
// the reviewer defines blocker, doubt and pre-existing defect; the listed broken tests are accepted only
// before the test step. Read from the real sources, the way the other wording tests do.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { acceptedLabels, judgeHandback } from "../../src/core/handback-gate.js";
import { checkRoute } from "../../src/core/handoff-check.js";
import { renderRuntime } from "../../src/core/runtime-instructions.js";
import { renderStop, type StopContext } from "../../src/core/stop-instructions.js";
import { settleHandback } from "../../src/core/next-action.js";
import { PATHS_ONLY_PAYLOAD, PREVIOUS_PATHS_ONLY_PAYLOADS } from "../../src/core/step-names.js";
import type { MaestroConfigV3, MaestroSession } from "../../src/core/types.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "../../../..");
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), "utf8");

const ctx: StopContext = {
  task: "453-x.md",
  epic: null,
  container: false,
  managerApproval: null,
  approvalsInManager: null,
};
const CMD = "node .claude/scripts/maestro-task-status.cjs stop handoff-issues";
const routes = [{ label: "FAIL: a test", receiver: "", channelFile: "" }];

describe("453: unfinished work is not blocked, and the orchestrator resumes the same agent", () => {
  it("the blocked message of the stop judgement says work left to do is not blocked and to resume the agent", () => {
    const issue = checkRoute("HANDOFF: blocked", routes, "default");
    expect(issue?.kind).toBe("blocked");
    expect(issue?.message).toContain("it is not blocked: resume the same agent");
    expect(issue?.message).toContain("SendMessage to its agent_id");
    expect(issue?.message).toContain(CMD);
  });

  it("the hand-back gate's label list and deny reason say work left to do is never blocked", () => {
    expect(acceptedLabels(routes, "default", "test")).toContain("blocked");
    const v = judgeHandback({
      toolName: "SubagentHandback",
      toolInput: { message: "report\nHANDOFF: nope" },
      agentType: "test",
      routes,
      workflow: "default",
    });
    expect(v).toMatchObject({ refuse: true });
    if (v.refuse) expect(v.reason).toContain("work simply left to do is never blocked: finish it");
  });

  it("the agents' injected text says unfinished work is not blocked", () => {
    const inject = read("plugins/maestro/scripts/maestro-inject-agent-context.js");
    expect(inject).toContain("end with `HANDOFF: blocked`");
    expect(inject).toContain("never for work simply left to do: finish it");
  });

  it("the stop text and the task-status blocked line say the same", () => {
    expect(renderStop("blocked", ctx, null)).toContain("is not blocked");
    expect(renderStop("blocked", ctx, null)).toContain(
      "resume that same agent with `SendMessage` and the remaining work"
    );
    expect(read("plugins/maestro/scripts/maestro-task-status.cjs")).toContain(
      "work simply left to do is not blocked: resume the same agent with it"
    );
  });

  it("the builder agents build the ticket as written, give a disagreement as a doubt, and end partial", () => {
    for (const a of ["backend", "frontend", "mobile", "infra"]) {
      const body = read(`plugins/maestro/agents/${a}.md`);
      expect(body, a).toContain("## The ticket's wording binds you");
      expect(body, a).toContain("build it as written and give the reason as a doubt");
      expect(body, a).toContain("end `partial`");
      expect(body, a).toContain("before building something else");
    }
  });
});

describe("453: an epic worker goes to its manager before the user", () => {
  it("the blocked, unrouted and ambiguous messages name the manager's stop, never the user", () => {
    const blocked = checkRoute("HANDOFF: blocked", routes, "default")!.message;
    const unrouted = checkRoute("HANDOFF: nope", routes, "default")!.message;
    for (const m of [blocked, unrouted]) {
      expect(m).toContain(CMD);
      expect(m).not.toMatch(/tell the user|ask the user/);
    }
  });

  it("the unrouted issue the settle records names the manager's stop", () => {
    const cfg = { workflow_instances: [], workflows: [] } as unknown as MaestroConfigV3;
    const state = {
      workflow: "default",
      plan: { steps: [{ label: "@test", agent: "test", status: "pending" }], status: "open" },
    } as unknown as MaestroSession;
    const r = settleHandback({
      cfg,
      state,
      agentId: "t1",
      agentType: "test",
      runStart: 1,
      message: "HANDOFF: nope",
      issue: null,
      nowIso: "2026-01-01T00:00:00.000Z",
    });
    expect(r.settled).toBe(true);
    if (r.settled) {
      const m = r.state.handoff_issues?.[0]?.message ?? "";
      expect(m).toContain(CMD);
      expect(m).not.toMatch(/tell the user|ask the user/);
    }
  });
});

describe("453: the routing text says when a reopened build step may be skipped", () => {
  it.each([true, false])("the runtime routing text, docker %s, names the build step and the never list", (docker) => {
    const t = renderRuntime("routing", docker);
    expect(t).toContain("A build step reopened by a loop-back may be marked");
    expect(t).toContain("when the fix changed nothing it uses");
    expect(t).toContain("a test, review, cold review, manager or human stop is never skipped this way");
    expect(t).toContain("If the hook didn't run, run `node .claude/scripts/maestro-task-status.cjs next`");
  });
});

describe("453: the listed broken tests are accepted before the test step only, shown as expected failures", () => {
  it("the orchestrator text and the human review stop give the same rule", () => {
    const t = renderRuntime("routing", false);
    expect(t).toContain("**Listed broken tests (`453`).**");
    expect(t).toContain("before that step may go on when every failing test is one the builder listed");
    expect(t).toContain("never as green");
    const human = renderStop("human-review", ctx, null);
    expect(human).toContain("`brokenTests`");
    expect(human).toContain("never approved");
  });

  it("the reviewer and the test agent check the listed tests", () => {
    const reviewer = read("plugins/maestro/agents/reviewer.md");
    expect(reviewer).toContain("Listed broken tests, before the test step only");
    expect(reviewer).toContain("the final review also checks the changed assertions of the tests the builder listed");
    expect(read("plugins/maestro/agents/test.md")).toContain("Adapt each test the builder's `brokenTests` lists");
  });

  it("the template and the project skill point to the routing text", () => {
    for (const f of ["plugins/maestro/templates/maestro/SKILL.md", ".claude/skills/maestro/SKILL.md"]) {
      expect(read(f), f).toMatch(
        /listed broken tests, a reviewer `SUCCESS` with a confirmed defect: `runtime routing`/
      );
    }
  });

  it("the reviewer's SUCCESS with a confirmed defect is resumed once, in the routing text", () => {
    expect(renderRuntime("routing", false)).toContain(
      "A `SUCCESS` whose doubts state a confirmed defect of the change is not a pass: resume the same reviewer once"
    );
  });
});

describe("453: the reviewer defines blocker, doubt and pre-existing defect, and the cold reviewer carries it", () => {
  it.each(["plugins/maestro/agents/reviewer.md", ".claude/agents/reviewer--cold-review.md"])("%s defines them", (f) => {
    const body = read(f);
    expect(body).toContain("- **Blocker**: a defect in the code or tests the task changed");
    expect(body).toContain("- **Doubt**: only what you could not confirm");
    expect(body).toContain("- **Pre-existing defect**: one that was there before the change");
  });
});

describe("453: the manager review sends a contradicting choice back to its builder first", () => {
  it("the manager review request names the builder before the request", () => {
    const t = renderStop("manager-review", ctx, null);
    expect(t).toContain("a choice in the work that contradicts the ticket's text");
    expect(t).toContain("goes back to the builder that made it (resume it), to be built as written");
    expect(t).toContain("a choice the ticket does not settle stays in `## Deviations`");
  });
});

describe("453: the cold review's paths-only overlay carries the list and the test run file", () => {
  it("the current overlay has broken_tests and the old four-path body is still known as this module's own", () => {
    expect(PATHS_ONLY_PAYLOAD).toContain('"broken_tests"');
    expect(PATHS_ONLY_PAYLOAD).toContain("Only these paths.");
    expect(PREVIOUS_PATHS_ONLY_PAYLOADS).toHaveLength(1);
    const old = PREVIOUS_PATHS_ONLY_PAYLOADS[0];
    expect(old).not.toContain("broken_tests");
    expect(old).toContain("Only these four paths.");
    const keys = /```json\n([\s\S]*?)\n```/.exec(old)![1];
    expect(Object.keys(JSON.parse(keys)).sort()).toEqual([
      "diff_range",
      "direction_brief",
      "plan_review_notes",
      "task_file",
    ]);
  });
});

describe("453: the cold reviewer's generated agent file carries the reviewer's body", () => {
  it("the project copy's body equals the plugin reviewer's body, so it is a fresh generation", () => {
    const body = (t: string) => t.replace(/^---[\s\S]*?---\n/, "");
    expect(body(read(".claude/agents/reviewer--cold-review.md"))).toBe(
      body(read("plugins/maestro/agents/reviewer.md"))
    );
  });
});
