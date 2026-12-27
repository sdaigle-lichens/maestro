// `297`: in its merge turn a Docker worker merges the handed default-branch commit into its own branch under
// its COMMIT approval; every other merge still needs the merge approval. Runs the shipped guard as a process
// against a real repository with a real task worktree, and runs the merges it allows. Nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { handedMergeCommand, mergeTurnSteps, parseHandedMerge } from "../../src/core/merge-turn-gate.js";
import { approvalRouteForTask, isHostTaskWorker } from "../../src/core/epics.js";
import { handOverWorkerLead, plainMergeTurnHandOver } from "../../src/core/manager-approval.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { stampExisting } from "../../src/core/shared-stamp.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const repoRoot = path.resolve(__dirname, "../../../..");
const scripts = path.join(repoRoot, "plugins/maestro/scripts");
const GATE = path.join(scripts, "maestro-human-review-gate.js");
const CLI = path.join(scripts, "maestro-epic.cjs");
const STATUS = path.join(scripts, "maestro-task-status.cjs");

const TASK = "297-foo.md";
const EPIC = "e297";
const MANAGER = "maestro-mgr-297abcd";
const MANAGER_SID = "mgr-297";
const WORKER_SID = "worker-297";
const BRANCH = "task-297";

let tmp: string;
let root: string;
let wt: string;
/** The default branch's commit the manager hands over: newer than the task branch. */
let handed: string;

const DOCKER = { MAESTRO_WORKER_RUNTIME: "docker" };
const env = (extra: NodeJS.ProcessEnv = {}) =>
  pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals"), CLAUDE_PROJECT_DIR: root, ...extra });

function git(cwd: string, ...args: string[]): string {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", env: env() });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stdout}${r.stderr}`);
  return r.stdout.trim();
}
const head = (cwd: string) => git(cwd, "rev-parse", "HEAD");

function commitFile(cwd: string, rel: string, text: string): string {
  fs.writeFileSync(path.join(cwd, rel), text);
  git(cwd, "add", "--", rel);
  git(cwd, "commit", "-q", "-m", `change ${rel}`);
  return head(cwd);
}

const stateFile = () => path.join(root, ".claude", "epics", EPIC, "state.json");
/** Gives the turn as the state file records it (`merge-turn` itself is covered below). */
function turn(value: unknown) {
  const s = JSON.parse(fs.readFileSync(stateFile(), "utf8")) as Record<string, unknown>;
  fs.writeFileSync(stateFile(), JSON.stringify({ ...s, merge_turn: value }));
}
const giveTurn = (task = TASK, base: unknown = handed) => turn({ task, base, at: "2026-01-01T00:00:00.000Z" });

function writeSession(sid: string, state: object) {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify(state));
  return p;
}

const GUARD = path.join(scripts, "maestro-approval-guard.js");
/** The guard's answer for one call: null when it is allowed. */
function decide(toolName: string, toolInput: unknown, extra: NodeJS.ProcessEnv = DOCKER, guard = GUARD) {
  const res = runScript([guard], {
    input: JSON.stringify({ cwd: root, session_id: WORKER_SID, tool_name: toolName, tool_input: toolInput }),
    encoding: "utf8",
    env: env(extra),
  });
  expect(res.status, res.stderr).toBe(0);
  if (!res.stdout.trim()) return null;
  const out = JSON.parse(res.stdout).hookSpecificOutput as {
    permissionDecision: string;
    permissionDecisionReason: string;
  };
  return { decision: out.permissionDecision, reason: out.permissionDecisionReason };
}
const bash = (command: string, extra?: NodeJS.ProcessEnv) => decide("Bash", { command }, extra);
const theMerge = () => `git -C ${wt} merge ${handed}`;

function expectMergeStop(out: ReturnType<typeof decide>, label = "") {
  expect(out?.decision, label).toBe("deny");
  expect(out?.reason, label).toContain('"merge" stop');
  expect(out?.reason, label).not.toContain('"commit" stop');
}
function expectCommitStop(out: ReturnType<typeof decide>) {
  expect(out?.decision).toBe("deny");
  expect(out?.reason).toContain('"commit" stop');
  expect(out?.reason).not.toContain('"merge" stop');
}

const cli = (args: string[], extra: NodeJS.ProcessEnv = {}) =>
  runScript([CLI, ...args], { cwd: root, encoding: "utf8", env: env(extra) });

/** The user approves `stop` at `commit` through the manager session: escalate, ask, record the answer. */
function userApproves(stop: "commit" | "merge", commit: string) {
  const at = ["--task", TASK, "--stop", stop, "--commit", commit];
  const esc = cli(["approval-escalate", ...at, "--reason", "user-approval"]);
  expect(esc.status, esc.stderr).toBe(0);
  const question = /^\s*(\[approval-escalation:[^\n]*)$/m.exec(esc.stdout)![1]!.trim();
  runScript([GATE], {
    input: JSON.stringify({
      cwd: root,
      session_id: MANAGER_SID,
      hook_event_name: "PostToolUse",
      tool_name: "AskUserQuestion",
      tool_input: { questions: [{ question }] },
      tool_response: { answers: { [question]: "Approve" } },
    }),
    encoding: "utf8",
    env: env(),
  });
  expect(cli(["approval-check", ...at]).stdout).toMatch(/^APPROVED/);
}

function makeProject(name = "proj") {
  root = path.join(tmp, name);
  wt = path.join(tmp, `${name}-${BRANCH}`);
  fs.mkdirSync(root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(root, ".gitignore"), ".claude/\n");
  git(root, "add", ".gitignore");
  commitFile(root, "app.txt", "one\n");
  git(root, "worktree", "add", "-q", "-b", BRANCH, wt, "main");
  commitFile(wt, "work.txt", "work\n");
  handed = commitFile(root, "main.txt", "from main\n");

  const tasks = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(tasks, { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro.json"), '{"version":3,"approvals_in_manager":true}');
  fs.writeFileSync(
    path.join(tasks, "status.json"),
    JSON.stringify({ [TASK]: { status: "ready", epic: EPIC }, "foo.md": { status: "ready", epic: EPIC } })
  );
  fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
  fs.writeFileSync(
    stateFile(),
    JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: { name: MANAGER }, workers: [], log: [] })
  );
  const mgr = writeSession(MANAGER_SID, { session_name: MANAGER, session_name_role: "manager" });
  fs.writeFileSync(path.join(mgr.dir, "heartbeat"), "");
  writeSession(WORKER_SID, {
    active_task: TASK,
    workflow: "Feature",
    plan: { steps: [{ label: "commit", status: "pending" }] },
  });
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-297-")));
  makeProject();
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("the handed merge needs the commit approval for the branch's current commit (297)", () => {
  it("is refused naming the commit stop and the commit, then allowed once that is recorded, and it merges", () => {
    giveTurn();
    const refused = bash(theMerge());
    expectCommitStop(refused);
    expect(refused!.reason).toContain(head(wt));
    expect(refused!.reason).toContain("run the same command again");

    const main = head(root);
    userApproves("commit", head(wt));
    for (const options of ["", " --no-ff", " --no-edit", " --no-ff --no-edit"])
      expect(bash(`${theMerge()}${options}`), options).toBeNull();
    git(wt, "merge", "--no-edit", handed);
    expect(git(wt, "rev-parse", "HEAD^2")).toBe(handed);
    expect(head(root)).toBe(main);
  }, 60_000);

  it("a merge record, or a commit record for another commit, does not stand in for it", () => {
    giveTurn();
    userApproves("merge", head(wt));
    userApproves("commit", handed);
    expectCommitStop(bash(theMerge()));
  }, 60_000);

  it("a commit record is never accepted for a merge stop", () => {
    giveTurn();
    userApproves("commit", head(wt));
    expectMergeStop(bash(`git -C ${root} merge ${BRANCH}`));
    // After the merge HEAD is a new commit: the record of the old one covers nothing more.
    git(wt, "merge", "--no-edit", handed);
    expect(bash(theMerge())?.decision).toBe("deny");
    expect(bash(`git -C ${wt} commit -m x`)?.decision).toBe("deny");
  }, 60_000);
});

describe("every other merge keeps the merge stop, with the commit approval recorded (297)", () => {
  beforeEach(() => {
    giveTurn();
    userApproves("commit", head(wt));
    expect(bash(theMerge())).toBeNull(); // the control: only the named difference refuses below
  }, 60_000);

  it("another spelling, commit, folder, option or number of commands", () => {
    const other = git(root, "rev-parse", "HEAD~1");
    const at = `git -C ${wt} merge`;
    const commands = [
      `${at} ${other}`,
      `${at} ${handed.slice(0, 12)}`,
      `${at} ${handed.toUpperCase()}`,
      `${at} ${"0".repeat(40)}`,
      `${at} ${handed}^0`,
      `${at} main`,
      `${at} ${handed} ${other}`,
      `git merge ${handed}`,
      `git -C ${root} merge ${handed}`,
      `git -C ${wt}/../proj merge ${handed}`,
      `git -C . merge ${handed}`,
      `${at} --squash ${handed}`,
      `${at} -s ours ${handed}`,
      `${at} -X theirs ${handed}`,
      `${at} --no-commit ${handed}`,
      `${at} --ff-only ${handed}`,
      `${at} -m x ${handed}`,
      `${at} --continue`,
      `git -c merge.ff=only -C ${wt} merge ${handed}`,
      `git --git-dir=${root}/.git -C ${wt} merge ${handed}`,
      `GIT_DIR=${root}/.git git -C ${wt} merge ${handed}`,
      `${at} ${handed} && echo ok`,
      `${at} ${handed}; echo ok`,
      `${at} ${handed}\necho ok`,
      `${at} ${handed} | cat`,
      `${at} ${handed} > out.txt`,
      `${at} ${handed} &`,
      `${at} ${handed} # note`,
      `sh -c '${at} ${handed}'`,
      `eval "${at} ${handed}"`,
      `node -e "require('child_process').execSync('${at} ${handed}')"`,
    ];
    for (const command of commands) expectMergeStop(bash(command), command);
  }, 120_000);

  it("a shell variable in the command is judged as a merge too, never as the commit stop", () => {
    const out = bash(`git -C ${wt} merge $SHA`);
    expect(out?.decision).toBe("deny");
    expect(out?.reason).toContain('"merge" stop');
  });

  it("the same command from Code Mode or Monitor", () => {
    expectMergeStop(decide("REPL", { code: `require('child_process').execSync('${theMerge()}')` }));
    expectMergeStop(decide("Monitor", { command: theMerge() }));
  }, 60_000);

  it("no turn, another task's turn, or a turn that names no full commit id", () => {
    for (const value of [null, undefined, [], "x"]) {
      turn(value);
      expectMergeStop(bash(theMerge()), JSON.stringify(value));
    }
    for (const [task, base] of [
      ["298-bar.md", handed],
      [TASK, "main"],
      [TASK, handed.slice(0, 12)],
      [TASK, null],
      [TASK, [handed]],
    ]) {
      giveTurn(task as string, base);
      expectMergeStop(bash(theMerge()), `${String(task)} ${String(base)}`);
    }
  }, 60_000);

  it("a handed id that is no commit here, or a tag's own id", () => {
    git(root, "tag", "-a", "v1", "-m", "v1", handed);
    for (const id of ["1".repeat(40), git(root, "rev-parse", "v1"), git(root, "rev-parse", `${handed}^{tree}`)]) {
      giveTurn(TASK, id);
      expectMergeStop(bash(`git -C ${wt} merge ${id}`), id);
    }
  }, 60_000);

  it("a host session", () => {
    expectMergeStop(bash(theMerge(), {}));
  }, 60_000);

  it("a setting that changes a plain merge, and a replacement object", () => {
    for (const [key, value] of [
      [`branch.${BRANCH}.mergeOptions`, "-s ours"],
      ["pull.twohead", "ours"],
      ["merge.default", "keep"],
    ] as const) {
      git(root, "config", key, value);
      expectMergeStop(bash(theMerge()), key);
      git(root, "config", "--unset", key);
    }
    // The same setting given by the environment is in force too.
    const given = { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "pull.twohead", GIT_CONFIG_VALUE_0: "ours" };
    expectMergeStop(bash(theMerge(), { ...DOCKER, ...given }));
    git(root, "replace", handed, git(root, "rev-parse", `${handed}~1`));
    expectMergeStop(bash(theMerge()), "refs/replace");
  }, 60_000);

  it("a worktree on another branch, detached, or that is really the main checkout", () => {
    git(wt, "checkout", "-q", "--detach");
    expectMergeStop(bash(theMerge()), "detached");
    git(wt, "checkout", "-q", "-b", "other");
    expectMergeStop(bash(theMerge()), "another branch");
    git(wt, "checkout", "-q", BRANCH);
    expect(bash(theMerge())).toBeNull();

    // The folder's .git file pointed at the main checkout's own git directory, which is on the task branch.
    const saved = fs.readFileSync(path.join(wt, ".git"), "utf8");
    git(wt, "checkout", "-q", "--detach");
    git(root, "checkout", "-q", BRANCH);
    fs.writeFileSync(path.join(wt, ".git"), `gitdir: ${path.join(root, ".git")}\n`);
    expectMergeStop(bash(theMerge()), "repointed .git");
    fs.writeFileSync(path.join(wt, ".git"), saved);

    fs.renameSync(wt, `${wt}-real`);
    fs.symlinkSync(root, wt);
    expectMergeStop(bash(theMerge()), "linked to the main checkout");
  }, 60_000);

  it("a hook beside an older lib bundle keeps the merge stop instead of asking the user", () => {
    const dir = path.join(tmp, "old-runtime");
    fs.cpSync(scripts, dir, { recursive: true });
    const lib = path.join(dir, "lib", "maestro-epic.cjs");
    fs.renameSync(lib, path.join(dir, "lib", "real-epic.cjs"));
    fs.writeFileSync(
      lib,
      'const real = require("./real-epic.cjs");\nmodule.exports = { ...real, judgeHandedMerge: undefined };\n'
    );
    expectMergeStop(
      decide("Bash", { command: theMerge() }, DOCKER, path.join(dir, "maestro-approval-guard.js")),
      "old bundle"
    );
  }, 60_000);
});

describe("a conflict is finished with git commit under the same commit record (297)", () => {
  it("allows the commit, keeps merge --continue a merge stop, and leaves the default branch alone", () => {
    commitFile(wt, "app.txt", "ours\n");
    handed = commitFile(root, "app.txt", "theirs\n");
    const tip = head(wt);
    giveTurn();
    userApproves("commit", tip);
    expect(bash(theMerge())).toBeNull();
    expect(spawnSync("git", ["-C", wt, "merge", handed], { env: env() }).status).toBe(1);

    expectMergeStop(bash(`git -C ${wt} merge --continue`));
    fs.writeFileSync(path.join(wt, "app.txt"), "both\n");
    git(wt, "add", "--", "app.txt");
    expect(bash(`git -C ${wt} commit --no-edit`)).toBeNull();
    git(wt, "commit", "-q", "--no-edit");
    expect(git(wt, "rev-parse", "HEAD^1", "HEAD^2").split("\n")).toEqual([tip, handed]);
    expect(head(root)).toBe(handed);
    // The next commit is a new one to approve.
    expect(bash(`git -C ${wt} commit -m more`)?.decision).toBe("deny");
  }, 60_000);
});

describe("a container that shows an old copy of the epic's state (297)", () => {
  /** The host gives the turn; the container still shows the file as it was, beside the new stamp. */
  function staleView() {
    const old = fs.readFileSync(stateFile(), "utf8");
    giveTurn();
    stampExisting(stateFile());
    fs.writeFileSync(stateFile(), old);
  }

  it("the gate says to relaunch the worker and asks for no approval", () => {
    staleView();
    const out = bash(theMerge());
    expect(out?.decision).toBe("deny");
    expect(out?.reason).toContain("--resume");
    expect(out?.reason).toContain("ask the manager for the merge turn");
    expect(out?.reason).toContain("older than 0.16.143");
    expect(out?.reason).not.toContain("approval-request");
  }, 60_000);

  it("`tested` refuses before it runs the suite", () => {
    const ran = path.join(tmp, "suite-ran");
    fs.writeFileSync(
      path.join(root, ".claude", "maestro.json"),
      JSON.stringify({ version: 3, verify_command: `node -e "require('fs').writeFileSync('${ran}','x')"` })
    );
    git(wt, "merge", "-q", "--no-edit", handed);
    staleView();
    const r = runScript([STATUS, "tested", TASK, "--base", handed], {
      cwd: root,
      encoding: "utf8",
      env: env(DOCKER),
    });
    expect(r.status, r.stdout + r.stderr).toBe(1);
    expect(r.stdout).toContain("out of date in this container");
    expect(fs.existsSync(ran)).toBe(false);
  }, 60_000);
});

describe("merge-turn hands over the one command the gate accepts (297)", () => {
  it.each(["proj", "my proj", "it's"])(
    "in a project folder named %s",
    (name) => {
      if (name !== "proj") makeProject(name);
      const r = cli(["merge-turn", TASK, "--base", "main"]);
      expect(r.status, r.stderr).toBe(0);
      const steps = mergeTurnSteps(TASK, wt, handed);
      // `410`: the plain merge-turn records no approval, so the worker's line says it requests it as before.
      expect(r.stdout).toContain(
        `Your merge turn. ${handOverWorkerLead(plainMergeTurnHandOver(TASK, handed), TASK)} ${steps}`
      );
      const command = handedMergeCommand(wt, handed);
      expect(steps).toContain(command);
      expect(parseHandedMerge("Bash", { command })).toEqual({ dir: wt, sha: handed });
      expectCommitStop(bash(command));

      // `tested` names the same command when the branch does not contain the handed commit yet.
      const tested = runScript([STATUS, "tested", TASK, "--base", handed], {
        cwd: wt,
        encoding: "utf8",
        env: env({ ...DOCKER, CLAUDE_PROJECT_DIR: wt }),
      });
      expect(tested.stdout).toContain(command);
    },
    60_000
  );

  it("a task with no number leaves no turn held", () => {
    const r = cli(["merge-turn", "foo.md", "--base", "main"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("no task number");
    expect((JSON.parse(fs.readFileSync(stateFile(), "utf8")) as { merge_turn?: unknown }).merge_turn).toBeFalsy();
  });
});

describe("parseHandedMerge reads one exact text (297)", () => {
  const sha = "a1".repeat(20);
  const parse = (command: unknown) => parseHandedMerge("Bash", { command });

  it("takes the folder bare or quoted, and a 64-character id", () => {
    for (const command of [`git -C /w merge ${sha}`, `git -C '/w' merge ${sha}`, `git -C "/w" merge ${sha}`])
      expect(parse(command), command).toEqual({ dir: "/w", sha });
    expect(parse(`  git\t-C /w merge --no-ff ${"b".repeat(64)}\n`)?.sha).toBe("b".repeat(64));
  });

  it("refuses what a shell could read another way, and input of another type", () => {
    for (const command of [
      `git -C "/w$x" merge ${sha}`,
      `git -C "/w\\x" merge ${sha}`,
      `git -C "/\`id\`" merge ${sha}`,
      `git -C /w* merge ${sha}`,
      `git -C ~/w merge ${sha}`,
      `git -C w merge ${sha}`,
      `git -C '/w'x merge ${sha}`,
      `git -C /w merge ${sha}\r`,
      `git -C /w merge ${sha}\0`,
      `git -C /w merge \\\n${sha}`,
      `git -C /w merge\n${sha}`,
      `git -C /w merge\u00a0${sha}`,
      `git -C /w merge ${sha}\u2003`,
      `git -C /w merge ${sha}a`,
      `git -C /w merge -- ${sha}`,
      `/usr/bin/git -C /w merge ${sha}`,
      undefined,
      null,
      7,
      [`git -C /w merge ${sha}`],
    ])
      expect(parse(command), JSON.stringify(command)).toBeNull();
    for (const input of [null, undefined, "x", 7]) expect(parseHandedMerge("Bash", input)).toBeNull();
    expect(parseHandedMerge("REPL", { command: `git -C /w merge ${sha}` })).toBeNull();
  });

  it("stays fast on a very long command", () => {
    const started = Date.now();
    expect(parse(`git -C /w merge${" --no-ff".repeat(200_000)} x`)).toBeNull();
    expect(parse(`git -C '/${"a".repeat(1_000_000)} merge ${sha}`)).toBeNull();
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});

describe("every merge-turn text gives the same order and command (297)", () => {
  const read = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), "utf8");
  /** The text from `start` to the next heading. */
  const section = (text: string, start: string) => {
    const from = text.indexOf(start);
    expect(from, start).toBeGreaterThan(-1);
    const rest = text.slice(from + start.length);
    const end = rest.search(/\n#{1,3} /);
    return end === -1 ? rest : rest.slice(0, end);
  };
  const texts = (): [string, string][] => [
    ["merge-turn message", mergeTurnSteps(TASK, "/w", "a".repeat(40))],
    // 374: a Docker worker's merge-turn steps moved to the landing skill's containerized-worker reference.
    [
      "landing skill",
      section(read("plugins/maestro/skills/land-the-task/references/containerized-worker.md"), "## The merge turn"),
    ],
    [
      "manager skill",
      section(read("plugins/maestro/skills/maestro-manager/references/merging.md"), "### The merge turn"),
    ],
  ];

  it("commit approval, merge of the handed commit, tested, merge approval; never a rebase", () => {
    for (const [name, text] of texts()) {
      const steps = text.slice(text.search(/\(1\)|^1\. /m));
      const order = [
        /commit approval/,
        /git -C \S+(?: worktree>)? merge /,
        /\btested\b.*--base/,
        /merge approval for the new commit/,
      ];
      const found = order.map((re) => steps.search(re));
      expect(found, name).not.toContain(-1);
      expect(
        [...found].sort((a, b) => a - b),
        name
      ).toEqual(found);
      expect(text, name).toMatch(/never (?:a )?rebase/);
      expect(text, name).toContain("git commit");
    }
  });
});

describe("the guard lets a session run the task status CLI (297)", () => {
  // The CLI's own text once spelled a manager-only subcommand beside the epic CLI's name, and the guard
  // refused every command of it, a claim included.
  it("from a project's copy, and still refuses a script that does hold such a command", () => {
    const dir = path.join(root, ".claude", "scripts");
    fs.mkdirSync(dir, { recursive: true });
    const copy = path.join(dir, "maestro-task-status.cjs");
    fs.copyFileSync(STATUS, copy);
    for (const extra of [{}, DOCKER]) expect(bash(`node ${copy} claim ${TASK}`, extra)).toBeNull();
    const held = ["maestro-epic.cjs", ["app", "rove"].join(""), "--task x"].join(" ");
    fs.appendFileSync(copy, `\nconst run = "node ${held}";\n`);
    expect(bash(`node ${copy} claim ${TASK}`, {})?.decision).toBe("deny");
  }, 60_000);
});

// `315`: a host worker takes the same merge turn. Its worktree is the one the sandbox lets it move: a HEAD
// detached at its branch's tip. The worker is recorded in the epic as a host worker (no launch record, no
// Docker record). Host sessions run with no MAESTRO_WORKER_RUNTIME, so `{}` is passed to `bash` (not the default).
describe("a host worker that holds the merge turn (315)", () => {
  const HOST = {};
  /** Records the task's worker in the epic, as `add-worker` leaves it in state.json. */
  function recordWorker(runtime: "host" | "docker" | undefined, extra: Record<string, string> = {}) {
    const s = JSON.parse(fs.readFileSync(stateFile(), "utf8")) as { workers: unknown[] };
    s.workers = [{ name: "w-315", task: TASK, added_at: "2026-01-01T00:00:00.000Z", runtime, ...extra }];
    fs.writeFileSync(stateFile(), JSON.stringify(s));
  }

  beforeEach(() => {
    recordWorker("host");
    giveTurn();
  });

  it("a HEAD detached at the branch tip is the commit stop; the user's commit approval then allows the merge", () => {
    git(wt, "switch", "-q", "--detach");
    expectCommitStop(bash(theMerge(), HOST));
    userApproves("commit", head(wt));
    expect(bash(theMerge(), HOST)).toBeNull();
    const main = head(root);
    git(wt, "merge", "--no-edit", handed);
    expect(git(wt, "rev-parse", "HEAD^2")).toBe(handed);
    expect(head(root)).toBe(main);
  }, 60_000);

  it("a HEAD detached elsewhere than the branch tip is refused", () => {
    git(wt, "switch", "-q", "--detach");
    commitFile(wt, "more.txt", "more\n");
    const out = bash(theMerge(), HOST);
    expectMergeStop(out);
    expect(out?.reason).toContain("neither on task-297 nor detached at its tip");
  }, 60_000);

  it("no merge turn is refused, even with the worktree detached at its tip", () => {
    git(wt, "switch", "-q", "--detach");
    turn(null);
    expectMergeStop(bash(theMerge(), HOST));
  }, 60_000);

  it("a host worker's approvals stay the user's: the route never gives them to the manager", () => {
    const cfg = JSON.parse(fs.readFileSync(path.join(root, ".claude", "maestro.json"), "utf8"));
    expect(approvalRouteForTask(root, TASK, cfg, false).route).not.toBe("manager-judges");
  }, 60_000);

  it("isHostTaskWorker: true for a recorded, unfinished host worker only", () => {
    expect(isHostTaskWorker(root, TASK, env())).toBe(true);
    recordWorker("host", { finished_at: "2026-01-02T00:00:00.000Z" });
    expect(isHostTaskWorker(root, TASK, env())).toBe(false);
  });

  it("isHostTaskWorker: false for a Docker worker, a worker with no record, and a plain session", () => {
    recordWorker("docker");
    expect(isHostTaskWorker(root, TASK, env())).toBe(false);
    recordWorker(undefined);
    expect(isHostTaskWorker(root, TASK, env())).toBe(true); // no runtime recorded: no launch record, so host
    const s = JSON.parse(fs.readFileSync(stateFile(), "utf8")) as { workers: unknown[] };
    s.workers = [];
    fs.writeFileSync(stateFile(), JSON.stringify(s));
    expect(isHostTaskWorker(root, TASK, env())).toBe(false);
    expect(isHostTaskWorker(root, "298-bar.md", env())).toBe(false);
  });

  it("merge-turn for a host worker hands over the host steps, and says the approvals stay the user's", () => {
    const r = cli(["merge-turn", TASK, "--base", "main"]);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain(`Your merge turn. ${mergeTurnSteps(TASK, wt, handed, true)}`);
    expect(r.stdout).toContain("switch --detach");
    expect(r.stdout).toContain("advance-branch");
    expect(r.stdout).toContain("--worktree");
    expect(r.stdout).toContain("SendMessage");
    expect(r.stdout).not.toContain("herdr pane run");
    expect(r.stdout).toContain(
      "Its commit and merge approvals stay the user's: escalate them, never approve them yourself."
    );
  }, 60_000);

  it("merge-turn for a Docker worker keeps the container text and no host steps", () => {
    recordWorker("docker");
    const r = cli(["merge-turn", TASK, "--base", "main"]);
    expect(r.status, r.stderr).toBe(0);
    // `326`: merge-turn types the line itself; with no recorded pane it says NOT delivered, never herdr pane run.
    expect(r.stdout).not.toContain("herdr pane run");
    expect(r.stdout).toContain("NOT delivered");
    expect(r.stdout).not.toContain("switch --detach");
    expect(r.stdout).not.toContain("stay the user's");
  }, 60_000);
});
