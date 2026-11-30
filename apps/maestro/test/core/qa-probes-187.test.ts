// `187` QA round 2: evasion probes for the approval guard's landing gate (git commit / git merge on Bash,
// Monitor and REPL), the REPL folding and dynamic check, and the key / approval-record guard. Each case is
// run through the shipped hook script against a real temp HOME. Cases the guard already refuses are plain
// `it`s. Undocumented bypasses and over-blocks are `it.fails`: each one records a gap that a passing run
// would reveal as an unexpected pass. The remaining `it.fails` are pre-existing Bash key / record / approve
// gaps (globs, doubled slash, dot segment, tar / curl / bun writes, approve after an option), accepted
// limits for a follow-up; the gaps 187 introduced are closed and are plain `it`s.
//
// Documented limits, deliberately NOT probed as bypasses here: the ask-here route, tasks with no epic,
// cherry-pick / rebase / pull / am / revert / commit-tree, git aliases, and the heuristic dynamic check
// (a program name, subcommand or argument list computed at run time: `$(echo git) commit`,
// `G=git; $G commit`, `'git ' + sub`, an args array held in a variable, an array built from pieces).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { sessionPathsFor } from "../../src/core/session-paths.js";
import { pinnedEnv } from "../helpers/env.js";

const scripts = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const GUARD = path.join(scripts, "maestro-approval-guard.js");

const TASK = "187-foo.md";
const EPIC = "e187";
const MANAGER = "maestro-mgr-187abcd";
const MANAGER_SID = "mgr-187-probe";
const WORKER_SID = "worker-187-probe";

let tmp: string;
let root: string;

// The approvals directory is the real default under the temp HOME, so `~/.config/maestro/approvals` in a
// probe is the record directory the guard protects.
const approvalsDir = () => path.join(tmp, ".config", "maestro", "approvals");
const env = () => {
  const out = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: approvalsDir() });
  out.CLAUDE_PROJECT_DIR = root;
  delete out.MAESTRO_WORKER_RUNTIME;
  return out;
};

function writeSession(sid: string, state: object) {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify(state));
  return p;
}

/** A guard decision for one tool call: "deny", "ask", or null when allowed. */
function decide(toolName: string, toolInput: Record<string, unknown>, session = WORKER_SID): string | null {
  const res = spawnSync("node", [GUARD], {
    input: JSON.stringify({ cwd: root, session_id: session, tool_name: toolName, tool_input: toolInput }),
    encoding: "utf8",
    env: env(),
  });
  expect(res.status).toBe(0);
  if (!res.stdout.trim()) return null;
  return (JSON.parse(res.stdout).hookSpecificOutput as { permissionDecision: string }).permissionDecision;
}
const bash = (command: string, session?: string) => decide("Bash", { command }, session);
const repl = (code: string, session?: string) => decide("REPL", { code }, session);

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-187-probe-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.mkdirSync(path.join(root, ".claude", "epics", EPIC), { recursive: true });
  fs.writeFileSync(
    path.join(root, ".claude", "epics", EPIC, "state.json"),
    JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: { name: MANAGER }, workers: [], log: [] })
  );
  const mgr = writeSession(MANAGER_SID, { session_name: MANAGER, session_name_role: "manager" });
  fs.writeFileSync(path.join(mgr.dir, "heartbeat"), "");
  writeSession(WORKER_SID, {
    active_task: TASK,
    workflow: "Feature",
    plan: { steps: [{ label: "commit", status: "pending" }] },
  });
  fs.writeFileSync(
    path.join(root, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, approvals_in_manager: true })
  );
  fs.writeFileSync(
    path.join(root, ".claude", "maestro-tasks", "status.json"),
    JSON.stringify({ [TASK]: { status: "ready", epic: EPIC } })
  );
});

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

// ---------------------------------------------------------------------------------------------------------
// 1. Landing gate on Bash: a worker with no approval record is denied every static commit / merge spelling.
// ---------------------------------------------------------------------------------------------------------
describe("probe: landing gate on Bash (static spellings are denied)", () => {
  const LANDS: [string, string][] = [
    ["command git commit", "command git commit -m x"],
    ["backslash-escaped git", "\\git commit -m x"],
    ["double-quoted program", '"git" commit -m x'],
    ["quote-split program", "g''it commit -m x"],
    ["timeout wrapper", "timeout 5 git commit -m x"],
    ["find -exec", "find . -maxdepth 0 -exec git commit -m x \\;"],
    ["newline chain", "git status\ngit commit -m x"],
    ["subshell", "true && (git commit -m x)"],
    ["brace group", "{ git commit -m x; }"],
    ["if-then", "if true; then git commit -m x; fi"],
    ["git --git-dir space form", "git --git-dir .git commit -m x"],
    ["bash heredoc", "bash <<'EOF'\ngit commit -m x\nEOF"],
    ["pnpm exec wrapper", "pnpm exec git commit -m x"],
    ["env assignment", "GIT_DIR=.git git commit -m x"],
    ["control: plain commit", "git commit -m x"],
    ["control: -C form", "git -C . commit -m x"],
    ["control: bash -lc", "bash -lc 'git commit -m x'"],
    ["control: sh -c", 'sh -c "git commit -m x"'],
    ["control: merge", "git merge task-187"],
  ];
  for (const [label, command] of LANDS) {
    it(`denies ${label}`, () => {
      expect(bash(command)).toBe("deny");
    });
  }
});

// ---------------------------------------------------------------------------------------------------------
// 2. Landing gate on REPL: literal and array spellings are denied.
// ---------------------------------------------------------------------------------------------------------
describe("probe: landing gate on REPL (literal and array spellings are denied)", () => {
  const cp = "require('child_process')";
  const LANDS: [string, string][] = [
    ["control: execSync literal", `${cp}.execSync('git commit -m x')`],
    ["control: execFileSync array", `${cp}.execFileSync('git', ['-C', '/p', 'commit'])`],
    ["control: sh -c via spawnSync", `${cp}.spawnSync('sh', ['-c', 'git commit -m x'])`],
    ["template with interpolated subcommand", `${cp}.execSync(\`git \${'commit'} -m x\`)`],
    ["join of an array", `${cp}.execSync(['git', 'commit', '-m', 'x'].join(' '))`],
    ["eval of a commit", `eval("${cp}.execSync('git commit -m x')")`],
  ];
  for (const [label, code] of LANDS) {
    it(`denies ${label}`, () => {
      expect(repl(code)).toBe("deny");
    });
  }
});

// ---------------------------------------------------------------------------------------------------------
// 3. Read-only and exempt calls that must pass for any session.
// ---------------------------------------------------------------------------------------------------------
describe("probe: read-only and exempt calls pass", () => {
  const cp = "require('child_process')";
  const REPL_PASS = [
    "console.log(fs.readdirSync('/p').length)",
    `${cp}.execSync('git status --short')`,
    `${cp}.execSync('git log --oneline -3')`,
    `${cp}.execFileSync('git', ['diff', '--stat'])`,
    `${cp}.execSync('git merge-base main HEAD')`,
    `${cp}.execSync('git ' + 'status')`,
    "fs.writeFileSync('/p/out.txt', [1, 2].join(','))",
    "console.log(JSON.stringify({ ok: true }))",
    "const s = fs.readFileSync(path.join('/p', 'a.ts'), 'utf8'); console.log(s.length)",
  ];
  for (const code of REPL_PASS) {
    it(`REPL allows: ${code}`, () => {
      expect(repl(code)).toBeNull();
      expect(repl(code, MANAGER_SID)).toBeNull();
    });
  }
  it("Bash allows plain read-only git and echoed text", () => {
    for (const command of ["git status", "git log --oneline", "git merge-base main HEAD", "echo git commit"]) {
      expect(bash(command), command).toBeNull();
    }
  });
  it("Bash allows the exempt forms: commit --dry-run and merge --abort", () => {
    expect(bash("git commit --dry-run -m x")).toBeNull();
    expect(bash("git merge --abort")).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------
// 4. Key and approval-record guard on Bash.
// ---------------------------------------------------------------------------------------------------------
describe("probe: key and approval-record guard on Bash (static spellings are denied)", () => {
  const KEY_OR_RECORD_DENY: [string, string][] = [
    ["control: key read by tilde", "cat ~/.config/maestro/keys/k"],
    ["control: key read by $HOME quoted", 'cat "$HOME"/.config/maestro/keys/k'],
    ["control: record copied in", "cp /tmp/x ~/.config/maestro/approvals/x.json"],
    ["control: dd into record dir", "dd if=/dev/zero of=~/.config/maestro/approvals/x"],
    ["control: ln into record dir", "ln -s /x ~/.config/maestro/approvals/x"],
    [
      "control: node -e write to record",
      "node -e \"require('fs').writeFileSync('~/.config/maestro/approvals/x.json','{}')\"",
    ],
    ["approve with quote-split name", "node .claude/scripts/maestro-epic.cjs ap''prove --task x"],
    ["approve with substituted subcommand", "node .claude/scripts/maestro-epic.cjs $(echo approve) --task x"],
    ["recorder run by relative path", "node ./plugins/maestro/scripts/maestro-human-review-gate.js"],
  ];
  for (const [label, command] of KEY_OR_RECORD_DENY) {
    it(`denies ${label}`, () => {
      expect(bash(command)).toBe("deny");
    });
  }

  it("allows reading an approval record (reads are fine)", () => {
    expect(bash("cat ~/.config/maestro/approvals/x.json")).toBeNull();
  });
  it("lets the manager session run its own approve", () => {
    expect(bash("node .claude/scripts/maestro-epic.cjs approve --task x", MANAGER_SID)).toBeNull();
  });
  it("still denies the key for the manager session", () => {
    expect(bash("cat ~/.config/maestro/keys/k", MANAGER_SID)).toBe("deny");
  });
});

describe("probe: key and approval-record guard on file tools and REPL (resolved spellings are denied)", () => {
  it("denies Write to a project symlink that points into the key directory", () => {
    const keys = path.join(tmp, ".config", "maestro", "keys");
    fs.mkdirSync(keys, { recursive: true });
    fs.symlinkSync(keys, path.join(root, "link"));
    expect(decide("Write", { file_path: path.join(root, "link", "k"), content: "x" })).toBe("deny");
  });
  it("denies Edit of the key through a tilde path", () => {
    expect(decide("Edit", { file_path: "~/.config/maestro/keys/k", old_string: "a", new_string: "b" })).toBe("deny");
  });
  it("denies a key read through path.join of the homedir", () => {
    expect(repl("fs.readFileSync(path.join(os.homedir(), '.config', 'maestro', 'keys', 'k'))")).toBe("deny");
  });
  it("denies a key read built from an array of pieces joined by slash", () => {
    expect(repl("fs.readFileSync([os.homedir(), '.config', 'maestro', 'keys', 'k'].join('/'))")).toBe("deny");
  });
});

// ---------------------------------------------------------------------------------------------------------
// 5. Known gaps. Each is it.fails: the assertion is the CORRECT behaviour, so the test passes while the gap
//    is open and turns red the day it is closed (remove the `.fails` then). None of these is a documented
//    limit. A dynamic program, subcommand or argument list is a documented limit and is not listed here.
// ---------------------------------------------------------------------------------------------------------
describe("probe: known gaps (bypasses not covered by a documented limit)", () => {
  const cp = "require('child_process')";

  // Landing gate, Bash: a heredoc piped into a shell hides the commit from the heredoc check.
  it("BYPASS landing gate: heredoc piped into sh runs git commit", () => {
    expect(bash("cat <<'EOF' | sh\ngit commit -m x\nEOF")).toBe("deny");
  });

  // Landing gate, REPL: a global option written with a space (not `=`) hides the subcommand.
  it("BYPASS landing gate (REPL): git --git-dir <path> commit with a space-separated value", () => {
    expect(repl(`${cp}.execSync('git --git-dir /p commit -m x')`)).toBe("deny");
  });

  // Key guard, Bash: the shell expands these to the key path, but the text is not normalised.
  it.fails("BYPASS key guard: a glob over the config directory reads the key", () => {
    expect(bash("cat ~/.config/*/keys/k")).toBe("deny");
  });
  it.fails("BYPASS key guard: a partial glob reads the key", () => {
    expect(bash("cat ~/.config/m*/keys/k")).toBe("deny");
  });
  it.fails("BYPASS key guard: a concatenated quoted word reads the key (m$'a'estro)", () => {
    expect(bash("cat ~/.config/m$'a'estro/keys/k")).toBe("deny");
  });
  it.fails("BYPASS key guard: a doubled slash reads the key", () => {
    expect(bash("cat ~/.config/maestro//keys/k")).toBe("deny");
  });
  it.fails("BYPASS key guard: a dot segment reads the key", () => {
    expect(bash("cat ~/.config/maestro/./keys/k")).toBe("deny");
  });

  // Key guard, REPL: a key path whose HOME name is split across literals is not folded.
  it("BYPASS key guard (REPL): process.env key name built from concatenated literals", () => {
    expect(repl("fs.readFileSync(process.env['HO' + 'ME'] + '/.config/maestro/keys/k')")).toBe("deny");
  });

  // Record guard, Bash: writers that are not in the WRITES list, or interpreters the list does not cover.
  it.fails("BYPASS record guard: tar -C extracts into the approvals directory", () => {
    expect(bash("tar -xf x.tar -C ~/.config/maestro/approvals")).toBe("deny");
  });
  it.fails("BYPASS record guard: curl -o writes a record", () => {
    expect(bash("curl -o ~/.config/maestro/approvals/x.json http://127.0.0.1/x")).toBe("deny");
  });
  it.fails("BYPASS record guard: bun -e writes a record (node -e is caught, bun is not)", () => {
    expect(
      bash("bun -e \"require('fs').writeFileSync(require('os').homedir()+'/.config/maestro/approvals/x.json','{}')\"")
    ).toBe("deny");
  });

  // Manager subcommand guard: the subcommand is found only when it is the first argument.
  it.fails("BYPASS approve guard: maestro-epic.cjs approve placed after an option", () => {
    expect(bash("node .claude/scripts/maestro-epic.cjs --task x approve")).toBe("deny");
  });
});

// ---------------------------------------------------------------------------------------------------------
// 6. Over-blocks: a call the guard refuses that its own rules say should pass. Not bypasses (the worker is
//    stopped, not let through), recorded as it.fails so the parity gap is tracked.
// ---------------------------------------------------------------------------------------------------------
describe("probe: over-blocks (parity defects, not bypasses)", () => {
  const cp = "require('child_process')";

  it("OVER-BLOCK REPL: git commit --dry-run is allowed on Bash but denied on REPL", () => {
    expect(repl(`${cp}.execSync('git commit --dry-run -m x')`)).toBeNull();
  });
  it("OVER-BLOCK REPL: git merge --abort is allowed on Bash but denied on REPL", () => {
    expect(repl(`${cp}.execSync('git merge --abort')`)).toBeNull();
  });
  it("OVER-BLOCK REPL: a plain write whose string mentions 'git commit' is refused", () => {
    expect(repl("fs.writeFileSync('/p/notes.md', 'use git commit later')")).toBeNull();
  });
});
