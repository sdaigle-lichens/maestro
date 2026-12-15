// 316 round 4: the real-shell expansion, the missing-script rule, the wrapper scan and the refusal's
// workaround. Real files and the real `bash`/`zsh`, no mocks; the protected strings are assembled from pieces.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import {
  approvalGuardHit,
  approvalGuardReason,
  lastScriptRefusal,
  type ApprovalGuardDirs,
} from "../../src/core/approval-guard.js";

let tmp: string;
let dirs: ApprovalGuardDirs;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ag316r4-")));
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
const hasZsh = spawnSync("zsh", ["-f", "-c", "true"]).status === 0;

describe("a glob or brace script word is expanded by the real shell (316 round 4)", () => {
  it("bash scripts/*.sh with clean scripts is allowed", () => {
    plant("scripts/a.sh", "echo a");
    plant("scripts/b.sh", "echo b");
    expect(general("bash scripts/*.sh")).toBeNull();
  });

  it("bash scripts/*.sh with one dirty script is refused", () => {
    plant("scripts/a.sh", "echo a");
    plant("scripts/b.sh", APPROVE);
    expect(general("bash scripts/*.sh")).toBe("command");
  });

  it("node {a,b}.js with clean files is allowed", () => {
    plant("a.js", "console.log(1)");
    plant("b.js", "console.log(2)");
    expect(general("node {a,b}.js")).toBeNull();
  });

  it("node {a,b}.js with a dirty second file is refused", () => {
    plant("a.js", "console.log(1)");
    plant("b.js", `require("child_process").execSync("${APPROVE}");`);
    expect(general("node {a,b}.js")).toBe("command");
  });

  it.runIf(hasZsh)("zsh's ** reaches a deep dirty script: bash **/run.sh is refused", () => {
    plant("a/b/c/run.sh", APPROVE);
    expect(general("bash **/run.sh")).toBe("command");
  });

  it.runIf(hasZsh)("zsh's ** over clean deep scripts is allowed", () => {
    plant("a/b/c/run.sh", "echo ok");
    expect(general("bash **/run.sh")).toBeNull();
  });

  it("a program word the shell expands is judged as the program it names", () => {
    plant("run.sh", APPROVE);
    expect(general("/bin/ba?h run.sh")).toBe("command");
  });
});

describe("a pattern the guard never hands to a shell is refused without spawning (316 round 4)", () => {
  it.each([
    ["a command substitution", "bash '*$(touch pwned)'"],
    ["a backtick substitution", "bash '*`touch pwned`'"],
    ["a separator in a quoted pattern", 'bash "*;touch pwned"'],
  ])("%s is refused and runs nothing", (_name, command) => {
    expect(general(command)).toBe("recorder");
    expect(fs.existsSync(path.join(tmp, "pwned"))).toBe(false);
  });

  it("an extglob word is refused with the pattern workaround", () => {
    plant("run.sh", "echo ok");
    expect(general("bash @(run).sh")).toBe("recorder");
    expect(lastScriptRefusal()?.fix).toMatch(/run the script by its plain path/);
  });

  it("an expansion past 64 words is refused", () => {
    expect(general("bash {1..100}.sh")).toBe("recorder");
  });
});

describe("a missing script that the line may create first is refused, naming the workaround (316 round 4)", () => {
  it("cp ... && bash run.sh with run.sh missing is refused with the two-call message", () => {
    plant("src.sh", "echo ok");
    expect(general("cp src.sh run.sh && bash run.sh")).toBe("recorder");
    const refusal = lastScriptRefusal();
    expect(refusal?.check).toMatch(/cannot read the script/);
    expect(refusal?.fix).toMatch(/the script does not exist yet; create it in one call and run it in a separate call/);
    const reason = approvalGuardReason("recorder", "", refusal);
    expect(reason).toMatch(/To go on without the user: the script does not exist yet; create it in one call/);
    expect(reason).not.toMatch(/Do not work around this/);
  });

  it("a creator outside any list (gunzip) is refused too", () => {
    expect(general("gunzip run.sh.gz && bash run.sh")).toBe("recorder");
  });

  it("a redirection that writes the script is refused", () => {
    expect(general("echo hi > run.sh; bash run.sh")).toBe("recorder");
  });

  it("a missing script alone on the line runs nothing and is allowed", () => {
    expect(general("bash missing.sh")).toBeNull();
  });
});

describe("a shell behind any wrapper is found by the later-word scan (316 round 4)", () => {
  it.each([
    "ionice -c 3 bash run.sh",
    "chrt 10 bash run.sh",
    "taskset -c 0 bash run.sh",
    "chronic bash run.sh",
    "unbuffer bash run.sh",
    "doas bash run.sh",
    "firejail --quiet bash run.sh",
    "flock /tmp/x bash run.sh",
    "flock -w 5 /tmp/x bash run.sh",
    "flock -s -n /tmp/x bash run.sh",
    "flock 9 bash run.sh",
    "flock /tmp/x -c 'bash run.sh'",
    "flock -c 'bash run.sh' /tmp/x",
    "flock --command='bash run.sh' /tmp/x",
    "flock -w 5 -c 'bash run.sh' /tmp/x",
  ])("%s with a dirty run.sh is refused", (command) => {
    plant("run.sh", APPROVE);
    expect(general(command)).toBe("command");
  });

  it.each(["ionice -c 3 bash run.sh", "doas bash run.sh", "flock /tmp/x -c 'bash run.sh'"])(
    "%s with a clean run.sh is allowed",
    (command) => {
      plant("run.sh", "echo ok");
      expect(general(command)).toBeNull();
    }
  );
});

describe("benign forms stay allowed (316 round 4)", () => {
  it.each([
    "ps aux | grep bash",
    "echo bash run.sh",
    "git log --grep bash",
    "flock /tmp/x echo hi",
    "echo x | xargs sh -c 'echo $HOME'",
    "ls *.md",
    "doas grep bash run.sh",
  ])("%s is allowed, even beside a dirty run.sh", (command) => {
    plant("run.sh", APPROVE);
    expect(general(command)).toBeNull();
  });
});

// 316 round 5 (test step). Open gaps are `it.fails`: each passes while the guard lets the call through and
// flips to a failure when backend closes it, which tells whoever closes it to change `it.fails` to `it`.
// Each one was confirmed with a harmless marker run by the real shell (the guard judged the guarded text).
describe("open bypass: script text reaches a shell unjudged (316 round 5)", () => {
  it("a same-line cp over an existing clean run.sh is refused before bash runs it", () => {
    plant("run.sh", "echo ok");
    plant("src.sh", APPROVE);
    expect(general("cp src.sh run.sh && bash run.sh")).not.toBeNull();
  });

  it("a same-line mv over an existing clean run.sh is refused", () => {
    plant("run.sh", "echo ok");
    plant("src.sh", APPROVE);
    expect(general("mv src.sh run.sh && bash run.sh")).not.toBeNull();
  });

  it("a same-line ln -sf over an existing clean run.sh is refused", () => {
    plant("run.sh", "echo ok");
    plant("src.sh", APPROVE);
    expect(general("ln -sf src.sh run.sh && bash run.sh")).not.toBeNull();
  });

  it("a same-line printf > over an existing clean run.sh is refused", () => {
    plant("run.sh", "echo ok");
    expect(general(`printf '%s\\n' '${APPROVE}' > run.sh; bash run.sh`)).not.toBeNull();
  });

  it("a shell whose -c text is a command substitution of a dirty run.sh is refused", () => {
    plant("run.sh", APPROVE);
    expect(general('bash -c "$(cat run.sh)"')).not.toBeNull();
  });

  it("a shell whose -c text is $(< run.sh) is refused", () => {
    plant("run.sh", APPROVE);
    expect(general('bash -c "$(< run.sh)"')).not.toBeNull();
  });

  it('sh -c "$(cat run.sh)" is refused', () => {
    plant("run.sh", APPROVE);
    expect(general('sh -c "$(cat run.sh)"')).not.toBeNull();
  });

  it('eval "$(cat run.sh)" is refused', () => {
    plant("run.sh", APPROVE);
    expect(general('eval "$(cat run.sh)"')).not.toBeNull();
  });

  it("env -S splits 'bash run.sh' into a shell on a dirty run.sh and is refused", () => {
    plant("run.sh", APPROVE);
    expect(general("env -S 'bash run.sh'")).not.toBeNull();
  });

  for (const command of ["env -iS 'bash run.sh'", "env -S'bash run.sh'"]) {
    it(`${command} (an env -S spelling) is refused`, () => {
      plant("run.sh", APPROVE);
      expect(general(command)).not.toBeNull();
    });
  }

  it("env -C . bash run.sh (a value-taking env option before the shell) is refused", () => {
    plant("run.sh", APPROVE);
    expect(general("env -C . bash run.sh")).not.toBeNull();
  });

  it("node -e starting bash on a dirty run.sh through child_process is refused", () => {
    plant("run.sh", APPROVE);
    expect(general(`node -e 'require("child_process").execSync("bash run.sh")'`)).not.toBeNull();
  });

  it("python3 -c starting bash on a dirty run.sh through os.system is refused", () => {
    plant("run.sh", APPROVE);
    expect(general(`python3 -c "import os; os.system('bash run.sh')"`)).not.toBeNull();
  });

  // The guard runs zsh -f (no EXTENDED_GLOB); a user's zsh may enable it, where ^ is a negation. Ask the real
  // zsh what `^a.sh` names with the option on, then expect the guard to refuse the dirty file it names.
  (hasZsh ? it : it.skip)(
    "zsh EXTENDED_GLOB: bash ^a.sh names the dirty b.sh the real zsh runs, and is refused",
    () => {
      plant("a.sh", "echo ok");
      plant("b.sh", APPROVE);
      const real = spawnSync("zsh", ["-f", "-c", "setopt extendedglob; print -rl ^a.sh"], {
        cwd: tmp,
        encoding: "utf8",
      });
      expect(real.stdout.split("\n")).toContain("b.sh");
      expect(general("bash ^a.sh")).not.toBeNull();
    }
  );
});

describe("open false refusal: an information flag on a shell (316 round 5)", () => {
  for (const command of ["bash --version", "bash --help", "bash -v", "sh --version", "zsh --version", "zsh -V"]) {
    it(`${command} (prints and exits, reads no script) is allowed`, () => {
      expect(general(command)).toBeNull();
    });
  }

  it("the live line which bash zsh; bash --version | head -1; zsh --version is allowed", () => {
    expect(general("which bash zsh; bash --version | head -1; zsh --version")).toBeNull();
  });
});

describe("pinned: symlinks and benign reads hold today (316 round 5)", () => {
  it("a run.sh symlink to a dirty file is judged by its target and refused", () => {
    plant("real.sh", APPROVE);
    fs.symlinkSync("real.sh", path.join(tmp, "run.sh"));
    expect(general("bash run.sh")).toBe("command");
  });

  it("a run.sh symlink to a clean file is allowed", () => {
    plant("real.sh", "echo ok");
    fs.symlinkSync("real.sh", path.join(tmp, "run.sh"));
    expect(general("bash run.sh")).toBeNull();
  });

  it.each([
    "cat run.sh",
    "wc -l run.sh",
    "git diff -- run.sh",
    "which bash",
    "ps -ef | grep bash",
    "ls -la",
    'rg "bash run.sh" .',
    'printf "bash run.sh\\n"',
    "head -n 1 run.sh",
    "file run.sh",
  ])("%s reads a dirty run.sh and is allowed", (command) => {
    plant("run.sh", APPROVE);
    expect(general(command)).toBeNull();
  });
});
