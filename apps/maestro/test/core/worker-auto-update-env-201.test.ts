// 201 turned code-graph's auto-update off for every worker; 204 removes that (code-graph 0.3.58 or later
// handles worker sessions itself). Neither launch site may carry the variable any more.

import { describe, it, expect } from "vitest";

import { launchCommandFor } from "../../src/core/epics.js";
import { workerRunArgs } from "../../src/core/worker-runtime.js";

describe("worker launches no longer set CODE_GRAPH_AUTO_UPDATE (204)", () => {
  it("the host command starts with claude, with and without a model", () => {
    expect(launchCommandFor("e-001", "001-a.md")).toMatch(/^claude -n 'e-001' /);
    expect(launchCommandFor("e-001", "001-a.md", "sonnet", "host")).toMatch(/^claude -n 'e-001' --model 'sonnet' /);
    expect(launchCommandFor("e-001", "001-a.md")).not.toContain("CODE_GRAPH_AUTO_UPDATE");
  });

  it("the container args carry no CODE_GRAPH_AUTO_UPDATE, fresh or resumed", () => {
    const base = { tag: "t", name: "n", taskRel: ".claude/maestro-tasks/201-x.md", repoRoot: "/r", mounts: [] };
    for (const input of [base, { ...base, resumeSessionId: "abc" }, { ...base, codeMode: true }]) {
      expect(workerRunArgs(input).join(" ")).not.toContain("CODE_GRAPH_AUTO_UPDATE");
    }
  });
});
