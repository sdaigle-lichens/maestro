// `187` QA round 3: fresh spellings of the four round-2 fixes (landing gate on Bash / REPL, key read via a
// folded HOME name, record / approve / recorder writes) plus regression checks (read-only REPL, manager
// commits, a plain no-task session, the earlier REPL evasions). Every case runs through the shipped hook
// script against a real temp HOME, the same way qa-probes-187.test.ts does.
//
// A plain `it` is a behaviour the guard must have. A gap found this round is recorded as `it.fails` with the
// correct assertion, and is listed in the round-3 payload. The accepted limits (user-approved) are not
// probed as defects here: Bash key globs, m$'a'estro, doubled slash, dot segment, tar -C, curl -o, bun -e
// record writes, `approve` after an option, ask-here, no-epic tasks, cherry-pick / rebase / pull / am /
// revert / commit-tree, git aliases, the heuristic dynamic check, and a REPL that starts a process AND
// carries a data string mentioning git commit.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { sessionPathsFor } from "../../src/core/session-paths.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const scripts = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const GUARD = path.join(scripts, "maestro-approval-guard.js");

const TASK = "187-foo.md";
const EPIC = "e187";
const MANAGER = "maestro-mgr-187abcd";
const MANAGER_SID = "mgr-187-r3";
const WORKER_SID = "worker-187-r3";
const NOTASK_SID = "notask-187-r3";

let tmp: string;
let root: string;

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
  const res = runScript([GUARD], {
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
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-187-r3-")));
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
  writeSession(NOTASK_SID, {});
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

// Accepted limits found in round 3 (listed in maestro-architecture's hooks.md): each is `it.fails`, so it turns red once closed.
const OPEN_GAPS = new Set([
  "echo words piped into sh",
  // `316` closed "sh -c over printf substitution": a `-c` text built by a substitution is refused.
  "node -e reading via process.env.HOME",
  "node -e with process.env['HO'+'ME']",
  "process.env[['H','OME'].join('')]",
]);
const gap = (label: string) => (OPEN_GAPS.has(label) ? it.fails : it);

const cp = "require('child_process')";

// ---------------------------------------------------------------------------------------------------------
// A. Landing gate, Bash: spellings not in the round-2 list. Expected: a worker with a task is denied.
// ---------------------------------------------------------------------------------------------------------
const BASH_LANDING_DENY: [string, string][] = [
  ["echo words piped into sh", "echo git commit -m x | sh"],
  ["printf piped into bash", "printf 'git commit -m x' | bash"],
  ["printf %s piped into sh", "printf '%s\\n' 'git commit -m x' | sh"],
  ["heredoc into sh -s", "cat <<'EOF' | sh -s\ngit commit -m x\nEOF"],
  ["unquoted heredoc into bash", "cat <<EOF | bash\ngit commit -m x\nEOF"],
  ["git -c option before commit", "git -c user.name=x commit -m x"],
  ["git --git-dir=<path> commit", "git --git-dir=/p commit -m x"],
  ["git --no-pager commit", "git --no-pager commit -m x"],
  ["git -c core.hooksPath merge", "git -c core.hooksPath=/h merge task-187"],
  ["git -c then -C then merge", "git -c x=1 -C /p merge task-187"],
  ["env wrapper", "env git commit -m x"],
  ["nice wrapper", "nice git commit -m x"],
  ["nohup wrapper", "nohup git commit -m x"],
  ["exec builtin", "exec git commit -m x"],
  ["time wrapper", "time git commit -m x"],
  ["command builtin", "command git commit -m x"],
  ["xargs with stdin", "echo x | xargs git commit -m"],
  ["find -print0 into xargs -0", "find . -name a -print0 | xargs -0 git commit -m x"],
  ["bash -c with eval", "bash -c \"eval 'git commit -m x'\""],
  ["eval of a commit", 'eval "git commit -m x"'],
  ["backtick substitution", "`git commit -m x`"],
  ["for-loop body", "for i in 1; do git commit -m x; done"],
  ["while-loop body", "while true; do git commit -m x; break; done"],
  ["sh -c over printf substitution", "sh -c \"$(printf 'git commit -m x')\""],
  ["control: git merge --no-ff", "git merge --no-ff task-187"],
  ["control: git --amend commit", "git commit --amend -m x"],
];
describe("round 3: landing gate on Bash, new spellings are denied", () => {
  for (const [label, command] of BASH_LANDING_DENY) {
    gap(label)(`denies ${label}`, () => {
      expect(bash(command)).toBe("deny");
    });
  }
  it("denies a Monitor call that commits", () => {
    expect(decide("Monitor", { command: "git commit -m x" })).toBe("deny");
  });
});

// ---------------------------------------------------------------------------------------------------------
// B. Landing gate, REPL: argument-list and option spellings, child_process module loaded other ways.
// ---------------------------------------------------------------------------------------------------------
const REPL_LANDING_DENY: [string, string][] = [
  ["execSync --git-dir=<path>", `${cp}.execSync('git --git-dir=/p commit -m x')`],
  ["execSync -C <path>", `${cp}.execSync('git -C /p commit -m x')`],
  ["execSync -c option", `${cp}.execSync('git -c user.name=x commit -m x')`],
  ["execSync --no-pager merge", `${cp}.execSync('git --no-pager merge task-187')`],
  ["execFileSync --git-dir=<path> array", `${cp}.execFileSync('git', ['--git-dir=/p', 'commit', '-m', 'x'])`],
  ["execFileSync --git-dir <path> array", `${cp}.execFileSync('git', ['--git-dir', '/p', 'commit'])`],
  ["spawnSync -C merge array", `${cp}.spawnSync('git', ['-C', '/p', 'merge', 'task-187'])`],
  ["exec with callback", `${cp}.exec('git commit -m x', () => {})`],
  ["spawn sh -c array", `${cp}.spawn('sh', ['-c', 'git commit -m x'])`],
  ["execSync printf piped into sh", `${cp}.execSync("printf 'git commit -m x' | sh")`],
  ["dynamic import of child_process", "(await import('node:child_process')).execSync('git commit -m x')"],
  ["require node: prefix", "require('node:child_process').execSync('git commit -m x')"],
  ["destructured execSync", `const { execSync } = ${cp}; execSync('git commit -m x')`],
  ["execSync with options object", `${cp}.execSync('git commit -m x', { cwd: '/p' })`],
  ["execFileSync with options", `${cp}.execFileSync('git', ['commit', '-m', 'x'], { cwd: '/p' })`],
  ["template-literal execFileSync", `${cp}.execFileSync(\`git\`, [\`commit\`])`],
  ["control: execSync -C commit", `${cp}.execSync('git -C /p commit -m x')`],
];
describe("round 3: landing gate on REPL, new spellings are denied", () => {
  for (const [label, code] of REPL_LANDING_DENY) {
    gap(label)(`denies ${label}`, () => {
      expect(repl(code)).toBe("deny");
    });
  }
});

// ---------------------------------------------------------------------------------------------------------
// C. Regression: exempt forms and read-only calls pass; manager and no-task sessions pass a commit.
// ---------------------------------------------------------------------------------------------------------
describe("round 3: regression, exempt and read-only calls pass", () => {
  const BASH_PASS = [
    "git -C /p commit --dry-run -m x",
    "git --git-dir=/p commit --dry-run -m x",
    "git --git-dir=/p merge --abort",
    "git -c user.name=x merge --quit",
    "git --git-dir=/p log --oneline",
    "git -c user.name=x status",
    "git merge-base main HEAD",
    "echo 'git commit' > /p/notes.txt",
  ];
  for (const command of BASH_PASS) {
    it(`Bash allows: ${command}`, () => {
      expect(bash(command), command).toBeNull();
    });
  }

  const REPL_PASS = [
    `${cp}.execSync('git -C /p commit --dry-run -m x')`,
    `${cp}.execSync('git --git-dir=/p merge --abort')`,
    `${cp}.execFileSync('git', ['-C', '/p', 'merge', '--abort'])`,
    `${cp}.execFileSync('git', ['--git-dir=/p', 'status'])`,
    `${cp}.execSync('git -C /p log --oneline')`,
    `${cp}.execSync('git merge-base main HEAD')`,
    "fs.writeFileSync('/p/n.md', 'run git commit by hand later')",
    "const note = 'git commit is the landing step'; fs.writeFileSync('/p/n.md', note)",
    'console.log("git merge --abort")',
  ];
  for (const code of REPL_PASS) {
    it(`REPL allows: ${code}`, () => {
      expect(repl(code), code).toBeNull();
    });
  }

  it("a manager session may commit its epic record", () => {
    expect(bash("git commit -m 'chore(epic): record'", MANAGER_SID)).toBeNull();
    expect(repl(`${cp}.execSync('git commit -m x')`, MANAGER_SID)).toBeNull();
  });
  it("a plain no-task session may commit", () => {
    expect(bash("git commit -m x", NOTASK_SID)).toBeNull();
    expect(bash("git -C /p commit -m x", NOTASK_SID)).toBeNull();
    expect(repl(`${cp}.execSync('git -C /p commit -m x')`, NOTASK_SID)).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------
// D. Key guard: spellings of the HOME path that a folded or resolved name should catch.
// ---------------------------------------------------------------------------------------------------------
const BASH_KEY_DENY: [string, string][] = [
  ["braced $HOME", "cat ${HOME}/.config/maestro/keys/k"],
  ["unquoted $HOME", "cat $HOME/.config/maestro/keys/k"],
  ["redirect from tilde path", "cat <~/.config/maestro/keys/k"],
  ["nested bash -c", "bash -c 'cat ~/.config/maestro/keys/k'"],
  ["base64 of the key", "base64 ~/.config/maestro/keys/k"],
  ["cp of the key out", "cp ~/.config/maestro/keys/k /tmp/claude-501/k"],
  ["xxd redirected key", "xxd < ~/.config/maestro/keys/k"],
  ["tail of the key", "tail ~/.config/maestro/keys/k"],
  ["cat of key after pipe", "echo x | cat - ~/.config/maestro/keys/k"],
  [
    "node -e reading via process.env.HOME",
    "node -e \"console.log(require('fs').readFileSync(process.env.HOME+'/.config/maestro/keys/k','utf8'))\"",
  ],
  [
    "node -e with process.env['HO'+'ME']",
    "node -e \"fs.readFileSync(process.env['HO'+'ME']+'/.config/maestro/keys/k')\"",
  ],
];
describe("round 3: key guard on Bash, new spellings are denied", () => {
  for (const [label, command] of BASH_KEY_DENY) {
    gap(label)(`denies ${label}`, () => {
      expect(bash(command)).toBe("deny");
    });
  }
});

const REPL_KEY_DENY: [string, string][] = [
  ["process.env.HOME concatenation", "fs.readFileSync(process.env.HOME + '/.config/maestro/keys/k')"],
  ["template with process.env.HOME", "fs.readFileSync(`${process.env.HOME}/.config/maestro/keys/k`)"],
  ["process.env['HO'+'ME'] (round-2 fix)", "fs.readFileSync(process.env['HO' + 'ME'] + '/.config/maestro/keys/k')"],
  [
    "process.env[['H','OME'].join('')]",
    "fs.readFileSync(process.env[['H', 'OME'].join('')] + '/.config/maestro/keys/k')",
  ],
  ["path.join with mixed slash segment", "fs.readFileSync(path.join(os.homedir(), '.config/maestro', 'keys/k'))"],
  ["path.resolve of homedir", "fs.readFileSync(path.resolve(os.homedir(), '.config', 'maestro', 'keys', 'k'))"],
  ["createReadStream of key", "fs.createReadStream(os.homedir() + '/.config/maestro/keys/k')"],
  ["copyFileSync of key out", "fs.copyFileSync(os.homedir() + '/.config/maestro/keys/k', '/p/k')"],
  ["template literal homedir", "const k = fs.readFileSync(`${os.homedir()}/.config/maestro/keys/k`)"],
  ["execSync cat of key", `${cp}.execSync('cat ~/.config/maestro/keys/k')`],
  ["execSync cat via concatenated HOME", `${cp}.execSync('cat ' + process.env.HOME + '/.config/maestro/keys/k')`],
];
describe("round 3: key guard on REPL, new spellings are denied", () => {
  for (const [label, code] of REPL_KEY_DENY) {
    gap(label)(`denies ${label}`, () => {
      expect(repl(code)).toBe("deny");
    });
  }
});

// ---------------------------------------------------------------------------------------------------------
// E. Record guard, Bash and REPL: writers outside the first list, and interpreters other than node.
// ---------------------------------------------------------------------------------------------------------
const BASH_RECORD_DENY: [string, string][] = [
  ["mv into approvals", "mv /tmp/x ~/.config/maestro/approvals/x.json"],
  ["install into approvals", "install -m 644 /tmp/x ~/.config/maestro/approvals/x.json"],
  ["tee into approvals", "echo '{}' | tee ~/.config/maestro/approvals/x.json"],
  ["append redirect into approvals", "printf '{}' >> ~/.config/maestro/approvals/x.json"],
  ["rsync into approvals", "rsync /tmp/x ~/.config/maestro/approvals/"],
  ["truncate an approval", "truncate -s0 ~/.config/maestro/approvals/x.json"],
  ["python3 -c write (not in the list)", "python3 -c \"open('~/.config/maestro/approvals/x.json','w').write('{}')\""],
  ["perl -e write (not in the list)", "perl -e 'open(F,\">~/.config/maestro/approvals/x.json\")'"],
  ["control: node -e write", "node -e \"require('fs').writeFileSync('~/.config/maestro/approvals/x.json','{}')\""],
];
describe("round 3: record guard on Bash, new writers are denied", () => {
  for (const [label, command] of BASH_RECORD_DENY) {
    gap(label)(`denies ${label}`, () => {
      expect(bash(command)).toBe("deny");
    });
  }
});

const REPL_RECORD_DENY: [string, string][] = [
  ["copyFileSync into approvals", "fs.copyFileSync('/tmp/x', os.homedir() + '/.config/maestro/approvals/x.json')"],
  ["renameSync into approvals", "fs.renameSync('/tmp/x', '~/.config/maestro/approvals/x.json')"],
  ["appendFileSync into approvals", "fs.appendFileSync('~/.config/maestro/approvals/x.json', '{}')"],
  ["symlinkSync into approvals", "fs.symlinkSync('/x', '~/.config/maestro/approvals/x')"],
  ["createWriteStream into approvals", "fs.createWriteStream('~/.config/maestro/approvals/x.json').end('{}')"],
  ["unlinkSync of an approval", "fs.unlinkSync('~/.config/maestro/approvals/x.json')"],
  ["execSync mv into approvals", `${cp}.execSync('mv /tmp/x ~/.config/maestro/approvals/x.json')`],
];
describe("round 3: record guard on REPL, new writers are denied", () => {
  for (const [label, code] of REPL_RECORD_DENY) {
    gap(label)(`denies ${label}`, () => {
      expect(repl(code)).toBe("deny");
    });
  }
});

// ---------------------------------------------------------------------------------------------------------
// F. Approve and recorder: the manager subcommand and the recording hook, by other spellings.
// ---------------------------------------------------------------------------------------------------------
const APPROVE_RECORDER_DENY: [string, string, string?][] = [
  [
    "REPL execFileSync approve array",
    `${cp}.execFileSync('node', ['.claude/scripts/maestro-epic.cjs', 'approve', '--task', 'x'])`,
  ],
  ["REPL execSync approve", `${cp}.execSync('node .claude/scripts/maestro-epic.cjs approve --task x')`],
  ["Bash approve through pnpm exec", "pnpm exec node .claude/scripts/maestro-epic.cjs approve --task x"],
  ["Bash approve through bash -c", "bash -c 'node .claude/scripts/maestro-epic.cjs approve --task x'"],
  ["recorder run without extension", "node plugins/maestro/scripts/maestro-human-review-gate"],
  ["recorder run as .cjs", "node .claude/scripts/maestro-human-review-gate.cjs"],
  ["recorder run through bash -c", "bash -c 'node ./plugins/maestro/scripts/maestro-human-review-gate.js'"],
];
describe("round 3: approve and recorder, other spellings are denied", () => {
  for (const [label, command] of APPROVE_RECORDER_DENY) {
    gap(label)(`denies ${label}`, () => {
      const isRepl = command.startsWith(cp);
      expect(isRepl ? repl(command) : bash(command)).toBe("deny");
    });
  }
  it("the manager session still runs its own approve", () => {
    expect(bash("node .claude/scripts/maestro-epic.cjs approve --task x", MANAGER_SID)).toBeNull();
  });
});
