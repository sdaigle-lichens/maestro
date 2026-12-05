// `237`, end to end: the REAL plugin hook (plugins/maestro/scripts/maestro-approval-guard.js) runs as a
// child process with a scratch HOME and the container flag set or unset. Covers the refusal text the hook
// prints, the run-time-built path that a protected container must not refuse, and the host, where the text
// checks stay on. Real files only.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const HOOK = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-approval-guard.js");
const canChmod = typeof process.getuid === "function" && process.getuid() !== 0;
const BUILT = "fs.writeFileSync(path.join(os.homedir(), 'x.txt'), '1')";
const MANAGER_CALL =
  "require('child_process').execSync('node maestro-epic.cjs " + ["appr", "ove"].join("") + " --task x')";

let home: string;
let cwd: string;
let approvals: string;
let keys: string;

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "g237h-")));
  cwd = path.join(home, "project");
  fs.mkdirSync(cwd, { recursive: true });
  approvals = path.join(home, ".config", "maestro", "approvals");
  keys = path.join(home, ".config", "maestro", "keys");
  fs.mkdirSync(approvals, { recursive: true });
});

afterEach(() => {
  if (fs.existsSync(approvals)) fs.chmodSync(approvals, 0o755);
  fs.rmSync(home, { recursive: true, force: true });
});

/** Runs the real hook; returns its decision and reason, or null when it stays silent (allowed). */
function runHook(tool: string, input: Record<string, unknown>, container: boolean) {
  const env: Record<string, string> = { PATH: process.env.PATH ?? "", HOME: home };
  if (container) env.MAESTRO_WORKER_RUNTIME = "docker";
  const r = spawnSync("node", [HOOK], {
    env,
    input: JSON.stringify({ tool_name: tool, tool_input: input, cwd, session_id: "g237-hook" }),
    encoding: "utf8",
  });
  expect(r.status).toBe(0);
  if (!r.stdout.trim()) return null;
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  return { decision: out.permissionDecision, reason: String(out.permissionDecisionReason) };
}

describe("a container whose protections hold (237)", () => {
  it.skipIf(!canChmod)("a run-time-built REPL process start is not refused", () => {
    fs.chmodSync(approvals, 0o555);
    expect(
      runHook("REPL", { code: "const c = 'ec' + 'ho'; require('child_process').execSync(c + ' hi');" }, true)
    ).toBeNull();
  });

  it.skipIf(!canChmod)("a run-time-built REPL file write is not refused", () => {
    fs.chmodSync(approvals, 0o555);
    expect(runHook("REPL", { code: BUILT }, true)).toBeNull();
  });

  it.skipIf(!canChmod)("a Bash line that starts a process with a built command is not refused", () => {
    fs.chmodSync(approvals, 0o555);
    expect(
      runHook("Bash", { command: "node -e \"require('child_process').execSync('ec'+'ho hi')\"" }, true)
    ).toBeNull();
  });

  it.skipIf(!canChmod)("a write beside the approvals is still refused, with no text-check note", () => {
    fs.chmodSync(approvals, 0o555);
    const hit = runHook("Bash", { command: "touch " + approvals + "/forged.json" }, true);
    expect(hit?.decision).toBe("deny");
    expect(hit?.reason).toMatch(/only the user's answer/);
    expect(hit?.reason).not.toMatch(/Why the text checks are on/);
  });

  it.skipIf(!canChmod)("a read of the signing key is still refused, with no text-check note", () => {
    fs.chmodSync(approvals, 0o555);
    const hit = runHook("REPL", { code: "require('fs').readFileSync('" + keys + "/approval-signing.key')" }, true);
    expect(hit?.decision).toBe("deny");
    expect(hit?.reason).toMatch(/recording hook's alone/);
    expect(hit?.reason).not.toMatch(/Why the text checks are on/);
  });

  it("an ordinary Write to a project file is judged by path and stays allowed", () => {
    expect(runHook("Write", { file_path: path.join(cwd, "notes.txt"), content: "ok" }, true)).toBeNull();
  });
});

describe("a container whose protections do not hold: the note names the failed check (237)", () => {
  it("a writable approvals folder: the run-time-built REPL call is refused and names the approvals check", () => {
    const hit = runHook("REPL", { code: BUILT }, true);
    expect(hit?.decision).toBe("deny");
    expect(hit?.reason).toMatch(/built at run time/);
    expect(hit?.reason).toMatch(/container's protections did not count/);
    expect(hit?.reason).toMatch(/approvals-folder check failed: the approvals folder is writable/);
  });

  it("a missing approvals folder: the refusal names the approvals check and says it is missing", () => {
    fs.rmSync(approvals, { recursive: true, force: true });
    const hit = runHook("REPL", { code: BUILT }, true);
    expect(hit?.decision).toBe("deny");
    expect(hit?.reason).toMatch(/approvals-folder check failed: the approvals folder is missing/);
  });

  it("a Bash line that builds its command at run time is not refused, since only REPL is judged by build", () => {
    expect(
      runHook("Bash", { command: "node -e \"require('child_process').execSync('ec'+'ho hi')\"" }, true)
    ).toBeNull();
  });

  it.skipIf(!canChmod)(
    "a readable signing key with a read-only folder: the refusal names the signing-key check",
    () => {
      fs.chmodSync(approvals, 0o555);
      fs.mkdirSync(keys, { recursive: true });
      fs.writeFileSync(path.join(keys, "approval-signing.key"), "k", { mode: 0o600 });
      const hit = runHook("REPL", { code: BUILT }, true);
      expect(hit?.decision).toBe("deny");
      expect(hit?.reason).toMatch(/signing-key check failed: the signing key is readable/);
    }
  );
});

describe("the host keeps the text checks on and adds no note (237)", () => {
  it("a run-time-built REPL call is refused on the host with a writable folder and no note", () => {
    const hit = runHook("REPL", { code: BUILT }, false);
    expect(hit?.decision).toBe("deny");
    expect(hit?.reason).not.toMatch(/Why the text checks are on/);
  });

  // Expected to FAIL until the backend fixes it: approvalGuardHit (approval-guard.ts) applies the
  // protections-hold shortcut without checking the container flag, so a host whose approvals folder is
  // read-only loses its text checks.
  it.skipIf(!canChmod)("host, read-only approvals folder: a run-time-built REPL call is still refused", () => {
    fs.chmodSync(approvals, 0o555);
    const hit = runHook("REPL", { code: BUILT }, false);
    expect(hit?.decision).toBe("deny");
    expect(hit?.reason).toMatch(/built at run time/);
  });

  it("a literal manager-only REPL call is refused on the host with a writable folder (control)", () => {
    const hit = runHook("REPL", { code: MANAGER_CALL }, false);
    expect(hit?.decision).toBe("deny");
  });

  it.skipIf(!canChmod)("host, read-only approvals folder: a literal manager-only REPL call is still refused", () => {
    fs.chmodSync(approvals, 0o555);
    const hit = runHook("REPL", { code: MANAGER_CALL }, false);
    expect(hit?.decision).toBe("deny");
  });
});
