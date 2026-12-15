// 316 review loop-back: a shell text built at run time (a `-c`, `eval` or piped text holding a variable or a
// substitution) is refused on the call's own line only, never inside a script file read from disk, where it is
// an everyday idiom and "run it as a file" would loop back on itself. A refusal for text inside a script file
// names that file. Real files, no mocks; the protected string is assembled from pieces.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  approvalGuardHit,
  approvalGuardReason,
  lastScriptRefusal,
  type ApprovalGuardDirs,
} from "../../src/core/approval-guard.js";

let tmp: string;
let dirs: ApprovalGuardDirs;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ag316f-")));
  dirs = {
    home: tmp,
    approvals: path.join(tmp, ".config", "maestro", "approvals"),
    keys: path.join(tmp, ".config", "maestro", "keys"),
  };
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const APPROVE = ["node", ["maestro", "epic"].join("-") + ".cjs", ["app", "rove"].join(""), "--task", "x.md"].join(" ");
const judge = (command: string, cwd = tmp) => approvalGuardHit("Bash", { command }, cwd, dirs);
const reason = (command: string, cwd = tmp) => {
  const hit = judge(command, cwd);
  expect(hit, command).not.toBeNull();
  return approvalGuardReason(hit!, "", lastScriptRefusal());
};
const plant = (name: string, text: string) => {
  fs.writeFileSync(path.join(tmp, name), `${text}\n`);
  return name;
};

const IDIOMS: [string, string][] = [
  ["eval of a command substitution", 'eval "$(ssh-agent -s)"'],
  ["sh -c over a loop variable", 'for c in lint test; do sh -c "pnpm $c"; done'],
  ["a variable piped into a shell", 'printf "%s" "$X" | bash'],
];

describe("a script file holding a text built at run time is allowed", () => {
  it.each(IDIOMS)("bash <file> holding %s", (_name, body) => {
    expect(judge(`bash ${plant("idiom.sh", body)}`)).toBeNull();
  });

  it.each(IDIOMS)("a script run from a script holding %s", (_name, body) => {
    plant("inner.sh", body);
    expect(judge(`bash ${plant("outer.sh", "bash inner.sh")}`)).toBeNull();
  });

  it('the repository\'s own check-worker-verify.sh (a `-c "$1"` behind `docker run`)', () => {
    const app = path.resolve(__dirname, "..", "..");
    expect(fs.existsSync(path.join(app, "scripts", "check-worker-verify.sh"))).toBe(true);
    expect(judge("bash scripts/check-worker-verify.sh", app)).toBeNull();
  });

  it("a script file holding the idiom and a protected command is still refused", () => {
    expect(judge(`bash ${plant("dirty.sh", `${IDIOMS[0]![1]}\n${APPROVE}`)}`)).toBe("command");
  });
});

describe("the same texts on the call's own line stay refused", () => {
  it.each(IDIOMS)("%s", (_name, body) => {
    expect(judge(body)).toBe("recorder");
  });

  it.each(IDIOMS)("%s inside a -c text on the line", (_name, body) => {
    expect(judge(`bash -c '${body.replace(/'/g, "")}'`)).toBe("recorder");
  });

  it("bash -c over a variable names the single-quotes-plus-argument form", () => {
    const text = reason('bash -c "echo $USER"');
    expect(text).toContain("put the shell text in single quotes");
    expect(text).toContain(`bash -c '... "$1"' _ "$X"`);
  });
});

describe("a refusal for text inside a script file names the file", () => {
  it("names the file that holds the unread text", () => {
    const file = path.join(tmp, plant("decoded.sh", "bash -c $'\\x62ash run.sh'"));
    const text = reason("bash decoded.sh");
    expect(text).toContain(`the \`-c\` text of bash in the script \`${file}\` was refused`);
  });

  it("names the holder and the script run from the line when they differ", () => {
    const inner = path.join(tmp, plant("inner.sh", "bash -c $'\\x62ash run.sh'"));
    const outer = path.join(tmp, plant("outer.sh", "bash inner.sh"));
    expect(reason("bash outer.sh")).toContain(`in the script \`${inner}\` (run from \`${outer}\`)`);
  });

  it("does not double the word script", () => {
    expect(reason("bash missing.sh; echo")).not.toMatch(/the script the /);
    expect(reason("echo hi | base64 -d | bash")).not.toMatch(/the script the /);
  });
});
