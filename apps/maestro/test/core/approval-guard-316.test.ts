// approval-guard.ts (`316`): a shell is judged by the script it actually runs, however that script is handed
// to it (an option bundle before the file, stdin, a `$` option, an unquoted echo, `< file`, the zsh pipe plus
// here-string), and a script the guard cannot read is refused (fail closed). Real files, no mocks; the
// protected strings are assembled from pieces.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { approvalGuardHit, lastScriptRefusal, type ApprovalGuardDirs } from "../../src/core/approval-guard.js";

let tmp: string;
let dirs: ApprovalGuardDirs;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ag316-")));
  dirs = {
    home: tmp,
    approvals: path.join(tmp, ".config", "maestro", "approvals"),
    keys: path.join(tmp, ".config", "maestro", "keys"),
  };
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const EPIC = ["maestro", "epic"].join("-") + ".cjs";
const APPROVE = ["node", EPIC, "approve", "--task", "x.md"].join(" ");
const RECORDER = ["node", ["maestro", "human", "review", "gate"].join("-") + ".cjs"].join(" ");
const BENIGN = ["echo", "hello"].join(" ");

const general = (command: string) => approvalGuardHit("Bash", { command }, tmp, dirs);
const plant = (name: string, text: string) => {
  fs.writeFileSync(path.join(tmp, name), `${text}\n`);
  return name;
};

describe("a script file after a leading option bundle is read (316)", () => {
  const forms = ["bash -o pipefail", "bash -eo pipefail", "bash -e -o pipefail", "bash +O extglob", "zsh -o errexit"];

  it.each(forms)("%s <file> holding the manager's approve is refused", (shell) => {
    expect(general(`${shell} ${plant("run.sh", APPROVE)}`)).toBe("command");
  });

  it.each(forms)("%s <file> holding the recorder is refused", (shell) => {
    expect(general(`${shell} ${plant("run.sh", RECORDER)}`)).toBe("recorder");
  });

  it("a file naming the signing key path is refused as the key", () => {
    const file = plant("run.sh", `cat ${path.join(dirs.keys, "approval.key")}`);
    expect(general(`bash -o pipefail ${file}`)).toBe("key");
  });

  it("a benign file after an option bundle stays allowed", () => {
    expect(general(`bash -eo pipefail ${plant("run.sh", BENIGN)}`)).toBeNull();
  });
});

describe("stdin as the script is read (316)", () => {
  it.each(["bash /dev/stdin", "sh /dev/fd/0", "bash -s", "bash -es", "bash -o pipefail /dev/stdin"])(
    "echo <approve> | %s is refused",
    (shell) => {
      expect(general(`echo "${APPROVE}" | ${shell}`)).toBe("command");
    }
  );

  it("an unquoted echo piped into a shell is refused", () => {
    expect(general(`echo ${APPROVE} | bash`)).toBe("command");
  });

  it("printf of the approve piped into a shell is refused", () => {
    expect(general(`printf '%s\\n' "${APPROVE}" | sh`)).toBe("command");
  });

  it("cat of a planted file piped into a shell is judged by the file", () => {
    expect(general(`cat ${plant("p.txt", APPROVE)} | bash`)).toBe("command");
    expect(general(`cat ${plant("q.txt", BENIGN)} | bash`)).toBeNull();
  });

  it("a benign unquoted echo piped into a shell stays allowed", () => {
    expect(general(`echo ${BENIGN} | bash`)).toBeNull();
  });
});

describe("options supplied from a variable (316)", () => {
  it("echo <approve> | bash $OPTS is refused", () => {
    expect(general(`echo "${APPROVE}" | bash $OPTS`)).toBe("command");
  });

  it("bash $OPTS <file> judges the file", () => {
    expect(general(`bash $OPTS ${plant("run.sh", APPROVE)}`)).toBe("command");
  });
});

describe("input redirection is judged by the file's contents (316)", () => {
  it("bash < <file> holding the approve is refused", () => {
    expect(general(`bash < ${plant("in.sh", APPROVE)}`)).toBe("command");
  });

  it("bash < <file> holding the recorder is refused", () => {
    expect(general(`bash < ${plant("in.sh", RECORDER)}`)).toBe("recorder");
  });

  it("bash < <benign file> stays allowed", () => {
    expect(general(`bash < ${plant("in.sh", BENIGN)}`)).toBeNull();
  });
});

describe("zsh reads a pipe before a here-string as one script (316)", () => {
  it("a pipe ending in a backslash, then a here-string holding the rest, is refused", () => {
    // The subcommand word is cut in two: only the pipe text, then the here-string, joins it.
    const cut = APPROVE.indexOf("approve") + 4;
    const [head, tail] = [APPROVE.slice(0, cut), APPROVE.slice(cut)];
    expect(general(`printf '%s\\n' '${head}\\' | zsh <<< '${tail}'`)).toBe("command");
  });
});

describe("other ways a shell is handed its script (316)", () => {
  it("-c after another option still judges the command text", () => {
    expect(general(`bash -e -c '${APPROVE}'`)).toBe("command");
  });

  it("source and . judge the file", () => {
    expect(general(`source ${plant("s.sh", APPROVE)}`)).toBe("command");
    expect(general(`. ${plant("s.sh", RECORDER)}`)).toBe("recorder");
  });

  it("a process substitution as the script is judged by what it writes", () => {
    expect(general(`bash <(echo "${APPROVE}")`)).toBe("command");
  });
});

describe("a script the guard cannot read is refused (316, fail closed)", () => {
  it("a producer whose output cannot be read before it runs is refused", () => {
    expect(general(`echo bm9kZQo= | base64 -d | bash`)).toBe("recorder");
    expect(lastScriptRefusal()?.check).toMatch(/cannot read the script/);
  });

  it("a subshell piped into a shell is refused", () => {
    expect(general(`(echo hi) | bash`)).toBe("recorder");
  });

  it("an echo holding a backslash escape piped into a shell is refused", () => {
    expect(general(`echo -e 'n\\x6fde' | bash`)).toBe("recorder");
  });

  it("a script created on the same line it runs is refused", () => {
    expect(general(`cp /etc/hosts new.sh && bash -o pipefail new.sh`)).toBe("recorder");
    expect(general(`echo hi > new.sh; bash new.sh`)).toBe("recorder");
  });

  it("a script file that does not exist and is not created stays allowed", () => {
    expect(general(`bash -o pipefail missing.sh`)).toBeNull();
  });

  it("a script that is not a regular file is refused", () => {
    fs.mkdirSync(path.join(tmp, "d"));
    const fifo = path.join(tmp, "d", "f");
    // A FIFO is not a regular file; skip where mkfifo is unavailable.
    try {
      execFileSync("mkfifo", [fifo]);
    } catch {
      return;
    }
    expect(general(`bash ${fifo}`)).toBe("recorder");
  });
});
