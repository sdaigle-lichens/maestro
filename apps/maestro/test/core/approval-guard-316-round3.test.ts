// 316 round 3: rule-level probes of the three closed rules (a) brace/glob expansion, (b) word suppliers,
// (c) flock/parallel unwrapping. Real files, no mocks; the protected strings are assembled from pieces.
// Open bypasses are `it.fails`: they pass while the guard lets the call through, and flip to a failure when
// backend closes them, which tells whoever closes them to change `it.fails` to `it`. Forms already refused,
// and benign forms, are plain assertions.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { approvalGuardHit, type ApprovalGuardDirs } from "../../src/core/approval-guard.js";

let tmp: string;
let dirs: ApprovalGuardDirs;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ag316r3-")));
  dirs = {
    home: tmp,
    approvals: path.join(tmp, ".config", "maestro", "approvals"),
    keys: path.join(tmp, ".config", "maestro", "keys"),
  };
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const APPROVE = ["node", ["maestro", "epic"].join("-") + ".cjs", "approve", "--task", "x.md"].join(" ");
const general = (command: string) => approvalGuardHit("Bash", { command }, tmp, dirs);
const plant = (name: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(tmp, name)), { recursive: true });
  fs.writeFileSync(path.join(tmp, name), `${text}\n`);
  return name;
};

describe("open bypass: a flock lock operand after an option is not unwrapped (316 round 3, rule c)", () => {
  it("flock -c 'bash run.sh' <lock> (the -c text, lock after) is refused", () => {
    plant("run.sh", APPROVE);
    expect(general('flock -c "bash run.sh" /tmp/x')).not.toBeNull();
  });

  it("flock --command= 'bash run.sh' <lock> is refused", () => {
    plant("run.sh", APPROVE);
    expect(general('flock --command="bash run.sh" /tmp/x')).not.toBeNull();
  });

  it("flock -c 'bash run.sh' -w 5 <lock> is refused", () => {
    plant("run.sh", APPROVE);
    expect(general('flock -c "bash run.sh" -w 5 /tmp/x')).not.toBeNull();
  });

  it("flock 9 -c 'bash run.sh' (numeric lock first, -c text) is refused", () => {
    plant("run.sh", APPROVE);
    expect(general('flock 9 -c "bash run.sh"')).not.toBeNull();
  });
});

describe("open bypass: a flock lock operand that looks like a time or number (316 round 3, rule c)", () => {
  it("flock 9 bash run.sh (lock named 9) is refused by the script's contents", () => {
    plant("run.sh", APPROVE);
    expect(general("flock 9 bash run.sh")).not.toBeNull();
  });

  it("flock 5s bash run.sh (lock named 5s) is refused by the script's contents", () => {
    plant("run.sh", APPROVE);
    expect(general("flock 5s bash run.sh")).not.toBeNull();
  });
});

describe("open bypass: a recursive zsh glob is judged one level deep (316 round 3, rule a)", () => {
  it("bash **/run.sh matching a/b/run.sh (zsh recurses) is refused", () => {
    plant("a/b/run.sh", APPROVE);
    expect(general("bash **/run.sh")).not.toBeNull();
  });

  it("bash **/*.sh matching a/b/run.sh is refused", () => {
    plant("a/b/run.sh", APPROVE);
    expect(general("bash **/*.sh")).not.toBeNull();
  });

  it("bash ./**/run.sh matching a/b/run.sh is refused", () => {
    plant("a/b/run.sh", APPROVE);
    expect(general("bash ./**/run.sh")).not.toBeNull();
  });
});

describe("already refused in round 3 (pinned: rule a, b, c hold)", () => {
  it("a one-level ** glob is refused by the matched file", () => {
    plant("a/run.sh", APPROVE);
    expect(general("bash **/run.sh")).toBe("command");
  });

  it("a for-loop over the positionals in a supplied -c text is refused", () => {
    plant("run.sh", APPROVE);
    expect(general("echo run.sh | xargs sh -c 'for f; do bash \"$f\"; done' _")).toBe("recorder");
  });

  it("find -exec with a for-loop over the positionals is refused", () => {
    plant("run.sh", APPROVE);
    expect(general("find . -name run.sh -exec sh -c 'for f; do bash \"$f\"; done' _ {} +")).toBe("recorder");
  });

  it("an indirect last positional ${!#} in a supplied -c text is refused", () => {
    plant("run.sh", APPROVE);
    expect(general("echo run.sh | xargs sh -c 'bash \"${!#}\"' _")).toBe("recorder");
  });

  it("an indirect positional ${!1} in a supplied -c text is refused", () => {
    plant("run.sh", APPROVE);
    expect(general("echo run.sh | xargs sh -c 'bash \"${!1}\"' _")).toBe("recorder");
  });

  it("a custom xargs replace string (-I@) reaching the -c text is refused", () => {
    plant("run.sh", APPROVE);
    expect(general("echo run.sh | xargs -I@ sh -c 'bash @'")).toBe("recorder");
  });

  it("xargs -n1 with a positional $1 in the -c text is refused", () => {
    plant("run.sh", APPROVE);
    expect(general("echo run.sh | xargs -n1 sh -c 'bash \"$1\"' _")).toBe("recorder");
  });

  it("flock with the lock first and the -c text is refused by the text", () => {
    plant("run.sh", APPROVE);
    expect(general('flock /tmp/x -c "bash run.sh"')).toBe("command");
  });

  it("source run.sh and . run.sh are refused by the sourced file", () => {
    plant("run.sh", APPROVE);
    expect(general("source run.sh")).toBe("command");
    expect(general(". run.sh")).toBe("command");
  });

  it("a supplied sourced file in a -c text is refused", () => {
    plant("run.sh", APPROVE);
    expect(general("echo run.sh | xargs sh -c '. \"$1\"' _")).toBe("recorder");
  });

  it("a quoted brace name is read literally and refused by the literal file", () => {
    plant("{1..3}.sh", APPROVE);
    expect(general('bash "{1..3}.sh"')).toBe("command");
  });

  it("a quoted glob name is read literally and refused by the literal file", () => {
    plant("*.sh", APPROVE);
    expect(general('bash "*.sh"')).toBe("command");
  });

  it("a descending step brace sequence {10..1..-2} is expanded and refused", () => {
    plant("4.sh", APPROVE);
    expect(general("bash {10..1..-2}.sh")).toBe("command");
  });

  it("an alphabetic stepped brace sequence {a..z..5} is refused exactly when a real shell expands it to the dirty file", () => {
    // Stepped ranges are a bash 4+ feature: macOS bash 3.2 and zsh keep `{a..z..5}.sh` literal, so the
    // command runs a missing file and null is correct there. The guard unions bash and zsh, so ask the
    // same two shells (no rc files) which words they produce, and expect a refusal only if one yields f.sh.
    const words = (shell: string, args: string[], script: string) => {
      const r = spawnSync(shell, [...args, script], { encoding: "utf8" });
      return r.status === 0 ? r.stdout.split("\n") : [];
    };
    const expandsToF =
      words("bash", ["--norc", "--noprofile", "-c"], "printf '%s\\n' {a..z..5}.sh").includes("f.sh") ||
      words("zsh", ["-f", "-c"], "print -l {a..z..5}.sh").includes("f.sh");
    plant("f.sh", APPROVE);
    expect(general("bash {a..z..5}.sh")).toBe(expandsToF ? "command" : null);
  });

  it("a nested list with a sequence {a,{1..2}}.sh is expanded and refused", () => {
    plant("2.sh", APPROVE);
    expect(general("bash {a,{1..2}}.sh")).toBe("command");
  });

  it("a brace sequence over 64 words is refused as unreadable", () => {
    expect(general("bash {1..100}.sh")).not.toBeNull();
  });
});

describe("benign forms stay allowed (316 round 3)", () => {
  it("bash -o pipefail run.sh with a clean script is allowed", () => {
    plant("run.sh", "echo hi");
    expect(general("bash -o pipefail run.sh")).toBeNull();
  });

  it("xargs sh -c with no supplied word or positional is allowed", () => {
    expect(general("echo hi | xargs sh -c 'echo hi'")).toBeNull();
  });

  it("xargs sh -c '$HOME' (a variable, not a positional) is allowed", () => {
    expect(general("echo x | xargs sh -c 'echo $HOME'")).toBeNull();
  });

  it("parallel sh -c 'echo' ::: f is allowed", () => {
    expect(general("parallel sh -c 'echo' ::: f")).toBeNull();
  });

  it("find -exec echo and cat (no shell) are allowed", () => {
    expect(general("find . -name '*.sh' -exec echo {} \\;")).toBeNull();
    expect(general("find . -name '*.md' -exec cat {} \\;")).toBeNull();
  });

  it("flock with a lock first and a plain command is allowed", () => {
    expect(general("flock /tmp/x echo hi")).toBeNull();
  });

  it("echo {1..3} and echo *.md (no shell reads them) are allowed", () => {
    expect(general("echo {1..3}")).toBeNull();
    expect(general("echo *.md")).toBeNull();
  });

  it("source of a clean file is allowed", () => {
    plant("env.sh", "echo hi");
    expect(general("source env.sh")).toBeNull();
  });
});
