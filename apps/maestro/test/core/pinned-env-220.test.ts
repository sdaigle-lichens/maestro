// 220: the shared pinned environment keeps a caller's worker, session and project variables out of
// spawned scripts, and gives spawned git a fixed identity, through a real child process.

import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";

import { pinnedEnv, TEST_GIT_IDENTITY } from "../helpers/env.js";

const PARENT: Record<string, string> = {
  MAESTRO_WORKER_RUNTIME: "docker",
  MAESTRO_WORKER_BASE: "abc",
  MAESTRO_WORKER_BRANCH: "task-1",
  CLAUDE_CODE_CHILD_SESSION: "1",
  CLAUDE_PROJECT_DIR: "/somewhere/else",
  CLAUDE_CODE_SESSION_ID: "sid",
};

function seen(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const res = spawnSync("node", ["-e", "console.log(JSON.stringify(process.env))"], { encoding: "utf8", env });
  return JSON.parse(res.stdout) as NodeJS.ProcessEnv;
}

describe("pinnedEnv (220)", () => {
  it("a spawned script does not see the caller's worker, child-session or project variables", () => {
    const saved = { ...process.env };
    Object.assign(process.env, PARENT, { GIT_AUTHOR_NAME: "Real Person" });
    try {
      const child = seen(pinnedEnv("/tmp/home"));
      for (const key of Object.keys(PARENT)) expect(child[key], key).toBeUndefined();
      expect(child.HOME).toBe("/tmp/home");
      expect(child.GIT_AUTHOR_NAME).toBe("t"); // the caller's own identity is replaced by the fixed test one
    } finally {
      for (const key of [...Object.keys(PARENT), "GIT_AUTHOR_NAME"]) {
        if (key in saved) process.env[key] = saved[key];
        else delete process.env[key];
      }
    }
  });

  it("keeps a variable a test sets on purpose", () => {
    const child = seen(
      pinnedEnv("/tmp/home", { MAESTRO_WORKER_RUNTIME: "docker", MAESTRO_WORKER_BASE: "x", CLAUDE_PROJECT_DIR: "/p" })
    );
    expect(child.MAESTRO_WORKER_RUNTIME).toBe("docker");
    expect(child.MAESTRO_WORKER_BASE).toBe("x");
    expect(child.CLAUDE_PROJECT_DIR).toBe("/p");
  });

  it("gives spawned git a fixed identity when the caller has none, and a test may override it", () => {
    const saved = { ...process.env };
    for (const k of Object.keys(TEST_GIT_IDENTITY)) delete process.env[k];
    try {
      const child = seen(pinnedEnv("/tmp/home"));
      for (const [k, v] of Object.entries(TEST_GIT_IDENTITY)) expect(child[k]).toBe(v);
      expect(seen(pinnedEnv("/tmp/home", { GIT_AUTHOR_NAME: "Ada" })).GIT_AUTHOR_NAME).toBe("Ada");
    } finally {
      for (const k of Object.keys(TEST_GIT_IDENTITY)) if (k in saved) process.env[k] = saved[k];
    }
  });
});
