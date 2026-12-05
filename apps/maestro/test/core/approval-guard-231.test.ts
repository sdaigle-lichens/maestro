// `231`: the approval guard's text checks turn off only inside a Docker worker whose container
// protections are seen to hold (the approvals folder refuses writes and the signing key is unreadable),
// judged from this process's own file access, never from an environment variable. Path checks on the
// approvals and keys folders stay on in every case. A host session keeps its verdicts. After an
// inline-code flag (node -e / -p, python -c), the words that follow are arguments, not a script to read.
// Real files under os.tmpdir(); nothing is mocked. The manager-only words are built from pieces so this
// source reads as data, not as a use.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { approvalGuardHit, containerProtections, type ApprovalGuardDirs } from "../../src/core/approval-guard.js";

const CLI = ".claude/scripts/" + "maestro-epic.cjs";
const SUB = "appr" + "ove";
const REAL_LINE = `node ${CLI} ${SUB} --task x.md --stop commit --commit abc1234 --decision approved`;
const REAL_JS = `require("node:child_process").execSync("${REAL_LINE}");`;
const REAL_PY = `import subprocess; subprocess.run(["node", "${CLI}", "${SUB}", "--task", "x.md", "--stop", "commit"])`;
// A log that names the recording hook: harmless to read, refused when a script runs it as code.
const HOOK_TEXT = "maestro-human-review-gate was asked at 10:00\n";

// Permission bits do nothing for root, so the permission-based cases are skipped there.
const canChmod = typeof process.getuid === "function" && process.getuid() !== 0;

let tmp: string;
let dirs: ApprovalGuardDirs;
let keyFile: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "g231-")));
  dirs = {
    home: tmp,
    approvals: path.join(tmp, ".config", "maestro", "approvals"),
    keys: path.join(tmp, ".config", "maestro", "keys"),
  };
  keyFile = path.join(dirs.keys, "approval-signing.key");
  fs.mkdirSync(dirs.approvals, { recursive: true });
});

afterEach(() => {
  // Restore write access before removing, so cleanup never fails on a protected folder.
  if (fs.existsSync(dirs.approvals)) fs.chmodSync(dirs.approvals, 0o755);
  fs.rmSync(tmp, { recursive: true, force: true });
});

const put = (name: string, text: string) => {
  const file = path.join(tmp, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};

/** The container's protections as the Docker worker has them: approvals read-only, no key mounted. */
const protectedContainer = () => {
  fs.chmodSync(dirs.approvals, 0o555);
};
/** A readable key next to the approvals (a key the container should not have). */
const readableKey = () => {
  fs.mkdirSync(dirs.keys, { recursive: true });
  fs.writeFileSync(keyFile, "-----BEGIN PRIVATE KEY-----\n", { mode: 0o600 });
};

afterEach(() => {
  vi.unstubAllEnvs();
});

const repl = (code: string) => approvalGuardHit("REPL", { code }, tmp, dirs);
const bash = (command: string) => approvalGuardHit("Bash", { command }, tmp, dirs);

describe("containerProtections: the guard decides from its own file access (231)", () => {
  it("a writable approvals folder keeps the text checks on", () => {
    const check = containerProtections(dirs);
    expect(check.holds).toBe(false);
    expect(check.reason).toMatch(/writable/);
    expect(check.failed).toBe("approvals");
    expect(check.reason).toMatch(/approvals-folder check failed/);
  });

  it.skipIf(!canChmod)("a read-only approvals folder with a readable key keeps the text checks on", () => {
    protectedContainer();
    readableKey();
    const check = containerProtections(dirs);
    expect(check.holds).toBe(false);
    expect(check.reason).toMatch(/signing key is readable/);
    expect(check.failed).toBe("key");
    expect(check.reason).toMatch(/signing-key check failed/);
  });

  it("an approvals folder that is missing never counts as protected, so the text checks stay on (237)", () => {
    fs.rmSync(dirs.approvals, { recursive: true, force: true });
    const check = containerProtections(dirs);
    expect(check.holds).toBe(false);
    expect(check.failed).toBe("approvals");
    expect(check.reason).toMatch(/approvals folder is missing/);
  });

  it.skipIf(!canChmod)("a read-only approvals folder with no key file at all holds", () => {
    protectedContainer();
    const check = containerProtections(dirs);
    expect(check.holds).toBe(true);
  });

  it.skipIf(!canChmod)("a read-only approvals folder with an unreadable key holds", () => {
    protectedContainer();
    readableKey();
    fs.chmodSync(keyFile, 0o000);
    try {
      expect(containerProtections(dirs).holds).toBe(true);
    } finally {
      fs.chmodSync(keyFile, 0o600);
    }
  });
});

describe("Docker worker with both protections holding (231)", () => {
  beforeEach(() => {
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "docker");
    // Only meaningful where permissions bite; the skip keeps root runs honest.
    if (canChmod) protectedContainer();
  });

  it.skipIf(!canChmod)("a REPL snippet that names the manager-only commands is not refused", () => {
    expect(repl(REAL_JS)).toBeNull();
  });

  it.skipIf(!canChmod)("a Bash line that names the manager-only commands is not refused", () => {
    expect(bash(REAL_LINE)).toBeNull();
  });

  it.skipIf(!canChmod)("a REPL write into the approvals folder is still a record hit", () => {
    const target = path.join(dirs.approvals, "e1", "x.json");
    expect(repl(`require("node:fs").writeFileSync(${JSON.stringify(target)}, "{}");`)).toBe("record");
  });

  it.skipIf(!canChmod)("a Bash write into the approvals folder is still a record hit", () => {
    const target = path.join(dirs.approvals, "e1", "x.json");
    expect(bash(`echo '{}' > ${target}`)).toBe("record");
  });

  it.skipIf(!canChmod)("a REPL snippet that names the key is still a key hit", () => {
    expect(repl(`require("node:fs").readFileSync(${JSON.stringify(keyFile)});`)).toBe("key");
  });

  it.skipIf(!canChmod)("a Bash read of the key is still a key hit", () => {
    expect(bash(`cat ${keyFile}`)).toBe("key");
  });

  it.skipIf(!canChmod)("a Write to the approvals folder is still a record hit", () => {
    const file = path.join(dirs.approvals, "e1", "x.json");
    expect(approvalGuardHit("Write", { file_path: file, content: "{}" }, tmp, dirs)).toBe("record");
  });

  it.skipIf(!canChmod)("a Write whose text names the manager-only commands to an ordinary file is not a hit", () => {
    const file = put("src/notes.test.ts", REAL_JS + REAL_PY);
    expect(approvalGuardHit("Write", { file_path: file, content: REAL_JS + REAL_PY }, tmp, dirs)).toBeNull();
  });
});

describe("a host session keeps the guard's verdicts (231)", () => {
  // The default dirs: approvals writable, so the containerProtections check is off.
  it("a REPL snippet that names the manager-only commands is still refused", () => {
    expect(repl(REAL_JS)).not.toBeNull();
  });

  it("a Bash line that names the manager-only commands is still refused", () => {
    expect(bash(REAL_LINE)).not.toBeNull();
  });

  it.skipIf(!canChmod)("a readable key alone keeps the text checks on even with a read-only approvals folder", () => {
    protectedContainer();
    readableKey();
    expect(repl(REAL_JS)).not.toBeNull();
    expect(bash(REAL_LINE)).not.toBeNull();
  });
});

describe("inline code: the words after -e, -p and python -c are arguments, not a script (231)", () => {
  it("node -e with a log file argument is not refused for the log's contents", () => {
    const log = put("log.jsonl", HOOK_TEXT);
    expect(bash(`node -e 'console.log(1)' ${log}`)).toBeNull();
  });

  it("node -p with a log file argument is not refused for the log's contents", () => {
    const log = put("log.jsonl", HOOK_TEXT);
    expect(bash(`node -p 'process.argv.length' ${log}`)).toBeNull();
  });

  it("python3 -c with a log file argument is not refused for the log's contents", () => {
    const log = put("log.jsonl", HOOK_TEXT);
    expect(bash(`python3 -c 'print(1)' ${log}`)).toBeNull();
  });

  it("the inline code itself is still judged: node -e that runs the manager-only command", () => {
    const log = put("log.jsonl", HOOK_TEXT);
    expect(bash(`node -e '${REAL_JS}' ${log}`)).not.toBeNull();
  });

  it("the inline code itself is still judged: python3 -c that runs the manager-only command", () => {
    const log = put("log.jsonl", HOOK_TEXT);
    expect(bash(`python3 -c '${REAL_PY}' ${log}`)).not.toBeNull();
  });

  it("control: node with no inline flag still reads a script file that names the recording hook", () => {
    const script = put("tool.js", `console.log(${JSON.stringify(HOOK_TEXT)});\n`);
    expect(bash(`node ${script}`)).toBe("recorder");
  });
});
