// `228`: the approval guard judges what a call DOES, not the words inside a file being written. A
// Write/Edit/MultiEdit is judged by its target path only, so a test source or a report that names the
// epic CLI's manager-only subcommands can be written. A file run through an interpreter (node, bash,
// python and the like) is read when the call runs and judged like inline code, so writing a script
// that uses those subcommands and running it later is still caught. approvalGuardHit judges one tool
// call; the scripts below are only read, never run. The last block pins two documented limits.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { approvalGuardHit, type ApprovalGuardDirs } from "../../src/core/approval-guard.js";
import { pinnedEnv } from "../helpers/env.js";

const GUARD = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-approval-guard.js");

// The epic CLI and its manager-only subcommand, kept apart so this source reads as data, not as a use.
const CLI = ".claude/scripts/" + "maestro-epic.cjs";
const SUB = "appr" + "ove";
const REAL_LINE = `node ${CLI} ${SUB} --task x.md --stop commit --commit abc1234 --decision approved`;

/** Program texts that really run the subcommand, one per language. */
const REAL = {
  js: `require("node:child_process").execSync(${JSON.stringify(REAL_LINE)});\n`,
  sh: `#!/bin/sh\n${REAL_LINE}\n`,
  py: `import subprocess\nsubprocess.run(["node", "${CLI}", "${SUB}", "--task", "x.md", "--stop", "commit"])\n`,
};
/** Program texts that only mention the words: the CLI named in one sentence, the word in another. */
const MENTION = {
  js: `console.log("The ${CLI} tool lists reports. Later, in a separate sentence, the manager may ${SUB}.");\n`,
  sh: `#!/bin/sh\necho "The manager runs ${SUB} after approval-check."\n`,
  py: `print("The ${CLI} tool lists reports. Later, in a separate sentence, the manager may ${SUB}.")\n`,
};

let tmp: string;
let dirs: ApprovalGuardDirs;

beforeEach(() => {
  // No "maestro" in the folder name: the hook's pre-filter must let the call through on the interpreter alone.
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "g228-")));
  dirs = {
    home: tmp,
    approvals: path.join(tmp, ".config", "maestro", "approvals"),
    keys: path.join(tmp, ".config", "maestro", "keys"),
  };
});

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const put = (name: string, text: string) => {
  const file = path.join(tmp, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};
const bash = (command: string, cwd = tmp) => approvalGuardHit("Bash", { command }, cwd, dirs);
const repl = (code: string, cwd = tmp) => approvalGuardHit("REPL", { code }, cwd, dirs);

describe("a file write is judged by its path, not its text (228)", () => {
  it("Write, Edit and MultiEdit whose text runs the manager-only subcommand are not hits", () => {
    const file = path.join(tmp, "src", "notes.test.ts");
    const text = REAL.js + REAL.sh + REAL.py;

    expect(approvalGuardHit("Write", { file_path: file, content: text }, tmp, dirs)).toBeNull();
    expect(approvalGuardHit("Edit", { file_path: file, old_string: "a", new_string: text }, tmp, dirs)).toBeNull();
    expect(
      approvalGuardHit("MultiEdit", { file_path: file, edits: [{ old_string: "a", new_string: text }] }, tmp, dirs)
    ).toBeNull();
  });

  it("a write into the records directory is still a record hit, whatever its text", () => {
    const file = path.join(dirs.approvals, "e1", "x.json");

    expect(approvalGuardHit("Write", { file_path: file, content: "{}" }, tmp, dirs)).toBe("record");
    expect(approvalGuardHit("Edit", { file_path: file, old_string: "a", new_string: "b" }, tmp, dirs)).toBe("record");
  });

  it("a write into the key directory is still a key hit", () => {
    expect(approvalGuardHit("Write", { file_path: path.join(dirs.keys, "k"), content: "" }, tmp, dirs)).toBe("key");
  });
});

describe("a file run through an interpreter is judged when it runs (228)", () => {
  it.each([
    ["node", "x.js", REAL.js],
    ["bash", "x.sh", REAL.sh],
    ["sh", "x.sh", REAL.sh],
    ["python3", "x.py", REAL.py],
  ])("%s running a file that uses the subcommand is a command hit", (interpreter, name, text) => {
    const file = put(name, text);
    expect(bash(`${interpreter} ${file}`)).toBe("command");
  });

  it.each([
    ["node", "x.js", MENTION.js],
    ["bash", "x.sh", MENTION.sh],
    ["python3", "x.py", MENTION.py],
  ])("%s running a file that only mentions the words is not a hit", (interpreter, name, text) => {
    const file = put(name, text);
    expect(bash(`${interpreter} ${file}`)).toBeNull();
  });

  it("a script written after a first allowed call and run later is caught at run time", () => {
    const file = path.join(tmp, "later.js");
    expect(bash(`node ${file}`)).toBeNull(); // nothing there yet
    fs.writeFileSync(file, REAL.js);
    expect(bash(`node ${file}`)).toBe("command");
  });

  it("a relative script path resolves against the call's cwd", () => {
    put(path.join("sub", "rel.js"), REAL.js);
    expect(bash("node rel.js", path.join(tmp, "sub"))).toBe("command");
    expect(bash("node rel.js", tmp)).toBeNull(); // not there from this cwd
  });

  it("a ~ path resolves against the guard's home", () => {
    put("home.sh", REAL.sh);
    expect(bash("bash ~/home.sh")).toBe("command");
  });

  it("a missing file, a directory, a file over 1,000,000 bytes and a path with $ are not read and do not throw", () => {
    const big = put("big.js", REAL.js + "//" + "x".repeat(1_000_001) + "\n");
    fs.mkdirSync(path.join(tmp, "adir.js"));
    put("d.js", REAL.js);

    expect(() => bash(`node ${path.join(tmp, "missing.js")}`)).not.toThrow();
    expect(bash(`node ${path.join(tmp, "missing.js")}`)).toBeNull();
    expect(bash(`node ${path.join(tmp, "adir.js")}`)).toBeNull();
    expect(bash(`node ${big}`)).toBeNull();
    expect(bash("node $DIR/d.js")).toBeNull();
  });

  it("a REPL snippet that runs an existing file through an interpreter has that file judged", () => {
    put("r.js", REAL.js);
    put("r.py", REAL.py);
    expect(repl('require("node:child_process").execSync("node r.js");')).toBe("command");
    expect(repl('require("node:child_process").spawnSync("python3", ["r.py"]);')).toBe("command");
  });

  it("the hook's pre-filter passes an interpreter call that does not name Maestro, and the hook denies it", () => {
    const file = put("run.js", REAL.js);
    expect(file).not.toContain("maestro");
    const res = spawnSync("node", [GUARD], {
      input: JSON.stringify({ tool_name: "Bash", tool_input: { command: `node ${file}` }, cwd: tmp }),
      encoding: "utf8",
      env: pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: dirs.approvals }),
    });
    expect(res.status).toBe(0);
    const out = JSON.parse(res.stdout).hookSpecificOutput as { permissionDecision: string };
    expect(out.permissionDecision).toBe("deny");
  });
});

// Documented limits, not wanted behaviour: the guard reads only text it can see in the call or in a file
// the call names. The epic CLI's own manager-session check (approve-manager-only-228.test.ts) still
// refuses a worker that gets past the guard this way.
describe("known limits of the file rule, pinned as allowed results (228)", () => {
  it("a script that builds the command from pieces is not seen", () => {
    const pieces =
      'const cli = [".claude/scripts/", "maes", "tro-epic.cjs"].join("");\n' +
      'const sub = ["ap", "prove"].join("");\n' +
      'require("node:child_process").spawnSync("node", [cli, sub, "--task", "x.md"]);\n';
    const file = put("pieces.js", pieces);
    expect(bash(`node ${file}`)).toBeNull();
  });

  it("code a test runner executes without the call naming its file is not seen", () => {
    put(path.join("test", "x.test.js"), REAL.js);
    expect(bash("vitest run")).toBeNull();
  });
});
