// `350`: a renamed fork plays its template's role. Role lookups read the fork records of the folder
// and of the main checkout (a worker worktree has none of its own), test hints and payload pairs
// resolve by role with the fork's own pair first, a scribe-role fork keeps scribe's unrouted labels,
// and a recorded project agent (test, scribe) can be forked again under a new name.
// Real files under os.tmpdir(), nothing mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { forkRecordRoots, roleOf, roleResolver, roleRoots } from "../../src/core/fork-template.js";
import { agentForksPath, forkAgent, hashAgentBody, readAgentForks } from "../../src/core/agent-fork.js";
import { writeAgentForkRecord } from "../../src/core/agent-fork-record.js";
import { routesFrom, testHintRoutes } from "../../src/core/handoff-routes.js";
import { handoffCandidates, payloadRoutes } from "../../src/core/handoff-payload.js";
import { judgeHandback } from "../../src/core/handback-gate.js";
import { isForkPair } from "../../src/core/handoff-sync.js";
import { SEED_HANDOFFS } from "../../src/core/handoff-seeds.js";
import { applyWorkflowSpec } from "../../src/core/workflow-spec.js";
import { defaultV3Config } from "../../src/core/seed.js";
import type { AgentForkRecord } from "../../src/core/contracts.js";
import { computeAgentSync } from "../../src/core/agent-sync.js";

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fork-role-350-"));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function project(name: string): string {
  const root = path.join(tmp, name);
  fs.mkdirSync(path.join(root, ".claude", "agents"), { recursive: true });
  return root;
}

function template(name: string): string {
  return `---\nname: ${name}\ndescription: The ${name} agent.\n---\n\n# ${name}\n`;
}

function record(agentName: string, templateName: string, extra: Partial<AgentForkRecord> = {}): AgentForkRecord {
  const body = template(templateName);
  return {
    agentName,
    sourceTier: "plugin",
    sourcePlugin: "maestro",
    pluginVersion: "1.2.3",
    templateBodyHash: hashAgentBody(body),
    templateBody: body,
    forkedAt: "2026-01-01T00:00:00.000Z",
    ...extra,
  };
}

describe("roleOf", () => {
  it("gives a renamed fork its template's bare name", () => {
    const root = project("p");
    writeAgentForkRecord(root, record("api-builder", "backend"));
    expect(roleOf([root], "api-builder")).toBe("backend");
  });

  it("gives an agent its own bare name when there are no fork records at all", () => {
    const root = project("p");
    expect(fs.existsSync(agentForksPath(root))).toBe(false);
    expect(roleOf([root], "api-builder")).toBe("api-builder");
    expect(roleOf([root], "backend")).toBe("backend");
  });

  it("gives a same-name fork its own name", () => {
    const root = project("p");
    writeAgentForkRecord(root, record("test", "test"));
    expect(roleOf([root], "test")).toBe("test");
  });

  it("strips a namespace and never reads records for a plugin agent", () => {
    const root = project("p");
    writeAgentForkRecord(root, record("scribe", "backend"));
    expect(roleOf([root], "maestro:scribe")).toBe("scribe");
    expect(roleOf([root], "")).toBe("");
  });

  it("falls back to the own name when the records file is unreadable", () => {
    const root = project("p");
    fs.writeFileSync(agentForksPath(root), "{ not json", "utf8");
    expect(roleOf([root], "api-builder")).toBe("api-builder");
  });

  it("resolves from a worker worktree with no records of its own, through the main checkout's", () => {
    const main = project("main");
    const worktree = project("worktree");
    writeAgentForkRecord(main, record("doc-keeper", "scribe"));
    expect(roleOf([worktree], "doc-keeper")).toBe("doc-keeper");
    const roots = roleRoots(worktree, { main_root: main });
    expect(roots).toEqual([worktree, main]);
    expect(roleOf(roots, "doc-keeper")).toBe("scribe");
    expect(roleResolver(roots)("doc-keeper")).toBe("scribe");
  });

  it("reads the worktree's own record before the main checkout's", () => {
    const main = project("main");
    const worktree = project("worktree");
    writeAgentForkRecord(main, record("x", "scribe"));
    writeAgentForkRecord(worktree, record("x", "test"));
    expect(roleOf(forkRecordRoots(worktree, null, main), "x")).toBe("test");
  });

  it("forkRecordRoots dedupes and drops empties", () => {
    expect(forkRecordRoots("/a", null, "/a")).toEqual(["/a"]);
    expect(forkRecordRoots("/a", "/b", "")).toEqual(["/b"]);
  });
});

/** A workflow of core steps, then the steps' instances re-pointed at renamed agents (`rename`). */
function workflow(steps: string[], rename: Record<string, string> = {}) {
  const cfg = defaultV3Config(["backend", "frontend"]);
  const r = applyWorkflowSpec(cfg, { name: "w", steps, conditions: [] }, "create");
  expect(r.errors).toEqual([]);
  const instances = JSON.parse(JSON.stringify(r.config.workflow_instances)) as typeof r.config.workflow_instances;
  for (const inst of Object.values(instances) as { agent: string }[]) {
    if (rename[inst.agent]) inst.agent = rename[inst.agent];
  }
  return { wf: r.workflow, instances };
}

const roles: Record<string, string> = { "api-builder": "backend", "qa-bot": "test", "doc-keeper": "scribe" };
const fakeRole = (a: string) => roles[a] ?? a;

describe("testHintRoutes by role", () => {
  it("a renamed fork of backend sends hints to a later renamed fork of test, in that fork's own lane", () => {
    const { wf, instances } = workflow(["backend", "frontend", "manager_review-1", "test", "reviewer"], {
      backend: "api-builder",
      test: "qa-bot",
    });
    expect(routesFrom(testHintRoutes([wf], instances, fakeRole), "api-builder")).toEqual([
      { sender: "api-builder", receiver: "qa-bot", label: "success" },
    ]);
    // Without roles neither end is recognised.
    expect(routesFrom(testHintRoutes([wf], instances), "api-builder")).toEqual([]);
  });

  it("is unchanged for core names", () => {
    const { wf, instances } = workflow(["backend", "frontend", "manager_review-1", "test", "reviewer"]);
    expect(routesFrom(testHintRoutes([wf], instances, fakeRole), "backend")).toEqual([
      { sender: "backend", receiver: "test", label: "success" },
    ]);
  });
});

describe("handoff pair fallback", () => {
  it("tries the own pair, then sender role, then receiver role, then both roles", () => {
    expect(handoffCandidates("api-builder", "qa-bot", fakeRole)).toEqual([
      "api-builder/qa-bot",
      "backend/qa-bot",
      "api-builder/test",
      "backend/test",
    ]);
    expect(handoffCandidates("backend", "test", fakeRole)).toEqual(["backend/test"]);
    expect(handoffCandidates("api-builder", "test")).toEqual(["api-builder/test"]);
  });

  function routes(sender: string, receiver: string) {
    return [{ sender, receiver, label: "success" }];
  }

  it("a fork at either end gets its template's pair, with the channel file in its own names", () => {
    const root = project("p");
    const [fwd] = payloadRoutes(root, "s", routes("api-builder", "test"), () => null, null, fakeRole);
    expect(fwd.protocol).toBe(SEED_HANDOFFS["backend/test"]);
    expect(fwd.channelFile).toContain("test/api-builder.1.md");
    const [back] = payloadRoutes(root, "s", routes("backend", "qa-bot"), () => null, null, fakeRole);
    expect(back.protocol).toBe(SEED_HANDOFFS["backend/test"]);
    expect(back.channelFile).toContain("qa-bot/backend.1.md");
    // No roles: the fork's pair resolves nothing (the reviewer-cold kind of fork keeps its own files).
    expect(payloadRoutes(root, "s", routes("api-builder", "test"), () => null)).toEqual([]);
  });

  it("a project file for the fork's own pair wins over the template's", () => {
    const root = project("p");
    fs.mkdirSync(path.join(root, ".claude", "handoffs", "api-builder"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "handoffs", "api-builder", "test.md"), "OWN PAIR\n");
    fs.mkdirSync(path.join(root, ".claude", "handoffs", "backend"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "handoffs", "backend", "test.md"), "TEMPLATE PAIR\n");
    const [r] = payloadRoutes(root, "s", routes("api-builder", "test"), () => null, null, fakeRole);
    expect(r.protocol).toBe("OWN PAIR");
  });

  it("the sender-role pair is tried before the receiver-role pair", () => {
    const root = project("p");
    fs.mkdirSync(path.join(root, ".claude", "handoffs", "backend"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "handoffs", "backend", "qa-bot.md"), "SENDER ROLE\n");
    fs.mkdirSync(path.join(root, ".claude", "handoffs", "api-builder"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "handoffs", "api-builder", "test.md"), "RECEIVER ROLE\n");
    const [r] = payloadRoutes(root, "s", routes("api-builder", "qa-bot"), () => null, null, fakeRole);
    expect(r.protocol).toBe("SENDER ROLE");
  });

  it("isForkPair names a pair with a renamed fork at either end", () => {
    expect(isForkPair("api-builder/test", fakeRole)).toBe(true);
    expect(isForkPair("backend/qa-bot", fakeRole)).toBe(true);
    expect(isForkPair("backend/test", fakeRole)).toBe(false);
    expect(isForkPair("reviewer-cold/backend", fakeRole)).toBe(false);
  });
});

describe("judgeHandback by role", () => {
  const input = (agentType: string, role?: string) => ({
    toolName: "SubagentHandback",
    toolInput: { report: "Done what I could.\n\nHANDOFF: partial" },
    agentType,
    routes: [],
    workflow: "w",
    ...(role ? { role } : {}),
  });

  it("accepts a scribe-role fork's partial hand-back like scribe's", () => {
    expect(judgeHandback(input("scribe")).refuse).toBe(false);
    expect(judgeHandback(input("doc-keeper", "scribe")).refuse).toBe(false);
    expect(judgeHandback(input("doc-keeper")).refuse).toBe(true);
  });
});

describe("forkAgent of a recorded project agent", () => {
  it("copies the project body and the base's record field for field, renaming only", async () => {
    const root = project("p");
    const projectBody = "---\nname: test\ndescription: Project test.\n---\n\n# local edits\n";
    fs.writeFileSync(path.join(root, ".claude", "agents", "test.md"), projectBody, "utf8");
    const base = record("test", "test", { acknowledgedFrom: { pluginVersion: "1.2.4", templateBodyHash: "abc" } });
    writeAgentForkRecord(root, base);

    const res = await forkAgent(root, null, "9.9.9", "test", "qa-bot");
    expect(res.name).toBe("qa-bot");
    const written = fs.readFileSync(path.join(root, ".claude", "agents", "qa-bot.md"), "utf8");
    expect(written).toBe(projectBody.replace("name: test", "name: qa-bot"));
    const rec = readAgentForks(root)["qa-bot"];
    const { agentName: _a, forkedAt: _f, ...rest } = rec;
    const { agentName: _ba, forkedAt: _bf, ...baseRest } = base;
    expect(rest).toEqual(baseRest);
    expect(rec.agentName).toBe("qa-bot");
    expect(rec.forkedAt).not.toBe(base.forkedAt);
    // The new fork plays the base's role.
    expect(roleOf([root], "qa-bot")).toBe("test");
  });

  it("a fork of test is not reported as having an update after a plugin bump that leaves test alone", async () => {
    const root = project("p");
    const pluginAgents = path.join(tmp, "plugin-agents");
    const userAgents = path.join(tmp, "user-agents");
    fs.mkdirSync(pluginAgents, { recursive: true });
    fs.mkdirSync(userAgents, { recursive: true });
    fs.writeFileSync(path.join(pluginAgents, "test.md"), template("test"), "utf8");
    fs.writeFileSync(path.join(root, ".claude", "agents", "test.md"), template("test"), "utf8");
    writeAgentForkRecord(root, record("test", "test", { pluginVersion: "0.3.4" }));
    await forkAgent(root, null, "0.3.4", "test", "qa-bot");

    const options = {
      userAgentsDir: userAgents,
      pluginSources: { maestro: { agentsDir: pluginAgents, version: "0.4.0" } },
    };
    const summary = await computeAgentSync(root, options);
    const qa = summary.entries.find((e) => e.agentName === "qa-bot");
    const base = summary.entries.find((e) => e.agentName === "test");
    expect(qa).toBeDefined();
    expect(summary.staleCustomized).not.toContain("qa-bot");
    expect(summary.diverged.includes("qa-bot")).toBe(summary.diverged.includes("test"));
    expect(qa!.templateAdvanced).toBe(base!.templateAdvanced);
    expect(qa!.templateAdvanced).toBe(false);
  });

  it("refuses a same-name fork of a project agent", async () => {
    const root = project("p");
    fs.writeFileSync(path.join(root, ".claude", "agents", "scribe.md"), template("scribe"), "utf8");
    writeAgentForkRecord(root, record("scribe", "scribe"));
    await expect(forkAgent(root, null, null, "scribe", "scribe")).rejects.toThrow(/needs a new name/);
  });

  it("refuses a project agent with no fork record, saying why", async () => {
    const root = project("p");
    fs.writeFileSync(path.join(root, ".claude", "agents", "mine.md"), template("mine"), "utf8");
    await expect(forkAgent(root, null, null, "mine", "mine-two")).rejects.toThrow(/no fork record/);
    expect(fs.existsSync(path.join(root, ".claude", "agents", "mine-two.md"))).toBe(false);
  });

  it("refuses a target that already exists", async () => {
    const root = project("p");
    fs.writeFileSync(path.join(root, ".claude", "agents", "test.md"), template("test"), "utf8");
    fs.writeFileSync(path.join(root, ".claude", "agents", "qa-bot.md"), template("qa-bot"), "utf8");
    writeAgentForkRecord(root, record("test", "test"));
    await expect(forkAgent(root, null, null, "test", "qa-bot")).rejects.toThrow(/already exists/);
  });
});
