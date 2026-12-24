// `350`: a renamed fork plays its template's role through the REAL installed hook scripts and the
// installers, not only the in-process lookups: the inject hook's report fallback, a scribe-role fork's
// gap reports and acknowledgement, the hand-back gate, resume-target from a worker worktree without fork
// records, and the install skipping a fork's pair. Renamed forks: api-builder (of backend) and
// doc-keeper (of scribe). Temp projects, HOME and CLAUDE_CODE_SESSION_ID pinned per spawn, nothing mocked.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { writeAgentForkRecord } from "../../src/core/agent-fork-record.js";
import { hashAgentBody } from "../../src/core/agent-fork.js";
import { channelScopeOf } from "../../src/core/handoff-channels.js";
import { payloadRoutes } from "../../src/core/handoff-payload.js";
import { roleResolver, roleRoots } from "../../src/core/fork-template.js";
import { applyWorkflowSpec } from "../../src/core/workflow-spec.js";
import { defaultV3Config } from "../../src/core/seed.js";
import type { AgentForkRecord } from "../../src/core/contracts.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript, runScriptOrThrow } from "../helpers/run-script.js";
import { pinnedEnv } from "../helpers/env.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const REPO = path.resolve(here, "../../../..");

vi.setConfig({ testTimeout: 60_000 });

const SESS = "sess-350-hooks-aaaa";
const SCOPE = "session-sess-350";
const RUN = "run-350";
const GAP_BODY = "no entry for the queue";

const L = (o: unknown) => JSON.stringify(o) + "\n";

function templateBody(name: string): string {
  return `---\nname: ${name}\ndescription: The ${name} agent.\n---\n\n# ${name}\n`;
}
function forkRecord(agentName: string, templateName: string): AgentForkRecord {
  const body = templateBody(templateName);
  return {
    agentName,
    sourceTier: "plugin",
    sourcePlugin: "maestro",
    pluginVersion: "1.2.3",
    templateBodyHash: hashAgentBody(body),
    templateBody: body,
    forkedAt: "2026-01-01T00:00:00.000Z",
  };
}

/** Steps backend, test, reviewer, scribe; the backend and scribe instances re-pointed at renamed forks. */
function forkConfig() {
  const r = applyWorkflowSpec(
    defaultV3Config(["backend", "frontend"]),
    { name: "w", steps: ["backend", "test", "reviewer", "scribe"], conditions: [] },
    "create"
  );
  expect(r.errors).toEqual([]);
  const cfg = JSON.parse(JSON.stringify(r.config)) as { workflow_instances: Record<string, { agent: string }> };
  for (const inst of Object.values(cfg.workflow_instances)) {
    if (inst.agent === "backend") inst.agent = "api-builder";
    if (inst.agent === "scribe") inst.agent = "doc-keeper";
  }
  return cfg;
}

function sqlitePaths(root: string) {
  const up = path.dirname(root);
  return [
    path.join(up, "report-defaults.sqlite"),
    path.join(up, "project-tags.sqlite"),
    path.join(up, "handoff-defaults.sqlite"),
  ] as const;
}

async function buildProject(root: string): Promise<void> {
  writeConfig(root, forkConfig() as never);
  writeAgentForkRecord(root, forkRecord("api-builder", "backend"));
  writeAgentForkRecord(root, forkRecord("doc-keeper", "scribe"));
  await installRuntime(root, PLUGIN_ROOT, ...sqlitePaths(root));
}

let tmp: string;
let home: string;
let proj: string;
beforeEach(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "fork-role-350-hooks-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
  proj = await fromTemplate("fork-350-proj", path.join(tmp, "proj"), buildProject);
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function hook(
  root: string,
  name: string,
  payload: Record<string, unknown>,
  extraEnv: Record<string, string> = {},
  args: string[] = []
) {
  const env = pinnedEnv(home, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: SESS, ...extraEnv });
  const r = runScript([path.join(root, ".claude", "scripts", name), ...args], {
    encoding: "utf8",
    env,
    input: JSON.stringify({ cwd: root, session_id: SESS, ...payload }),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

/** The SubagentStart context the inject hook adds for one agent ("" when it adds nothing). */
function injected(root: string, agentType: string): string {
  const r = hook(root, "maestro-inject-agent-context.cjs", {
    hook_event_name: "SubagentStart",
    agent_type: agentType,
    agent_id: `${agentType}-1`,
  });
  expect(r.code, r.stderr).toBe(0);
  if (!r.stdout.trim()) return "";
  return JSON.parse(r.stdout).hookSpecificOutput.additionalContext as string;
}

const readJsonFile = (f: string) => JSON.parse(fs.readFileSync(f, "utf8")) as Record<string, any>;
const writeJsonFile = (f: string, v: unknown) => fs.writeFileSync(f, JSON.stringify(v, null, 2));

function setReport(root: string, agent: string, id: string, text: string) {
  const cfgFile = path.join(root, ".claude", "maestro.json");
  const cfg = readJsonFile(cfgFile);
  cfg.reports = { ...(cfg.reports ?? {}), [agent]: { id } };
  writeJsonFile(cfgFile, cfg);
  fs.mkdirSync(path.join(root, ".claude", "reports"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "reports", `${id}.md`), text);
}

const scribeLane = (root: string) => path.join(root, ".claude", "channels", SCOPE, "scribe");
const GAP_TEXT = `<!-- maestro:run_id=${RUN} -->\n# Skill gap\n\n\`\`\`json\n{"skill_gaps":[{"skill":"graph-x","missing":"${GAP_BODY}"}]}\n\`\`\`\n`;

function seedSession(root: string, extra: Record<string, unknown> = {}) {
  const dir = path.join(root, ".claude", "maestro_sessions", SESS);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "session.json"),
    JSON.stringify({ workflow: "w", generated_instances: [], run_id: RUN, ...extra })
  );
  return dir;
}

describe("350: the scope the hooks read is the one these tests seed", () => {
  it("a session id of this shape resolves to the scope the scribe lane is written under", () => {
    expect(channelScopeOf(proj, SESS)).toBe(SCOPE);
  });
});

describe("350: the inject hook's report fallback for a renamed fork", () => {
  it("a renamed fork with no report of its own gets its template's mandatory format, read from the project", () => {
    setReport(proj, "backend", "backend-report", "BACKEND TEMPLATE FORMAT");
    const ctx = injected(proj, "api-builder");
    expect(ctx).toContain("Mandatory output format for the `api-builder` agent");
    expect(ctx).toContain("BACKEND TEMPLATE FORMAT");
  });

  it("the fork's own report entry wins over its template's", () => {
    setReport(proj, "backend", "backend-report", "BACKEND TEMPLATE FORMAT");
    setReport(proj, "api-builder", "api-report", "OWN FORK FORMAT");
    const ctx = injected(proj, "api-builder");
    expect(ctx).toContain("OWN FORK FORMAT");
    expect(ctx).not.toContain("BACKEND TEMPLATE FORMAT");
  });

  it("nothing is written to the config or the report folder by the fallback", () => {
    setReport(proj, "backend", "backend-report", "BACKEND TEMPLATE FORMAT");
    const before = fs.readFileSync(path.join(proj, ".claude", "maestro.json"), "utf8");
    const reports = () => fs.readdirSync(path.join(proj, ".claude", "reports")).sort();
    const listed = reports();
    injected(proj, "api-builder");
    expect(fs.readFileSync(path.join(proj, ".claude", "maestro.json"), "utf8")).toBe(before);
    expect(reports()).toEqual(listed);
  });
});

describe("350: a scribe-role fork reads and acknowledges the scribe lane's gap reports", () => {
  beforeEach(() => {
    seedSession(proj);
    fs.mkdirSync(scribeLane(proj), { recursive: true });
    fs.writeFileSync(path.join(scribeLane(proj), "test.1.md"), GAP_TEXT);
    fs.writeFileSync(
      path.join(scribeLane(proj), "backend.1.md"),
      `<!-- maestro:run_id=${RUN} -->\nPLAIN SCRIBE PAYLOAD\n`
    );
  });

  it("a doc-keeper fork gets the gap report, and never the base scribe's plain payloads", () => {
    const ctx = injected(proj, "doc-keeper");
    expect(ctx).toContain(GAP_BODY);
    expect(ctx).not.toContain("PLAIN SCRIBE PAYLOAD");
  });

  it("the base backend and the backend fork never get the scribe lane's gap report", () => {
    expect(injected(proj, "backend")).not.toContain(GAP_BODY);
    expect(injected(proj, "api-builder")).not.toContain(GAP_BODY);
  });

  it("SubagentStop of the doc-keeper fork with SKILL_GAPS_HANDLED retires the gap and logs the ack", () => {
    const stop = hook(proj, "maestro-subagent-log.cjs", {
      hook_event_name: "SubagentStop",
      agent_type: "doc-keeper",
      agent_id: "doc-keeper-1",
      last_assistant_message: "Docs updated.\nSKILL_GAPS_HANDLED: test.1.md\nHANDOFF: success",
    });
    expect(stop.code, stop.stderr).toBe(0);
    expect(fs.existsSync(path.join(scribeLane(proj), "test.1.md"))).toBe(false);
    const log = fs.readFileSync(path.join(proj, ".claude", "maestro_sessions", SESS, "log.jsonl"), "utf8");
    expect(log).toContain('"via":"ack"');
  });

  it("the same acknowledgement from a non-scribe fork retires nothing", () => {
    hook(proj, "maestro-subagent-log.cjs", {
      hook_event_name: "SubagentStop",
      agent_type: "api-builder",
      agent_id: "api-builder-1",
      last_assistant_message: "Done.\nSKILL_GAPS_HANDLED: test.1.md\nHANDOFF: success",
    });
    expect(fs.existsSync(path.join(scribeLane(proj), "test.1.md"))).toBe(true);
  });
});

describe("350: the hand-back gate accepts a scribe-role fork's partial hand-back", () => {
  const CFG = () => readJsonFile(path.join(proj, ".claude", "maestro.json"));
  const gate = (agent: string) =>
    hook(proj, "maestro-handback-gate.cjs", {
      hook_event_name: "PreToolUse",
      tool_name: "SubagentHandback",
      tool_input: { report: "Could not finish the docs.\n\nHANDOFF: partial" },
      tool_use_id: "h-350",
      agent_type: agent,
      agent_id: `${agent}-1`,
    });
  beforeEach(() => {
    seedSession(proj, { workflow: "w" });
    fs.appendFileSync(
      path.join(proj, ".claude", "maestro_sessions", SESS, "log.jsonl"),
      L({ kind: "dispatch", ts: "2026-12-18T10:00:00.000Z", agent_id: "doc-keeper-1", agent: "doc-keeper" })
    );
    expect(CFG().version).toBe(3);
  });

  it("the doc-keeper fork (scribe's record) is allowed to hand back partial", () => {
    const r = gate("doc-keeper");
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).not.toContain('"permissionDecision":"deny"');
  });

  it("the same hand-back from a doc-keeper with no fork record is refused", () => {
    fs.writeFileSync(path.join(proj, ".claude", "agent-forks.json"), "{}");
    const r = gate("doc-keeper");
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('"permissionDecision":"deny"');
  });
});

describe("350: resume-target from a worker worktree without fork records", () => {
  /** A worktree copy of the project with its fork records removed, and its session pointing at the main checkout. */
  function worktree(withMainRef: boolean): string {
    const wt = path.join(tmp, "worker-wt");
    fs.cpSync(proj, wt, { recursive: true });
    fs.rmSync(path.join(wt, ".claude", "agent-forks.json"), { force: true });
    const dir = seedSession(wt, withMainRef ? { worktree: { main_root: proj } } : {});
    fs.appendFileSync(
      path.join(dir, "log.jsonl"),
      L({ kind: "dispatch", ts: "2026-12-18T10:00:00.000Z", agent_id: "api-builder-1", agent: "api-builder" }) +
        L({
          kind: "handoff",
          ts: "2026-12-18T10:01:00.000Z",
          origin: "api-builder",
          agent_id: "api-builder-1",
          label: "success",
        })
    );
    return wt;
  }

  it("names the template's missing payload for the fork, resolving its records through the main checkout", () => {
    const wt = worktree(true);
    const r = hook(wt, "maestro-resume-target.cjs", {}, {}, ["test"]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain("missing:");
    expect(r.stdout).toContain("test/api-builder.1.md");
    expect(r.stdout).toContain("(from api-builder)");
  });

  it("the same worktree with no main checkout reference names nothing: the fork has no records of its own", () => {
    const wt = worktree(false);
    const r = hook(wt, "maestro-resume-target.cjs", {}, {}, ["test"]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).not.toContain("missing:");
  });
});

describe("350: the installers write no file for a fork's pair", () => {
  it("installRuntime writes no api-builder or doc-keeper pair, and writes the wired non-fork pair", () => {
    expect(fs.existsSync(path.join(proj, ".claude", "handoffs", "api-builder"))).toBe(false);
    expect(fs.existsSync(path.join(proj, ".claude", "handoffs", "test", "doc-keeper.md"))).toBe(false);
    expect(fs.existsSync(path.join(proj, ".claude", "handoffs", "test", "reviewer.md"))).toBe(true);
  });

  it("the terminal installer does the same on a fresh project with the same records", () => {
    const root = path.join(tmp, "terminal");
    fs.mkdirSync(root, { recursive: true });
    writeConfig(root, forkConfig() as never);
    writeAgentForkRecord(root, forkRecord("api-builder", "backend"));
    writeAgentForkRecord(root, forkRecord("doc-keeper", "scribe"));
    runScriptOrThrow([path.join(PLUGIN_ROOT, "scripts", "maestro-install.js"), root], {
      encoding: "utf8",
      env: pinnedEnv(home),
    });
    expect(fs.existsSync(path.join(root, ".claude", "handoffs", "api-builder"))).toBe(false);
    expect(fs.existsSync(path.join(root, ".claude", "handoffs", "test", "doc-keeper.md"))).toBe(false);
    expect(fs.existsSync(path.join(root, ".claude", "handoffs", "test", "reviewer.md"))).toBe(true);
  });
});

describe("350: the reviewer--cold-review fork keeps its own pair files", () => {
  it("reviewer--cold-review's own pair file wins over the reviewer template's pair", () => {
    const own = fs.readFileSync(path.join(REPO, ".claude", "handoffs", "reviewer--cold-review", "backend.md"), "utf8");
    const roleOf = roleResolver(roleRoots(REPO));
    const routes = [{ sender: "reviewer--cold-review", receiver: "backend", label: "success" }];
    const [r] = payloadRoutes(REPO, "session-none", routes, () => null, null, roleOf);
    expect(r.protocol).toBe(own.trim());
    expect(roleOf("reviewer--cold-review")).toBe("reviewer");
  });
});
