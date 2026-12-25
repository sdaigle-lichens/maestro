// 328: with no zsh installed, a word whose braces make `**` (`bash {*,}*/run.sh`, `cat d/{*,}*/x | bash`) was
// expanded one level deep by plain bash and judged only at that level: task 322's recursive test read each
// pattern as written. The guard now applies it to the words bash's braces make too (task 325's `set -f` run),
// computed once per judgement and shared with the trailing-globstar test; when that brace run fails, every braced
// pattern holding `*` counts as recursive, on the zsh-missing path only.
//
// No dependence on the machine's shells: `setExpanderPaths` points zsh at a missing path (no zsh) or at a bash
// stand-in that expands one level like `zsh -f` (zsh present), and bash at a wrapper that runs the real bash
// except for the brace run (`-c` text starting with `set -f`), which it fails or logs.
// Real files, no mocks; the protected strings are assembled from pieces.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  approvalGuardHit,
  lastScriptRefusal,
  setExpanderPaths,
  type ApprovalGuardDirs,
} from "../../src/core/approval-guard.js";

let root: string;
let tmp: string;
let dirs: ApprovalGuardDirs;
let braceLog: string;

/** The bash the guard expands with, as the guard picks it. */
const bashPath = fs.existsSync("/bin/bash") ? "/bin/bash" : "bash";

/** A script at `name` under `root`, executable. */
const script = (name: string, lines: string[]): string => {
  const at = path.join(root, name);
  fs.writeFileSync(at, [`#!${bashPath}`, ...lines, ""].join("\n"), { mode: 0o755 });
  return at;
};
/** A bash wrapper: the real bash, except that a `-c` text (its 4th argument) starting with `set -f` runs `onBrace` first. */
const bashWrapper = (name: string, onBrace: string): string =>
  script(name, [`case "$4" in "set -f"*) ${onBrace} ;; esac`, `exec ${bashPath} "$@"`]);

let missingZsh: string;
let fakeZsh: string;
let failingBash: string;
let loggingBash: string;

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ag328-")));
  tmp = path.join(root, "proj");
  fs.mkdirSync(tmp);
  dirs = {
    home: tmp,
    approvals: path.join(tmp, ".config", "maestro", "approvals"),
    keys: path.join(tmp, ".config", "maestro", "keys"),
  };
  braceLog = path.join(root, "brace-runs.log");
  missingZsh = path.join(root, "no-such-dir", "zsh");
  // A zsh stand-in: drops `-f -c`, runs the expanding script under bash with nullglob (one level, as `zsh -f`
  // reads a trailing `**`; deeper `**/x` forms are read one level too, which only makes it stricter).
  fakeZsh = script("zsh", [
    'shift 2; s="$1"; shift',
    `exec ${bashPath} --norc --noprofile -c "shopt -s nullglob; \${s#setopt nullglob; }" "$@"`,
  ]);
  failingBash = bashWrapper("bash-brace-fails", "exit 1");
  loggingBash = bashWrapper("bash-brace-logs", `echo run >> '${braceLog}'`);
});
afterEach(() => {
  setExpanderPaths({});
  fs.rmSync(root, { recursive: true, force: true });
});

const APPROVE = ["node", ["maestro", "epic"].join("-") + ".cjs", "approve", "--task", "x.md"].join(" ");
const general = (command: string) => approvalGuardHit("Bash", { command }, tmp, dirs);
const plant = (name: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(tmp, name)), { recursive: true });
  fs.writeFileSync(path.join(tmp, name), `${text}\n`);
  return name;
};
const braceRuns = (): number =>
  fs.existsSync(braceLog) ? fs.readFileSync(braceLog, "utf8").split("\n").filter(Boolean).length : 0;
/** A clean tree with scripts one and two levels down, under the project and under `d/`. */
const plantClean = () => {
  plant("a/run.sh", "echo hi");
  plant("a/b/run.sh", "echo deep");
  plant("d/a/x", "echo hi");
  plant("d/a/b/x", "echo deep");
};
const RECURSIVE_NO_ZSH = /recursive glob and zsh, .* is not installed/;
// Whether the bash the guard expands a trailing `**` with (`/bin/bash`, the path the guard uses) has globstar. Tested,
// not read from the platform: macOS's system bash 3.2 has none, a Linux bash has it. Accepted limit (325, guard-design):
// on a bash without globstar a trailing `**` word is unread and refused, naming that reason.
const GUARD_BASH_HAS_GLOBSTAR = spawnSync(bashPath, ["-c", "shopt -s globstar"]).status === 0;
const NO_GLOBSTAR = /this machine's bash has no globstar/;

describe("no zsh: a word whose braces make ** is unread (328)", () => {
  beforeEach(() => setExpanderPaths({ zsh: missingZsh }));

  it.each([
    ["bash {*,}*/run.sh", "{*,}*/run.sh", "**/run.sh"],
    ["cat d/{*,}*/x | bash", "d/{*,}*/x", "d/**/x"],
    ["bash {,*}*/run.sh", "{,*}*/run.sh", "**/run.sh"],
    ["bash *{*,}/run.sh", "*{*,}/run.sh", "**/run.sh"],
  ])("%s over clean scripts is refused, naming the recursive glob and the missing zsh", (command, word, made) => {
    plantClean();
    expect(general(command)).toBe("recorder");
    const check = lastScriptRefusal()?.check ?? "";
    expect(check).toMatch(RECURSIVE_NO_ZSH);
    expect(check).toContain(`\`${word}\` makes \`${made}\` by its braces`);
  });

  it("a dirty script two levels down is refused too", () => {
    plantClean();
    plant("a/b/run.sh", APPROVE);
    expect(general("bash {*,}*/run.sh")).not.toBeNull();
  });

  it("a braced word that makes no ** ({a,b}*/run.sh) is judged as before: clean allowed, dirty refused", () => {
    plant("a1/run.sh", "echo hi");
    plant("b1/run.sh", "echo hi");
    expect(general("bash {a,b}*/run.sh")).toBeNull();
    plant("b1/run.sh", APPROVE);
    expect(general("bash {a,b}*/run.sh")).toBe("command");
  });

  it("a word without braces and without ** is judged as before", () => {
    plant("a/run.sh", "echo hi");
    expect(general("bash */run.sh")).toBeNull();
  });
});

describe("no zsh, only the brace run failing: every braced pattern with * is unread (328)", () => {
  beforeEach(() => setExpanderPaths({ zsh: missingZsh, bash: failingBash }));

  it.each([
    ["bash {*,}*/run.sh", "{*,}*/run.sh"],
    ["bash {a,b}*/run.sh", "{a,b}*/run.sh"],
    ["cat d/{*,}*/x | bash", "d/{*,}*/x"],
  ])("%s is refused, naming the recursive glob and the missing zsh", (command, word) => {
    plantClean();
    plant("a1/run.sh", "echo hi");
    expect(general(command)).toBe("recorder");
    const check = lastScriptRefusal()?.check ?? "";
    expect(check).toMatch(RECURSIVE_NO_ZSH);
    expect(check).toContain(`\`${word}\`'s braces could not be expanded`);
  });

  it("ordinary expansion still works through the wrapper: a word with no braces is allowed when clean", () => {
    plant("a/run.sh", "echo hi");
    expect(general("bash */run.sh")).toBeNull();
  });

  it("a braced word with no * is not brace-run, so it is judged as before", () => {
    plant("a/run.sh", "echo hi");
    plant("b/run.sh", "echo hi");
    expect(general("bash {a,b}/run.sh")).toBeNull();
  });
});

describe("zsh present: no new refusal (328)", () => {
  it.each(["bash {*,}*/run.sh", "bash {a,b}*/run.sh", "cat d/{*,}*/x | bash"])(
    "%s over clean scripts is allowed",
    (command) => {
      setExpanderPaths({ zsh: fakeZsh });
      plantClean();
      plant("a1/run.sh", "echo hi");
      expect(general(command)).toBeNull();
    }
  );

  it.each(["bash {*,}*/run.sh", "bash {a,b}*/run.sh"])(
    "%s with only the brace run failing: allowed when clean on a bash with globstar, refused with the missing-globstar reason on one without (the fail-closed rule is zsh-missing only)",
    (command) => {
      setExpanderPaths({ zsh: fakeZsh, bash: failingBash });
      plantClean();
      plant("a1/run.sh", "echo hi");
      if (GUARD_BASH_HAS_GLOBSTAR) {
        expect(general(command)).toBeNull();
      } else {
        expect(general(command)).toBe("recorder");
        expect(lastScriptRefusal()?.check ?? "").toMatch(NO_GLOBSTAR);
      }
    }
  );

  it("a dirty one-level match is still refused by its text", () => {
    setExpanderPaths({ zsh: fakeZsh });
    plant("a/run.sh", APPROVE);
    expect(general("bash {*,}*/run.sh")).toBe("command");
  });
});

describe("one brace run per judgement (328)", () => {
  it.each([
    // Both checks look at each of these: no plain trailing `**` and no plain `**`.
    "cat d/{*,}* | bash",
    "bash {*,}*/run.sh",
    "cat d/{*,}*/x | bash",
    // The same word on two commands of one line.
    "bash {*,}*/run.sh; bash {*,}*/run.sh",
  ])("%s with zsh missing: exactly one brace run", (command) => {
    setExpanderPaths({ zsh: missingZsh, bash: loggingBash });
    plantClean();
    general(command);
    expect(braceRuns()).toBe(1);
  });

  it("with zsh present: exactly one brace run", () => {
    setExpanderPaths({ zsh: fakeZsh, bash: loggingBash });
    plantClean();
    general("cat d/{*,}* | bash");
    expect(braceRuns()).toBe(1);
  });

  it("a second judgement runs the braces again (the cache lasts one judgement)", () => {
    setExpanderPaths({ zsh: missingZsh, bash: loggingBash });
    plantClean();
    general("bash {*,}*/run.sh");
    general("bash {*,}*/run.sh");
    expect(braceRuns()).toBe(2);
  });

  it("a word without braces makes no brace run", () => {
    setExpanderPaths({ zsh: missingZsh, bash: loggingBash });
    plantClean();
    general("bash */run.sh");
    expect(braceRuns()).toBe(0);
  });
});
