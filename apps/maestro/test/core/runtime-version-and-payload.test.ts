// `087` through the REAL scripts: the readiness check's semantic version compare (and the app's
// refreshStaleRuntime reaching the same verdict), /maestro-update's installer refusing a downgrade,
// the SubagentStop hook's third issue (`missing_payload`), the required-payload instruction on a
// first run / cold re-run / resume, and the `SubagentHandback` hand-back recovery behind 084's false
// missing-HANDOFF flags. Temp projects, a temp HOME, nothing mocked. HOME pinned and
// CLAUDE_CODE_SESSION_ID always set or deleted (never inherited).

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  installRuntime,
  installStatus,
  findUpPluginRoot,
  refreshStaleRuntime,
  shippedRuntimeVersion,
} from "../../src/core/install.js";
import { writeConfig, readConfig } from "../../src/core/config.js";
import { compareRuntimeVersions, runtimeNeedsRefresh } from "../../src/core/runtime-version.js";
import { checkPayload } from "../../src/core/handoff-check.js";
import { handbackHandoff, hasHandbackCall, awaitHandback, runProfile } from "../../src/core/handoff-label.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript, runScriptOrThrow } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const PLUGIN_SCRIPTS = path.join(PLUGIN_ROOT, "scripts");

vi.setConfig({ testTimeout: 30_000 });

const SESS = "sess-087-aaa";

// main -> backend -> test -> scribe, and test -> backend on "tests failed".
// backend/test and test/backend resolve a seeded protocol (a payload is expected); test/scribe
// resolves none anywhere (no payload expected).
const cfg = {
  version: 3,
  agents_available: ["backend", "test", "scribe"],
  skills_available: [],
  workflow_instances: [
    { name: "backend", agent: "backend", loaded_skills: [], referenced_skills: [] },
    { name: "test", agent: "test", loaded_skills: [], referenced_skills: [] },
    { name: "scribe", agent: "scribe", loaded_skills: [], referenced_skills: [] },
  ],
  workflows: [
    {
      name: "feature",
      nodes: [
        { id: "backend", type: "agent", instance: "backend", position: { x: 0, y: 100 } },
        { id: "test", type: "agent", instance: "test", position: { x: 0, y: 200 } },
        { id: "scribe", type: "agent", instance: "scribe", position: { x: 0, y: 300 } },
      ],
      edges: [
        { from: "main-session", to: "backend", kind: "success", sourceHandle: "bottom", targetHandle: "top" },
        { from: "backend", to: "test", kind: "success", sourceHandle: "bottom", targetHandle: "top" },
        { from: "test", to: "scribe", kind: "success", sourceHandle: "bottom", targetHandle: "top" },
        {
          from: "test",
          to: "backend",
          kind: "condition",
          label: "tests failed",
          sourceHandle: "right",
          targetHandle: "top",
        },
      ],
    },
  ],
  rules: [],
} as unknown as MaestroConfigV3;

let tmp: string;
let home: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-087-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function env(root: string, sessionId: string | null): NodeJS.ProcessEnv {
  const e: NodeJS.ProcessEnv = { ...process.env, CLAUDE_PROJECT_DIR: root, HOME: home };
  if (sessionId === null) delete e.CLAUDE_CODE_SESSION_ID;
  else e.CLAUDE_CODE_SESSION_ID = sessionId;
  return e;
}

function run(file: string, args: string[], root: string, sessionId: string | null, input?: unknown) {
  const r = runScript([file, ...args], {
    encoding: "utf8",
    env: env(root, sessionId),
    ...(input !== undefined ? { input: JSON.stringify(input) } : {}),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

const projectScript = (root: string, name: string, args: string[], input?: unknown, sessionId: string | null = SESS) =>
  run(path.join(root, ".claude", "scripts", name), args, root, sessionId, input);

const sessionDir = (root: string) => path.join(root, ".claude", "maestro_sessions", SESS);
const readState = (root: string) => JSON.parse(fs.readFileSync(path.join(sessionDir(root), "session.json"), "utf8"));
const readLog = (root: string): Record<string, any>[] => {
  const f = path.join(sessionDir(root), "log.jsonl");
  if (!fs.existsSync(f)) return [];
  return fs
    .readFileSync(f, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
};
/** `144`: SESS claims no task, so its lanes live under `session-<first 8 chars of its id>`. */
const SCOPE = "session-sess-087";
const CH = `.claude/channels/${SCOPE}`;
const lane = (root: string, receiver: string, sender: string) =>
  path.join(root, ".claude", "channels", SCOPE, receiver, `${sender}.1.md`);
function writePayload(root: string, receiver: string, sender: string, body = "{}\n") {
  fs.mkdirSync(path.dirname(lane(root, receiver, sender)), { recursive: true });
  fs.writeFileSync(lane(root, receiver, sender), body);
}

async function installed(name = "repo"): Promise<string> {
  return fromTemplate("installed", path.join(tmp, name), async (root) => {
    execFileSync("git", ["init", "-q"], { cwd: root });
    writeConfig(root, cfg);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "report-defaults.sqlite"),
      path.join(path.dirname(root), "project-tags.sqlite"),
      path.join(path.dirname(root), "handoff-defaults.sqlite")
    );
  });
}

const subagentStart = (root: string, agent: string, id: string) =>
  projectScript(root, "maestro-subagent-log.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "SubagentStart",
    agent_type: agent,
    agent_id: id,
  });

const subagentStop = (root: string, agent: string, id: string, extra: Record<string, unknown>) =>
  projectScript(root, "maestro-subagent-log.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "SubagentStop",
    agent_type: agent,
    agent_id: id,
    ...extra,
  });

function inject(root: string, agent: string, id: string): string {
  const r = projectScript(root, "maestro-inject-agent-context.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "SubagentStart",
    agent_type: agent,
    agent_id: id,
  });
  expect(r.code, r.stderr).toBe(0);
  if (!r.stdout.trim()) return "";
  return JSON.parse(r.stdout).hookSpecificOutput.additionalContext as string;
}

// A meeting needs a ready project (its start runs the readiness check), so render first.
function startMeeting(root: string) {
  runScriptOrThrow([path.join(root, ".claude", "scripts", "maestro-render-orchestrator.cjs"), root], {
    env: env(root, null),
  });
  const m = run(
    path.join(PLUGIN_SCRIPTS, "maestro-team-meeting.cjs"),
    ["start", "--mode", "review", "--participants", "backend", root],
    root,
    SESS
  );
  expect(m.code, m.stdout + m.stderr).toBe(0);
}

const handoffEntry = (root: string, id: string) =>
  readLog(root)
    .filter((e) => e.kind === "handoff" && e.agent_id === id)
    .pop()!;

// ── 1. the readiness check: older / equal / newer ──────────────────────────────────────────────────

describe("readiness check compares versions semantically (087 item 1)", () => {
  function writeInstalledPlugins(version: string) {
    const dir = path.join(home, ".claude", "plugins");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "installed_plugins.json"),
      JSON.stringify({
        version: 1,
        plugins: {
          "maestro@maestro": [
            { scope: "user", version, installedAt: "2026-01-01T00:00:00.000Z", installPath: "/cache/maestro" },
          ],
        },
      })
    );
  }

  async function project(stamp: string | undefined): Promise<string> {
    const root = await installed();
    runScriptOrThrow([path.join(root, ".claude", "scripts", "maestro-render-orchestrator.cjs"), root], {
      env: env(root, null),
    });
    const current = readConfig(root)!;
    const next = { ...current } as MaestroConfigV3 & { runtimeVersion?: string };
    if (stamp === undefined) delete next.runtimeVersion;
    else next.runtimeVersion = stamp;
    writeConfig(root, next);
    return root;
  }

  const check = (root: string) =>
    JSON.parse(projectScript(root, "maestro-check-runtime.cjs", [], undefined, null).stdout);
  const step0 = (root: string) =>
    projectScript(
      root,
      "maestro-step0.cjs",
      [],
      { cwd: root, hook_event_name: "UserPromptExpansion", command_name: "maestro" },
      null
    );

  it("project NEWER than the plugin (the live 0.10.6 vs 0.10.5 case): continue, plugin-behind notice, no /maestro-update", async () => {
    const root = await project("0.10.6");
    writeInstalledPlugins("0.10.5");

    const result = check(root);
    expect(result).toMatchObject({ action: "continue", ok: true, stale: false, pluginBehind: true });
    expect(result.reason).toBe("project runtime 0.10.6 is newer than the installed plugin 0.10.5");
    expect(result.reason).not.toContain("behind");
    expect(result.notice).toContain("installed maestro plugin (0.10.5)");
    expect(result.notice).toContain("Do NOT run /maestro-update");

    const hook = step0(root);
    expect(hook.code, hook.stderr).toBe(0);
    expect(hook.stdout).toContain("newer than the installed maestro plugin");
    expect(hook.stdout).toContain("should be updated");
    expect(hook.stdout).not.toContain("Run /maestro-update first");
  });

  it("project OLDER than the plugin: update, as before", async () => {
    const root = await project("0.10.5");
    writeInstalledPlugins("0.10.6");

    expect(check(root)).toMatchObject({
      action: "update",
      stale: true,
      reason: "project runtime 0.10.5 is behind plugin 0.10.6",
    });
    const hook = step0(root);
    expect(hook.code).toBe(0);
    expect(hook.stdout).toContain("Run /maestro-update first");
  });

  it("EQUAL versions: continue, and the hook says nothing", async () => {
    const root = await project("0.10.6");
    writeInstalledPlugins("0.10.6");

    const result = check(root);
    expect(result).toMatchObject({ action: "continue", ok: true, stale: false });
    expect(result.notice).toBeUndefined();
    expect(step0(root).stdout).toBe("");
  });

  it("numeric, not lexical: 0.10.0 is newer than 0.9.9", async () => {
    const root = await project("0.10.0");
    writeInstalledPlugins("0.9.9");
    expect(check(root)).toMatchObject({ action: "continue", pluginBehind: true });
  });

  it("an unstamped or unparseable project version keeps today's behaviour: update", async () => {
    const unstamped = await project(undefined);
    writeInstalledPlugins("0.10.5");
    expect(check(unstamped)).toMatchObject({
      action: "update",
      reason: "project runtime (unstamped) is behind plugin 0.10.5",
    });

    fs.rmSync(path.join(tmp, "repo"), { recursive: true, force: true });
    const garbled = await project("not-a-version");
    expect(check(garbled)).toMatchObject({ action: "update", stale: true });
  });
});

describe("the app's refreshStaleRuntime reaches the same verdict (087 item 1)", () => {
  const dbs = () =>
    [
      path.join(tmp, "report-defaults.sqlite"),
      path.join(tmp, "project-tags.sqlite"),
      path.join(tmp, "handoff-defaults.sqlite"),
    ] as const;

  it("a project stamped NEWER than the shipped plugin is not refreshed (no downgrade)", async () => {
    const root = await installed();
    writeConfig(root, { ...readConfig(root)!, runtimeVersion: "99.0.0" });
    const hookFile = path.join(root, ".claude", "scripts", "maestro-session-log.cjs");
    fs.writeFileSync(hookFile, "// newer content from a newer release\n");

    expect(await refreshStaleRuntime(root, PLUGIN_ROOT, ...dbs())).toBeNull();
    expect(fs.readFileSync(hookFile, "utf8")).toBe("// newer content from a newer release\n");
    expect(readConfig(root)!.runtimeVersion).toBe("99.0.0");
  });

  it("a project stamped OLDER is refreshed and restamped", async () => {
    const root = await installed();
    writeConfig(root, { ...readConfig(root)!, runtimeVersion: "0.0.1" });
    expect(await refreshStaleRuntime(root, PLUGIN_ROOT, ...dbs())).not.toBeNull();
    expect(readConfig(root)!.runtimeVersion).toBe(shippedRuntimeVersion(PLUGIN_ROOT));
  });

  it("the shared comparison agrees with both callers", () => {
    expect(compareRuntimeVersions("0.10.6", "0.10.5")).toBe("newer");
    expect(compareRuntimeVersions("0.10.5", "0.10.6")).toBe("older");
    expect(compareRuntimeVersions("0.10.6", "0.10.6")).toBe("equal");
    expect(compareRuntimeVersions("0.10.0", "0.9.9")).toBe("newer");
    expect(compareRuntimeVersions("1.0.0-rc.1", "1.0.0")).toBe("older");
    expect(compareRuntimeVersions(undefined, "0.10.5")).toBe("unknown");
    expect(compareRuntimeVersions("garbage", "0.10.5")).toBe("unknown");
    expect(runtimeNeedsRefresh("0.10.6", "0.10.5")).toBe(false);
    expect(runtimeNeedsRefresh("0.10.5", "0.10.6")).toBe(true);
    expect(runtimeNeedsRefresh(undefined, "0.10.6")).toBe(true);
    expect(runtimeNeedsRefresh("0.10.6", "0.10.6")).toBe(false);
  });
});

describe("/maestro-update's installer refuses a downgrade unless asked (087 item 1)", () => {
  const pluginVersion = () => shippedRuntimeVersion(PLUGIN_ROOT)!;
  function project(stamp: string): string {
    const root = path.join(tmp, "dg");
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    execFileSync("git", ["init", "-q"], { cwd: root });
    writeConfig(root, { ...cfg, runtimeVersion: stamp } as MaestroConfigV3);
    return root;
  }
  const install = (root: string, extra: string[] = []) =>
    run(path.join(PLUGIN_SCRIPTS, "maestro-install.js"), [root, ...extra], root, null);

  it("refuses, writes nothing, and says why when the project is newer", () => {
    const root = project("99.0.0");
    const before = fs.readFileSync(path.join(root, ".claude", "maestro.json"), "utf8");

    const r = install(root);
    expect(r.code).toBe(1);
    const out = JSON.parse(r.stdout);
    expect(out).toMatchObject({
      ok: false,
      refused: "downgrade",
      projectRuntimeVersion: "99.0.0",
      pluginVersion: pluginVersion(),
    });
    expect(out.reason).toContain("newer than this maestro plugin");
    expect(out.reason).toContain("--allow-downgrade");
    expect(r.stderr).toContain("would downgrade");
    expect(fs.readFileSync(path.join(root, ".claude", "maestro.json"), "utf8")).toBe(before);
    expect(fs.existsSync(path.join(root, ".claude", "scripts"))).toBe(false);
    expect(fs.existsSync(path.join(root, ".claude", "settings.json"))).toBe(false);
  });

  it("proceeds with an explicit --allow-downgrade, and restamps the plugin's version", () => {
    const root = project("99.0.0");
    const r = install(root, ["--allow-downgrade"]);
    expect(r.code, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({
      ok: true,
      runtimeVersion: pluginVersion(),
      runtimeVersionUpdated: true,
    });
    expect(readConfig(root)!.runtimeVersion).toBe(pluginVersion());
  });

  it("an older project is updated without any flag", () => {
    const root = project("0.0.1");
    const r = install(root);
    expect(r.code, r.stderr).toBe(0);
    expect(readConfig(root)!.runtimeVersion).toBe(pluginVersion());
  });
});

// ── 2. the third issue: missing_payload ─────────────────────────────────────────────────────────

describe("SubagentStop flags a route's missing payload (087 item 2)", () => {
  it("payload written during the run: no issue", async () => {
    const root = await installed();
    subagentStart(root, "backend", "b1");
    writePayload(root, "test", "backend");
    const r = subagentStop(root, "backend", "b1", { last_assistant_message: "done\nHANDOFF: success" });
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).not.toContain("handoff problem");
    expect(handoffEntry(root, "b1").handoff_issue).toBeUndefined();
  });

  it("payload missing: logged, recorded, surfaced, and the instruction is resume — not skip", async () => {
    const root = await installed();
    subagentStart(root, "backend", "b1");
    const r = subagentStop(root, "backend", "b1", { last_assistant_message: '"verdict": "SUCCESS"\nHANDOFF: success' });
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain("handoff problem (missing_payload)");

    const entry = handoffEntry(root, "b1");
    expect(entry.handoff_issue).toMatchObject({
      kind: "missing_payload",
      label: "success",
      files: [`${CH}/test/backend.1.md`],
    });
    expect(entry.handoff_issue.message).toContain("resume this agent");
    expect(entry.handoff_issue.message).toContain("do not skip it");
    expect(entry.log).toBe("HANDOFF: success [missing_payload]");

    expect(readState(root).handoff_issues[0]).toMatchObject({
      agent: "backend",
      agent_id: "b1",
      kind: "missing_payload",
    });
    const seen = projectScript(root, "maestro-task-status.cjs", ["handoff-issues"]);
    expect(seen.stdout).toContain("backend: NO PAYLOAD written for HANDOFF: success (agent_id b1)");
    expect(seen.stdout).toContain(`${CH}/test/backend.1.md`);
  });

  it("the stop hook firing twice for one run lists the missing payload once (152)", async () => {
    const root = await installed();
    subagentStart(root, "backend", "b1");
    const stop = { last_assistant_message: '"verdict": "SUCCESS"\nHANDOFF: success' };
    expect(subagentStop(root, "backend", "b1", stop).code).toBe(0);
    expect(subagentStop(root, "backend", "b1", stop).code).toBe(0);

    const issues = readState(root).handoff_issues.filter((i: Record<string, unknown>) => i.kind === "missing_payload");
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ agent_id: "b1", files: [`${CH}/test/backend.1.md`] });
  });

  it("a condition route expecting a payload is checked too", async () => {
    const root = await installed();
    subagentStart(root, "test", "t1");
    const r = subagentStop(root, "test", "t1", { last_assistant_message: '"verdict": "FAIL"\nHANDOFF: tests failed' });
    expect(r.stdout).toContain("missing_payload");
    expect(handoffEntry(root, "t1").handoff_issue.files).toEqual([`${CH}/backend/test.1.md`]);
  });

  // `144`: a payload written to the legacy unscoped path, or into another task's scope, is not
  // this run's payload — the route is still flagged missing.
  it("a payload written outside the session's own scope does not count", async () => {
    const root = await installed();
    subagentStart(root, "backend", "b1");
    for (const rel of ["test", path.join("task-045", "test")]) {
      const f = path.join(root, ".claude", "channels", rel, "backend.1.md");
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, "{}\n");
    }
    const r = subagentStop(root, "backend", "b1", { last_assistant_message: "HANDOFF: success" });
    expect(r.stdout).toContain("missing_payload");
    expect(handoffEntry(root, "b1").handoff_issue.files).toEqual([`${CH}/test/backend.1.md`]);
  });

  it("a file left over from BEFORE this run does not count", async () => {
    const root = await installed();
    writePayload(root, "test", "backend");
    const old = new Date(Date.now() - 60 * 60 * 1000);
    fs.utimesSync(lane(root, "test", "backend"), old, old);
    subagentStart(root, "backend", "b2");
    const r = subagentStop(root, "backend", "b2", { last_assistant_message: "HANDOFF: success" });
    expect(r.stdout).toContain("missing_payload");
  });

  it("a route that needs no payload is never flagged", async () => {
    const root = await installed();
    subagentStart(root, "test", "t1");
    const r = subagentStop(root, "test", "t1", { last_assistant_message: '"verdict": "SUCCESS"\nHANDOFF: success' });
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).not.toContain("handoff problem");
    expect(handoffEntry(root, "t1").handoff_issue).toBeUndefined();
  });

  it("a team-meeting turn is never flagged", async () => {
    const root = await installed();
    startMeeting(root);
    subagentStart(root, "backend", "m1");
    const r = subagentStop(root, "backend", "m1", { last_assistant_message: "my notes\nHANDOFF: success" });
    expect(r.stdout).not.toContain("handoff problem");
    const entry = handoffEntry(root, "m1");
    expect(entry.meeting).toBe(true);
    expect(entry.handoff_issue).toBeUndefined();
  });

  it("the pure judgement agrees with the hook", () => {
    const routes = [{ label: "success", receiver: "test", scope: SCOPE, channelFile: `${CH}/test/backend.1.md` }];
    expect(checkPayload("HANDOFF: success", routes, () => false)?.kind).toBe("missing_payload");
    expect(checkPayload("HANDOFF: success", routes, () => true)).toBeNull();
    expect(checkPayload("HANDOFF: SUCCESS", routes, () => false)?.kind).toBe("missing_payload");
    expect(checkPayload("HANDOFF: tests failed", routes, () => false)).toBeNull();
    expect(checkPayload("no line", routes, () => false)).toBeNull();
    expect(checkPayload("HANDOFF: success", [], () => false)).toBeNull();
  });
});

describe("the required-payload instruction reaches every kind of run (087 item 2)", () => {
  it("first run, cold re-run and resume all carry it; only first runs carry the shape", async () => {
    const root = await installed();

    const first = inject(root, "backend", "b1");
    expect(first).toContain("REQUIRED before your HANDOFF line");
    expect(first).toContain("if it is missing you are resumed to write it");
    expect(first).toContain(`Route \`HANDOFF: success\` → \`test\` — write this to \`${CH}/test/backend.1.md\``);
    expect(first).not.toContain("skip the write");

    // b1 completes; the loop-back then RESUMES b1 …
    subagentStart(root, "backend", "b1");
    writePayload(root, "test", "backend");
    subagentStop(root, "backend", "b1", { last_assistant_message: "HANDOFF: success" });
    const resumed = inject(root, "backend", "b1");
    expect(resumed).toContain("Resumed run —");
    expect(resumed).toContain("REQUIRED before your HANDOFF line");
    expect(resumed).toContain(`\`HANDOFF: success\` → write \`${CH}/test/backend.1.md\` (for \`test\`)`);
    expect(resumed).not.toContain("Handoff routing for the");

    // … or dispatches a COLD re-run under a new agent_id, which gets the full first-run text.
    const cold = inject(root, "backend", "b2");
    expect(cold).not.toContain("Resumed run —");
    expect(cold).toContain("REQUIRED before your HANDOFF line");
    expect(cold).toContain(`write this to \`${CH}/test/backend.1.md\``);
  });

  it("a meeting participant gets no payload requirement", async () => {
    const root = await installed();
    startMeeting(root);
    const ctx = inject(root, "backend", "m1");
    expect(ctx).toContain("team meeting");
    expect(ctx).not.toContain("REQUIRED before your HANDOFF line");
  });

  it("an agent whose only route needs no payload gets no requirement for it", async () => {
    const root = await installed();
    const ctx = inject(root, "test", "t1");
    // test -> backend (tests failed) needs one; test -> scribe (success) does not.
    expect(ctx).toContain(`\`${CH}/backend/test.1.md\``);
    // (the report's optional concept-gap note names scribe/test.1.md; no ROUTE requires it)
    expect(ctx).not.toContain("Route `HANDOFF: success` → `scribe`");
  });
});

// ── 3. the 084 false missing-HANDOFF flag ─────────────────────────────────────────────────────────

// Shaped like a real Claude Code 2.1.296 subagent transcript from task 084: the harness's meta
// reminder naming SubagentHandback (a STRING content line that mentions the tool), the agent's
// final `tool_use` of SubagentHandback carrying the whole report in `input.message`, and the
// harness's tool_result. The SubagentStop payload for such a run has NO last_assistant_message.
function handbackTranscript(report: string): string {
  const base = {
    isSidechain: true,
    userType: "external",
    cwd: "/project",
    sessionId: "fa3f41d8-161c-4481-841a-97a0210892fb",
    version: "2.1.296",
    agentId: "a0e1",
  };
  const lines = [
    {
      ...base,
      type: "user",
      isMeta: true,
      uuid: "u1",
      // Dated far ahead so the transcript always reads as written after the hook's own dispatch (153).
      timestamp: "2099-10-01T10:00:00.000Z",
      message: {
        role: "user",
        content:
          "<system-reminder>Your final report is delivered through SubagentHandback: when your work is complete, call SubagentHandback({message: <your full report>}). Only that call reaches the caller.</system-reminder>",
      },
    },
    {
      ...base,
      type: "assistant",
      uuid: "u2",
      timestamp: "2099-10-01T10:05:00.000Z",
      message: {
        model: "claude-opus-5-5",
        id: "msg_01",
        type: "message",
        role: "assistant",
        content: [{ type: "text", text: "All done; handing back." }],
      },
    },
    {
      ...base,
      type: "assistant",
      uuid: "u3",
      timestamp: "2099-10-01T10:05:01.000Z",
      message: {
        model: "claude-opus-5-5",
        id: "msg_02",
        type: "message",
        role: "assistant",
        stop_reason: "tool_use",
        content: [{ type: "tool_use", id: "toolu_01", name: "SubagentHandback", input: { message: report } }],
      },
    },
    {
      ...base,
      type: "user",
      uuid: "u4",
      timestamp: "2099-10-01T10:05:02.000Z",
      message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_01", content: "Delivered." }] },
    },
  ];
  return lines.map((l) => JSON.stringify(l)).join("\n") + "\n";
}

describe("SubagentHandback hand-backs are read, not flagged missing (087 item 3)", () => {
  const REPORT =
    'Implemented the thing.\n```json\n{ "subagent": "backend", "verdict": "SUCCESS" }\n```\nHANDOFF: success';

  it("a valid HANDOFF line delivered through SubagentHandback is recovered and not flagged", async () => {
    const root = await installed();
    const transcript = path.join(tmp, "agent-a0e1.jsonl");
    fs.writeFileSync(transcript, handbackTranscript(REPORT));
    subagentStart(root, "backend", "b1");
    writePayload(root, "test", "backend");

    const r = subagentStop(root, "backend", "b1", { agent_transcript_path: transcript });
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).not.toContain("handoff problem");
    const entry = handoffEntry(root, "b1");
    expect(entry).toMatchObject({ status: "success", label: "success" });
    expect(entry.output).toContain("HANDOFF: success");
    expect(entry.handoff_issue).toBeUndefined();
  });

  it("a hand-back with NO HANDOFF line is still flagged missing", async () => {
    const root = await installed();
    const transcript = path.join(tmp, "agent-none.jsonl");
    fs.writeFileSync(transcript, handbackTranscript('Implemented it.\n{ "verdict": "SUCCESS" }'));
    subagentStart(root, "backend", "b1");

    const r = subagentStop(root, "backend", "b1", { agent_transcript_path: transcript });
    expect(r.stdout).toContain("handoff problem (missing)");
    expect(handoffEntry(root, "b1").handoff_issue).toMatchObject({ kind: "missing", label: null });
  });

  it("the pure recovery reads SubagentHandback and still reads SendMessage (078)", () => {
    expect(handbackHandoff(handbackTranscript(REPORT))).toContain("HANDOFF: success");
    const viaSend = JSON.stringify({
      type: "assistant",
      message: {
        content: [
          { type: "tool_use", name: "SendMessage", input: { to: "main", message: "x\nHANDOFF: tests failed" } },
        ],
      },
    });
    expect(handbackHandoff(viaSend)).toContain("HANDOFF: tests failed");
    expect(handbackHandoff(handbackTranscript("no line here"))).toBeNull();
  });
});

// ── 3b. 124: SubagentStop fires before the hand-back line is flushed ──────────────────────────────

// Measured live (Claude Code 2.1.309): the SubagentStop hook read the agent's transcript one turn
// short — everything up to the "handing back" text turn, no SubagentHandback tool_use yet — and the
// complete file (same path) held it moments later. The parser was always right; the read was early.
/** Run `fn` with the hook's flush wait set (or, for undefined, at its real default), then put the suite's value back. */
function withHandbackWait<T>(ms: string | undefined, fn: () => T): T {
  const saved = process.env.MAESTRO_HANDBACK_WAIT_MS;
  if (ms === undefined) delete process.env.MAESTRO_HANDBACK_WAIT_MS;
  else process.env.MAESTRO_HANDBACK_WAIT_MS = ms;
  try {
    return fn();
  } finally {
    if (saved === undefined) delete process.env.MAESTRO_HANDBACK_WAIT_MS;
    else process.env.MAESTRO_HANDBACK_WAIT_MS = saved;
  }
}

describe("a hand-back not yet flushed when SubagentStop fires is waited for (124)", () => {
  const REPORT = 'Done.\n```json\n{ "verdict": "SUCCESS" }\n```\nHANDOFF: success';
  const full = handbackTranscript(REPORT);
  // lines 0-1 only: the transcript as the hook first saw it (reminder + text turn, no tool_use).
  const partial = full.split("\n").slice(0, 2).join("\n") + "\n";
  const noSleep = () => Promise.resolve();

  it("the early read alone finds no label (the 123 symptom)", () => {
    expect(handbackHandoff(partial)).toBeNull();
    expect(hasHandbackCall(partial)).toBe(false);
  });

  it("re-reads until the tool_use lands and recovers the label", async () => {
    let reads = 0;
    const got = await awaitHandback(() => (++reads < 4 ? partial : full), noSleep);
    expect(got).toContain("HANDOFF: success");
    expect(reads).toBe(4);
  });

  it("gives up after the bounded wait when the call never appears", async () => {
    let reads = 0;
    expect(await awaitHandback(() => (reads++, partial), noSleep, 300, 100)).toBeNull();
    expect(reads).toBe(4);
  });

  it("does not wait once a call is present, even a labelless one", async () => {
    let reads = 0;
    const labelless = handbackTranscript("no line here");
    expect(await awaitHandback(() => (reads++, labelless), noSleep)).toBeNull();
    expect(reads).toBe(1);
  });

  it("stops at once when the transcript cannot be read", async () => {
    let reads = 0;
    expect(await awaitHandback(() => (reads++, null), noSleep)).toBeNull();
    expect(reads).toBe(1);
  });

  it("the real hook waits for a transcript still being written (123 end to end)", async () => {
    const root = await installed();
    const transcript = path.join(tmp, "agent-124-late.jsonl");
    fs.writeFileSync(transcript, partial);
    subagentStart(root, "backend", "b1");
    writePayload(root, "test", "backend");
    // The flush lands ~0.6s after the hook starts reading, from another process (the hook is
    // run synchronously, so a timer in this one would never fire).
    const writer = spawn(
      process.execPath,
      ["-e", "setTimeout(() => require('fs').writeFileSync(process.argv[1], process.argv[2]), 600)", transcript, full],
      { stdio: "ignore" }
    );
    const r = withHandbackWait(undefined, () =>
      subagentStop(root, "backend", "b1", { agent_transcript_path: transcript })
    );
    writer.kill();
    expect(r.stdout).not.toContain("handoff problem");
    expect(handoffEntry(root, "b1")).toMatchObject({ status: "success", label: "success" });
    expect(handoffEntry(root, "b1").handoff_issue).toBeUndefined();
  });

  it("the real hook still recovers a transcript that is complete on first read", async () => {
    const root = await installed();
    const transcript = path.join(tmp, "agent-124.jsonl");
    fs.writeFileSync(transcript, full);
    subagentStart(root, "backend", "b1");
    writePayload(root, "test", "backend");
    const r = subagentStop(root, "backend", "b1", { agent_transcript_path: transcript });
    expect(r.stdout).not.toContain("handoff problem");
    expect(handoffEntry(root, "b1")).toMatchObject({ status: "success", label: "success" });
  });

  const sendMessageLine = (text: string) =>
    JSON.stringify({
      type: "assistant",
      message: { content: [{ type: "tool_use", name: "SendMessage", input: { to: "main", message: text } }] },
    });

  it("a SendMessage hand-back that lands late is waited for too", async () => {
    let reads = 0;
    const got = await awaitHandback(
      () => (++reads < 3 ? partial : partial + sendMessageLine("x\nHANDOFF: tests failed") + "\n"),
      noSleep
    );
    expect(got).toContain("HANDOFF: tests failed");
    expect(reads).toBe(3);
  });

  it("a half-written last line (malformed JSON) is not a call and keeps waiting", async () => {
    const truncated = full.split("\n").slice(0, 3).join("\n") + "\n" + full.split("\n")[2].slice(0, 80);
    expect(hasHandbackCall(truncated)).toBe(true); // line 2 complete, truncated tail ignored
    const torn = partial + full.split("\n")[2].slice(0, 80); // only the torn tool_use line
    expect(hasHandbackCall(torn)).toBe(false);
    let reads = 0;
    const got = await awaitHandback(() => (++reads < 3 ? torn : full), noSleep);
    expect(got).toContain("HANDOFF: success");
    expect(reads).toBe(3);
  });

  it("garbage lines and prose that merely name the tool are not a call", () => {
    const prose = JSON.stringify({
      type: "assistant",
      message: { content: [{ type: "text", text: "I will call SubagentHandback next" }] },
    });
    expect(hasHandbackCall("not json SubagentHandback\n" + prose + "\n{\n")).toBe(false);
    expect(hasHandbackCall(JSON.stringify({ content: "SubagentHandback" }))).toBe(false);
  });

  it("with several hand-back calls the last labelled one wins", () => {
    const two = full + sendMessageLine("later\nHANDOFF: tests failed") + "\n";
    expect(handbackHandoff(two)).toContain("HANDOFF: tests failed");
  });

  it("a zero or negative wait still reads once", async () => {
    let reads = 0;
    expect(await awaitHandback(() => (reads++, partial), noSleep, 0, 100)).toBeNull();
    expect(reads).toBe(1);
    reads = 0;
    expect(await awaitHandback(() => (reads++, partial), noSleep, -5, 100)).toBeNull();
    expect(reads).toBe(1);
  });

  it("the real hook gives up after the cap when the flush never lands, and treats the stop as interim (160)", async () => {
    const root = await installed();
    const transcript = path.join(tmp, "agent-124-never.jsonl");
    fs.writeFileSync(transcript, partial);
    subagentStart(root, "backend", "b1");
    const t0 = Date.now();
    // The cap is MAESTRO_HANDBACK_WAIT_MS (default 3000): a 1000 ms cap shows it is the bound, in a third of the time.
    const r = withHandbackWait("1000", () =>
      subagentStop(root, "backend", "b1", { agent_transcript_path: transcript })
    );
    const took = Date.now() - t0;
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).not.toContain("handoff problem");
    expect(handoffEntry(root, "b1").interim).toBe(true);
    expect(took).toBeGreaterThanOrEqual(900);
  }, 20000);

  // MAESTRO_HANDBACK_WAIT_MS parsed by the real hook (handbackWaitMs in maestro-subagent-log.js). The
  // flush lands 1.5 s after the hook starts reading: the 3 s default outlasts it, so unset, empty and
  // non-numeric values catch it; a negative value or 0 reads once and misses it.
  const lateFlushWriter = (file: string, text: string) =>
    spawn(
      process.execPath,
      ["-e", "setTimeout(() => require('fs').writeFileSync(process.argv[1], process.argv[2]), 1500)", file, text],
      { stdio: "ignore" }
    );

  it.each([
    ["empty", ""],
    ["non-numeric", "soon"],
  ])("MAESTRO_HANDBACK_WAIT_MS %s keeps the 3 s default, so the late flush is caught", async (label, wait) => {
    const root = await installed();
    const transcript = path.join(tmp, `agent-wait-${label}.jsonl`);
    fs.writeFileSync(transcript, partial);
    subagentStart(root, "backend", "b1");
    writePayload(root, "test", "backend");
    const writer = lateFlushWriter(transcript, full);
    const r = withHandbackWait(wait, () => subagentStop(root, "backend", "b1", { agent_transcript_path: transcript }));
    writer.kill();
    expect(r.stdout).not.toContain("handoff problem");
    expect(handoffEntry(root, "b1")).toMatchObject({ status: "success", label: "success" });
  });

  it.each([
    ["a negative value", "-5"],
    ["zero", "0"],
  ])(
    "MAESTRO_HANDBACK_WAIT_MS as %s reads once, so the late flush is missed and the stop is interim",
    async (_label, wait) => {
      const root = await installed();
      const transcript = path.join(tmp, `agent-wait-once-${wait}.jsonl`);
      fs.writeFileSync(transcript, partial);
      subagentStart(root, "backend", "b1");
      writePayload(root, "test", "backend");
      const writer = lateFlushWriter(transcript, full);
      const r = withHandbackWait(wait, () =>
        subagentStop(root, "backend", "b1", { agent_transcript_path: transcript })
      );
      writer.kill();
      expect(r.stdout).not.toContain("handoff problem");
      const entry = handoffEntry(root, "b1");
      expect(entry.label).not.toBe("success");
      expect(entry.interim).toBe(true);
    }
  );

  // ── 151: a resumed agent's transcript already holds the previous run's hand-back ───────────────
  const FAIL_REPORT = '"verdict": "FAIL"\nHANDOFF: tests failed';
  const PASS_REPORT = '"verdict": "PASS"\nHANDOFF: success';
  const userLine = (content: unknown) => JSON.stringify({ type: "user", message: { role: "user", content } }) + "\n";
  const assistantText = (text: string) =>
    JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text }] } }) + "\n";
  const toolResult = userLine([{ type: "tool_result", tool_use_id: "x", content: "ok" }]);
  // run 1 (hand-back FAIL), then the resume prompt, then run 2 so far: only a text turn and a tool_result.
  const run1 = handbackTranscript(FAIL_REPORT).replace(/\n*$/, "\n");
  const resumedBehind = run1 + userLine("Fixed it, re-run the checks.") + assistantText("re-running") + toolResult;
  const resumedDone = resumedBehind + sendMessageLine(PASS_REPORT) + "\n";

  it("151: an earlier run's hand-back is not the current run's (the cause)", () => {
    expect(hasHandbackCall(run1)).toBe(true);
    expect(handbackHandoff(run1)).toContain("tests failed");
    expect(hasHandbackCall(resumedBehind)).toBe(false);
    expect(handbackHandoff(resumedBehind)).toBeNull();
    expect(handbackHandoff(resumedDone)).toContain("HANDOFF: success");
  });

  it("151: a resumed agent keeps waiting past the old hand-back and returns the new one", async () => {
    let reads = 0;
    const got = await awaitHandback(() => (++reads < 4 ? resumedBehind : resumedDone), noSleep);
    expect(got).toContain("HANDOFF: success");
    expect(got).not.toContain("tests failed");
    expect(reads).toBe(4);
  });

  it("151: when the current hand-back never appears, the old message is never returned", async () => {
    let reads = 0;
    expect(await awaitHandback(() => (reads++, resumedBehind), noSleep, 300, 100)).toBeNull();
    expect(reads).toBe(4);
  });

  it("151: tool_result entries do not start a new run, so a first run still reads its hand-back", () => {
    const first = full.replace(/\n*$/, "\n") + toolResult;
    expect(handbackHandoff(first)).toContain("HANDOFF: success");
    expect(hasHandbackCall(first)).toBe(true);
  });

  it("151: a resumed test agent that passes after an earlier FAIL is logged success, with no missing-payload warning", async () => {
    const root = await installed();
    const transcript = path.join(tmp, "agent-151-late.jsonl");
    fs.writeFileSync(transcript, resumedBehind);
    subagentStart(root, "test", "t1");
    subagentStart(root, "test", "t1"); // the resume: same agent_id
    const writer = spawn(
      process.execPath,
      [
        "-e",
        "setTimeout(() => require('fs').writeFileSync(process.argv[1], process.argv[2]), 600)",
        transcript,
        resumedDone,
      ],
      { stdio: "ignore" }
    );
    const r = withHandbackWait(undefined, () =>
      subagentStop(root, "test", "t1", { agent_transcript_path: transcript })
    );
    writer.kill();
    expect(r.stdout).not.toContain("handoff problem");
    expect(r.stdout).not.toContain("missing_payload");
    const entry = handoffEntry(root, "t1");
    expect(entry).toMatchObject({ status: "success", label: "success" });
    expect(entry.output).toContain("HANDOFF: success");
    expect(entry.output).not.toContain("tests failed");
    expect(entry.handoff_issue).toBeUndefined();
  });

  it("151: the real hook, current hand-back never landing, does not fall back to the earlier FAIL", async () => {
    const root = await installed();
    const transcript = path.join(tmp, "agent-151-never.jsonl");
    fs.writeFileSync(transcript, resumedBehind);
    subagentStart(root, "test", "t1");
    const r = subagentStop(root, "test", "t1", { agent_transcript_path: transcript });
    expect(r.code, r.stderr).toBe(0);
    // 160: the resumed run has made no hand-back yet, so it is an interim stop, not a `missing`.
    expect(r.stdout).not.toContain("handoff problem");
    const entry = handoffEntry(root, "t1");
    expect(entry.output ?? "").not.toContain("tests failed");
    expect(entry.label).not.toBe("tests failed");
    expect(entry.handoff_issue).toBeUndefined();
    expect(entry.interim).toBe(true);
  }, 20000);

  // ── 153: payload expectations of a resumed run ────────────────────────────────────────────────
  const writeCall = JSON.stringify({
    type: "assistant",
    message: { content: [{ type: "tool_use", id: "w", name: "Edit", input: { file_path: "a.ts" } }] },
  });
  const OK_REPORT = '"verdict": "SUCCESS"\nHANDOFF: success';
  const resumedReverify =
    run1 + userLine("Re-verify the commit.") + assistantText("checked") + sendMessageLine(OK_REPORT) + "\n";
  const resumedEdited = run1 + userLine("Fix it.") + writeCall + "\n" + toolResult + sendMessageLine(OK_REPORT) + "\n";

  it("153: runProfile reads resumed and wroteFiles from the current run only", () => {
    expect(runProfile(run1)).toEqual({ resumed: false, wroteFiles: false });
    expect(runProfile(resumedReverify)).toEqual({ resumed: true, wroteFiles: false });
    expect(runProfile(resumedEdited)).toEqual({ resumed: true, wroteFiles: true });
    // an edit in the FIRST run does not make a re-verify run an editing one
    expect(runProfile(writeCall + "\n" + resumedReverify).wroteFiles).toBe(false);
  });

  it("153: a resumed run that only re-verified raises no missing-payload warning", async () => {
    const root = await installed();
    const transcript = path.join(tmp, "agent-153-reverify.jsonl");
    fs.writeFileSync(transcript, resumedReverify);
    subagentStart(root, "backend", "b1");
    const r = subagentStop(root, "backend", "b1", { agent_transcript_path: transcript });
    expect(r.stdout).not.toContain("missing_payload");
    expect(handoffEntry(root, "b1").handoff_issue).toBeUndefined();
  });

  it("153: a resumed run that edited files and skipped its payload is still flagged", async () => {
    const root = await installed();
    const transcript = path.join(tmp, "agent-153-skipped.jsonl");
    fs.writeFileSync(transcript, resumedEdited);
    subagentStart(root, "backend", "b1");
    const r = subagentStop(root, "backend", "b1", { agent_transcript_path: transcript });
    expect(r.stdout).toContain("missing_payload");
  });

  it("153: a first run that wrote nothing is still flagged (first-run behaviour unchanged)", async () => {
    const root = await installed();
    const transcript = path.join(tmp, "agent-153-first.jsonl");
    fs.writeFileSync(transcript, handbackTranscript(OK_REPORT));
    subagentStart(root, "backend", "b1");
    const r = subagentStop(root, "backend", "b1", { agent_transcript_path: transcript });
    expect(r.stdout).toContain("missing_payload");
  });

  it("153: a resumed agent that writes the next-numbered payload is not warned about .1.md", async () => {
    const root = await installed();
    const transcript = path.join(tmp, "agent-153-numbered.jsonl");
    fs.writeFileSync(transcript, resumedEdited);
    subagentStart(root, "backend", "b1");
    const f = path.join(root, ".claude", "channels", SCOPE, "test", "backend.2.md");
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, "{}\n");
    const r = subagentStop(root, "backend", "b1", { agent_transcript_path: transcript });
    expect(r.stdout).not.toContain("missing_payload");
  });

  // `156`: the live miss of task 155. The first run's stamped payload is still in the lane (the
  // receiver was not dispatched in between), so `handoff-issues` took the missing file for present
  // and dropped the warning the stop hook had recorded.
  describe("156: a resumed run's skipped payload survives handoff-issues with an earlier payload in the lane", () => {
    const issuesReport = (root: string) => projectScript(root, "maestro-task-status.cjs", ["handoff-issues"]).stdout;

    async function firstRunThenResume(resumedTranscript: string, writeNext: boolean) {
      const root = await installed();
      const first = path.join(tmp, "agent-156-first.jsonl");
      fs.writeFileSync(first, handbackTranscript(OK_REPORT));
      subagentStart(root, "backend", "b1");
      writePayload(root, "test", "backend");
      const r1 = subagentStop(root, "backend", "b1", { agent_transcript_path: first });
      expect(r1.stdout).not.toContain("missing_payload");
      // The first run's file is stamped with the session run id and is old by the resume.
      const old = new Date(Date.now() - 60_000);
      fs.utimesSync(lane(root, "test", "backend"), old, old);
      const second = path.join(tmp, "agent-156-second.jsonl");
      fs.writeFileSync(second, resumedTranscript);
      subagentStart(root, "backend", "b1");
      if (writeNext) {
        const f = path.join(root, ".claude", "channels", SCOPE, "test", "backend.2.md");
        fs.writeFileSync(f, "{}\n");
      }
      const r2 = subagentStop(root, "backend", "b1", { agent_transcript_path: second });
      return { root, r2 };
    }

    it("edited a file, wrote no payload: warned by the hook AND shown by handoff-issues", async () => {
      const { root, r2 } = await firstRunThenResume(resumedEdited, false);
      expect(r2.stdout).toContain("missing_payload");
      // Recorded by the hook, so the loss (before the fix) happened in handoff-issues.
      expect(readState(root).handoff_issues?.[0]?.kind).toBe("missing_payload");
      expect(issuesReport(root)).toContain("NO PAYLOAD written");
    });

    it("wrote the next-numbered payload: no warning", async () => {
      const { root, r2 } = await firstRunThenResume(resumedEdited, true);
      expect(r2.stdout).not.toContain("missing_payload");
      expect(issuesReport(root)).toContain("no problems recorded");
    });

    it("re-verify only: no warning", async () => {
      const { root, r2 } = await firstRunThenResume(resumedReverify, false);
      expect(r2.stdout).not.toContain("missing_payload");
      expect(issuesReport(root)).toContain("no problems recorded");
    });
  });

  it("153: the real hook does not take a hand-back older than this run's dispatch (resume prompt not yet written)", async () => {
    const root = await installed();
    const transcript = path.join(tmp, "agent-153-stale.jsonl");
    fs.writeFileSync(transcript, full.replaceAll("2099-", "2001-"));
    subagentStart(root, "backend", "b1");
    const r = subagentStop(root, "backend", "b1", { agent_transcript_path: transcript });
    // 160: no hand-back call in this run, so it is an interim stop: judged at the final stop, not now.
    expect(r.stdout).not.toContain("handoff problem");
    expect(handoffEntry(root, "b1").handoff_issue).toBeUndefined();
    expect(handoffEntry(root, "b1").interim).toBe(true);
  }, 20000);

  it("the real hook does not delay when the transcript file is unreadable", async () => {
    const root = await installed();
    subagentStart(root, "backend", "b1");
    const t0 = Date.now();
    const r = subagentStop(root, "backend", "b1", { agent_transcript_path: path.join(tmp, "nope.jsonl") });
    expect(r.code, r.stderr).toBe(0);
    expect(Date.now() - t0).toBeLessThan(2500);
  });
});

// ── 3c. 153 gaps through the real hook: real resumed-run shape, dated from the live dispatch ──────

describe("153 gaps through the real hook: resumed-run shape (promptId, coordinator resume prompt)", () => {
  const iso = (ms: number) => new Date(ms).toISOString();
  const RESUME_ID = "c4e296b9-3189-477b-9139-f806478743ab";
  const REPORT_FAIL = '"verdict": "FAIL"\nHANDOFF: tests failed';
  const REPORT_OK = '"verdict": "SUCCESS"\nHANDOFF: success';
  const user = (promptId: string, content: unknown, extra: Record<string, unknown> = {}) =>
    JSON.stringify({ type: "user", promptId, message: { role: "user", content }, ...extra }) + "\n";
  const resumePrompt = (at: number) =>
    user(
      RESUME_ID,
      "The coordinator sent a message while you were working:\nFix it.\n\nAddress this before completing your current task.",
      { isMeta: true, origin: { kind: "coordinator" }, timestamp: iso(at) }
    );
  const toolResultAt = (promptId: string) => user(promptId, [{ type: "tool_result", tool_use_id: "x", content: "ok" }]);
  const writeAt = (at: number) =>
    JSON.stringify({
      type: "assistant",
      timestamp: iso(at),
      message: { content: [{ type: "tool_use", id: "w", name: "Write", input: { file_path: "a.ts" } }] },
    }) + "\n";
  const handbackAt = (at: number, report: string) =>
    JSON.stringify({
      type: "assistant",
      timestamp: iso(at),
      message: { content: [{ type: "tool_use", id: "h", name: "SubagentHandback", input: { message: report } }] },
    }) + "\n";
  const textAt = (at: number, text: string) =>
    JSON.stringify({ type: "assistant", timestamp: iso(at), message: { content: [{ type: "text", text }] } }) + "\n";

  // Run 1 (before dispatch): a first prompt, a write, a FAIL hand-back, its tool_result.
  const run1 = (base: number, writes: boolean) =>
    user("p-first", "first prompt") +
    (writes ? writeAt(base - 9 * 60_000) + toolResultAt("p-first") : "") +
    handbackAt(base - 8 * 60_000, REPORT_FAIL) +
    toolResultAt("p-first");

  it("a resumed run that only re-verified, resume prompt flushed: no missing-payload warning, its own PASS recorded", async () => {
    const root = await installed();
    const base = Date.now();
    const transcript = path.join(tmp, "agent-153-shape-reverify.jsonl");
    fs.writeFileSync(
      transcript,
      run1(base, true) +
        resumePrompt(base + 1000) +
        textAt(base + 1500, "re-verifying the commit") +
        toolResultAt(RESUME_ID) +
        handbackAt(base + 2000, REPORT_OK)
    );
    subagentStart(root, "backend", "b1");
    const r = subagentStop(root, "backend", "b1", { agent_transcript_path: transcript });
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).not.toContain("missing_payload");
    const entry = handoffEntry(root, "b1");
    expect(entry).toMatchObject({ status: "success", label: "success" });
    expect(entry.handoff_issue).toBeUndefined();
  }, 20000);

  it("a resumed run that edited and skipped its payload, real shape: still flagged missing_payload", async () => {
    const root = await installed();
    const base = Date.now();
    const transcript = path.join(tmp, "agent-153-shape-skipped.jsonl");
    fs.writeFileSync(
      transcript,
      run1(base, false) +
        resumePrompt(base + 1000) +
        writeAt(base + 1200) +
        toolResultAt(RESUME_ID) +
        handbackAt(base + 2000, REPORT_OK)
    );
    subagentStart(root, "backend", "b1");
    const r = subagentStop(root, "backend", "b1", { agent_transcript_path: transcript });
    expect(r.stdout).toContain("missing_payload");
    expect(handoffEntry(root, "b1").handoff_issue).toMatchObject({ kind: "missing_payload", label: "success" });
  }, 20000);

  it("a resumed agent that writes test.2.md, real shape: no missing-payload warning about test.1.md", async () => {
    const root = await installed();
    const base = Date.now();
    const transcript = path.join(tmp, "agent-153-shape-numbered.jsonl");
    fs.writeFileSync(
      transcript,
      run1(base, false) +
        resumePrompt(base + 1000) +
        writeAt(base + 1200) +
        toolResultAt(RESUME_ID) +
        handbackAt(base + 2000, REPORT_OK)
    );
    subagentStart(root, "backend", "b1");
    const f = path.join(root, ".claude", "channels", SCOPE, "test", "backend.2.md");
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, "{}\n");
    const r = subagentStop(root, "backend", "b1", { agent_transcript_path: transcript });
    expect(r.stdout).not.toContain("missing_payload");
    expect(handoffEntry(root, "b1")).toMatchObject({ status: "success", label: "success" });
  }, 20000);

  it("a first run that wrote files but no payload is still flagged (first-run behaviour unchanged)", async () => {
    const root = await installed();
    const base = Date.now();
    const transcript = path.join(tmp, "agent-153-shape-first.jsonl");
    fs.writeFileSync(
      transcript,
      user("p-first", "first prompt") +
        writeAt(base + 500) +
        toolResultAt("p-first") +
        handbackAt(base + 2000, REPORT_OK)
    );
    subagentStart(root, "backend", "b1");
    const r = subagentStop(root, "backend", "b1", { agent_transcript_path: transcript });
    expect(r.stdout).toContain("missing_payload");
  }, 20000);

  // Gap: the resume prompt has not reached the transcript yet, so run 2 still reads as run 1 by
  // promptId. Run 1's WRITE is older than this run's dispatch and must not count as this run's.
  it("resume prompt not flushed, earlier run wrote files: a re-verify-only run is not warned about a payload", async () => {
    const root = await installed();
    const base = Date.now();
    const transcript = path.join(tmp, "agent-153-shape-unflushed.jsonl");
    fs.writeFileSync(
      transcript,
      run1(base, true) +
        textAt(base + 1500, "re-verifying the commit") +
        toolResultAt("p-first") +
        handbackAt(base + 2000, REPORT_OK)
    );
    subagentStart(root, "backend", "b1");
    const r = subagentStop(root, "backend", "b1", { agent_transcript_path: transcript });
    expect(r.stdout).not.toContain("missing_payload");
    expect(handoffEntry(root, "b1").handoff_issue).toBeUndefined();
  }, 20000);

  it("153: resume prompt not flushed, the current run edited after its dispatch and skipped its payload: still flagged", async () => {
    const root = await installed();
    const base = Date.now();
    const transcript = path.join(tmp, "agent-153-shape-unflushed-edit.jsonl");
    fs.writeFileSync(
      transcript,
      run1(base, true) +
        textAt(base + 1500, "re-running the fix") +
        writeAt(base + 1600) +
        toolResultAt("p-first") +
        handbackAt(base + 2000, REPORT_OK)
    );
    subagentStart(root, "backend", "b1");
    const r = subagentStop(root, "backend", "b1", { agent_transcript_path: transcript });
    expect(r.stdout).toContain("missing_payload");
    expect(handoffEntry(root, "b1").handoff_issue).toMatchObject({ kind: "missing_payload" });
  }, 20000);
});

// ── 1b. the app's installStatus().appBehind, and every surface agreeing ──────────────────────────

// The app-side verdict (installStatus().appBehind, which the /maestro route and the InstallProvider
// toast render) against the terminal check (maestro-check-runtime.cjs's pluginBehind), for the SAME
// stamp/plugin pair. A copy of the real plugin with its plugin.json version rewritten stands in for
// "the plugin this app ships"; installed_plugins.json in the pinned HOME names the same version for
// the terminal side. Nothing else about the plugin is altered.
describe("installStatus().appBehind agrees with the terminal readiness check (087 item 1)", () => {
  const dbs = () =>
    [
      path.join(tmp, "report-defaults.sqlite"),
      path.join(tmp, "project-tags.sqlite"),
      path.join(tmp, "handoff-defaults.sqlite"),
    ] as const;

  function pluginAt(version: string): string {
    const dir = path.join(tmp, `plugin-${version.replace(/[^0-9A-Za-z.-]/g, "_")}`);
    if (fs.existsSync(dir)) return dir;
    fs.cpSync(PLUGIN_ROOT, dir, { recursive: true });
    const manifest = path.join(dir, ".claude-plugin", "plugin.json");
    const parsed = JSON.parse(fs.readFileSync(manifest, "utf8"));
    fs.writeFileSync(manifest, JSON.stringify({ ...parsed, version }, null, 2) + "\n");
    return dir;
  }

  function terminalPluginIs(version: string, installPath: string) {
    const dir = path.join(home, ".claude", "plugins");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "installed_plugins.json"),
      JSON.stringify({
        version: 1,
        plugins: {
          "maestro@maestro": [{ scope: "user", version, installedAt: "2026-01-01T00:00:00.000Z", installPath }],
        },
      })
    );
  }

  // Installed from `plugin`, rendered (so the readiness check reaches its version step), then stamped.
  async function project(name: string, plugin: string, stamp: unknown): Promise<string> {
    const root = path.join(tmp, name);
    fs.mkdirSync(root, { recursive: true });
    execFileSync("git", ["init", "-q"], { cwd: root });
    writeConfig(root, cfg);
    await installRuntime(root, plugin, ...dbs());
    runScriptOrThrow([path.join(root, ".claude", "scripts", "maestro-render-orchestrator.cjs"), root], {
      env: env(root, null),
    });
    const next = { ...readConfig(root)! } as MaestroConfigV3 & { runtimeVersion?: unknown };
    if (stamp === undefined) delete next.runtimeVersion;
    else next.runtimeVersion = stamp;
    writeConfig(root, next as MaestroConfigV3);
    return root;
  }

  const terminal = (root: string) =>
    JSON.parse(projectScript(root, "maestro-check-runtime.cjs", [], undefined, null).stdout);

  // [project stamp, shipped/installed plugin version, expected verdict]
  const CASES: [string | undefined, string, "older" | "equal" | "newer" | "unknown"][] = [
    ["0.10.6", "0.10.5", "newer"],
    ["0.10.5", "0.10.6", "older"],
    ["0.10.6", "0.10.6", "equal"],
    ["0.10.0", "0.9.9", "newer"],
    ["0.9.9", "0.10.0", "older"],
    ["1.0.0", "1.0.0-rc.1", "newer"],
    ["1.0.0-rc.1", "1.0.0", "older"],
    [undefined, "0.10.5", "unknown"],
    ["not-a-version", "0.10.5", "unknown"],
  ];

  for (const [stamp, shipped, verdict] of CASES) {
    it(`project ${stamp ?? "(unstamped)"} vs plugin ${shipped}: every surface says ${verdict}`, async () => {
      const plugin = pluginAt(shipped);
      const root = await project("agree", plugin, stamp);
      terminalPluginIs(shipped, plugin);

      expect(compareRuntimeVersions(stamp, shipped)).toBe(verdict);

      // App side.
      const status = await installStatus(root, plugin);
      expect(status.installed).toBe(true);
      if (verdict === "newer") {
        expect(status.appBehind).toEqual({ projectVersion: stamp, shippedVersion: shipped });
        expect(status.stale).toBe(false);
      } else {
        expect(status.appBehind).toBeNull();
      }

      // Terminal side, same pair.
      const t = terminal(root);
      expect(Boolean(t.pluginBehind)).toBe(verdict === "newer");
      expect(t.action).toBe(verdict === "older" || verdict === "unknown" ? "update" : "continue");
      expect(t.stale).toBe(verdict === "older" || verdict === "unknown");

      // The agreement, stated once: the app flags itself behind iff the terminal flags the plugin behind.
      expect(status.appBehind !== null).toBe(Boolean(t.pluginBehind));

      // The app's auto-refresh runs exactly when the terminal says "update". Last, because it writes.
      const refreshed = await refreshStaleRuntime(root, plugin, ...dbs());
      expect(refreshed !== null).toBe(t.action === "update");
      expect(readConfig(root)!.runtimeVersion).toBe(refreshed !== null ? shipped : stamp);
    });
  }

  it("appBehind forces stale false even when the scripts differ by content (update would downgrade)", async () => {
    const plugin = pluginAt("0.10.5");
    const root = await project("behind", plugin, "0.10.6");
    fs.writeFileSync(path.join(root, ".claude", "scripts", "maestro-session-log.cjs"), "// newer release\n");
    const status = await installStatus(root, plugin);
    expect(status.scriptsOutOfDate).toContain(".claude/scripts/maestro-session-log.cjs");
    expect(status.appBehind).toEqual({ projectVersion: "0.10.6", shippedVersion: "0.10.5" });
    expect(status.stale).toBe(false);
  });

  it("without appBehind, stale is exactly as before: differing content is stale at an equal, older or missing stamp", async () => {
    const plugin = pluginAt("0.10.5");
    for (const stamp of ["0.10.5", "0.10.4", undefined]) {
      fs.rmSync(path.join(tmp, "stale"), { recursive: true, force: true });
      const root = await project("stale", plugin, stamp);
      expect(await installStatus(root, plugin)).toMatchObject({ appBehind: null, stale: false });
      fs.writeFileSync(path.join(root, ".claude", "scripts", "maestro-session-log.cjs"), "// edited\n");
      expect(await installStatus(root, plugin)).toMatchObject({ appBehind: null, stale: true });
    }
  });

  it("a non-string stamp gives no appBehind", async () => {
    const plugin = pluginAt("0.10.5");
    const root = await project("num", plugin, 99);
    expect((await installStatus(root, plugin)).appBehind).toBeNull();
  });

  it("a project that is not installed gives no appBehind, however new its stamp", async () => {
    const plugin = pluginAt("0.10.5");
    // No skill and no scripts: only a stamped maestro.json.
    const bare = path.join(tmp, "bare");
    fs.mkdirSync(bare, { recursive: true });
    writeConfig(bare, { ...cfg, runtimeVersion: "99.0.0" } as MaestroConfigV3);
    expect(await installStatus(bare, plugin)).toMatchObject({ installed: false, appBehind: null, stale: false });

    // Skill present but the scripts dir removed.
    const root = await project("noscripts", plugin, "99.0.0");
    fs.rmSync(path.join(root, ".claude", "scripts"), { recursive: true, force: true });
    expect(await installStatus(root, plugin)).toMatchObject({ installed: false, appBehind: null });
  });

  it("the real shipped plugin: a project one patch ahead is appBehind and refreshStaleRuntime leaves it alone", async () => {
    const shipped = shippedRuntimeVersion(PLUGIN_ROOT);
    const [maj, min, pat] = shipped.split(/[.-]/).map(Number);
    const ahead = `${maj}.${min}.${pat + 1}`;
    const root = await project("real", PLUGIN_ROOT, ahead);
    expect((await installStatus(root, PLUGIN_ROOT)).appBehind).toEqual({
      projectVersion: ahead,
      shippedVersion: shipped,
    });
    expect(await refreshStaleRuntime(root, PLUGIN_ROOT, ...dbs())).toBeNull();
    expect(readConfig(root)!.runtimeVersion).toBe(ahead);
  });
});
