// `364`: the one node-to-agent lookup in core/success-path.ts (nodeInstance, nodeAgent, nodeById) and its callers.
// handoff-routes' label falls back to node.instance for a dangling instance; the other callers get null there.
// Pure functions over literal workflows, no mocks.

import { describe, it, expect } from "vitest";

import { nodeAgent, nodeById, nodeInstance, bareAgentName } from "../../src/core/success-path.js";
import { handoffRoutes, laterSuccessSteps } from "../../src/core/handoff-routes.js";
import { handbackRoute } from "../../src/core/handback-judge.js";
import type { MaestroConfigV3, MaestroInstanceV3, MaestroNodeV3, MaestroWorkflowV3 } from "../../src/core/types.js";

const inst = (name: string, agent: string): MaestroInstanceV3 =>
  ({ name, agent, loaded_skills: [], referenced_skills: [] }) as unknown as MaestroInstanceV3;

const wf = (nodes: MaestroNodeV3[], edges: MaestroWorkflowV3["edges"] = []): MaestroWorkflowV3 =>
  ({ name: "w", nodes, edges }) as unknown as MaestroWorkflowV3;

const agentNode = (id: string, instance?: string): MaestroNodeV3 => ({ id, type: "agent", instance });

const INSTANCES = [inst("backend-1", "maestro:backend"), inst("test-1", "test")];

describe("364: nodeInstance and nodeAgent", () => {
  it("an agent node whose instance name matches resolves to that instance and its bare agent", () => {
    expect(nodeInstance(agentNode("n1", "backend-1"), INSTANCES)?.name).toBe("backend-1");
    expect(nodeAgent(agentNode("n1", "backend-1"), INSTANCES)).toBe("backend");
  });

  it("returns undefined / null for a missing node", () => {
    expect(nodeInstance(undefined, INSTANCES)).toBeUndefined();
    expect(nodeAgent(null, INSTANCES)).toBeNull();
  });

  it("returns undefined / null for a non-agent node, even one with an instance name", () => {
    const human: MaestroNodeV3 = { id: "h", type: "human_review", instance: "backend-1" };
    expect(nodeInstance(human, INSTANCES)).toBeUndefined();
    expect(nodeAgent(human, INSTANCES)).toBeNull();
  });

  it("returns undefined / null for an agent node with no instance name", () => {
    expect(nodeAgent(agentNode("n1"), INSTANCES)).toBeNull();
  });

  it("returns undefined / null for a dangling instance name (no instance has it)", () => {
    expect(nodeInstance(agentNode("n1", "ghost"), INSTANCES)).toBeUndefined();
    expect(nodeAgent(agentNode("n1", "ghost"), INSTANCES)).toBeNull();
  });

  it("a null or empty instance table resolves nothing", () => {
    expect(nodeAgent(agentNode("n1", "backend-1"), null)).toBeNull();
    expect(nodeAgent(agentNode("n1", "backend-1"), [])).toBeNull();
  });

  it("accepted malformed-config difference: a nameless instance no longer matches an agent node with no instance", () => {
    const nameless = [{ agent: "backend" } as unknown as MaestroInstanceV3];
    expect(nodeAgent(agentNode("n1"), nameless)).toBeNull();
  });

  it("bareAgentName strips a plugin namespace prefix", () => {
    expect(bareAgentName("maestro:frontend")).toBe("frontend");
    expect(bareAgentName("frontend")).toBe("frontend");
    expect(bareAgentName(undefined)).toBe("");
  });
});

describe("364: nodeById", () => {
  it("finds the node by id and returns undefined for an unknown id", () => {
    const w = wf([agentNode("a", "backend-1")]);
    expect(nodeById(w, "a")?.instance).toBe("backend-1");
    expect(nodeById(w, "zz")).toBeUndefined();
  });
});

describe("364: handoff-routes falls back to node.instance; the other callers return null", () => {
  it("laterSuccessSteps labels a dangling instance by its own name", () => {
    const w = wf([agentNode("a", "backend-1"), agentNode("b", "ghost")], [{ from: "a", to: "b", kind: "success" }]);
    expect(laterSuccessSteps([w], INSTANCES, "backend")).toEqual(["@ghost"]);
  });

  it("laterSuccessSteps labels a resolved instance by its bare agent", () => {
    const w = wf([agentNode("a", "backend-1"), agentNode("b", "test-1")], [{ from: "a", to: "b", kind: "success" }]);
    expect(laterSuccessSteps([w], INSTANCES, "backend")).toEqual(["@test"]);
  });

  it("handoffRoutes gives no sender for a node whose instance dangles, so no route leaves it", () => {
    const w = wf([agentNode("a", "ghost"), agentNode("b", "test-1")], [{ from: "a", to: "b", kind: "success" }]);
    expect(handoffRoutes([w], INSTANCES)).toEqual([]);
  });

  it("handoffRoutes keeps a null receiver for a success edge into a dangling instance (still a real route)", () => {
    const w = wf([agentNode("a", "backend-1"), agentNode("b", "ghost")], [{ from: "a", to: "b", kind: "success" }]);
    expect(handoffRoutes([w], INSTANCES)).toEqual([{ sender: "backend", receiver: null, label: "success" }]);
  });

  it("handback-judge: an unresolved agent node does not match a real agent type", () => {
    const w = wf(
      [agentNode("a", "ghost"), agentNode("b", "test-1")],
      [{ from: "a", to: "b", kind: "condition", label: "FAIL: x" }]
    );
    const cfg = { workflow_instances: INSTANCES } as unknown as MaestroConfigV3;
    expect(handbackRoute("HANDOFF: FAIL: x", "backend", w, cfg)).toBeNull();
  });
});
