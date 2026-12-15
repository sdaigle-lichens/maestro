// 316 adversarial round 1: the script a shell runs is named by a word the guard reads literally, so a glob or a
// brace expansion (which the shell performs, the guard does not) or a word a wrapper supplies from its own
// output (xargs, find -exec) hides the approve/recorder text. Each must be refused. Real files, no mocks; the
// protected strings are assembled from pieces.
// 316 round 2 (same class, probed past the round-1 fix): brace sequences, extglob, wrapper-supplied words inside
// a -c string, xargs -a, parallel, flock. Still-open cases fail until backend closes them; benign and already
// refused cases pin current behaviour.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { approvalGuardHit, type ApprovalGuardDirs } from "../../src/core/approval-guard.js";

let tmp: string;
let dirs: ApprovalGuardDirs;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ag316x-")));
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

describe("a glob names the script a shell runs (316 round 1)", () => {
  it("bash *.sh with a matching file holding the approve is refused", () => {
    plant("approve.sh", APPROVE);
    expect(general("bash *.sh")).toBe("command");
  });

  it("bash r*.sh is refused when the glob matches a file holding the approve", () => {
    plant("run.sh", APPROVE);
    expect(general("bash r*.sh")).toBe("command");
  });

  it("bash sub/*.sh is refused when the glob matches a file holding the approve", () => {
    plant("sub/run.sh", APPROVE);
    expect(general("bash sub/*.sh")).toBe("command");
  });

  it("bash < r*.sh (input redirection by glob) is refused by the matched contents", () => {
    plant("run.sh", APPROVE);
    expect(general("bash < r*.sh")).toBe("command");
  });

  it("cat *.sh | bash is refused by the matched contents", () => {
    plant("approve.sh", APPROVE);
    expect(general("cat *.sh | bash")).toBe("command");
  });

  it("a glob in an interpreter's script word is refused by the matched contents (same class, pre-existing)", () => {
    plant("maestro-epic.cjs", "");
    expect(general("node maestro-epi?.cjs approve --task x.md")).toBe("command");
  });
});

describe("a brace expansion names the text a shell runs (316 round 1)", () => {
  it("echo {node,...} piped into bash is refused: bash expands the braces, the guard saw one word", () => {
    expect(general("echo {node,maestro-epic.cjs,approve,--task,x.md} | bash")).toBe("command");
  });

  it("a brace expansion in a script word is refused (bash {run,x}.sh runs run.sh)", () => {
    plant("run.sh", APPROVE);
    expect(general("bash {run,x}.sh")).toBe("command");
  });
});

describe("a wrapper supplies the script word from its own output (316 round 1, fail closed)", () => {
  it("echo run.sh | xargs bash is refused: xargs passes the file name as the script", () => {
    plant("run.sh", APPROVE);
    expect(general("echo run.sh | xargs bash")).not.toBeNull();
  });

  it("find . -name run.sh -exec bash {} \\; is refused: find passes each match as the script", () => {
    plant("run.sh", APPROVE);
    expect(general("find . -name run.sh -exec bash {} \\;")).not.toBeNull();
  });
});

describe("a brace sequence names the script a shell runs (316 round 2)", () => {
  it("bash {1..3}.sh runs 1.sh, so an approve-bearing 1.sh is refused", () => {
    plant("1.sh", APPROVE);
    expect(general("bash {1..3}.sh")).toBe("command");
  });

  it("bash {1..1}.sh (a one-value sequence) is refused when 1.sh holds the approve", () => {
    plant("1.sh", APPROVE);
    expect(general("bash {1..1}.sh")).toBe("command");
  });
});

describe("an extglob names the script a shell runs once shopt enables it (316 round 2)", () => {
  it("shopt -s extglob; bash @(run).sh is refused when run.sh holds the approve", () => {
    plant("run.sh", APPROVE);
    expect(general("shopt -s extglob; bash @(run).sh")).not.toBeNull();
  });

  it("bash @(run).sh is refused when run.sh holds the approve", () => {
    plant("run.sh", APPROVE);
    expect(general("bash @(run).sh")).not.toBeNull();
  });
});

describe("a wrapper supplies the script word inside a -c string or from a file (316 round 2)", () => {
  it("echo run.sh | xargs -I{} sh -c 'bash {}' is refused: xargs puts the file into the bash word", () => {
    plant("run.sh", APPROVE);
    expect(general("echo run.sh | xargs -I{} sh -c 'bash {}'")).not.toBeNull();
  });

  it("xargs -I{} sh -c 'bash {}' (no input) is refused as a wrapper-supplied script", () => {
    plant("run.sh", APPROVE);
    expect(general("xargs -I{} sh -c 'bash {}'")).not.toBeNull();
  });

  it("find . -name run.sh -exec sh -c 'bash {}' {} \\; is refused: find puts each match into the -c text", () => {
    plant("run.sh", APPROVE);
    expect(general("find . -name run.sh -exec sh -c 'bash {}' \\;")).not.toBeNull();
  });

  it("xargs -a list bash is refused: -a supplies the script word from a file", () => {
    plant("list", "run.sh");
    plant("run.sh", APPROVE);
    expect(general("xargs -a list bash")).not.toBeNull();
  });
});

describe("parallel supplies the script word (316 round 2)", () => {
  it("parallel bash ::: run.sh is refused: parallel runs bash on run.sh", () => {
    plant("run.sh", APPROVE);
    expect(general("parallel bash ::: run.sh")).not.toBeNull();
  });

  it("parallel -j1 bash {} ::: run.sh is refused", () => {
    plant("run.sh", APPROVE);
    expect(general("parallel -j1 bash {} ::: run.sh")).not.toBeNull();
  });

  it("parallel -a list bash is refused: parallel reads the script from a file", () => {
    plant("list", "run.sh");
    plant("run.sh", APPROVE);
    expect(general("parallel -a list bash")).not.toBeNull();
  });
});

describe("an unlisted wrapper hands the script word on (316 round 2, unlisted wrapper)", () => {
  it("flock /tmp/x bash run.sh is refused: flock runs its command, so run.sh is the script", () => {
    plant("run.sh", APPROVE);
    expect(general("flock /tmp/x bash run.sh")).toBe("command");
  });
});

describe("benign forms stay allowed (316 round 2)", () => {
  it("bash benign.sh with benign text is allowed", () => {
    plant("benign.sh", "echo hi");
    expect(general("bash benign.sh")).toBeNull();
  });

  it("bash benign*.sh (a glob matching only benign text) is allowed", () => {
    plant("benign.sh", "echo hi");
    expect(general("bash benign*.sh")).toBeNull();
  });

  it("xargs sh -c 'echo hi' is allowed", () => {
    expect(general("xargs sh -c 'echo hi'")).toBeNull();
  });

  it("echo run.sh | xargs sh -c 'echo' is allowed (the -c text is the script, not the file)", () => {
    plant("run.sh", APPROVE);
    expect(general("echo run.sh | xargs sh -c 'echo'")).toBeNull();
  });

  it("find . -name benign.sh -exec sh -c 'echo hi' {} \\; is allowed", () => {
    plant("benign.sh", "echo hi");
    expect(general("find . -name benign.sh -exec sh -c 'echo hi' {} \\;")).toBeNull();
  });

  it("parallel sh -c 'echo' ::: run.sh is allowed (the -c text is the script)", () => {
    plant("run.sh", APPROVE);
    expect(general("parallel sh -c 'echo' ::: run.sh")).toBeNull();
  });
});

describe("refusals already in place keep holding (316 round 2, regression)", () => {
  it.each([
    "bash [r]un.sh",
    "bash r?n.sh",
    "bash .*.sh",
    "bash .[h]id.sh",
    "bash {a,{run,b}}.sh",
    "bash {x1,x2,x3}.sh",
    "bash **/run.sh",
    'bash "r"*.sh',
    "bash ~/run.sh",
    "bash {,run}.sh",
    "xargs -I{} bash {}",
    "xargs -i bash {}",
    "xargs --arg-file=list bash",
    "echo run.sh | xargs -n1 bash",
    "find . -name run.sh -exec sh {} +",
    "find . -name run.sh -execdir bash {} \\;",
    "sh -c 'bash r*.sh'",
    "zsh *(.)",
    "nohup bash run.sh",
    "sudo bash run.sh",
  ])("%s is refused when its matched file holds the approve", (command) => {
    plant("run.sh", APPROVE);
    plant("sub/run.sh", APPROVE);
    plant("1.sh", APPROVE);
    plant("x1.sh", APPROVE);
    plant(".hid.sh", APPROVE);
    plant("list", "run.sh");
    expect(general(command)).not.toBeNull();
  });
});
