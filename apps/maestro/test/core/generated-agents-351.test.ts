// 351: generated step agents, end to end. Real planner and sync (temp projects), the real step-guard
// script run over stdin, and the 395 reproduction reads the renamed cold-review node. No mocks.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { planGeneratedAgents, syncGeneratedAgents, type GeneratedSources } from "../../src/core/generated-agents.js";
import { computeAgentSync } from "../../src/core/agent-sync.js";
import { validateConfig } from "../../src/core/config-validate.js";
import { runScript } from "../helpers/run-script.js";
import { pinnedEnv } from "../helpers/env.js";
import { readAgentForks } from "../../src/core/agent-fork-record.js";
import { applyWorkflowSpec } from "../../src/core/workflow-spec.js";
import { defaultV3Config } from "../../src/core/seed.js";
import { duplicateAgentTypes } from "../../src/core/config-validate.js";

const PLUGIN_SCRIPTS = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const GUARD = path.join(PLUGIN_SCRIPTS, "maestro-agent-step-guard.js");
const BASE_BODY = "---\nname: reviewer\ndescription: Senior critic.\n---\nReview the diff.\n";
const BACKEND_BODY = "---\nname: backend\ndescription: Feature builder.\n---\nBuild it.\n";

const step = (agent: string, stepName: string, extra: Record<string, unknown> = {}) => ({
  name: agent,
  agent,
  loaded_skills: [],
  referenced_skills: [],
  step: stepName,
  ...extra,
});
const node = (id: string, y: number) => ({ id, type: "agent", instance: id, position: { x: 0, y } });
const edge = (from: string, to: string, kind = "success", label?: string) => ({
  from,
  to,
  kind,
  ...(label ? { label } : {}),
  sourceHandle: "bottom",
  targetHandle: "top",
});
const cfgWith = (instances: unknown[], nodes: unknown[], edges: unknown[]) =>
  ({
    version: 3,
    agents_available: ["backend", "reviewer"],
    skills_available: [],
    workflow_instances: instances,
    workflows: [{ name: "Backend", nodes, edges }],
  }) as never;

const COLD = "reviewer--cold-review";
const coldCfg = () =>
  cfgWith(
    [{ name: "backend", agent: "backend", loaded_skills: [], referenced_skills: [] }, step(COLD, "cold review")],
    [node("backend", 0), node(COLD, 100)],
    [edge("main-session", "backend"), edge("backend", COLD)]
  );

function sourcesFor(files: Record<string, string>, records: Record<string, unknown> = {}): GeneratedSources {
  return {
    base: (name) => (files[name] ? { body: files[name], tier: "project", record: null } : null),
    agentFile: () => null,
    records: records as never,
    handoffFile: () => null,
    handoffSenders: [],
    now: "2026-01-01T00:00:00.000Z",
  };
}

let tmp: string;
let home: string;
const roots: string[] = [];
function mkProject(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "t351-proj-"));
  roots.push(root);
  fs.mkdirSync(path.join(root, ".claude", "agents"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "agents", "reviewer.md"), BASE_BODY);
  fs.writeFileSync(path.join(root, ".claude", "agents", "backend.md"), BACKEND_BODY);
  return root;
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "t351-"));
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
  roots.push(tmp);
});
afterAll(() => {
  for (const r of roots) fs.rmSync(r, { recursive: true, force: true });
});

describe("planGeneratedAgents (351)", () => {
  it("generates the cold-review agent from the base, renamed, with a generated record", () => {
    const plan = planGeneratedAgents(coldCfg(), sourcesFor({ reviewer: BASE_BODY }));
    const w = plan.writes.find((x) => x.path === ".claude/agents/" + COLD + ".md");
    expect(w).toBeDefined();
    expect(w!.content).toContain("name: " + COLD);
    expect(plan.records[COLD]?.generated).toBeTruthy();
    expect(plan.problems).toEqual([]);
  });

  it("a channel-only base (reviewer) gets the paths-only overlay from its sender", () => {
    const sources = { ...sourcesFor({ reviewer: BASE_BODY }), handoffSenders: ["backend"] };
    const plan = planGeneratedAgents(coldCfg(), sources);
    const overlay = plan.writes.find((x) => x.path === ".claude/handoffs/backend/" + COLD + ".md");
    expect(overlay).toBeDefined();
    expect(overlay!.content).toContain("task_file");
  });

  it("refuses to overwrite a hand-made file at the generated name", () => {
    const sources = { ...sourcesFor({ reviewer: BASE_BODY }), agentFile: (n: string) => (n === COLD ? "hand" : null) };
    const plan = planGeneratedAgents(coldCfg(), sources);
    expect(plan.writes.some((x) => x.path.endsWith(COLD + ".md"))).toBe(false);
    expect(plan.problems.join("\n")).toMatch(/hand-made/);
  });

  it("a missing base is reported and nothing is written for that step", () => {
    const plan = planGeneratedAgents(coldCfg(), sourcesFor({}));
    expect(plan.writes).toEqual([]);
    expect(plan.problems.join("\n")).toMatch(/No agent "reviewer"/);
  });

  it("refuses a generated agent as the base of another step", () => {
    const sources = sourcesFor({ reviewer: BASE_BODY }, {});
    sources.base = () => ({ body: BASE_BODY, tier: "project", record: { generated: { step: "x" } } as never });
    const plan = planGeneratedAgents(coldCfg(), sources);
    expect(plan.writes).toEqual([]);
    expect(plan.problems.join("\n")).toMatch(/itself a generated step agent/);
  });
});

describe("syncGeneratedAgents in a temp project (351)", () => {
  it("writes the agent and its agent-forks.json record on first sync", async () => {
    const root = mkProject();
    const plan = await syncGeneratedAgents(root, { config: coldCfg() as never });
    expect(plan.problems).toEqual([]);
    expect(fs.existsSync(path.join(root, ".claude", "agents", COLD + ".md"))).toBe(true);
    expect(readAgentForks(root)[COLD]?.generated).toBeTruthy();
  });

  it("an unchanged second save leaves bytes and mtime alone", async () => {
    const root = mkProject();
    await syncGeneratedAgents(root, { config: coldCfg() as never });
    const file = path.join(root, ".claude", "agents", COLD + ".md");
    const past = new Date("2020-01-01T00:00:00Z");
    fs.utimesSync(file, past, past);
    const before = fs.readFileSync(file, "utf8");
    await syncGeneratedAgents(root, { config: coldCfg() as never });
    expect(fs.readFileSync(file, "utf8")).toBe(before);
    expect(fs.statSync(file).mtimeMs).toBe(past.getTime());
  });

  it("a changed base updates the generated file on the next sync", async () => {
    const root = mkProject();
    await syncGeneratedAgents(root, { config: coldCfg() as never });
    fs.writeFileSync(
      path.join(root, ".claude", "agents", "reviewer.md"),
      "---\nname: reviewer\ndescription: Changed critic.\n---\nNew body.\n"
    );
    await syncGeneratedAgents(root, { config: coldCfg() as never });
    expect(fs.readFileSync(path.join(root, ".claude", "agents", COLD + ".md"), "utf8")).toContain("New body.");
  });

  it("removes an orphan that its record marks generated, never a hand-made file", async () => {
    const root = mkProject();
    await syncGeneratedAgents(root, { config: coldCfg() as never });
    fs.writeFileSync(path.join(root, ".claude", "agents", "old--gone.md"), BASE_BODY);
    const emptied = cfgWith([], [], []);
    await syncGeneratedAgents(root, { config: coldCfg() as never });
    await syncGeneratedAgents(root, { config: emptied as never });
    expect(fs.existsSync(path.join(root, ".claude", "agents", COLD + ".md"))).toBe(false);
    expect(fs.existsSync(path.join(root, ".claude", "agents", "old--gone.md"))).toBe(true);
  });

  it("an older-app computeAgentSync does not report the generated agent as out of step", async () => {
    const root = mkProject();
    await syncGeneratedAgents(root, { config: coldCfg() as never });
    const summary = await computeAgentSync(root);
    const rows = JSON.stringify(summary);
    expect(rows).not.toContain(COLD + '"');
  });

  it("an instance named outside the project writes nothing outside it and reports a problem", async () => {
    const root = mkProject();
    const evil = "../../../../escape351/x";
    const cfg = cfgWith(
      [{ name: "backend", agent: "backend", loaded_skills: [], referenced_skills: [] }, step(evil, "cold review")],
      [node("backend", 0), node(evil, 100)],
      [edge("main-session", "backend"), edge("backend", evil)]
    );
    const plan = await syncGeneratedAgents(root, { config: cfg as never });
    expect(plan.problems.length).toBeGreaterThan(0);
    const outside = path.resolve(root, "../../../../escape351");
    expect(fs.existsSync(outside)).toBe(false);
  });

  it("a record keyed outside .claude/agents is not removed, and a problem is reported", async () => {
    const root = mkProject();
    const victimDir = path.join(root, "..", "escape351b");
    roots.push(victimDir);
    fs.mkdirSync(victimDir, { recursive: true });
    const victim = path.join(victimDir, "victim.md");
    const FENCE = "```";
    fs.writeFileSync(victim, "<!-- paths only -->\n" + FENCE + 'json\n{\n  "task_file": "x"\n}\n' + FENCE + "\n");
    // A real generated record (from a genuine sync), re-keyed to escape the agents folder.
    await syncGeneratedAgents(root, { config: coldCfg() as never });
    const real = readAgentForks(root)[COLD];
    fs.writeFileSync(
      path.join(root, ".claude", "agent-forks.json"),
      JSON.stringify({ "../../../escape351b/victim": real }, null, 2)
    );
    fs.rmSync(path.join(root, ".claude", "agents", COLD + ".md"), { force: true });
    const plan = await syncGeneratedAgents(root, { config: cfgWith([], [], []) as never });
    expect(fs.existsSync(victim)).toBe(true);
    expect(plan.problems.join("\n")).toMatch(/nothing was removed|was not removed/);
  });
});

describe("agentStepDenial via maestro-agent-step-guard.js (351)", () => {
  const guard = (root: string, subagentType: string) =>
    runScript([GUARD], {
      cwd: root,
      input: JSON.stringify({ cwd: root, tool_input: { subagent_type: subagentType } }),
      env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: "sess-351" }),
    });

  it("refuses a generated step agent whose file is missing, with the regenerate instruction", () => {
    const root = mkProject();
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify(coldCfg()));
    const r = guard(root, COLD);
    expect(r.stdout).toContain('"permissionDecision":"deny"');
    expect(r.stdout).toContain("Save the workflow in the Maestro app or run /maestro-update");
  });

  it("allows the generated agent once its file is present", () => {
    const root = mkProject();
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify(coldCfg()));
    fs.writeFileSync(path.join(root, ".claude", "agents", COLD + ".md"), BASE_BODY);
    expect(guard(root, COLD).stdout).toBe("");
  });

  it("allows a plain agent with no step", () => {
    const root = mkProject();
    expect(guard(root, "reviewer").stdout).toBe("");
  });

  it("fails closed when maestro.json cannot be read and the name looks like a generated step", () => {
    const root = mkProject();
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), "{ not json");
    const r = guard(root, "backend--cold-review");
    expect(r.stdout).toContain("could not be read");
  });
});

describe("builder-notes choice and duplicate steps (351)", () => {
  const overlayFor = (payload: unknown) => {
    const cfg = cfgWith(
      [
        { name: "backend", agent: "backend", loaded_skills: [], referenced_skills: [] },
        step(COLD, "cold review", payload === undefined ? {} : { payload }),
      ],
      [node("backend", 0), node(COLD, 100)],
      [edge("main-session", "backend"), edge("backend", COLD)]
    );
    const sources = { ...sourcesFor({ reviewer: BASE_BODY }), handoffSenders: ["backend"] };
    return planGeneratedAgents(cfg, sources).writes.find((x) => x.path === ".claude/handoffs/backend/" + COLD + ".md");
  };

  it("'full' writes no handoff overlay, so the step takes the base's own pair", () => {
    expect(overlayFor("full")).toBeUndefined();
  });

  it("'none' writes the no-payload overlay", () => {
    const w = overlayFor("none");
    expect(w).toBeDefined();
    expect(w!.content).toContain("no-payload");
  });

  it("'paths only' writes the slim pair", () => {
    expect(overlayFor("paths only")!.content).toContain("task_file");
  });

  it("a channel-only base defaults to paths only when no payload is stored", () => {
    expect(overlayFor(undefined)!.content).toContain("task_file");
  });

  it("a duplicate agent placed twice in one workflow gets the new validator message", () => {
    const cfg = cfgWith(
      [
        { name: "backend", agent: "backend", loaded_skills: [], referenced_skills: [] },
        { name: "backend2", agent: "backend", loaded_skills: [], referenced_skills: [] },
      ],
      [node("backend", 0), node("backend2", 100)],
      [edge("main-session", "backend"), edge("backend", "backend2")]
    );
    const issues = duplicateAgentTypes(cfg as never);
    expect(issues.length).toBe(1);
    expect(issues[0].detail).toContain('(backend as "<step name>")');
  });

  it("two different step tokens that slug to the same step name in one workflow are refused", () => {
    const cfg = defaultV3Config(["backend", "reviewer"]);
    const r = applyWorkflowSpec(
      cfg as never,
      { name: "w", steps: ['reviewer as "cold review"', 'reviewer as "Cold  Review"'], conditions: [] } as never,
      "create"
    );
    expect(r.errors.length).toBeGreaterThan(0);
  });
});

describe("same-class probes, no-slug refusal and the conflict validator (351 round 2)", () => {
  const refuse = (steps: string[]) =>
    applyWorkflowSpec(
      defaultV3Config(["backend", "reviewer"]) as never,
      { name: "w", steps, conditions: [] } as never,
      "create"
    ).errors;

  it("case only: 'cold review' and 'Cold Review' are refused, not merged", () => {
    expect(refuse(['reviewer as "cold review"', 'reviewer as "Cold Review"']).length).toBeGreaterThan(0);
  });

  it("hyphen vs space: 'cold-review' and 'cold review' are refused, not merged", () => {
    expect(refuse(['reviewer as "cold-review"', 'reviewer as "cold review"']).length).toBeGreaterThan(0);
  });

  it("punctuation only: 'cold review.' and 'cold review' are refused, not merged", () => {
    expect(refuse(['reviewer as "cold review."', 'reviewer as "cold review"']).length).toBeGreaterThan(0);
  });

  it("control: the same step text twice is not refused", () => {
    expect(refuse(['reviewer as "cold review"', 'reviewer as "cold review"'])).toEqual([]);
  });

  it("a step name with no letters or digits is refused as having no slug", () => {
    const errs = refuse(['reviewer as "!!!"']);
    expect(errs.join("\n")).toMatch(/has no letters or digits/);
  });

  it("validator: two step texts on one instance name raise generated-step-conflict", () => {
    const cfg = cfgWith(
      [step(COLD, "cold review"), step(COLD, "Cold  Review")],
      [node(COLD, 0)],
      [edge("main-session", COLD)]
    );
    const issues = validateConfig(cfg, () => true);
    expect(issues.map((i) => i.kind)).toContain("generated-step-conflict");
  });
});

describe("computeAgentSync older-app view of a generated record (351 round 2)", () => {
  it("a generated record read without its generated stamp is in step, never out of step", async () => {
    const root = mkProject();
    await syncGeneratedAgents(root, { config: coldCfg() as never });
    const rec = readAgentForks(root)[COLD] as Record<string, unknown>;
    // The older app: the same record with no generated stamp, from a user tier so it is a reviewed fork.
    const older = { ...rec, generated: undefined, sourceTier: "user" };
    fs.writeFileSync(path.join(root, ".claude", "agent-forks.json"), JSON.stringify({ [COLD]: older }, null, 2));
    const summary = await computeAgentSync(root);
    const names = (xs: { agentName?: string } | string) => (typeof xs === "string" ? xs : xs.agentName);
    expect(summary.entries.map(names)).toContain(COLD);
    expect(summary.unchanged).toContain(COLD);
    for (const bucket of [summary.materialized, summary.refreshed, summary.staleCustomized, summary.diverged]) {
      expect(bucket).not.toContain(COLD);
    }
  });
});
