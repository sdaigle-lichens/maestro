// `392`: the advice the hooks and scripts print, run as the fixture project's own installed copies
// (.claude/scripts, installed by installRuntime through setupEpicRepo) with MAESTRO_WORKER_RUNTIME=docker
// and on the host. Inside a Docker worker no output names maestro-sandbox-allow or /maestro-update, and a
// host step is a `! node` line whose path lies under the main checkout. On the host every text is unchanged.
// Nothing is mocked: a real epic repo and worktree, real spawns or in-process runs of the real scripts,
// HOME pinned and CLAUDE_CODE_SESSION_ID set or deleted per spawn (rule 064).
// The guard and gate copies that run with their lib missing are real copies of the plugin's hooks,
// placed where a stale or partial project would have them.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { PLUGIN_ROOT, pluginVersion, recordInstalledPlugin } from "../helpers/protected-copy.js";
import { setupEpicRepo, CONTAINER, type EpicRepo } from "../helpers/worker-epic-189.js";
import type { DecisionRecord, TallyRow } from "../../src/core/team-meeting.js";

import { agentForksPath, hashAgentBody, writeAgentForkRecord } from "../../src/core/agent-fork-record.js";
import type { AgentForkRecord } from "../../src/core/contracts.js";

const PLUGIN_SCRIPTS = path.join(PLUGIN_ROOT, "scripts");
const FORBIDDEN = /maestro-sandbox-allow|\/maestro-update/;
const HOST: NodeJS.ProcessEnv = {};
const SID = "sess-392-hooks";
// Built from parts so this file never holds the approvals path or a commit command as one literal.
const APPROVALS_READ = "cat " + ["~", ".config", "maestro", "approvals", "x.json"].join("/");
const GIT_COMMIT = ["git", "commit", "-m", "x"].join(" ");

let tmp: string;
let repo: EpicRepo;

const proj = (name: string) => path.join(repo.root, ".claude", "scripts", name);
const nolibDir = () => path.join(tmp, "nolib", ".claude", "scripts");

interface Ran {
  status: number | null;
  stdout: string;
  stderr: string;
}

/** One spawn (or in-process run) of a script with the given marker env, HOME pinned to the fixture. */
function run(
  script: string,
  env: NodeJS.ProcessEnv,
  opts: { cwd?: string; input?: unknown; args?: string[] } = {}
): Ran {
  const spawn = () =>
    runScript([script, ...(opts.args ?? [])], {
      ...(opts.cwd ? { cwd: opts.cwd } : {}),
      ...(opts.input === undefined ? {} : { input: JSON.stringify(opts.input) }),
      encoding: "utf8",
      env: pinnedEnv(repo.home, env),
    });
  const r = spawn();
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

/**
 * The host step in a container. The fixture's main checkout is not a read-only mount (EROFS), so
 * `trustedHostScript` refuses its copy and the step names the main checkout in prose: never a `!` line, and
 * never a worktree or container path. The `!` line on an EROFS mount is covered in container-advice-392.
 */
function expectHostStep(text: string) {
  expect(text).toContain(`refreshed from a host session in ${repo.root}`);
  expect(text).not.toContain("! ");
  expect(text).not.toContain(repo.wt);
}

/** Replace files for the duration of `fn`, then put their original text back. */
function withFiles<T>(edits: [string, string][], fn: () => T): T {
  const originals = edits.map(([f]) => fs.readFileSync(f, "utf8"));
  for (const [f, text] of edits) fs.writeFileSync(f, text);
  try {
    return fn();
  } finally {
    edits.forEach(([f], i) => fs.writeFileSync(f, originals[i]!));
  }
}

const cfgFile = (dir: string) => path.join(dir, ".claude", "maestro.json");

/** The project's runtimeVersion set to `v` in the main checkout and the worktree, restored after. */
function withRuntimeVersion<T>(v: string, fn: () => T): T {
  const edits = [repo.root, repo.wt].map((dir) => {
    const cfg = JSON.parse(fs.readFileSync(cfgFile(dir), "utf8"));
    return [cfgFile(dir), JSON.stringify({ ...cfg, runtimeVersion: v })] as [string, string];
  });
  return withFiles(edits, fn);
}

/** The main checkout's maestro.json moved away, so the project reads as not configured. */
function withoutConfig<T>(fn: () => T): T {
  const file = cfgFile(repo.root);
  const text = fs.readFileSync(file, "utf8");
  fs.rmSync(file);
  try {
    return fn();
  } finally {
    fs.writeFileSync(file, text);
  }
}

/** A stale copy of a meeting-aware hook: present, and without the marker the team-meeting checks for. */
function withStaleMeetingCopy<T>(fn: () => T): T {
  const file = path.join(repo.root, ".claude", "scripts", "maestro-inject-agent-context.cjs");
  if (!fs.existsSync(file)) throw new Error("fixture has no maestro-inject-agent-context.cjs copy");
  return withFiles([[file, "// an older copy, before team meetings\n"]], fn);
}

const row = (id: string, agent: string): TallyRow => ({
  id,
  agent,
  supporters: [],
  kind: "agent.edit",
  target: `agent:${agent}`,
  tier: "approval",
  change: "c",
  rationale: "r",
});

beforeAll(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "container-hooks-392-")));
  repo = await setupEpicRepo(tmp);
  // The plugin record the copies compare against: this plugin, in the fixture HOME.
  recordInstalledPlugin(repo.home, { version: pluginVersion() });
  // setupEpicRepo sets manager_approval after the install, so re-render the HANDOFFS region from the final maestro.json.
  const rendered = runScript(
    [path.join(repo.root, ".claude", "scripts", "maestro-render-orchestrator.cjs"), repo.root],
    {
      encoding: "utf8",
      env: pinnedEnv(repo.home, HOST),
    }
  );
  if (rendered.status !== 0) throw new Error("render failed: " + rendered.stderr);
  // The hooks that run with their lib missing: real plugin sources, renamed to the project form.
  fs.mkdirSync(nolibDir(), { recursive: true });
  fs.copyFileSync(
    path.join(PLUGIN_SCRIPTS, "maestro-check-runtime.cjs"),
    path.join(nolibDir(), "maestro-check-runtime.cjs")
  );
  fs.copyFileSync(
    path.join(PLUGIN_SCRIPTS, "maestro-approval-guard.js"),
    path.join(nolibDir(), "maestro-approval-guard.cjs")
  );
  fs.copyFileSync(
    path.join(PLUGIN_SCRIPTS, "maestro-human-review-gate.js"),
    path.join(nolibDir(), "maestro-human-review-gate.cjs")
  );
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("maestro-step0.cjs, the p094 update branch and its siblings (392)", () => {
  const prompt = { hook_event_name: "UserPromptExpansion", command_name: "maestro" };

  it("installed copy exists in the fixture", () => {
    expect(fs.existsSync(proj("maestro-step0.cjs"))).toBe(true);
    expect(fs.existsSync(path.join(repo.root, ".claude", "scripts", "lib", "maestro-session.cjs"))).toBe(true);
  });

  it("update, host: keeps INSTRUCTIONS.update verbatim", () => {
    const r = withRuntimeVersion("0.0.1", () =>
      run(proj("maestro-step0.cjs"), HOST, { cwd: repo.root, input: { ...prompt, cwd: repo.root } })
    );
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("Run /maestro-update first, then say in one line what it changed and carry on.");
    expect(r.stdout).not.toContain("Docker worker");
  });

  it("update, Docker worker in its worktree: no update command, host ! line with the main checkout's path", () => {
    const r = withRuntimeVersion("0.0.1", () =>
      run(proj("maestro-step0.cjs"), CONTAINER, { cwd: repo.root, input: { ...prompt, cwd: repo.root } })
    );
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("Maestro readiness check: project runtime 0.0.1 is behind plugin");
    expect(r.stdout).toContain("refreshed on the host, never in this container");
    expect(r.stdout).not.toMatch(FORBIDDEN);
    expectHostStep(r.stdout);
  });

  it("not ready, host: keeps the /maestro-install text", () => {
    const r = withoutConfig(() =>
      run(proj("maestro-step0.cjs"), HOST, { cwd: repo.root, input: { ...prompt, cwd: repo.root } })
    );
    expect(r.status).toBe(2);
    expect(r.stderr).toContain(
      "Run /maestro-install (or, if this project is already set up, /maestro-update) and try again."
    );
  });

  it("not ready, Docker worker: names the main checkout, no install or update command", () => {
    const r = withoutConfig(() =>
      run(proj("maestro-step0.cjs"), CONTAINER, { cwd: repo.root, input: { ...prompt, cwd: repo.root } })
    );
    expect(r.status).toBe(2);
    expect(r.stderr).toContain(
      `It is set up from a host session in ${repo.root}, never in this Docker worker's container`
    );
    expect(r.stderr).not.toMatch(FORBIDDEN);
    expect(r.stderr).not.toContain("/maestro-install");
  });

  it("plugin behind the project, Docker worker: the notice names no update command", () => {
    const r = withRuntimeVersion("99.0.0", () =>
      run(proj("maestro-step0.cjs"), CONTAINER, { cwd: repo.root, input: { ...prompt, cwd: repo.root } })
    );
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("is newer than this Docker worker's maestro plugin");
    expect(r.stdout).toContain("updated on the host, never in this container");
    expect(r.stdout).not.toMatch(FORBIDDEN);
  });

  it("plugin behind the project, host: keeps the do-not-update notice", () => {
    const r = withRuntimeVersion("99.0.0", () =>
      run(proj("maestro-step0.cjs"), HOST, { cwd: repo.root, input: { ...prompt, cwd: repo.root } })
    );
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("is newer than the installed maestro plugin");
    expect(r.stdout).toContain("Do NOT run /maestro-update — it would downgrade the project.");
  });
});

describe("approval guard copy with its lib missing (392)", () => {
  const guard = () => path.join(nolibDir(), "maestro-approval-guard.cjs");
  const decide = (r: Ran) => {
    expect(r.status, r.stderr).toBe(0);
    return JSON.parse(r.stdout).hookSpecificOutput as { permissionDecision: string; permissionDecisionReason: string };
  };
  const commit = { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: GIT_COMMIT } };
  const read = { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: APPROVALS_READ } };

  it("landing gate, host: keeps /maestro-update refreshes the scripts", () => {
    const h = decide(run(guard(), HOST, { input: { ...commit, cwd: repo.wt } }));
    expect(h.permissionDecision).toBe("ask");
    expect(h.permissionDecisionReason).toBe(
      "Maestro landing gate: the approval library could not be loaded, so this landing stop was not checked. Confirm only if the user approved it. /maestro-update refreshes the scripts."
    );
  });

  it("landing gate, Docker worker: asks with the host step and no update command", () => {
    const d = decide(run(guard(), CONTAINER, { input: { ...commit, cwd: repo.wt } }));
    expect(d.permissionDecision).toBe("ask");
    expect(d.permissionDecisionReason).toContain("Confirm only if the user approved it. This is a Docker worker");
    expect(d.permissionDecisionReason).not.toMatch(FORBIDDEN);
    expectHostStep(d.permissionDecisionReason);
  });

  it("fail-closed on a call naming the approvals folder, host: keeps /maestro-update refreshes the scripts", () => {
    const h = decide(run(guard(), HOST, { input: { ...read, cwd: repo.wt } }));
    expect(h.permissionDecision).toBe("deny");
    expect(h.permissionDecisionReason).toMatch(
      /^Maestro approval guard: the check failed \([\s\S]+\)\. \/maestro-update refreshes the scripts\.$/
    );
  });

  it("fail-closed on a call naming the approvals folder, Docker worker: deny with the host step", () => {
    const d = decide(run(guard(), CONTAINER, { input: { ...read, cwd: repo.wt } }));
    expect(d.permissionDecision).toBe("deny");
    expect(d.permissionDecisionReason).toContain("Maestro approval guard: the check failed (");
    expect(d.permissionDecisionReason).toContain("This is a Docker worker");
    expect(d.permissionDecisionReason).not.toMatch(FORBIDDEN);
    expectHostStep(d.permissionDecisionReason);
  });
});

describe("human review gate copy with its lib missing (392)", () => {
  const gate = () => path.join(nolibDir(), "maestro-human-review-gate.cjs");
  const ask = { hook_event_name: "PreToolUse", tool_name: "AskUserQuestion", tool_input: {} };
  const recording = {
    hook_event_name: "PostToolUse",
    tool_name: "AskUserQuestion",
    tool_input: { answer: "approval-escalation: r1" },
  };

  it("ask on a failed check, host: keeps /maestro-update refreshes the scripts", () => {
    const r = run(gate(), HOST, { input: { ...ask, cwd: repo.wt } });
    expect(r.status, r.stderr).toBe(0);
    const reason = JSON.parse(r.stdout).hookSpecificOutput.permissionDecisionReason as string;
    expect(reason).toMatch(
      /^Maestro review gate: the check failed \([\s\S]+\), so it cannot tell whether a review stop applies\. Approve only if this does not skip a human or manager review; \/maestro-update refreshes the scripts\.$/
    );
  });

  it("ask on a failed check, Docker worker: the host step, no update command", () => {
    const r = run(gate(), CONTAINER, { input: { ...ask, cwd: repo.wt } });
    expect(r.status, r.stderr).toBe(0);
    const reason = JSON.parse(r.stdout).hookSpecificOutput.permissionDecisionReason as string;
    expect(reason).toContain(
      "applies. Approve only if this does not skip a human or manager review. This is a Docker worker"
    );
    expect(reason).not.toMatch(FORBIDDEN);
    expectHostStep(reason);
  });

  it("recording failure, host: keeps /maestro-update refreshes the scripts", () => {
    const r = run(gate(), HOST, { input: { ...recording, cwd: repo.wt } });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("the hook failed (");
    expect(r.stdout).toContain("/maestro-update refreshes the scripts");
  });

  it("recording failure, Docker worker: the host step, no update command", () => {
    const r = run(gate(), CONTAINER, { input: { ...recording, cwd: repo.wt } });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("the hook failed (");
    expect(r.stdout).toContain("This is a Docker worker");
    expect(r.stdout).not.toMatch(FORBIDDEN);
    expectHostStep(r.stdout);
  });
});

describe("team meeting refusals against a stale meeting copy (392)", () => {
  const team = () => path.join(PLUGIN_SCRIPTS, "maestro-team-meeting.cjs");
  const refusal = (r: Ran) => JSON.parse(r.stdout).reason as string;
  const sessionDir = () => path.join(repo.root, ".claude", "maestro_sessions");
  /** A decision for one approved row, so owner-runs gets as far as its copy check. */
  const withDecision = (fn: () => Ran): Ran => {
    const dir = path.join(sessionDir(), SID, "meeting");
    fs.mkdirSync(dir, { recursive: true });
    const record: DecisionRecord = { meetingId: "m-392", conflictTargets: [], rows: [row("backend-1", "backend")] };
    fs.writeFileSync(path.join(dir, "decision.json"), JSON.stringify(record));
    try {
      return fn();
    } finally {
      fs.rmSync(sessionDir(), { recursive: true, force: true });
    }
  };

  it("start, host: keeps run /maestro-update first", () => {
    const r = withStaleMeetingCopy(() =>
      run(team(), HOST, { cwd: repo.root, args: ["start", "--mode", "review", repo.root] })
    );
    expect(r.status).toBe(1);
    expect(refusal(r)).toMatch(/predates team meetings — run \/maestro-update first\.$/);
  });

  it("start, Docker worker: the host step, no update command", () => {
    const r = withStaleMeetingCopy(() =>
      run(team(), CONTAINER, { cwd: repo.root, args: ["start", "--mode", "review", repo.root] })
    );
    expect(r.status).toBe(1);
    const reason = refusal(r);
    expect(reason).toContain("predates team meetings — This is a Docker worker");
    expect(reason).not.toMatch(FORBIDDEN);
    expectHostStep(reason);
  });

  it("owner runs, host: keeps run /maestro-update first", () => {
    const r = withDecision(() =>
      withStaleMeetingCopy(() =>
        run(
          team(),
          { ...HOST, CLAUDE_CODE_SESSION_ID: SID },
          { cwd: repo.root, args: ["owner-runs", "--approved", "backend-1", repo.root] }
        )
      )
    );
    expect(r.status, r.stdout).toBe(1);
    expect(refusal(r)).toMatch(/predates owner-run marking — run \/maestro-update first\.$/);
  });

  it("owner runs, Docker worker: the host step, no update command", () => {
    const r = withDecision(() =>
      withStaleMeetingCopy(() =>
        run(
          team(),
          { ...CONTAINER, CLAUDE_CODE_SESSION_ID: SID },
          { cwd: repo.root, args: ["owner-runs", "--approved", "backend-1", repo.root] }
        )
      )
    );
    expect(r.status, r.stdout).toBe(1);
    const reason = refusal(r);
    expect(reason).toContain("predates owner-run marking — This is a Docker worker");
    expect(reason).not.toMatch(FORBIDDEN);
    expectHostStep(reason);
  });
});

describe("maestro-sandbox-allow.cjs in a Docker worker (392)", () => {
  const sandbox = () => path.join(PLUGIN_SCRIPTS, "maestro-sandbox-allow.cjs");

  it("--remove writes nothing and names no command", () => {
    const file = path.join(repo.wt, ".claude", "settings.local.json");
    const sentinel = '{"sentinel":"392"}\n';
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, sentinel);
    try {
      const r = run(sandbox(), CONTAINER, { args: ["--remove", repo.wt] });
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout).not.toMatch(FORBIDDEN);
      expect(JSON.parse(r.stdout)).toMatchObject({ ok: true, containerWorker: true, upToDate: true });
      expect(fs.readFileSync(file, "utf8")).toBe(sentinel);
    } finally {
      fs.rmSync(file, { force: true });
    }
  });

  // 392 defect: --print ran before the container branch, so a Docker worker got the worktree path it was given (a
  // container path). Now a host step names only the main checkout's own copy on a read-only mount (EROFS); the
  // fixture's main checkout is not one, so each host step is refused with no line rather than printed with a
  // worktree or container path. The EROFS path itself is covered in container-advice-392 through its probe seam.
  it("--print merge, rebase and switch-back in a Docker worker never print the worker's worktree (392)", () => {
    for (const id of ["merge", "rebase", "switch-back"]) {
      const r = run(sandbox(), CONTAINER, { args: ["--print", id, repo.wt] });
      expect(r.status).toBe(1);
      expect(r.stdout).toBe("");
      expect(r.stderr).toContain(`${id} is a host step and cannot be printed here`);
      expect(r.stderr).toContain("is not on a read-only mount");
      expect(r.stderr).not.toContain(repo.wt);
    }
  });

  it("--print install and uninstall in a Docker worker are refused, with no line (392)", () => {
    for (const id of ["install", "uninstall"]) {
      const r = run(sandbox(), CONTAINER, { args: ["--print", id, repo.wt] });
      expect(r.status).toBe(1);
      expect(r.stdout).toBe("");
      expect(r.stderr).toContain(`${id} is a host step and cannot be printed here`);
    }
  });

  it("--print worktree and freeform-check in a Docker worker stay the worker's own plain line (324, 392)", () => {
    const wt = fs.realpathSync(repo.wt);
    for (const id of ["worktree", "freeform-check"]) {
      const r = run(sandbox(), CONTAINER, { args: ["--print", id, repo.wt] });
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout).toBe(
        `node ${path.join(wt, ".claude", "scripts", "maestro-task-status.cjs")} --project ${wt} ${id}\n`
      );
    }
  });

  it("--print merge on the host keeps its printed line unchanged", () => {
    const r = run(sandbox(), HOST, { args: ["--print", "merge", repo.wt] });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toBe(
      `! node ${path.join(PLUGIN_SCRIPTS, "maestro-task-status.cjs")} --project ${repo.wt} merge\n`
    );
  });
});

describe("maestro-step0.cjs fork notice in a Docker worker (392)", () => {
  const prompt = { hook_event_name: "UserPromptExpansion", command_name: "maestro" };
  const TEMPLATE = path.join(PLUGIN_ROOT, "agents", "reviewer.md");
  const OLDER_BODY = "\n# Reviewer\n\nAn older body the plugin has since changed.\n";

  /**
   * A plugin-tier fork of the plugin's reviewer agent, recorded at an older plugin version and an older
   * template body, so the template has moved and the fork is diverged. Restored after `fn`.
   */
  function withDivergedFork<T>(fn: () => T): T {
    const forkFile = path.join(repo.root, ".claude", "agents", "reviewer.md");
    const recordFile = agentForksPath(repo.root);
    const forkBefore = fs.existsSync(forkFile) ? fs.readFileSync(forkFile, "utf8") : null;
    const recordBefore = fs.existsSync(recordFile) ? fs.readFileSync(recordFile, "utf8") : null;
    fs.mkdirSync(path.dirname(forkFile), { recursive: true });
    fs.writeFileSync(forkFile, fs.readFileSync(TEMPLATE, "utf8").replace("You review", "You carefully review"));
    const record: AgentForkRecord = {
      agentName: "reviewer",
      sourceTier: "plugin",
      sourcePlugin: "maestro",
      pluginVersion: "0.0.1",
      templateBodyHash: hashAgentBody(OLDER_BODY),
      templateBody: OLDER_BODY,
      forkedAt: new Date().toISOString(),
    };
    writeAgentForkRecord(repo.root, record);
    try {
      return fn();
    } finally {
      if (forkBefore === null) fs.rmSync(forkFile, { force: true });
      else fs.writeFileSync(forkFile, forkBefore);
      if (recordBefore === null) fs.rmSync(recordFile, { force: true });
      else fs.writeFileSync(recordFile, recordBefore);
    }
  }

  const noticeLine = (stdout: string) => {
    const line = stdout.split("\n").find((l) => l.includes("Forked agents behind their template"));
    expect(line, stdout).toBeTruthy();
    return line as string;
  };

  it("Docker worker: the fork notice names no /maestro-update and ends at update/keep/detach", () => {
    const r = withDivergedFork(() =>
      run(proj("maestro-step0.cjs"), CONTAINER, { cwd: repo.root, input: { ...prompt, cwd: repo.root } })
    );
    expect(r.status, r.stderr).toBe(0);
    const line = noticeLine(r.stdout);
    expect(line).toContain("Forked agents behind their template: reviewer.");
    expect(line).toMatch(/then update\/keep\/detach\.$/);
    expect(line).not.toMatch(FORBIDDEN);
  });

  it("host: the fork notice keeps '(or /maestro-update).'", () => {
    const r = withDivergedFork(() =>
      run(proj("maestro-step0.cjs"), HOST, { cwd: repo.root, input: { ...prompt, cwd: repo.root } })
    );
    expect(r.status, r.stderr).toBe(0);
    expect(noticeLine(r.stdout)).toMatch(/then update\/keep\/detach \(or \/maestro-update\)\.$/);
  });
});

describe("--print in a Docker worker when the main checkout is trusted (392)", () => {
  // The success branch (printContainerCommand -> trustedHostScript) needs the write check to answer EROFS, which
  // an unprivileged fixture cannot produce. A NODE_OPTIONS preload answers EROFS for W_OK checks under the
  // fixture's main checkout and nothing else; every other call is the real fs. This is a real spawn, not
  // runScript, because it tests a Node flag.
  const sandboxScript = path.join(PLUGIN_SCRIPTS, "maestro-sandbox-allow.cjs");
  const preloadFile = () => path.join(tmp, "erofs-preload.cjs");
  const PRELOAD = [
    'const fs = require("fs");',
    'const path = require("path");',
    "const MAIN = process.env.EROFS_MAIN;",
    "const realAccess = fs.accessSync;",
    "fs.accessSync = function (p, mode, ...rest) {",
    "  const target = path.resolve(String(p));",
    "  if (MAIN && (mode & fs.constants.W_OK) && (target === MAIN || target.startsWith(MAIN + path.sep))) {",
    '    const e = new Error("EROFS: read-only file system, access \'" + target + "\'");',
    '    e.code = "EROFS";',
    "    e.errno = -30;",
    '    e.syscall = "access";',
    "    e.path = target;",
    "    throw e;",
    "  }",
    "  return realAccess.call(this, p, mode, ...rest);",
    "};",
    "",
  ].join("\n");

  /** A real spawn of the sandbox-allow script with the EROFS preload, HOME pinned to `home`. */
  function printWithReadOnlyMain(args: string[], home: string, extra: NodeJS.ProcessEnv) {
    fs.writeFileSync(preloadFile(), PRELOAD);
    // The flag leads argv, so no listed script is the first argument (run-script.test.ts checks that one).
    return spawnSync(process.execPath, ["--require", preloadFile(), sandboxScript, ...args], {
      encoding: "utf8",
      env: {
        ...pinnedEnv(home, extra),
        NODE_OPTIONS: `--require ${preloadFile()}`,
        EROFS_MAIN: repo.root,
      },
    });
  }

  const expectMainLine = (stdout: string, id: string) => {
    expect(stdout).toBe(`! node ${repo.root}/.claude/scripts/maestro-task-status.cjs --project ${repo.root} ${id}\n`);
    expect(stdout).not.toContain(repo.wt);
    expect(stdout).not.toContain(PLUGIN_ROOT);
    expect(stdout).not.toMatch(FORBIDDEN);
  };

  for (const id of ["merge", "rebase", "switch-back"]) {
    it(`--print ${id} in a Docker worker with a trusted main checkout prints the main checkout's own line (392)`, () => {
      const r = printWithReadOnlyMain(["--print", id, repo.wt], repo.home, CONTAINER);
      expect(r.status, r.stderr).toBe(0);
      expectMainLine(r.stdout, id);
    });
  }

  it("--print merge with a main checkout planted under HOME still refuses, even on a read-only answer (392)", () => {
    // HOME is the fixture's parent folder, so the main checkout sits inside it: trustedHostScript refuses first.
    const r = printWithReadOnlyMain(["--print", "merge", repo.wt], tmp, CONTAINER);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("is inside this container's home");
  });
});
