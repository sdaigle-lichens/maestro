// `415`: the writing-style rules, pinned where each one is written: the shared agent text
// (writing-style.ts) and the SubagentStart hook that injects it, the payload head, the orchestrator
// template, the manager core and references, the stop and runtime texts. The hook is the real plugin
// script, spawned against a temp project; HOME is pinned and CLAUDE_CODE_SESSION_ID is set per spawn,
// never inherited (`064`).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot, installRuntime } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { renderStop, type StopContext } from "../../src/core/stop-instructions.js";
import { renderRuntime } from "../../src/core/runtime-instructions.js";
import { AGENT_STYLE, USER_STYLE } from "../../src/core/writing-style.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "../../../..");
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const PLUGIN_SCRIPTS = path.join(PLUGIN_ROOT, "scripts");
const SKILLS = path.join(REPO, "plugins/maestro/skills");
const TEMPLATE = path.join(REPO, "plugins/maestro/templates/maestro/SKILL.md");
const RENDERED = path.join(REPO, ".claude/skills/maestro/SKILL.md");
const MANAGER = path.join(SKILLS, "maestro-manager/SKILL.md");
const MANAGER_REFS = path.join(SKILLS, "maestro-manager/references");
const LAND = path.join(SKILLS, "land-the-task/SKILL.md");
const LAND_REF = path.join(SKILLS, "land-the-task/references/containerized-worker.md");
const POSTMORTEM = path.join(SKILLS, "maestro-post-mortem/SKILL.md");

const SESSION = "sess-415-style";
const INJECT = "maestro-inject-agent-context.js";
const PAYLOAD_RULE =
  "Only facts the next agent can't get from the diff or task file. Don't repeat them in your final message, unless this write is denied: then put the full payload before your HANDOFF line.";
const HEADING = "## How to orchestrate";

const read = (p: string): string => fs.readFileSync(p, "utf8");
const flat = (s: string): string => s.replace(/\s+/g, " ");
const count = (text: string, needle: string): number => text.split(needle).length - 1;

/** The text between a managed region's markers. */
function region(text: string, name: string): string {
  const open = "<!-- Maestro:" + name + ":START -->";
  const close = "<!-- Maestro:" + name + ":END -->";
  const a = text.indexOf(open);
  const b = text.indexOf(close);
  expect(a, name + " region start").toBeGreaterThan(-1);
  expect(b, name + " region end").toBeGreaterThan(a);
  return text.slice(a + open.length, b);
}

/** The two non-empty lines the template holds under the heading: [agent text, user text]. */
function templateLines(text: string): string[] {
  const steps = region(text, "STEPS");
  const at = steps.indexOf(HEADING);
  expect(at, "the heading in STEPS").toBeGreaterThan(-1);
  return steps
    .slice(at + HEADING.length)
    .split("\n")
    .filter((l) => l.trim() !== "")
    .slice(0, 2);
}

const succ = (from: string, to: string) =>
  ({ from, to, kind: "success", sourceHandle: "bottom", targetHandle: "top" }) as const;

const CFG = {
  version: 3,
  agents_available: ["backend", "test"],
  skills_available: [],
  workflow_instances: [
    { name: "backend", agent: "backend", loaded_skills: [], referenced_skills: [] },
    { name: "test", agent: "test", loaded_skills: [], referenced_skills: [] },
  ],
  workflows: [
    {
      name: "build",
      nodes: [
        { id: "backend", type: "agent", instance: "backend", position: { x: 0, y: 100 } },
        { id: "test", type: "agent", instance: "test", position: { x: 0, y: 220 } },
      ],
      edges: [succ("main-session", "backend"), succ("backend", "test")],
    },
  ],
  reports: { backend: { id: "backend-report" } },
  rules: [],
} as unknown as MaestroConfigV3;

let tmp = "";
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-style-415-")));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A project with the runtime installed and the orchestrator rendered, as a configured project has them. */
async function runtimeProject(): Promise<string> {
  const root = project();
  await installRuntime(
    root,
    PLUGIN_ROOT,
    path.join(tmp, "report-defaults.sqlite"),
    path.join(tmp, "project-tags.sqlite"),
    path.join(tmp, "handoff-defaults.sqlite")
  );
  const rendered = runScript([path.join(root, ".claude", "scripts", "maestro-render-orchestrator.cjs"), root], {
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: root, HOME: tmp },
  });
  expect(rendered.status, rendered.stderr).toBe(0);
  return root;
}

/** Runs a project's installed script with a JSON payload, HOME pinned, session set per spawn. */
function spawnRaw(root: string, args: string[], payload: unknown): { code: number; stdout: string; stderr: string } {
  const r = runScript(args, {
    input: JSON.stringify(payload),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: root, HOME: tmp, CLAUDE_CODE_SESSION_ID: SESSION },
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

function spawnPlugin(
  root: string,
  script: string,
  args: string[],
  payload?: unknown,
  extraEnv: Record<string, string> = {}
) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CLAUDE_PROJECT_DIR: root,
    HOME: tmp,
    CLAUDE_CODE_SESSION_ID: SESSION,
    ...extraEnv,
  };
  const r = runScript([path.join(PLUGIN_SCRIPTS, script), ...args], {
    input: payload === undefined ? undefined : JSON.stringify(payload),
    encoding: "utf8",
    env,
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

/** The additionalContext the SubagentStart hook printed, or "" when it printed nothing. */
function injected(r: { code: number; stdout: string; stderr: string }): string {
  expect(r.code, r.stderr).toBe(0);
  if (!r.stdout.trim()) return "";
  return JSON.parse(r.stdout).hookSpecificOutput.additionalContext as string;
}

const inject = (root: string, agentType: string, agentId: string, extraEnv: Record<string, string> = {}) =>
  injected(
    spawnPlugin(
      root,
      INJECT,
      [],
      { cwd: root, hook_event_name: "SubagentStart", agent_type: agentType, agent_id: agentId },
      extraEnv
    )
  );

/** A SubagentStart or SubagentStop through the real subagent-log hook (writes the run log). */
function runLog(root: string, event: "SubagentStart" | "SubagentStop", agentType: string, agentId: string, msg = "") {
  const payload: Record<string, unknown> = {
    cwd: root,
    hook_event_name: event,
    agent_type: agentType,
    agent_id: agentId,
  };
  if (msg) payload.last_assistant_message = msg;
  return spawnPlugin(root, "maestro-subagent-log.js", [], payload);
}

/** A project with the CFG written and the session's workflow set (as after a first run). */
function project(): string {
  const root = path.join(tmp, "p");
  fs.mkdirSync(root, { recursive: true });
  writeConfig(root, CFG);
  const set = spawnPlugin(root, "maestro-set-session-workflow.cjs", ["build"]);
  expect(set.code, set.stderr).toBe(0);
  return root;
}

const sessionJson = (root: string) => path.join(root, ".claude", "maestro_sessions", SESSION, "session.json");
const readSession = (root: string): Record<string, unknown> => JSON.parse(read(sessionJson(root)));
function writeSession(root: string, s: Record<string, unknown>): void {
  fs.writeFileSync(sessionJson(root), JSON.stringify(s));
}

describe("the shared text itself (415)", () => {
  it("AGENT_STYLE is at most 400 characters and names what is never shortened", () => {
    expect(AGENT_STYLE.length).toBeLessThanOrEqual(400);
    for (const phrase of [
      "Keep verbatim: commands, paths, errors, commit ids",
      "anything a script or instruction looks for (HANDOFF line, verdicts, markers, headings)",
      "Never omit assumptions, doubts, failures, failed or skipped checks", // `430`
      "Required formats win.",
    ]) {
      expect(AGENT_STYLE).toContain(phrase);
    }
  });

  it("USER_STYLE is the user's compact line", () => {
    expect(USER_STYLE).toBe(
      "Talking to the user directly: answer first, short plain sentences, only what was asked plus what changes their decision (risk, failure, skipped step)."
    );
  });
});

describe("SubagentStart injects the shared text only where it is written (415)", () => {
  it("a workflow step's first run gets AGENT_STYLE inline, once", () => {
    const root = project();
    const ctx = inject(root, "backend", "first-1");
    expect(count(ctx, AGENT_STYLE)).toBe(1);
  });

  it("the injected text is the orchestrator template's line, so the two cannot differ silently", () => {
    const root = project();
    const ctx = inject(root, "backend", "first-2");
    const [fromTemplate] = templateLines(read(TEMPLATE));
    expect(fromTemplate).toBe(AGENT_STYLE);
    expect(ctx).toContain(fromTemplate);
  });

  it("a resumed run does not get it; its control on the first run does", () => {
    const root = project();
    expect(inject(root, "backend", "res-1")).toContain(AGENT_STYLE);
    runLog(root, "SubagentStart", "backend", "res-1");
    runLog(root, "SubagentStop", "backend", "res-1", "done\nHANDOFF: success");
    const ctx = inject(root, "backend", "res-1");
    expect(ctx).toContain("Resumed run");
    expect(ctx).not.toContain(AGENT_STYLE);
  });

  it("a team-meeting participant does not get it; the same agent gets it once the meeting ends", async () => {
    const root = await runtimeProject();
    // The project's installed hook copy, the one a live run calls (as the meeting tests do).
    const installedInject = (id: string) =>
      injected(
        spawnRaw(root, [path.join(root, ".claude", "scripts", "maestro-inject-agent-context.cjs")], {
          cwd: root,
          hook_event_name: "SubagentStart",
          agent_type: "maestro:backend",
          agent_id: id,
        })
      );
    const started = spawnPlugin(root, "maestro-team-meeting.cjs", [
      "start",
      "--mode",
      "review",
      "--participants",
      "backend",
      root,
    ]);
    expect(started.code, started.stdout + started.stderr).toBe(0);
    const during = installedInject("mtg-1");
    expect(during).toContain("Maestro team meeting in progress");
    expect(during).not.toContain(AGENT_STYLE);
    const ended = spawnPlugin(root, "maestro-team-meeting.cjs", ["end", root]);
    expect(ended.code, ended.stdout + ended.stderr).toBe(0);
    expect(installedInject("mtg-2")).toContain(AGENT_STYLE);
  });

  it("an owner run does not get it; the same agent gets it once its owner_runs marker is gone", () => {
    const root = project();
    writeSession(root, {
      ...readSession(root),
      owner_runs: { meeting_id: "m-1", agents: ["backend"], started_at: "2026-12-27T00:00:00.000Z" },
    });
    expect(inject(root, "backend", "own-1")).not.toContain(AGENT_STYLE);
    const s = readSession(root);
    delete s.owner_runs;
    writeSession(root, s);
    expect(inject(root, "backend", "own-2")).toContain(AGENT_STYLE);
  });

  it("an agent on no workflow (plan-reviewer) does not get it; a workflow agent in the same project does", () => {
    const root = project();
    expect(inject(root, "plan-reviewer", "pr-1")).not.toContain(AGENT_STYLE);
    expect(inject(root, "backend", "pr-2")).toContain(AGENT_STYLE);
  });

  it("stays inline when a large block is moved to a file for size", () => {
    const root = project();
    fs.mkdirSync(path.join(root, ".claude", "reports"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "reports", "backend-report.md"), "REPORT-BODY-".repeat(400));
    const control = inject(root, "backend", "big-0");
    expect(control).toContain("REPORT-BODY-REPORT-BODY-");
    const ctx = inject(root, "backend", "big-1", { MAESTRO_CONTEXT_BUDGET: "3000" });
    expect(ctx).toContain("Your mandatory final report format was moved to a file");
    expect(ctx).not.toContain("REPORT-BODY-REPORT-BODY-");
    expect(ctx).toContain(AGENT_STYLE);
  });

  it("the handoff-file rule and its denied-write exception sit together, on a first run and a resume", () => {
    const root = project();
    const first = inject(root, "backend", "pay-1");
    expect(first).toContain("Nothing to say: the file holds `{}`. " + PAYLOAD_RULE);
    runLog(root, "SubagentStart", "backend", "pay-1");
    runLog(root, "SubagentStop", "backend", "pay-1", "done\nHANDOFF: success");
    const again = inject(root, "backend", "pay-1");
    expect(again).toContain("Nothing to say: the file holds `{}`. " + PAYLOAD_RULE);
  });
});

describe("the orchestrator template and its rendered copy (415)", () => {
  const tpl = read(TEMPLATE);

  it("holds AGENT_STYLE then USER_STYLE, once each, directly under the heading and before Step 1", () => {
    expect(count(tpl, AGENT_STYLE)).toBe(1);
    expect(count(tpl, USER_STYLE)).toBe(1);
    const steps = region(tpl, "STEPS");
    expect(steps).toContain(HEADING + "\n\n" + AGENT_STYLE + "\n" + USER_STYLE + "\n\n");
    expect(steps.indexOf(AGENT_STYLE)).toBeLessThan(steps.indexOf("### Step 1"));
    expect(steps).not.toContain("**Writing style.**");
  });

  it("the rendered project copy carries the same two lines", () => {
    const steps = region(read(RENDERED), "STEPS");
    expect(steps).toContain(HEADING + "\n\n" + AGENT_STYLE + "\n" + USER_STYLE + "\n\n");
  });

  it("the side-note, epic-report and merge-request rules are on their lines", () => {
    const t = flat(tpl);
    expect(t).toContain("A side note puts its findings first; a message passes on its path, never its content.");
    // 419: Step 6 prints from `runtime report`.
    expect(flat(renderRuntime("report", false))).toContain(
      "in agent style (a report that is a merge request is in user style)"
    );
  });
});

describe("the manager core (415)", () => {
  const core = read(MANAGER);
  const f = flat(core);

  it("is no longer than before the change (13,758 characters)", () => {
    expect(core.length).toBeLessThanOrEqual(13758);
  });

  it("carries the user-style rule with its exception for notices and relayed text", () => {
    expect(f).toContain(
      "To the user (user style): answer first, short plain sentences, only what was asked plus what changes their decision (risk, failure, skipped step), details on request"
    );
    expect(f).toContain(
      "never drop or reword a notice or text this skill, its references or a script's output say to tell or relay"
    );
    expect(f).toContain("(workers started, a small fix, a printed approval question with marker and commit)");
  });

  it("carries the agent-style definition with its never-shorten list", () => {
    expect(f).toContain(
      "For agents (agent style; worker messages say what to do, why only if it changes how; `EPIC.md`, `EPIC-decisions.md`, notes, side notes): facts, fragments fine, no story or recap, each fact once"
    );
    expect(f).toContain(
      "keep commands, paths, errors, commit ids, required fields and lines a script looks for verbatim"
    );
    expect(f).toContain("never omit failed or skipped checks, doubts or assumptions");
  });
});

describe("the references and workflow files (415)", () => {
  it("reports.md: a new decision line is one line in agent style, and settled history moves, never lost (446)", () => {
    const f = flat(read(path.join(MANAGER_REFS, "reports.md")));
    expect(f).toContain(
      "A new decision line in either file is one line, in agent style: what, why, who decided, and when to reopen it"
    );
    expect(f).not.toContain("nothing recorded is deleted");
    expect(f).toContain("leaves `EPIC.md` only by moving to `EPIC-decisions.md`");
  });

  it("the manager's worker-question.md: a plain question is restated in user style, a gate-filed one goes unchanged", () => {
    const f = flat(read(path.join(MANAGER_REFS, "worker-question.md"))); // 452: the question section moved there
    expect(f).toContain(
      "A plain question file is in agent style (what is blocked, the options, the worker's pick): escalated, restate it in user style, keeping its facts and every option."
    );
    expect(f).toContain("escalated, it goes to the user unchanged");
  });

  it("the manager's containerized-worker.md: a short message is agent style", () => {
    expect(flat(read(path.join(MANAGER_REFS, "containerized-worker.md")))).toContain(
      "Agent style: what to do, why only when it changes how."
    );
  });

  it("other-epics.md: a note to another epic is in agent style", () => {
    expect(flat(read(path.join(MANAGER_REFS, "other-epics.md")))).toContain(
      "in agent style (facts and what you need, no story)"
    );
  });

  it("post-mortem-review.md: the description says what went wrong first, and the group is explained in user style", () => {
    const f = flat(read(path.join(MANAGER_REFS, "post-mortem-review.md")));
    expect(f).toContain(
      "The description says what went wrong first, then its cost, in one or two fragments; the evidence goes in `--evidence`."
    );
    expect(f).toContain("Explain each group to the user in user style (what went wrong, what it cost, in plain words)");
  });

  it("maestro-post-mortem SKILL.md: an epic worker's --description says what went wrong first", () => {
    expect(flat(read(POSTMORTEM))).toContain(
      "Each `--description` says what went wrong first, then its cost, in one or two fragments, the evidence in `--evidence`."
    );
  });

  it("land-the-task: the commit request and the merge request are user style, with no background story", () => {
    expect(flat(read(LAND))).toContain("in user style with no background story");
    expect(flat(read(LAND))).toContain("(a merge request in user style)");
    expect(flat(read(LAND_REF))).toContain("(user style, no background story)");
  });
});

const STOP_CTX: StopContext = {
  task: "415-x.md",
  epic: null,
  container: false,
  managerApproval: null,
  approvalsInManager: null,
};

describe("the stop and runtime texts (415)", () => {
  it("the human review file is written in user style", () => {
    expect(flat(renderStop("human-review", STOP_CTX, null))).toContain(
      "in user style with no background story, detail left in the task file"
    );
  });

  it("the manager-review brief is written in user style", () => {
    expect(flat(renderStop("manager-review", STOP_CTX, null))).toContain(
      "in user style with no background story, detail left in the task file"
    );
  });

  it("the commit or merge proposal in the manager session is written in user style", () => {
    expect(flat(renderStop("approval", { ...STOP_CTX, approvalsInManager: true }, null))).toContain(
      "add the proposed commit message or merge plan to the latest review file, in user style with no background story"
    );
  });

  it("a plain question file is agent style; a gate-filed question goes to the user in user style, unchanged", () => {
    // The QUESTION body is printed only for a containerized worker whose manager approval is recorded in an epic.
    const f = flat(
      renderStop("question", { ...STOP_CTX, epic: "415-epic", container: true, managerApproval: true }, null)
    );
    expect(f).toContain(
      "write the question to a file in agent style (what is blocked, the options, your pick and what you would otherwise assume"
    );
    expect(f).toContain("Write such a question in user style, as the manager will relay it to the user unchanged");
  });

  it("a containerized worker's merge request is user style, with no background story", () => {
    expect(flat(renderRuntime("merge", true))).toContain("in user style with no background story");
  });
});
