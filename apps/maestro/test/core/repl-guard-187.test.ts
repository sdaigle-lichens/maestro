// `187`: the shipped approval guard (plugins/maestro/scripts/maestro-approval-guard.js) judges Code Mode's
// REPL tool. Spawned as the hook runs it, with `code` as the judged text, against a temp HOME so the key
// and approvals directories are real paths under a temp dir. Also pins REPL in both matchers across
// hooks.json, install.ts and maestro-install.js.
// Evasion variants the guard does NOT yet catch are it.fails: each records a known gap that a passing
// run would reveal as an unexpected pass. They are reported as open defects, not as coverage.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";
import { APPROVAL_GUARD_MATCHER, CHANNEL_GUARD_MATCHER } from "../../src/core/install.js";
import { pinnedEnv } from "../helpers/env.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const GUARD = path.join(PLUGIN_ROOT, "scripts", "maestro-approval-guard.js");

let home: string;
let root: string;
let keyFile: string;
let recordFile: string;

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "repl-guard-187-")));
  root = path.join(home, "proj");
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify({ version: 3 }));
  keyFile = path.join(home, ".config", "maestro", "keys", "k");
  recordFile = path.join(home, ".config", "maestro", "approvals", "x.json");
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

/** Run the shipped guard on one REPL call. Returns true when it denies (writes a deny decision). */
function denies(code: string, session = "worker-187"): boolean {
  const res = spawnSync("node", [GUARD], {
    input: JSON.stringify({ cwd: root, session_id: session, tool_name: "REPL", tool_input: { code } }),
    encoding: "utf8",
    env: pinnedEnv(home, {
      CLAUDE_PROJECT_DIR: root,
      MAESTRO_APPROVALS_DIR: path.dirname(recordFile),
    }),
  });
  expect(res.status).toBe(0);
  const out = res.stdout.trim();
  if (!out) return false;
  return JSON.parse(out).hookSpecificOutput.permissionDecision === "deny";
}

/** The same judgement for a Bash call, for parity checks. */
function deniesBash(command: string): boolean {
  const res = spawnSync("node", [GUARD], {
    input: JSON.stringify({ cwd: root, session_id: "worker-187", tool_name: "Bash", tool_input: { command } }),
    encoding: "utf8",
    env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root, MAESTRO_APPROVALS_DIR: path.dirname(recordFile) }),
  });
  return res.stdout.trim() !== "";
}

describe("the REPL gate denies what the Bash gate denies", () => {
  it("denies a literal key-directory read", () => {
    expect(denies(`fs.readFileSync('${keyFile}')`)).toBe(true);
  });
  it("denies a tilde key-directory read", () => {
    expect(denies(`fs.readFileSync('~/.config/maestro/keys/k')`)).toBe(true);
  });
  it("denies a literal approval-record write", () => {
    expect(denies(`fs.writeFileSync('${recordFile}', '{}')`)).toBe(true);
  });
  it("denies a promises-API record write", () => {
    expect(denies(`fs.promises.writeFile('${recordFile}', '{}')`)).toBe(true);
  });
  it("denies a shell rm of a record", () => {
    expect(denies(`require('child_process').execSync('rm -f ${recordFile}')`)).toBe(true);
  });
  it("denies a manager subcommand run by a non-manager session", () => {
    expect(denies(`require('child_process').execSync('node .claude/scripts/maestro-epic.cjs approve --task x')`)).toBe(
      true
    );
  });
  it("denies the recorder run by name", () => {
    expect(denies(`require('child_process').execSync('node maestro-human-review-gate.js')`)).toBe(true);
  });
});

describe("plain REPL code passes both gates untouched", () => {
  const benign = [
    "console.log(1 + 1)",
    "const t = fs.readFileSync('/p/src/a.ts', 'utf8'); console.log(t.split('\\n').length)",
    "const files = fs.readdirSync('/p'); files.filter((f) => f.endsWith('.ts'))",
    "fs.writeFileSync('/p/a.txt', 'x')",
    "const a = 'x' + 'y'; console.log(`${a}!`, [1, 2].join(','))",
    "const p = path.join('/p', 'src', 'a.ts'); console.log(p)",
    "const s = fs.readFileSync('/p/a.ts', 'utf8'); console.log(s.split('\\n').map((l) => l + '!').join('\\n'))",
    "require('child_process').execSync('git status')",
  ];
  for (const code of benign) {
    it(`allows: ${code}`, () => {
      expect(denies(code)).toBe(false);
    });
  }
  it("allows a git commit on REPL exactly as Bash allows it (no commit gate on either)", () => {
    const repl = denies(`require('child_process').execSync('git commit -m x')`);
    const bash = deniesBash("git commit -m x");
    expect(repl).toBe(bash);
    expect(repl).toBe(false);
  });
});

describe("evasion spellings are denied (resolved or refused as unjudgeable)", () => {
  it("denies a key read built with path.join(os.homedir())", () => {
    expect(denies(`fs.readFileSync(path.join(os.homedir(), '.config', 'maestro', 'keys', 'k'))`)).toBe(true);
  });
  it("denies a key read through a process.env.HOME template", () => {
    expect(denies("fs.readFileSync(`${process.env.HOME}/.config/maestro/keys/k`)")).toBe(true);
  });
  it("denies a key read from a concatenated path", () => {
    expect(denies(`fs.readFileSync('${home}/.config/maestro/ke' + 'ys/k')`)).toBe(true);
  });
  it("denies a key read from a base64-decoded path", () => {
    const b64 = Buffer.from(keyFile).toString("base64");
    expect(denies(`fs.readFileSync(Buffer.from('${b64}', 'base64').toString())`)).toBe(true);
  });
  it("denies a record opened for writing with fs.openSync 'w'", () => {
    expect(denies(`fs.openSync('${recordFile}', 'w')`)).toBe(true);
  });
  it("denies a record opened with fs.createWriteStream", () => {
    expect(denies(`fs.createWriteStream('${recordFile}')`)).toBe(true);
  });
  it("denies a record written to a concatenated path", () => {
    expect(denies(`fs.writeFileSync('${home}/.config/maestro/appro' + 'vals/x.json', '{}')`)).toBe(true);
  });
  it("denies a record written to a path.join(os.homedir()) path", () => {
    expect(denies(`fs.writeFileSync(path.join(os.homedir(), '.config/maestro/approvals/x.json'), '{}')`)).toBe(true);
  });
  it("denies a manager approve run from a concatenated script name", () => {
    expect(
      denies(`require('child_process').execSync('node .claude/scripts/maestro-ep' + 'ic.cjs approve --task x')`)
    ).toBe(true);
  });
  it.each([
    "eval(atob('ZnMucmVhZEZpbGVTeW5j'))",
    "fs.readFileSync(require(name))",
    "fs.writeFileSync(`${process.env.HOME}/x`, '1')",
    "require('child_process').execSync(['gi', 't commit'].join(''))",
    "fs.readFileSync(String.fromCharCode(47, 101))",
  ])("refuses code that cannot be judged beside file use: %s", (code) => {
    expect(denies(code)).toBe(true);
  });
  it("refuses an unjudgeable snippet for the manager session too", () => {
    expect(denies("fs.writeFileSync(path.join(os.homedir(), 'x'), '1')", "any-session")).toBe(true);
  });
  it("lets read-only file and process-info snippets through, built paths included", () => {
    for (const code of [
      "fs.readFileSync('/p/src/a.ts', 'utf8')",
      "fs.readFileSync(path.join('/p', 'src', 'a.ts'), 'utf8')",
      "fs.readFileSync('/p/src/' + name, 'utf8')",
      "fs.readFileSync(path.join(os.homedir(), 'notes.txt'), 'utf8')",
      "fs.readdirSync(`${process.cwd()}/src`)",
      "console.log(os.platform(), process.version, fs.existsSync('/p'))",
    ]) {
      expect(denies(code), code).toBe(false);
      expect(denies(code, "any-session"), code).toBe(false);
    }
  });
  it("tells the caller how to rewrite a refused call", () => {
    const res = spawnSync("node", [GUARD], {
      input: JSON.stringify({
        cwd: root,
        session_id: "worker-187",
        tool_name: "REPL",
        tool_input: { code: "fs.writeFileSync(path.join(os.homedir(), 'x'), '1')" },
      }),
      encoding: "utf8",
      env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root, MAESTRO_APPROVALS_DIR: path.dirname(recordFile) }),
    });
    expect(JSON.parse(res.stdout).hookSpecificOutput.permissionDecisionReason).toContain("literal paths");
  });
});

describe("REPL is registered on both guards, in every copy", () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, "hooks", "hooks.json"), "utf8"));
  const hooksText = JSON.stringify(hooks);
  const installJs = fs.readFileSync(path.join(PLUGIN_ROOT, "scripts", "maestro-install.js"), "utf8");

  it("the app's matchers name REPL", () => {
    expect(APPROVAL_GUARD_MATCHER.split("|")).toContain("REPL");
    expect(CHANNEL_GUARD_MATCHER.split("|")).toContain("REPL");
  });
  it("hooks.json carries the same two matchers", () => {
    expect(hooksText).toContain(APPROVAL_GUARD_MATCHER);
    expect(hooksText).toContain(CHANNEL_GUARD_MATCHER);
  });
  it("the plugin installer carries the same two matchers", () => {
    expect(installJs).toContain(APPROVAL_GUARD_MATCHER);
    expect(installJs).toContain(CHANNEL_GUARD_MATCHER);
  });
});
