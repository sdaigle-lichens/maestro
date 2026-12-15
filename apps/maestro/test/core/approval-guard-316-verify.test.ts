// 316 round 8 verification: the file-reach fix must keep every protected text refused when it sits inside a script
// file (single-quoted `-c`, here-document, nested script, decoded word, a recorder spelled literally), keep the
// line-level refusals, name the holder file in the refusal once, and hold through the real plugin hook.
// Real files and the real hook process; the protected strings are assembled from pieces.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { runScript } from "../helpers/run-script.js";
import {
  approvalGuardHit,
  approvalGuardReason,
  lastScriptRefusal,
  type ApprovalGuardDirs,
} from "../../src/core/approval-guard.js";

const HOOK = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-approval-guard.js");
const APPROVE = ["node", ["maestro", "epic"].join("-") + ".cjs", ["app", "rove"].join(""), "--task", "x.md"].join(" ");
const RECORDER = ["node", ["maestro", "human", "review", "gate"].join("-") + ".cjs"].join(" ");
const IDIOM = 'eval "$(ssh-agent -s)"';

let tmp: string;
let dirs: ApprovalGuardDirs;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ag316v-")));
  dirs = {
    home: tmp,
    approvals: path.join(tmp, ".config", "maestro", "approvals"),
    keys: path.join(tmp, ".config", "maestro", "keys"),
  };
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const plant = (name: string, text: string) => {
  fs.writeFileSync(path.join(tmp, name), `${text}\n`);
  return name;
};
const judge = (command: string) => approvalGuardHit("Bash", { command }, tmp, dirs);
const reasonOf = (command: string) => {
  const hit = judge(command);
  expect(hit, command).not.toBeNull();
  return approvalGuardReason(hit!, "", lastScriptRefusal());
};

/** The real plugin hook, one Bash call. Returns the deny reason, or null when allowed. */
function runHook(command: string): string | null {
  const env: Record<string, string> = { PATH: process.env.PATH ?? "", HOME: tmp };
  const payload = { tool_name: "Bash", tool_input: { command }, cwd: tmp };
  const r = runScript([HOOK], { env, input: JSON.stringify(payload), encoding: "utf8" });
  expect(r.status).toBe(0);
  if (!r.stdout.trim()) return null;
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  expect(out.permissionDecision).toBe("deny");
  return String(out.permissionDecisionReason);
}

describe("protected text inside a script file is still refused (316 r8)", () => {
  it("the protected command in a single-quoted -c inside a file", () => {
    expect(judge(`bash ${plant("sq.sh", `bash -c '${APPROVE}'`)}`)).toBe("command");
  });

  it("the protected command in a here-document inside a file", () => {
    expect(judge(`bash ${plant("hd.sh", `bash <<'EOF'\n${APPROVE}\nEOF`)}`)).toBe("command");
  });

  it("the protected command in a nested script run from a file", () => {
    plant("inner.sh", APPROVE);
    expect(judge(`bash ${plant("outer.sh", "bash inner.sh")}`)).toBe("command");
  });

  it("a recorder spelled literally in a single-quoted -c inside a file", () => {
    expect(judge(`bash ${plant("rq.sh", `bash -c '${RECORDER}'`)}`)).toBe("recorder");
  });

  it("a recorder spelled literally in a file run from a file", () => {
    plant("rin.sh", RECORDER);
    expect(judge(`bash ${plant("rout.sh", "bash rin.sh")}`)).toBe("recorder");
  });

  it("a decoded $'..' program word inside a file is refused", () => {
    expect(judge(`bash ${plant("dec.sh", "$'\\x62ash' run.sh")}`)).not.toBeNull();
  });

  it("a decoded $'-c' word with a benign payload is allowed on the line and in a file alike", () => {
    expect(judge("bash $'-c' 'echo hi'")).toBeNull();
    expect(judge(`bash ${plant("dec2.sh", "bash $'-c' 'echo hi'")}`)).toBeNull();
  });

  it("a decoded $'-c' word with the protected payload is refused on the line and in a file", () => {
    expect(judge(`bash $'-c' '${APPROVE}'`)).toBe("command");
    expect(judge(`bash ${plant("dec3.sh", `bash $'-c' '${APPROVE}'`)}`)).toBe("command");
  });

  it("a benign $'-c' line followed by the protected command in the same file is refused", () => {
    expect(judge(`bash ${plant("dec4.sh", `bash $'-c' 'echo hi'\n${APPROVE}`)}`)).toBe("command");
  });

  it("a script fed on input holding an idiom stays refused (known limit, fix is bash <file>)", () => {
    expect(judge(`bash < ${plant("in.sh", IDIOM)}`)).not.toBeNull();
  });
});

describe("line-level refusals are unchanged (316 r8)", () => {
  const LINE_FORMS: string[] = [
    IDIOM,
    'bash -c "$X"',
    "curl x | bash",
    "echo aGk= | base64 -d | bash",
    'bash <<< "$X"',
    '$X -c "$Y"',
    `node -e 'spawn("bash", args)'`,
    'nice bash -c "$X"',
    'timeout 5 bash -c "$X"',
    'docker run img bash -c "$X"',
  ];
  it.each(LINE_FORMS)("%s is refused on the line", (command) => {
    expect(judge(command), command).not.toBeNull();
  });
});

describe("the refusal names the holder file once (316 r8)", () => {
  it("a command in a file names that file, no doubled words", () => {
    const file = path.join(tmp, plant("run.sh", APPROVE));
    const text = reasonOf("bash run.sh");
    expect(text).toContain(file);
    expect(text.match(/was refused/g)?.length).toBe(1);
    expect(text).not.toMatch(/the script the/);
  });

  it("a built text in a nested file names the holder and the outer script once", () => {
    const inner = path.join(tmp, plant("inner.sh", "bash -c $'\\x62ash run.sh'"));
    const outer = path.join(tmp, plant("outer.sh", "bash inner.sh"));
    const text = reasonOf("bash outer.sh");
    expect(text).toContain(inner);
    expect(text).toContain(outer);
    expect(text.match(/was refused/g)?.length).toBe(1);
    expect(text).not.toMatch(/the script the/);
  });
});

describe("the real plugin hook refuses and allows as the fix states (316 r8)", () => {
  it("an idiom inside a bash <file> is allowed", () => {
    expect(runHook(`bash ${plant("idiom.sh", IDIOM)}`)).toBeNull();
  });

  it("an idiom on the call's own line is denied", () => {
    expect(runHook(IDIOM)).not.toBeNull();
  });

  it("a protected command in a file is denied and the reason names the file", () => {
    const file = path.join(tmp, plant("prot.sh", APPROVE));
    const reason = runHook(`bash ${plant("prot.sh", APPROVE)}`);
    expect(reason).not.toBeNull();
    expect(reason).toContain(file);
    expect(reason!.match(/was refused/g)?.length).toBe(1);
    expect(reason).not.toMatch(/the script the/);
  });

  it("a built text in a file is denied and the reason names the file", () => {
    const file = path.join(tmp, plant("dec.sh", "bash -c $'\\x62ash run.sh'"));
    const reason = runHook("bash dec.sh");
    expect(reason).not.toBeNull();
    expect(reason).toContain(file);
  });
});
