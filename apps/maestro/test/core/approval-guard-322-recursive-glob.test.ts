// 322: a recursive glob the guard cannot expand at every depth is refused (fail closed). Only zsh expands
// `**` recursively by default; bash reads it as `*` unless the line turns globstar on. A machine without zsh
// (a Debian worker image) used to see one level only, so `bash -O globstar -c 'bash **/run.sh'` ran a deep
// script unread. `setExpanderPaths` runs zsh from a path that does not exist, so the zsh-absent cases hold on
// a machine that has zsh (macOS), and the zsh-present cases use the real zsh where there is one.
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

let tmp: string;
let dirs: ApprovalGuardDirs;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ag322-")));
  dirs = {
    home: tmp,
    approvals: path.join(tmp, ".config", "maestro", "approvals"),
    keys: path.join(tmp, ".config", "maestro", "keys"),
  };
});
afterEach(() => {
  setExpanderPaths({});
  fs.rmSync(tmp, { recursive: true, force: true });
});

const APPROVE = ["node", ["maestro", "epic"].join("-") + ".cjs", "approve", "--task", "x.md"].join(" ");
const general = (command: string) => approvalGuardHit("Bash", { command }, tmp, dirs);
const plant = (name: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(tmp, name)), { recursive: true });
  fs.writeFileSync(path.join(tmp, name), `${text}\n`);
  return name;
};
/** zsh as this machine has it: `/bin/zsh`, else on PATH. */
const hasZsh = fs.existsSync("/bin/zsh") || spawnSync("zsh", ["-fc", "true"]).status === 0;
/** Simulates a machine with no zsh: the guard runs it from a path that does not exist. */
const withoutZsh = () => setExpanderPaths({ zsh: path.join(tmp, "no-such-dir", "zsh") });

describe("no zsh: a recursive glob is refused (322)", () => {
  beforeEach(withoutZsh);

  it.each([
    "bash **/run.sh",
    "bash **/*.sh",
    "bash ./**/run.sh",
    "bash -O globstar -c 'bash **/run.sh'",
    "bash -c 'shopt -s globstar; bash **/run.sh'",
    "sh **/run.sh",
  ])("%s with a dirty a/b/run.sh is refused", (command) => {
    plant("a/b/run.sh", APPROVE);
    expect(general(command)).not.toBeNull();
  });

  it("bash -O globstar -c 'bash **/run.sh' over clean deep scripts is refused too, naming the missing zsh", () => {
    plant("a/b/run.sh", "echo hi");
    expect(general("bash -O globstar -c 'bash **/run.sh'")).not.toBeNull();
    expect(lastScriptRefusal()?.check).toMatch(/recursive glob and zsh, .* is not installed/);
  });

  it("a recursive glob that matches nothing is refused too: no zsh, no reading of the levels below (fail closed)", () => {
    expect(general("bash -O globstar -c 'bash **/run.sh'")).not.toBeNull();
  });

  it("a one-level match is still refused by the matched file's text", () => {
    plant("a/run.sh", APPROVE);
    expect(general("bash **/run.sh")).not.toBeNull();
  });

  it("a glob with no ** is still expanded by bash and judged: a clean script is allowed", () => {
    plant("a/run.sh", "echo hi");
    expect(general("bash */run.sh")).toBeNull();
  });

  it("a glob with no ** and a dirty match is refused by the matched file", () => {
    plant("a/run.sh", APPROVE);
    expect(general("bash */run.sh")).toBe("command");
  });
});

describe("zsh present: a recursive glob is expanded at every depth (322)", () => {
  // On a machine with no zsh these run against the fail-closed path, which refuses as well: the dirty case
  // holds either way, and the clean case is asserted per machine below.
  it("bash -O globstar -c 'bash **/run.sh' with a dirty a/b/run.sh is refused", () => {
    plant("a/b/run.sh", APPROVE);
    expect(general("bash -O globstar -c 'bash **/run.sh'")).not.toBeNull();
  });

  it("bash **/run.sh over clean deep scripts: allowed with zsh, refused without", () => {
    plant("a/b/run.sh", "echo hi");
    const hit = general("bash **/run.sh");
    if (hasZsh) expect(hit).toBeNull();
    else expect(hit).not.toBeNull();
  });
});
