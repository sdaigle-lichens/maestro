// 325: a whole path component `**` with no slash after it (`dir/**`, a bare `**`, `{a,b}/**`) is expanded
// one level deep by plain bash and by `zsh -f`, while bash with globstar on (turned on by the line, or outside
// it: a .bashrc, the Bash tool's shell snapshot) reaches every depth. `cat dir/** | bash` then fed a script two
// folders down to the shell unread, as did a word whose braces make one (`d/{*,}*` is `d/** d/*`). The guard now also expands such a word with globstar on, or refuses it as
// unread when that expansion fails (macOS's bash 3.2 has no globstar), whatever the line says.
//
// No dependence on zsh: `setExpanderPaths` runs a stand-in for zsh, a bash script that expands one level like
// `zsh -f` does for this form, so these cases hold on a machine with or without zsh.
// Real files, no mocks; the protected strings are assembled from pieces.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import {
  approvalGuardHit,
  lastScriptRefusal,
  setExpanderPaths,
  type ApprovalGuardDirs,
} from "../../src/core/approval-guard.js";

let root: string;
let tmp: string;
let dirs: ApprovalGuardDirs;

/** The bash the guard expands with, as the guard picks it. */
const bashPath = fs.existsSync("/bin/bash") ? "/bin/bash" : "bash";
/** Whether that bash has globstar (bash 4+; macOS's /bin/bash 3.2 has not). */
const globstar = spawnSync(bashPath, ["--norc", "--noprofile", "-c", "shopt -s globstar"]).status === 0;

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ag325-")));
  tmp = path.join(root, "proj");
  fs.mkdirSync(tmp);
  dirs = {
    home: tmp,
    approvals: path.join(tmp, ".config", "maestro", "approvals"),
    keys: path.join(tmp, ".config", "maestro", "keys"),
  };
  // A zsh stand-in outside the project: drops `-f -c`, runs the expanding script under bash with nullglob,
  // so a trailing `**` is read one level deep, as `zsh -f` reads it.
  const fakeZsh = path.join(root, "zsh");
  fs.writeFileSync(
    fakeZsh,
    [
      `#!${bashPath}`,
      'shift 2; s="$1"; shift',
      `exec ${bashPath} --norc --noprofile -c "shopt -s nullglob; \${s#setopt nullglob; }" "$@"`,
      "",
    ].join("\n"),
    { mode: 0o755 }
  );
  setExpanderPaths({ zsh: fakeZsh });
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
/**
 * Refused: judged by the deep script's text (`command`: text fed into a shell is judged as text, so no file is
 * named), or unread with the refusal naming the word (where bash has no globstar).
 */
const refusedFor = (command: string, word: string) => {
  const hit = general(command);
  if (globstar) expect(hit).toBe("command");
  else {
    expect(hit).toBe("recorder");
    expect(lastScriptRefusal()?.check).toContain(word);
  }
};

describe("a trailing whole-component ** reaches every depth (325)", () => {
  const cases: [string, string][] = [
    ["dir/**", "dir/a/b/run.sh"],
    ["**", "dir/a/b/run.sh"],
    ["{dir,other}/**", "dir/a/b/run.sh"],
    ["{dir/**,other}", "dir/a/b/run.sh"],
    ["dir/**/b/**", "dir/a/b/c/d/run.sh"],
    // Braces run before globbing: each of these becomes a trailing `**` only once bash expands its braces.
    ["dir/{*,}*", "dir/a/b/run.sh"],
    ["dir/*{*,}", "dir/a/b/run.sh"],
    ["dir/{,*}*", "dir/a/b/run.sh"],
    ["{*,}*", "dir/a/b/run.sh"],
  ];
  for (const [word, script] of cases) {
    for (const prefix of ["", "shopt -s globstar; ", "bash -O globstar -c '"]) {
      const command = prefix.startsWith("bash") ? `${prefix}cat ${word} | bash'` : `${prefix}cat ${word} | bash`;
      it(`${command} with a dirty ${script} is refused`, () => {
        plant("dir/top.txt", "echo hi");
        plant("other/top.txt", "echo hi");
        plant(script, APPROVE);
        refusedFor(command, word);
      });
    }
  }

  it("cat dir/** | bash over clean deep scripts: allowed where bash has globstar, refused as unread where not", () => {
    plant("dir/top.sh", "echo hi");
    plant("dir/a/b/run.sh", "echo deep");
    const hit = general("cat dir/** | bash");
    if (globstar) expect(hit).toBeNull();
    else {
      expect(hit).not.toBeNull();
      expect(lastScriptRefusal()?.check).toMatch(/dir\/\*\*/);
    }
  });

  it("more than 64 files under dir/** is unread", () => {
    plant("dir/top.sh", "echo hi");
    for (let i = 0; i < 70; i++) plant(`dir/a/b/f${i}.sh`, "echo hi");
    expect(general("cat dir/** | bash")).toBe("recorder");
    expect(lastScriptRefusal()?.check).toMatch(globstar ? /more than 64/ : /dir\/\*\*/);
  });

  it("more than 64 files one level down (no **) is still unread", () => {
    for (let i = 0; i < 70; i++) plant(`dir/f${i}.sh`, "echo hi");
    expect(general("cat dir/* | bash")).toBe("recorder");
    expect(lastScriptRefusal()?.check).toMatch(/more than 64/);
  });
});

describe("a bash with no globstar (macOS's 3.2): the trailing form is unread (325)", () => {
  beforeEach(() => {
    // A bash stand-in whose `shopt -s globstar` fails, as bash 3.2's does; every other script runs in real bash.
    const oldBash = path.join(root, "bash");
    fs.writeFileSync(
      oldBash,
      [
        `#!${bashPath}`,
        // Turning on an option this bash lacks fails, as bash 3.2's `shopt -s globstar` does.
        's="$4"; s="${s/shopt -s globstar/shopt -s no_such_option}"',
        `exec ${bashPath} "$1" "$2" "$3" "$s" "\${@:5}"`,
        "",
      ].join("\n"),
      { mode: 0o755 }
    );
    setExpanderPaths({ zsh: path.join(root, "zsh"), bash: oldBash });
  });

  for (const word of ["dir/**", "**", "{dir,other}/**", "{dir/**,other}", "dir/**/b/**", "dir/{*,}*", "{*,}*"]) {
    it(`cat ${word} | bash over clean files is refused as unread, naming the word`, () => {
      plant("dir/a/b/run.sh", "echo hi");
      expect(general(`cat ${word} | bash`)).toBe("recorder");
      expect(lastScriptRefusal()?.check).toContain(
        `\`${word}\` may reach every depth under bash's globstar, and this machine's bash has no globstar`
      );
    });
  }

  it.each(["cat dir/* | bash", "cat {dir,other}/*.sh | bash", "cat dir/*** | bash"])(
    "%s (no trailing ** before or after braces) is still expanded and allowed when clean",
    (command) => {
      plant("dir/run.sh", "echo hi");
      plant("other/x.sh", "echo hi");
      plant("dir/a/b/run.sh", "echo hi");
      expect(general(command)).toBeNull();
    }
  );
});

describe("no bash, zsh present: the trailing form is unread (325)", () => {
  beforeEach(() => setExpanderPaths({ zsh: path.join(root, "zsh"), bash: path.join(root, "no-such-dir", "bash") }));

  for (const word of ["dir/**", "{dir,other}/**", "dir/{*,}*"]) {
    it(`cat ${word} | bash is refused as unread, naming the word`, () => {
      plant("dir/a/b/run.sh", "echo hi");
      expect(general(`cat ${word} | bash`)).toBe("recorder");
      expect(lastScriptRefusal()?.check).toContain(
        `\`${word}\` may reach every depth under bash's globstar, and no bash is installed`
      );
    });
  }

  it("a word with no ** is still expanded by zsh and allowed when clean", () => {
    plant("dir/run.sh", "echo hi");
    expect(general("cat dir/* | bash")).toBeNull();
  });
});

describe("words outside the trailing form behave as before (325)", () => {
  it("a word with no ** is expanded and judged: clean allowed, dirty refused", () => {
    plant("dir/run.sh", "echo hi");
    expect(general("cat dir/* | bash")).toBeNull();
    plant("dir/run.sh", APPROVE);
    expect(general("cat dir/* | bash")).not.toBeNull();
  });

  it("a **/name word over a clean deep script is allowed, a dirty one at one level is refused", () => {
    plant("a/b/run.sh", "echo hi");
    expect(general("bash **/run.sh")).toBeNull();
    plant("a/run.sh", APPROVE);
    expect(general("bash **/run.sh")).not.toBeNull();
  });

  it("a**b (not a whole component) is read as a single star: a clean match is allowed", () => {
    plant("axyb", "echo hi");
    expect(general("cat a**b | bash")).toBeNull();
  });

  it("dir/*** is not a globstar component in bash: a clean deep tree is allowed as before", () => {
    plant("dir/top.sh", "echo hi");
    plant("dir/a/b/run.sh", "echo hi");
    expect(general("cat dir/*** | bash")).toBeNull();
  });

  it("a brace word that cannot make ** ({dir,other}/*.sh) is judged as before: dirty refused", () => {
    plant("other/x.sh", APPROVE);
    expect(general("cat {dir,other}/*.sh | bash")).toBe("command");
  });

  it("a**b with a dirty match is refused by the matched file", () => {
    plant("axyb", APPROVE);
    expect(general("cat a**b | bash")).toBe("command");
  });
});
