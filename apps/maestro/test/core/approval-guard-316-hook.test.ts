// 316: the REAL plugin approval-guard hook (a child process with a scratch HOME) refuses the new shell forms
// (an option bundle before the script file, stdin fed to a shell, `bash < file`, the zsh pipe plus here-string)
// and allows the benign twin of each. Nothing here runs the scripts the commands name. Protected strings are
// assembled from pieces so this file is not itself judged.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runScript } from "../helpers/run-script.js";

const HOOK = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-approval-guard.js");
const APPROVE = ["node", ["maestro", "epic"].join("-") + ".cjs", "approve", "--task", "x.md"].join(" ");
const RECORDER = ["node", ["maestro", "human", "review", "gate"].join("-") + ".cjs"].join(" ");
const BENIGN = ["echo", "hello"].join(" ");

let tmp: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ag316h-")));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const plant = (name: string, text: string) => {
  fs.writeFileSync(path.join(tmp, name), `${text}\n`);
  return name;
};

/** Runs the real hook for a Bash call; returns the deny reason, or null when the call is allowed. */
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

describe("the plugin approval-guard hook refuses the script a shell runs (316)", () => {
  it("bash -eo pipefail <file> holding the approve is refused, naming the manager-only command", () => {
    const reason = runHook(`bash -eo pipefail ${plant("run.sh", APPROVE)}`);
    expect(reason).not.toBeNull();
    expect(reason).toContain(path.join(tmp, "run.sh"));
  });

  it("bash -o pipefail <file> holding the recorder is refused", () => {
    expect(runHook(`bash -o pipefail ${plant("rec.sh", RECORDER)}`)).not.toBeNull();
  });

  it("echo <approve> | bash /dev/stdin is refused", () => {
    expect(runHook(`echo "${APPROVE}" | bash /dev/stdin`)).not.toBeNull();
  });

  it("an unquoted echo <approve> | bash is refused", () => {
    expect(runHook(`echo ${APPROVE} | bash`)).not.toBeNull();
  });

  it("bash < <file> holding the approve is refused by its contents, not its name", () => {
    expect(runHook(`bash < ${plant("in.txt", APPROVE)}`)).not.toBeNull();
  });

  it("the zsh pipe plus here-string is refused when cut across the two", () => {
    const cut = APPROVE.indexOf("approve") + 4;
    const [head, tail] = [APPROVE.slice(0, cut), APPROVE.slice(cut)];
    expect(runHook(`printf '%s\\n' '${head}\\' | zsh <<< '${tail}'`)).not.toBeNull();
  });
});

describe("the same forms with benign text stay allowed through the real hook (316)", () => {
  it("bash -eo pipefail <benign file> prints nothing", () => {
    expect(runHook(`bash -eo pipefail ${plant("ok.sh", BENIGN)}`)).toBeNull();
  });

  it("echo hello | bash prints nothing", () => {
    expect(runHook(`echo ${BENIGN} | bash`)).toBeNull();
  });

  it("bash < <benign file> prints nothing", () => {
    expect(runHook(`bash < ${plant("ok-in.txt", BENIGN)}`)).toBeNull();
  });
});
