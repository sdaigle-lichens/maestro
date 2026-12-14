// `285`: the secret-file guard also refuses a file tool aimed inside, and a shell command naming, the
// worker's credentials folder (/run/maestro-credentials) or the MAESTRO_CREDENTIALS_DIR variable.
// The hook runs as a real node process, the way Claude Code runs it.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { pinnedEnv } from "../helpers/env.js";

const HOOK = fileURLToPath(new URL("../../../../plugins/maestro/scripts/maestro-secret-guard.js", import.meta.url));
const FOLDER = ["/run", "maestro-credentials"].join("/");
const VAR = ["MAESTRO", "CREDENTIALS", "DIR"].join("_");

let home: string;
beforeAll(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-285-guard-")));
});
afterAll(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

function decisionFor(toolName: string, toolInput: Record<string, unknown>): string {
  const env = pinnedEnv(home, { MAESTRO_WORKER_RUNTIME: "docker" });
  const r = spawnSync("node", [HOOK], {
    input: JSON.stringify({ tool_name: toolName, tool_input: toolInput }),
    env,
    encoding: "utf8",
  });
  const out = r.stdout ?? "";
  if (!out.trim()) return "allow";
  return JSON.parse(out).hookSpecificOutput?.permissionDecision ?? "allow";
}

describe("credentials folder guard (285)", () => {
  it("refuses a shell command naming the folder path", () => {
    expect(decisionFor("Bash", { command: `cat ${FOLDER}/credentials` })).toBe("deny");
    expect(decisionFor("Bash", { command: `ls -la ${FOLDER}` })).toBe("deny");
  });

  it("refuses a shell command naming the MAESTRO_CREDENTIALS_DIR variable", () => {
    expect(decisionFor("Bash", { command: `cat "$${VAR}/credentials"` })).toBe("deny");
  });

  it("refuses a file tool aimed inside the folder", () => {
    expect(decisionFor("Read", { file_path: `${FOLDER}/credentials` })).toBe("deny");
    expect(decisionFor("Read", { file_path: `${FOLDER}` })).toBe("deny");
  });

  it("allows a command that does not name the folder", () => {
    expect(decisionFor("Bash", { command: "ls -la /tmp" })).toBe("allow");
    expect(decisionFor("Read", { file_path: "/home/u/notes.txt" })).toBe("allow");
  });
});
