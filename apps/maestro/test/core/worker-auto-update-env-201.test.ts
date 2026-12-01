// `201`: every worker launch turns the graph tool's auto-update off, so it runs only from sessions on
// the main checkout (in a container its nested claude has no login; in any worker it would write the
// main checkout). The host launch command carries it as a shell prefix; the Docker launcher passes
// it into the container. It overrides a user's own setting of the variable, for workers only.

import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";

import { launchCommandFor } from "../../src/core/epics.js";
import { CODE_GRAPH_AUTO_UPDATE_ENV, workerRunArgs } from "../../src/core/worker-runtime.js";

describe("worker launches set CODE_GRAPH_AUTO_UPDATE=0 (201)", () => {
  it("the host command starts with the variable, with and without a model", () => {
    expect(CODE_GRAPH_AUTO_UPDATE_ENV).toBe("CODE_GRAPH_AUTO_UPDATE");
    expect(launchCommandFor("e-001", "001-a.md")).toMatch(/^CODE_GRAPH_AUTO_UPDATE=0 claude -n 'e-001' /);
    expect(launchCommandFor("e-001", "001-a.md", "sonnet", "host")).toMatch(
      /^CODE_GRAPH_AUTO_UPDATE=0 claude -n 'e-001' --model 'sonnet' /
    );
  });

  it("the host command reaches claude with the variable set to 0 even when the user's own is 1", () => {
    const res = spawnSync("sh", ["-c", `${launchCommandFor("e-001", "001-a.md").replace(/claude -n.*/, "")}env`], {
      encoding: "utf8",
      env: { PATH: process.env.PATH ?? "", CODE_GRAPH_AUTO_UPDATE: "1" },
    });
    expect(res.stdout).toContain("CODE_GRAPH_AUTO_UPDATE=0");
    expect(res.stdout).not.toContain("CODE_GRAPH_AUTO_UPDATE=1");
  });

  it("the container gets it as a `-e` pair, on a fresh launch and a resume", () => {
    const base = { tag: "t", name: "n", taskRel: ".claude/maestro-tasks/201-x.md", repoRoot: "/r", mounts: [] };
    for (const input of [base, { ...base, resumeSessionId: "abc" }, { ...base, codeMode: true }]) {
      const args = workerRunArgs(input);
      const i = args.indexOf("CODE_GRAPH_AUTO_UPDATE=0");
      expect(i).toBeGreaterThan(0);
      expect(args[i - 1]).toBe("-e");
      // Before the image tag: an env flag after it would be passed to claude, not docker.
      expect(i).toBeLessThan(args.indexOf("t"));
    }
  });
});
