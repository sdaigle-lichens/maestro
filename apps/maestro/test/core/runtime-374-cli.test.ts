// 374: `maestro-task-status.cjs runtime <worker|merge>` end to end: the project copy the orchestrator runs,
// installed into a temp project and spawned with a pinned HOME, plus the pure text it prints for each
// runtime. A containerized session (MAESTRO_WORKER_RUNTIME=docker) gets the Docker rules, anything else the
// host's; an unknown or missing part exits 1 and prints nothing to stdout.

import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { RUNTIME_PARTS, renderRuntime, runtimeCommand } from "../../src/core/runtime-instructions.js";
import { runRuntime } from "../../src/core/plugin-entries/maestro-stop-instructions.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
vi.setConfig({ testTimeout: 30_000 });

const cfg = {
  version: 3,
  agents_available: ["backend", "test"],
  skills_available: [],
  workflow_instances: [{ name: "backend", agent: "backend", loaded_skills: [], referenced_skills: [] }],
  workflows: [],
  rules: [],
} as unknown as MaestroConfigV3;

const SCRIPT = ".claude/scripts/maestro-task-status.cjs";

describe("374: runtime text, pure", () => {
  it("the parts are worker, freeform, routing, post-mortem, report and merge, and the project-copy command names each", () => {
    // 419: the late steps' and special cases' procedures joined worker and merge.
    expect([...RUNTIME_PARTS]).toEqual(["worker", "freeform", "routing", "post-mortem", "report", "merge"]);
    expect(runtimeCommand("worker")).toBe("node .claude/scripts/maestro-task-status.cjs runtime worker");
    expect(runtimeCommand("merge")).toBe("node .claude/scripts/maestro-task-status.cjs runtime merge");
  });

  // 419: `routing` has no runtime-specific rule, so both runtimes print the same text.
  it.each(RUNTIME_PARTS.filter((p) => p !== "routing"))(
    "%s: the docker and host texts are different and non-empty",
    (part) => {
      const docker = renderRuntime(part, true);
      const host = renderRuntime(part, false);
      expect(docker.length).toBeGreaterThan(200);
      expect(host.length).toBeGreaterThan(50);
      expect(docker).not.toBe(host);
    }
  );

  it("routing: one non-empty text for both runtimes", () => {
    expect(renderRuntime("routing", true).length).toBeGreaterThan(200);
    expect(renderRuntime("routing", true)).toBe(renderRuntime("routing", false));
  });

  it("a Docker worker's rules keep the container-only passages (refresh, Docker absence, question routing)", () => {
    const docker = renderRuntime("worker", true);
    expect(docker).toContain("Containerized worker (`MAESTRO_WORKER_RUNTIME` is `docker`)");
    expect(docker).toContain("run `pnpm refresh:runtime` yourself, in your own worktree**");
    expect(docker).toContain("**Docker is never available in the container**");
    expect(docker).toContain("**Questions go to the manager too**");
    expect(docker).toContain("**Step 6, the epic report.**");
  });

  it("the Docker merge keeps the host-merge rule and the refusal of switch-back and merge", () => {
    const merge = renderRuntime("merge", true);
    expect(merge).toContain(
      "**Containerized worker (`MAESTRO_WORKER_RUNTIME` is `docker`): the merge runs on the host.**"
    );
    expect(merge).toContain("`merge` and `switch-back` refuse here");
    expect(merge).toContain("Steps 1 to 3 below run on the host, never in this container.");
  });

  it("the host texts hold no container-only passage", () => {
    for (const part of RUNTIME_PARTS) {
      const host = renderRuntime(part, false);
      expect(host).not.toMatch(/container/i);
      expect(host).not.toContain("refresh:runtime");
    }
    expect(renderRuntime("worker", false)).toContain("git switch --detach");
    expect(renderRuntime("merge", false)).toContain("Step 8's steps 1 to 3 apply as written");
  });

  // `407`: the marker is read as every other check reads it (isContainerWorker): trimmed, any case.
  it("runRuntime picks the runtime from MAESTRO_WORKER_RUNTIME, read as isContainerWorker reads it", () => {
    for (const part of RUNTIME_PARTS) {
      for (const value of ["docker", "Docker", " docker "]) {
        expect(runRuntime({ env: { MAESTRO_WORKER_RUNTIME: value }, part })).toEqual({
          ok: true,
          output: renderRuntime(part, true),
        });
      }
      for (const env of [{}, { MAESTRO_WORKER_RUNTIME: "host" }, { MAESTRO_WORKER_RUNTIME: "" }]) {
        expect(runRuntime({ env, part })).toEqual({ ok: true, output: renderRuntime(part, false) });
      }
    }
  });

  it("runRuntime refuses an unknown part and a missing one, naming the two parts", () => {
    expect(runRuntime({ env: {}, part: "stop" })).toEqual({
      ok: false,
      error: '"stop" is not a runtime part: one of worker, freeform, routing, post-mortem, report, merge',
    });
    expect(runRuntime({ env: {}, part: undefined })).toEqual({
      ok: false,
      error: "runtime needs a part: one of worker, freeform, routing, post-mortem, report, merge",
    });
    expect(runRuntime({ env: {}, part: "" })).toEqual({
      ok: false,
      error: "runtime needs a part: one of worker, freeform, routing, post-mortem, report, merge",
    });
  });
});

let tmp = "";
async function installed(): Promise<string> {
  return fromTemplate("installed-374-runtime", path.join(tmp, "repo"), async (r) => {
    execFileSync("git", ["init", "-q"], { cwd: r });
    writeConfig(r, cfg);
    await installRuntime(
      r,
      PLUGIN_ROOT,
      path.join(path.dirname(r), "report-defaults.sqlite"),
      path.join(path.dirname(r), "project-tags.sqlite"),
      path.join(path.dirname(r), "handoff-defaults.sqlite")
    );
  });
}

function runtime(root: string, args: string[], runtimeEnv: string | null) {
  const env = pinnedEnv(path.join(tmp, "home"));
  if (runtimeEnv !== null) env.MAESTRO_WORKER_RUNTIME = runtimeEnv;
  const res = runScript([path.join(root, SCRIPT), "runtime", ...args], { cwd: root, env, input: "" });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

describe("374: maestro-task-status.cjs runtime, through the installed project copy", () => {
  it("a containerized session prints the Docker text of the part, and exits 0", async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "runtime-374-"));
    try {
      const root = await installed();
      const worker = runtime(root, ["worker"], "docker");
      expect(worker.code).toBe(0);
      expect(worker.stdout).toBe(renderRuntime("worker", true) + "\n");
      const merge = runtime(root, ["merge"], "docker");
      expect(merge.code).toBe(0);
      expect(merge.stdout).toBe(renderRuntime("merge", true) + "\n");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("a host session (variable unset, or any value but docker) prints the host text, and exits 0", async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "runtime-374-"));
    try {
      const root = await installed();
      for (const value of [null, "host"]) {
        const merge = runtime(root, ["merge"], value);
        expect(merge.code).toBe(0);
        expect(merge.stdout).toBe(renderRuntime("merge", false) + "\n");
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("an unknown part and a missing part exit 1 with the part names, and print nothing to stdout", async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "runtime-374-"));
    try {
      const root = await installed();
      const unknown = runtime(root, ["stop"], "docker");
      expect(unknown.code).toBe(1);
      expect(unknown.stdout).toBe("");
      expect(unknown.stderr).toContain(
        '"stop" is not a runtime part: one of worker, freeform, routing, post-mortem, report, merge'
      );
      const missing = runtime(root, [], "docker");
      expect(missing.code).toBe(1);
      expect(missing.stdout).toBe("");
      expect(missing.stderr).toContain(
        "runtime needs a part: one of worker, freeform, routing, post-mortem, report, merge"
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

// 419: the rules moved out of the core stay in their part, for a host and for a Docker worker.
describe("419: the moved rules stay in their part, for both runtimes", () => {
  const both = (part: Parameters<typeof renderRuntime>[0], needle: string) => {
    expect(renderRuntime(part, true), `${part} (docker)`).toContain(needle);
    expect(renderRuntime(part, false), `${part} (host)`).toContain(needle);
  };
  const only = (part: Parameters<typeof renderRuntime>[0], needle: string, docker: boolean) => {
    expect(renderRuntime(part, docker), `${part} (${docker ? "docker" : "host"})`).toContain(needle);
    expect(renderRuntime(part, !docker), `${part} (${docker ? "host" : "docker"}) must not carry it`).not.toContain(
      needle
    );
  };

  it("worker: the check rule and the STOP-free routing of questions are in each runtime's worker text", () => {
    both("worker", "**Which checks run before the landing.**");
    only("worker", "node .claude/scripts/maestro-task-status.cjs stop question", true);
  });

  it("freeform: the worker-container clause is in the Docker text only", () => {
    both("freeform", "excluded freeform-check");
    only("freeform", "a worker container never does", true);
  });

  it("routing: the hook-did-not-run line and the plan-step rule are in both runtimes", () => {
    both("routing", "If the hook didn't run, run `node .claude/scripts/maestro-task-status.cjs next`");
    both("routing", "never `mark-task-done`");
  });

  it("post-mortem: the never-Edit-in-a-container clause is in the Docker text only", () => {
    only("post-mortem", "never `Edit` the task file in a container", true);
  });

  it("report: the no-message rule is in both, and the Docker no-SendMessage note in the Docker text only", () => {
    both("report", "never wait for one");
    only("report", "call neither `SendMessage` nor `ListAgents`", true);
  });

  it("merge: the --accept-ignored, git add -f and SANDBOX-BLOCKED prohibitions are in both runtimes", () => {
    both("merge", "Never pass `--accept-ignored`, `git add -f` or delete on your own.");
    both("merge", "On `SANDBOX-BLOCKED`");
    both("merge", "never call an unverified merge passing".replace("never", "never"));
  });

  it("merge: the Docker text sends the merge to the host, the host text runs the steps as written", () => {
    only("merge", "the merge runs on the host", true);
    only("merge", "Step 8's steps 1 to 3 apply as written.", false);
  });
});
