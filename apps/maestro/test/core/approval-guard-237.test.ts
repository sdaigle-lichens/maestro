// `237`: a refusal given while the approval guard's text checks are on inside a container names which
// protection check did not count (the approvals folder or the signing key). Real files under os.tmpdir().

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  approvalGuardHit,
  approvalGuardReason,
  containerProtections,
  textChecksNote,
  type ApprovalGuardDirs,
} from "../../src/core/approval-guard.js";

const canChmod = typeof process.getuid === "function" && process.getuid() !== 0;
const BUILT = "fs.writeFileSync(path.join(os.homedir(), 'x'), '1')";

let tmp: string;
let dirs: ApprovalGuardDirs;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "g237-")));
  dirs = {
    home: tmp,
    approvals: path.join(tmp, ".config", "maestro", "approvals"),
    keys: path.join(tmp, ".config", "maestro", "keys"),
  };
  fs.mkdirSync(dirs.approvals, { recursive: true });
});

afterEach(() => {
  vi.unstubAllEnvs();
  if (fs.existsSync(dirs.approvals)) fs.chmodSync(dirs.approvals, 0o755);
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("the refusal names the check that failed (237)", () => {
  it("a writable approvals folder: the text check refuses and the note names the approvals check", () => {
    expect(approvalGuardHit("REPL", { code: BUILT }, tmp, dirs)).toBe("dynamic");
    const note = textChecksNote("REPL", dirs);
    expect(note).toMatch(/approvals-folder check failed/);
    expect(note).toMatch(/writable/);
    const text = approvalGuardReason("dynamic", note);
    expect(text).toMatch(/built at run time/);
    expect(text).toMatch(/container's protections did not count/);
    expect(text).toMatch(/approvals-folder check failed/);
  });

  it.skipIf(!canChmod)("a readable key: the note names the signing-key check", () => {
    fs.chmodSync(dirs.approvals, 0o555);
    fs.mkdirSync(dirs.keys, { recursive: true });
    fs.writeFileSync(path.join(dirs.keys, "approval-signing.key"), "k", { mode: 0o600 });
    expect(approvalGuardHit("Bash", { command: "node x.js" }, tmp, dirs)).not.toBe("key");
    const note = textChecksNote("Bash", dirs);
    expect(note).toMatch(/signing-key check failed/);
    expect(note).toMatch(/readable/);
  });

  it("an approvals folder that is missing: the note names the approvals check", () => {
    fs.rmSync(dirs.approvals, { recursive: true, force: true });
    expect(textChecksNote("REPL", dirs)).toMatch(/approvals-folder check failed: the approvals folder is missing/);
  });

  it.skipIf(!canChmod)("a host (no docker runtime) with protections that look held keeps every text check on", () => {
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "");
    fs.chmodSync(dirs.approvals, 0o555);
    expect(containerProtections(dirs).holds).toBe(true);
    expect(approvalGuardHit("REPL", { code: BUILT }, tmp, dirs)).toBe("dynamic");
    const cli = ".claude/scripts/" + "maestro-epic.cjs " + "appr" + "ove --task x.md";
    expect(approvalGuardHit("REPL", { code: `require("node:child_process").execSync("node ${cli}")` }, tmp, dirs)).toBe(
      "command"
    );
    expect(approvalGuardHit("Bash", { command: `node ${cli}` }, tmp, dirs)).toBe("command");
    expect(approvalGuardHit("Monitor", { command: `node ${cli}` }, tmp, dirs)).toBe("command");
  });

  it.skipIf(!canChmod)("protections hold: there is no note and the run-time path is not refused", () => {
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "docker");
    fs.chmodSync(dirs.approvals, 0o555);
    expect(containerProtections(dirs).holds).toBe(true);
    expect(textChecksNote("REPL", dirs)).toBe("");
    expect(approvalGuardHit("REPL", { code: BUILT }, tmp, dirs)).toBeNull();
  });

  it("a file tool is judged by path alone: no note", () => {
    expect(textChecksNote("Write", dirs)).toBe("");
  });

  it("a refusal without a note reads as before", () => {
    expect(approvalGuardReason("key")).toBe(
      "Maestro approval guard: the approval signing key is the recording hook's alone: no session reads or writes it. Do not work around this."
    );
  });
});
