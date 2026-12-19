// `262`: a containerized worker never gets the host's Docker socket (it would give the worker control of
// the host), and the orchestrator template tells it to hand a Docker step to the user as a host command.
// Pure checks over the real mount builder and the shipped launcher and template text.

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { workerMounts, type MountInput } from "../../src/core/worker-runtime.js";
import { renderRuntime } from "../../src/core/runtime-instructions.js";

const repo = "/home/u/gits/proj";
const root = path.resolve(__dirname, "../../../..");

const SOCKET = /docker\.sock|\/var\/run\/docker|\/run\/docker/i;

describe("the Docker socket is never mounted (262)", () => {
  it("no mount of a worker, with every optional input set, names the Docker socket", () => {
    const input: MountInput = {
      repoRoot: repo,
      worktreePath: "/home/u/gits/proj-task-262",
      worktreeAdmin: `${repo}/.git/worktrees/task-262`,
      filteredSettingsLocal: "/tmp/w/settings.local.json",
      filteredSettings: "/tmp/w/settings.json",
      exists: () => true,
      approvalsDir: "/home/u/.config/maestro/approvals",
      transcriptDir: "/home/u/.maestro/transcripts/w",
      defaultBranch: "main",
      modules: { hostDir: "/home/u/.maestro/modules/w", dirs: [".", "apps/maestro"] },
      pnpmStoreVolume: "maestro-pnpm-store",
    };
    const mounts = workerMounts(input);
    expect(mounts.length).toBeGreaterThan(0);
    for (const m of mounts) {
      expect(m.source).not.toMatch(SOCKET);
      expect(m.target).not.toMatch(SOCKET);
    }
  });

  it("the shipped launcher source and its generated library never mention the socket", () => {
    for (const rel of [
      "plugins/maestro/scripts/maestro-worker-runtime.cjs",
      "plugins/maestro/scripts/lib/maestro-worker-runtime.cjs",
      "apps/maestro/src/core/worker-runtime.ts",
    ]) {
      const text = fs.readFileSync(path.join(root, rel), "utf8");
      expect(text, rel).not.toMatch(/docker\.sock/i);
    }
  });
});

describe("the orchestrator template hands a Docker step to the user (262)", () => {
  // 374: the rule prints from `maestro-task-status.cjs runtime worker`, run by the template's Step 2.
  const template = renderRuntime("worker", true);

  it("the template runs the runtime command", () => {
    const tpl = fs.readFileSync(path.join(root, "plugins/maestro/templates/maestro/SKILL.md"), "utf8");
    expect(tpl).toContain("node .claude/scripts/maestro-task-status.cjs runtime worker");
  });

  it("says Docker is never available in the container and that the socket is not mounted", () => {
    expect(template).toContain("**Docker is never available in the container**");
    expect(template).toContain("the host's Docker socket is not mounted");
  });

  it("tells the worker to hand the user the exact command to run on the HOST and wait for its output", () => {
    const line = template.split("\n").find((l) => l.includes("Docker is never available in the container")) ?? "";
    expect(line).toContain("the exact command to run on the HOST");
    expect(line).toContain("then wait for the output");
  });
});
