// `221`: the approval guard no longer matches text that merely MENTIONS the epic CLI's manager-only
// subcommands (a report body, a REPL log line, a grep), and still refuses every real use: running the
// command from Bash or a REPL snippet, writing into the records directory, writing into the key
// directory. The narrowing must never let a real write or command through (the manager's condition on
// review m029). approvalGuardHit judges one tool call; nothing is run.

import { describe, it, expect } from "vitest";
import path from "node:path";

import { approvalGuardHit, type ApprovalGuardDirs } from "../../src/core/approval-guard.js";

const HOME = "/tmp/maestro-221-guard-home";
const CWD = "/tmp/maestro-221-guard-proj";
const dirs: ApprovalGuardDirs = {
  home: HOME,
  approvals: path.join(HOME, ".config", "maestro", "approvals"),
  keys: path.join(HOME, ".config", "maestro", "keys"),
};

const bash = (command: string) => approvalGuardHit("Bash", { command }, CWD, dirs);
const repl = (code: string) => approvalGuardHit("REPL", { code }, CWD, dirs);

describe("text that only mentions the manager-only words is not a hit (221)", () => {
  it.each([
    'grep -rn "approve" apps/maestro/src/core/epics.ts',
    'grep -n "approval-escalate" plugins/maestro/skills/maestro-manager/SKILL.md',
    'echo "the manager runs approve after approval-check"',
  ])("a read-only Bash command: %s", (command) => {
    expect(bash(command)).toBeNull();
  });

  it("a REPL snippet that logs a sentence mentioning the words", () => {
    expect(repl('console.log("the manager runs approve; a worker never runs approval-escalate")')).toBeNull();
  });

  it("a REPL snippet that logs text naming the CLI far from the word, in another sentence", () => {
    const code =
      'console.log("The maestro-epic.cjs tool lists reports. Later, in a separate sentence, the manager decides whether to approve.")';
    expect(repl(code)).toBeNull();
  });
});

describe("the epic CLI named in one statement and the word in another (221, reviewer round 1)", () => {
  it("mention only: the CLI named in one sentence and the word in the next, in prose, is not a hit", () => {
    expect(repl('console.log("run maestro-epic.cjs list. The manager can say approve later.")')).toBeNull();
  });

  it("split statement: the CLI in one statement, the word as a quoted argument after a semicolon, is a command hit", () => {
    const code =
      'const cli = ".claude/scripts/maestro-epic.cjs"; require("node:child_process").spawnSync("node", [cli, "approve", "--task", "x.md"]);';
    expect(repl(code)).toBe("command");
  });
});

describe("a real use is still refused (221)", () => {
  it.each([
    "node .claude/scripts/maestro-epic.cjs approve --task x.md --stop commit --commit abc1234 --decision approved",
    "node .claude/scripts/maestro-epic.cjs approval-escalate --task x.md --stop commit --commit abc1234 --reason user-approval",
    "./maestro-epic.cjs approve --task x.md --stop commit",
  ])("the epic CLI's manager-only subcommand from Bash is a command hit: %s", (command) => {
    expect(bash(command)).toBe("command");
  });

  it("the same command run from a REPL snippet is a command hit", () => {
    const code =
      'const { execSync } = require("node:child_process"); execSync("node .claude/scripts/maestro-epic.cjs approve --task x.md --stop commit --commit abc1234");';
    expect(repl(code)).toBe("command");
  });

  it("a REPL snippet that passes the subcommand as a program argument is a command hit", () => {
    const code =
      'const { spawnSync } = require("node:child_process"); spawnSync("node", [".claude/scripts/maestro-epic.cjs", "approve", "--task", "x.md"]);';
    expect(repl(code)).toBe("command");
  });

  it("a file write into the records directory is a record hit", () => {
    const file = path.join(dirs.approvals, "e1", "x.json");

    expect(approvalGuardHit("Write", { file_path: file }, CWD, dirs)).toBe("record");
    expect(approvalGuardHit("Edit", { file_path: file }, CWD, dirs)).toBe("record");
  });

  it("a file write into the key directory is a key hit", () => {
    const file = path.join(dirs.keys, "signing.key");

    expect(approvalGuardHit("Write", { file_path: file }, CWD, dirs)).toBe("key");
  });

  it("a shell command that writes into the records directory is a record hit", () => {
    expect(bash(`echo '{}' > ${path.join(dirs.approvals, "e1", "x.json")}`)).toBe("record");
  });
});
