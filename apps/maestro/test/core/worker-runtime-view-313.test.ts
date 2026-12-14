// `313`: `workerRuntimeView`, the one builder behind the /maestro page's worker-runtime read
// (`data:worker-runtime`, including its no-project default) and the reply of its `set` handler.

import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { blankConfig, mergeSlice, readConfig, writeConfig } from "../../src/core/config.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { workerRuntimeView } from "../../src/core/index.js";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});
const mk = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "worker-runtime-view-313-"));
  dirs.push(d);
  return d;
};

const cfg = (extra: Record<string, unknown>): MaestroConfigV3 => ({ ...blankConfig(), ...extra }) as MaestroConfigV3;

const DEFAULTS = { workerRuntime: "host", managerApproval: false, approvalsInManager: false, workerCodeMode: false };

describe("workerRuntimeView (313)", () => {
  it("reads the defaults with no config (no project open, or no file)", () => {
    expect(workerRuntimeView(null)).toEqual(DEFAULTS);
  });

  it("reads the defaults for a blank config and for a wrong-version one", () => {
    expect(workerRuntimeView(blankConfig())).toEqual(DEFAULTS);
    expect(
      workerRuntimeView({
        ...cfg({ worker_runtime: "docker", manager_approval: true, approvals_in_manager: true }),
        version: 2,
      } as unknown as MaestroConfigV3)
    ).toEqual(DEFAULTS);
  });

  it("resolves every field of a fully set docker config", () => {
    expect(
      workerRuntimeView(
        cfg({ worker_runtime: "docker", manager_approval: true, approvals_in_manager: true, worker_code_mode: true })
      )
    ).toEqual({ workerRuntime: "docker", managerApproval: true, approvalsInManager: true, workerCodeMode: true });
  });

  it("resolves each field through its own reader: strict values only, code mode off on the host", () => {
    expect(
      workerRuntimeView(
        cfg({ worker_runtime: " Docker ", manager_approval: "true", approvals_in_manager: 1, worker_code_mode: "true" })
      )
    ).toEqual({ workerRuntime: "docker", managerApproval: false, approvalsInManager: false, workerCodeMode: false });
    // approvals_in_manager is independent of the runtime; code mode is not.
    expect(workerRuntimeView(cfg({ approvals_in_manager: true, worker_code_mode: true }))).toEqual({
      ...DEFAULTS,
      approvalsInManager: true,
    });
  });

  it("reads back what a worker-runtime slice save stored on disk", () => {
    const root = mk();
    writeConfig(
      root,
      mergeSlice(blankConfig(), {
        sliceType: "worker-runtime",
        slice: { worker_runtime: "docker", manager_approval: true, approvals_in_manager: true, worker_code_mode: true },
      })
    );
    expect(workerRuntimeView(readConfig(root))).toEqual({
      workerRuntime: "docker",
      managerApproval: true,
      approvalsInManager: true,
      workerCodeMode: true,
    });
    // Saving Host drops manager approval and code mode; approvals in manager survives.
    writeConfig(
      root,
      mergeSlice(readConfig(root)!, {
        sliceType: "worker-runtime",
        slice: { worker_runtime: "host", manager_approval: false, worker_code_mode: false },
      })
    );
    expect(workerRuntimeView(readConfig(root))).toEqual({ ...DEFAULTS, approvalsInManager: true });
  });
});
