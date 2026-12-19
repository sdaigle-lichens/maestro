import { roundFileName, writeStamp } from "../../src/core/handoff-channels.js";
// `361`: per-round channel names through the REAL installed hook scripts (SubagentStart / SubagentStop,
// UserPromptSubmit, maestro-resume-target, maestro-task-status). A temp project, HOME pinned and the session
// id always set; nothing mocked. The pure helpers are in channel-rounds-361.test.ts.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { payloadDeliveredAfter } from "../../src/core/resume-delivery.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

vi.setConfig({ testTimeout: 60_000 });

const SESS = "sess-361-aaaa";
const SC = "session-sess-361"; // the scope the session id maps to (its last segment is dropped)
const OK = '"verdict": "SUCCESS"\nHANDOFF: success';
const FAILED = '"verdict": "FAIL"\nHANDOFF: tests failed';

interface StateLike {
  plan?: { loopbacks?: number; round_base?: number; steps: { label: string; status: string }[] };
  payload_rounds?: Record<string, number>;
  handoff_issues?: { kind: string; files?: string[]; ts: string }[];
}

const agentNode = (id: string, y: number) => ({ id, type: "agent", instance: id, position: { x: 0, y } });
const edge = (from: string, to: string, kind: string, extra: Record<string, string> = {}) => ({
  from,
  to,
  kind,
  sourceHandle: "bottom",
  targetHandle: "top",
  ...extra,
});
const feature = {
  name: "feature",
  nodes: [
    agentNode("backend", 100),
    { id: "manager_review-1", type: "manager_review", position: { x: 0, y: 150 } },
    agentNode("test", 200),
    { id: "human_review-1", type: "human_review", position: { x: 0, y: 250 } },
    agentNode("scribe", 300),
  ],
  edges: [
    edge("main-session", "backend", "success"),
    edge("backend", "manager_review-1", "success"),
    edge("manager_review-1", "test", "success"),
    edge("test", "human_review-1", "success"),
    edge("human_review-1", "scribe", "success"),
    edge("test", "backend", "condition", { label: "tests failed", sourceHandle: "right" }),
  ],
};
const configWith = (workflows: unknown[]) =>
  ({
    version: 3,
    agents_available: ["backend", "test", "scribe"],
    skills_available: [],
    workflow_instances: ["backend", "test", "scribe"].map((n) => ({
      name: n,
      agent: n,
      loaded_skills: [],
      referenced_skills: [],
    })),
    workflows,
    rules: [],
  }) as unknown as MaestroConfigV3;
const cfg = configWith([feature]);
const cfgAlt = configWith([feature, { ...feature, name: "alt" }]);

let tmp: string;
let home: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-361-hooks-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

async function installed(config: MaestroConfigV3, key: string): Promise<string> {
  return fromTemplate(key, path.join(tmp, "repo"), async (root) => {
    execFileSync("git", ["init", "-q"], { cwd: root });
    writeConfig(root, config);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "report-defaults.sqlite"),
      path.join(path.dirname(root), "project-tags.sqlite"),
      path.join(path.dirname(root), "handoff-defaults.sqlite")
    );
  });
}

async function recorded(config: MaestroConfigV3 = cfg, key = "installed-361-feature", workflow = "feature") {
  const root = await installed(config, key);
  const r = projectScript(root, "maestro-set-session-workflow.cjs", [workflow]);
  expect(r.code, r.stderr).toBe(0);
  return root;
}

function hookEnv(root: string): NodeJS.ProcessEnv {
  return { ...process.env, CLAUDE_PROJECT_DIR: root, HOME: home, CLAUDE_CODE_SESSION_ID: SESS };
}
function projectScript(root: string, name: string, args: string[] = [], input?: unknown) {
  const r = runScript([path.join(root, ".claude", "scripts", name), ...args], {
    encoding: "utf8",
    env: hookEnv(root),
    ...(input !== undefined ? { input: JSON.stringify(input) } : {}),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

const sessionFile = (root: string) => path.join(root, ".claude", "maestro_sessions", SESS, "session.json");
const readState = (root: string): StateLike =>
  fs.existsSync(sessionFile(root)) ? (JSON.parse(fs.readFileSync(sessionFile(root), "utf8")) as StateLike) : {};
const writeState = (root: string, s: StateLike) => fs.writeFileSync(sessionFile(root), JSON.stringify(s, null, 2));
const issuesOf = (root: string) => readState(root).handoff_issues ?? [];
const missingOf = (root: string) => issuesOf(root).filter((i) => i.kind === "missing_payload");
const laneRel = (...p: string[]) => path.posix.join(".claude", "channels", SC, ...p);
const writeFile = (root: string, rel: string, body: string) => {
  const f = path.join(root, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, body);
};
const readFile = (root: string, rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const exists = (root: string, rel: string) => fs.existsSync(path.join(root, rel));
const planStep = (root: string, label: string, status: string) =>
  projectScript(root, "maestro-task-status.cjs", ["plan-step", label, status]);
const handoffIssues = (root: string) => projectScript(root, "maestro-task-status.cjs", ["handoff-issues"]).stdout;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function startRun(root: string, agent: string, id: string) {
  await sleep(5); // each dispatch gets its own millisecond: the run key's second half
  const r = projectScript(root, "maestro-subagent-log.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "SubagentStart",
    agent_type: agent,
    agent_id: id,
  });
  expect(r.code, r.stderr).toBe(0);
}
const stopRun = (root: string, agent: string, id: string, message: string) =>
  projectScript(root, "maestro-subagent-log.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "SubagentStop",
    agent_type: agent,
    agent_id: id,
    last_assistant_message: message,
  });
/** A cold dispatch: the run starts, then the inject hook's route text is what the agent is given. */
async function spawn(root: string, agent: string, id: string): Promise<string> {
  await startRun(root, agent, id);
  const r = runScript([path.join(root, ".claude", "scripts", "maestro-inject-agent-context.cjs")], {
    encoding: "utf8",
    env: hookEnv(root),
    input: JSON.stringify({
      hook_event_name: "SubagentStart",
      session_id: SESS,
      agent_type: agent,
      agent_id: id,
      cwd: root,
    }),
  });
  return r.stdout.trim()
    ? (JSON.parse(r.stdout) as { hookSpecificOutput: { additionalContext: string } }).hookSpecificOutput
        .additionalContext
    : "";
}
/** The file the route text says to write (the cold route, or the resume's write: part). */
const routeFile = (ctx: string): string | null => /write this to `([^`]+)`/.exec(ctx)?.[1] ?? null;
const writeOf = (line: string): string | null => /write: (\S+)/.exec(line)?.[1] ?? null;
function lastLine(stdout: string): string {
  if (!stdout.trim()) return "";
  return (
    JSON.parse(stdout) as { hookSpecificOutput: { additionalContext: string } }
  ).hookSpecificOutput.additionalContext
    .split("\n")
    .pop()!;
}
/** The agent's final message reaches the orchestrator: the UserPromptSubmit report hook; its last line. */
const report = (root: string, id: string, message: string) =>
  lastLine(
    projectScript(root, "maestro-next-action.cjs", [], {
      cwd: root,
      session_id: SESS,
      hook_event_name: "UserPromptSubmit",
      prompt: '<agent-message from="' + id + '">' + message + "</agent-message>",
    }).stdout
  );
function resumeLines(root: string, agent: string): string[] {
  const r = projectScript(root, "maestro-resume-target.cjs", [agent]);
  expect(r.code, r.stderr).toBe(0);
  return r.stdout.split("\n").filter(Boolean);
}

/** Backend (b1) round 1 is written for test; test (t1) is cold, gets it, and fails. t1 is left running. */
async function backendRound1ThenTestFails(root: string) {
  const ctxB = await spawn(root, "backend", "b1");
  const w1 = routeFile(ctxB)!;
  writeFile(root, w1, "backend round 1\n");
  stopRun(root, "backend", "b1", OK);
  expect(report(root, "b1", OK)).toMatch(/^STOP: manager review/);
  planStep(root, "manager review", "done");
  const ctxT = await spawn(root, "test", "t1");
  const wt1 = routeFile(ctxT)!;
  writeFile(root, wt1, "test round 1: fix it\n");
  const loop = report(root, "t1", FAILED);
  return { w1, wt1, loop, w2: writeOf(loop) };
}

describe("the loop-back round through the hooks (361)", () => {
  it("backend -> test -> backend -> test: the resumed backend writes its own round, and no file overwrites another", async () => {
    const root = await recorded();
    const ctxB = await spawn(root, "backend", "b1");
    const w1 = routeFile(ctxB);
    expect(w1).toBe(laneRel("test", "backend.1.md"));
    writeFile(root, w1!, "backend round 1\n");
    stopRun(root, "backend", "b1", OK);
    expect(report(root, "b1", OK)).toMatch(/^STOP: manager review \(round 1\)/);
    planStep(root, "manager review", "done");

    // test is cold: it is inlined backend's round 1 and writes its failure for backend, round 1.
    const ctxT = await spawn(root, "test", "t1");

    const wt1 = routeFile(ctxT);
    expect(wt1).toBe(laneRel("backend", "test.1.md"));
    writeFile(root, wt1!, "test round 1: fix it\n");
    stopRun(root, "test", "t1", FAILED);
    const loop = report(root, "t1", FAILED);
    expect(loop).toMatch(/^NEXT: SendMessage b1 \(resume @backend\)/);
    const w2 = writeOf(loop);
    expect(w2).toBe(laneRel("test", "backend.2.md"));

    // backend is resumed, not cold: the resume names its round-2 file and the delivered round-1 failure.
    expect(resumeLines(root, "backend")).toEqual(["b1", "deliver: " + laneRel("backend", "test.1.md"), "write: " + w2]);
    await startRun(root, "backend", "b1");
    writeFile(root, w2!, "backend round 2: the fix\n");
    stopRun(root, "backend", "b1", OK);
    expect(missingOf(root)).toEqual([]);
    // Round 1 was retired to .consumed when test stopped; round 2 is a different file.
    expect(readFile(root, laneRel(".consumed", "test", "backend.1.md"))).toMatch(/backend round 1\n$/);
    expect(readFile(root, w2!)).toMatch(/backend round 2: the fix\n$/);

    // The resumed backend's OK moves on to test: the next resume names test's own round 2 file.
    const next = report(root, "b1", OK);
    expect(next).toMatch(/^NEXT: SendMessage t1 \(resume @test\)/);
    const w3 = writeOf(next);
    expect(w3).toBe(laneRel("backend", "test.2.md"));
    expect(resumeLines(root, "test")).toEqual([
      "t1",
      "deliver: " + laneRel("test", "backend.2.md"),
      "write: " + laneRel("backend", "test.2.md"),
    ]);
    await startRun(root, "test", "t1");
    writeFile(root, laneRel("backend", "test.2.md"), "test round 2: still failing\n");
    stopRun(root, "test", "t1", FAILED);
    expect(missingOf(root)).toEqual([]);
    expect(readFile(root, laneRel(".consumed", "backend", "test.1.md"))).toMatch(/test round 1: fix it\n$/);
    expect(readFile(root, laneRel("backend", "test.2.md"))).toMatch(/test round 2: still failing\n$/);
  });
});

describe("rounds for a session with no plan, an interim stop and the negative case (361)", () => {
  it("no plan: the cold route and the resume name .1.md and carry no write: part", async () => {
    const root = await installed(cfg, "installed-361-feature");
    const ctx = await spawn(root, "backend", "b1");
    expect(routeFile(ctx)).toBe(laneRel("test", "backend.1.md"));
    writeFile(root, laneRel("test", "backend.1.md"), "round one\n");
    stopRun(root, "backend", "b1", OK);
    expect(missingOf(root)).toEqual([]);
    expect(resumeLines(root, "backend").some((l) => l.startsWith("write: "))).toBe(false);
  });

  it("an interim stop, then a resume with no loop-back: the same round, and the earlier file still counts", async () => {
    const root = await recorded();
    const ctx = await spawn(root, "backend", "b1");
    const w = routeFile(ctx)!;
    expect(w).toBe(laneRel("test", "backend.1.md"));
    writeFile(root, w, "round one, first run\n");
    stopRun(root, "backend", "b1", "still working on it"); // no HANDOFF line: an interim stop
    expect(missingOf(root)).toEqual([]);
    expect(resumeLines(root, "backend")).toContain("write: " + w);
    await startRun(root, "backend", "b1");
    writeFile(root, w, "round one, resumed\n");
    stopRun(root, "backend", "b1", OK);
    expect(missingOf(root)).toEqual([]);
    expect(readState(root).plan?.loopbacks ?? 0).toBe(0);
  });

  it("F9: a resumed sender that skips its new round's write, while its older round file is still in the lane, gets missing_payload", async () => {
    const root = await recorded();
    const { w1, w2 } = await backendRound1ThenTestFails(root);
    expect(w2).toBe(laneRel("test", "backend.2.md"));
    await startRun(root, "backend", "b1");
    // The resumed run writes the OLDER round's name, not its round 2 file.
    writeFile(root, w1, "backend round 1, rewritten in the resumed run\n");
    stopRun(root, "backend", "b1", OK);
    const miss = missingOf(root);
    expect(miss).toHaveLength(1);
    expect(miss[0]!.files).toEqual([w2]);
  });

  it("handoff-issues drops a recorded missing_payload once the round file is written after a count bump; the post-mortem finds it", async () => {
    const root = await recorded();
    const { w2 } = await backendRound1ThenTestFails(root);
    await startRun(root, "backend", "b1");
    stopRun(root, "backend", "b1", OK); // skips its round 2 file
    const issue = missingOf(root)[0]!;
    expect(issue.files).toEqual([w2]);
    expect(handoffIssues(root)).toContain("NO PAYLOAD");

    // Another loop-back raised the count (round 3 now); the sender writes its file under that round.
    const st = readState(root);
    st.plan!.loopbacks = 2;
    writeState(root, st);
    writeFile(root, laneRel("test", "backend.3.md"), "backend round 3\n");
    expect(handoffIssues(root)).not.toContain("NO PAYLOAD");

    // The post-mortem's delivered-after check matches the sender and any round, not the stored name.
    expect(payloadDeliveredAfter(root, issue.files!, issue.ts)).toBe(true);
    expect(payloadDeliveredAfter(root, [laneRel("reviewer", "test.2.md")], issue.ts)).toBe(false);
  });

  it("p018 stays open: a file delivered to a resumed run is in .consumed/ after its stop, whatever its round", async () => {
    const root = await recorded();
    const { wt1, w2 } = await backendRound1ThenTestFails(root);
    expect(exists(root, wt1)).toBe(true);
    stopRun(root, "test", "t1", FAILED); // the receiver stops (and its failure file is stamped) before backend is resumed
    expect(resumeLines(root, "backend")).toContain("deliver: " + wt1);
    await startRun(root, "backend", "b1");
    writeFile(root, w2!, "backend round 2\n");
    stopRun(root, "backend", "b1", OK);
    expect(exists(root, wt1)).toBe(false);
    expect(readFile(root, laneRel(".consumed", "backend", "test.1.md"))).toMatch(/test round 1: fix it\n$/);
  });
});

describe("newest round, workflow switch (361, F4, F12)", () => {
  it("round 10 beside round 2: the newest is inlined, the older is by path, both retired at the receiver's stop", async () => {
    const root = await recorded();
    await startRun(root, "backend", "b1");
    writeFile(root, laneRel("test", "backend.2.md"), "round two body\n");
    writeFile(root, laneRel("test", "backend.10.md"), "round ten body\n");
    stopRun(root, "backend", "b1", OK);
    const ctx = await spawn(root, "test", "t1");
    expect(ctx).toContain("round ten body");
    expect(ctx).not.toContain("round two body");
    expect(ctx).toContain("superseded by round 10");
    expect(ctx).toContain(laneRel("test", "backend.2.md"));
    stopRun(root, "test", "t1", OK);
    expect(exists(root, laneRel(".consumed", "test", "backend.2.md"))).toBe(true);
    expect(exists(root, laneRel(".consumed", "test", "backend.10.md"))).toBe(true);
    expect(exists(root, laneRel("test", "backend.2.md"))).toBe(false);
  });

  it("F12: after a workflow switch the next round is above the scope's highest round; the stale file is not delivered; the review round is unchanged", async () => {
    const root = await installed(cfgAlt, "installed-361-alt");
    writeFile(root, laneRel("test", "backend.3.md"), "stale round three\n");
    writeFile(root, laneRel(".consumed", "test", "backend.2.md"), "old round two\n");
    const sw = projectScript(root, "maestro-set-session-workflow.cjs", ["alt"]);
    expect(sw.code, sw.stderr).toBe(0);
    expect(readState(root).plan?.round_base).toBe(3);
    const ctxB = await spawn(root, "backend", "b1");
    expect(routeFile(ctxB)).toBe(laneRel("test", "backend.4.md"));
    writeFile(root, laneRel("test", "backend.4.md"), "round four body\n");
    stopRun(root, "backend", "b1", OK);
    expect(report(root, "b1", OK)).toMatch(/^STOP: manager review \(round 1\)/);
    const ctxT = await spawn(root, "test", "t1");
    expect(ctxT).toContain("round four body");
    expect(ctxT).not.toContain("stale round three");
    expect(ctxT).toContain("superseded by round 4");
  });
});

describe("scribe lane and the newest round on resume (361)", () => {
  it("two kept scribe gap reports from one sender survive a later stamp: each moves to its own round slot", async () => {
    const root = await recorded();
    const scribeDir = path.join(root, ".claude", "channels", SC, "scribe");
    fs.mkdirSync(scribeDir, { recursive: true });
    fs.writeFileSync(
      path.join(scribeDir, "backend.1.md"),
      '```json\n{"skill_gaps":[{"skill":"alpha","missing":"gap one"}]}\n```\n'
    );
    const moved1 = writeStamp(root, SC, "backend", "run-361-a");
    expect(moved1.map((p) => path.basename(p))).toEqual(["backend.2.md"]);
    expect(fs.existsSync(path.join(scribeDir, "backend.1.md"))).toBe(false);
    fs.writeFileSync(
      path.join(scribeDir, "backend.1.md"),
      '```json\n{"skill_gaps":[{"skill":"beta","missing":"gap two"}]}\n```\n'
    );
    const moved2 = writeStamp(root, SC, "backend", "run-361-b");
    expect(moved2.map((p) => path.basename(p))).toEqual(["backend.3.md"]);
    expect(fs.readFileSync(path.join(scribeDir, "backend.2.md"), "utf8")).toMatch(/gap one[\s\S]*```\n$/);
    expect(fs.readFileSync(path.join(scribeDir, "backend.3.md"), "utf8")).toMatch(/gap two[\s\S]*```\n$/);
    expect(fs.existsSync(path.join(scribeDir, "backend.1.md"))).toBe(false);
  });

  it("a resume on the newest round: deliver: names round 10, superseded: names round 2 by path", async () => {
    const root = await recorded();
    await spawn(root, "test", "t1");
    stopRun(root, "test", "t1", OK);
    await startRun(root, "backend", "b1");
    writeFile(root, laneRel("test", "backend.2.md"), "round two body\n");
    writeFile(root, laneRel("test", "backend.10.md"), "round ten body\n");
    stopRun(root, "backend", "b1", OK);
    const lines = resumeLines(root, "test");
    expect(lines).toContain("deliver: " + laneRel("test", "backend.10.md"));
    expect(
      lines.some(
        (l) =>
          l.startsWith("superseded: ") && l.includes(laneRel("test", "backend.2.md")) && l.includes("(by round 10)")
      )
    ).toBe(true);
  });

  it("an interim stop, then a resume with no loop-back and no rewrite: the earlier file still counts", async () => {
    const root = await recorded();
    const ctx = await spawn(root, "backend", "b1");
    const w = routeFile(ctx)!;
    writeFile(root, w, "round one, first run\n");
    stopRun(root, "backend", "b1", "still working on it");
    expect(resumeLines(root, "backend")).toContain("write: " + w);
    await startRun(root, "backend", "b1");
    stopRun(root, "backend", "b1", OK); // resumed, and it does not rewrite its file
    expect(missingOf(root)).toEqual([]);
  });

  it("F3: a reviewer's ordinary payload to the scribe lane after .consumed/scribe/reviewer.2.md exists stays on reviewer.1.md", async () => {
    const root = await recorded();
    // A gap report from an earlier run, already delivered and retired: it lives only under .consumed/.
    writeFile(root, laneRel(".consumed", "scribe", "reviewer.2.md"), "old gap report, delivered\n");
    await startRun(root, "reviewer", "r1");
    // An ordinary payload: the seeded reviewer -> scribe shape with nothing to report (empty skill_gaps).
    writeFile(root, laneRel("scribe", "reviewer.1.md"), '```json\n{"skill_gaps":[]}\n```\n');
    stopRun(root, "reviewer", "r1", OK);
    // F3: the scribe lane keeps the .1.md slot; no live reviewer.2.md is created, and the consumed copy is untouched.
    expect(readFile(root, laneRel("scribe", "reviewer.1.md"))).toMatch(
      /^<!-- maestro:run_id=\S+ -->\n[\s\S]*skill_gaps":\[\]/
    );
    expect(exists(root, laneRel("scribe", "reviewer.2.md"))).toBe(false);
    expect(readFile(root, laneRel(".consumed", "scribe", "reviewer.2.md"))).toBe("old gap report, delivered\n");
    expect(roundFileName("reviewer", "scribe", 2)).toBe("reviewer.1.md");
    expect(missingOf(root)).toEqual([]);
  });
});
