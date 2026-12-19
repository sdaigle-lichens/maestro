// `358`: the REAL installed hook scripts, spawned against a temp project (installRuntime copies the plugin's
// current scripts in, so the stale repo mirror is not involved). HOME and CLAUDE_CODE_SESSION_ID are pinned per
// spawn. Nothing mocked. Covers the inject hook's confined skill lines (path, nested folder, plugin id, a
// worktree's root order) and the channel-write guard's refused tools.Skill naming the real paths.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";
import { pinnedEnv } from "../helpers/env.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESS = "sess-358-hooks-aaaa";
const RUN = "run-358-hooks";

const writeSkill = (base: string, dir: string, id: string) => {
  const folder = path.join(base, dir);
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, "SKILL.md");
  fs.writeFileSync(file, `---\nname: ${id}\ndescription: test skill\n---\n# ${id}\n`);
  return file;
};

/** The defaultish config with a reviewer node in the default workflow, and skills on the reviewer and backend. */
function hookConfig() {
  const cfg = JSON.parse(JSON.stringify(defaultish)) as typeof defaultish;
  const reviewer = cfg.workflow_instances.find((i) => i.name === "reviewer")!;
  reviewer.loaded_skills = ["guard-design"];
  reviewer.referenced_skills = ["nested-skill", "code-graph:scribe"];
  cfg.workflows[0].nodes.push({
    id: "reviewer",
    type: "agent",
    instance: "reviewer",
    position: { x: 0, y: 580 },
  } as never);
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
  writeConfig(root, hookConfig() as never);
  writeSkill(root, ".claude/skills/guard-design", "guard-design");
  writeSkill(root, "apps/tool/.claude/skills/nested-skill", "nested-skill");
  await installRuntime(root, PLUGIN_ROOT, ...sqlitePaths(root));
}

let tmp: string;
let home: string;
let proj: string;
let wt: string;

beforeEach(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "skill-358-hooks-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
  proj = await fromTemplate("skill-358-hooks-proj", path.join(tmp, "proj"), buildProject);
  wt = fs.realpathSync(fs.mkdtempSync(path.join(tmp, "wt-")));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A live session with the default workflow; `worktree` set when the session runs in a task worktree. */
function seedSession(root: string, worktree?: { path: string; branch: string; main_root: string }) {
  const dir = path.join(root, ".claude", "maestro_sessions", SESS);
  fs.mkdirSync(dir, { recursive: true });
  const state: Record<string, unknown> = { workflow: "default", generated_instances: [], run_id: RUN };
  if (worktree) state.worktree = worktree;
  fs.writeFileSync(path.join(dir, "session.json"), JSON.stringify(state));
}

/** Spawn an installed hook script of the project with the payload Claude Code sends; HOME and session pinned. */
function spawnHook(root: string, script: string, payload: Record<string, unknown>) {
  const env = pinnedEnv(home, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: SESS });
  const r = runScript([path.join(root, ".claude", "scripts", script)], {
    encoding: "utf8",
    env,
    input: JSON.stringify({ cwd: root, session_id: SESS, ...payload }),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

/** The SubagentStart context the inject hook adds for one agent ("" when it adds nothing). */
function injected(root: string, agentType: string): string {
  const r = spawnHook(root, "maestro-inject-agent-context.cjs", {
    hook_event_name: "SubagentStart",
    agent_type: agentType,
    agent_id: `${agentType}-358`,
  });
  expect(r.code, r.stderr).toBe(0);
  if (!r.stdout.trim()) return "";
  return JSON.parse(r.stdout).hookSpecificOutput.additionalContext as string;
}

/** The PreToolUse decision of the channel-write guard for one call (null when it stays silent = allow). */
function guard(root: string, agentType: string, toolName: string, toolInput: Record<string, unknown>) {
  const r = spawnHook(root, "maestro-channel-write-guard.cjs", {
    hook_event_name: "PreToolUse",
    agent_type: agentType,
    tool_name: toolName,
    tool_input: toolInput,
  });
  expect(r.code, r.stderr).toBe(0);
  if (!r.stdout.trim()) return null;
  return JSON.parse(r.stdout).hookSpecificOutput as { permissionDecision: string; permissionDecisionReason: string };
}

const GUARD_SKILL_CODE = "const s = await tools.Skill({ skill: 'guard-design' });";

describe("358: the inject hook gives a confined reviewer each injected skill as a readable SKILL.md path", () => {
  it("names the project skill's absolute path, the nested folder for the nested id, and not-readable for the plugin id", () => {
    seedSession(proj);
    const ctx = injected(proj, "reviewer");
    expect(ctx).toContain("Skills to load for the `reviewer` agent instance before you start: guard-design.");
    expect(ctx).toContain(`- \`guard-design\`: Read \`${path.join(proj, ".claude/skills/guard-design/SKILL.md")}\``);
    expect(ctx).toContain(
      `- \`nested-skill\`: Read \`${path.join(proj, "apps/tool/.claude/skills/nested-skill/SKILL.md")}\``
    );
    expect(ctx).toContain("- `code-graph:scribe`: not readable where you run");
    expect(ctx).not.toContain("load (Skill tool) each");
    expect(ctx).not.toContain("with the Skill tool, before you start: guard-design");
  });

  it("keeps the old 'with the Skill tool' wording for a backend agent (negative control)", () => {
    seedSession(proj);
    const ctx = injected(proj, "backend");
    expect(ctx).toContain(
      "Skills to load for the `backend` agent instance, with the Skill tool, before you start: expressjs."
    );
    expect(ctx).not.toContain("Read `");
  });

  it("names the worktree's copy when the task worktree holds the skill, and the project folder's when it does not", () => {
    seedSession(proj, { path: wt, branch: "task-358", main_root: proj });
    writeSkill(wt, ".claude/skills/guard-design", "guard-design");
    const inWorktree = injected(proj, "reviewer");
    expect(inWorktree).toContain(`Read \`${path.join(wt, ".claude/skills/guard-design/SKILL.md")}\``);
    expect(inWorktree).not.toContain(path.join(proj, ".claude/skills/guard-design/SKILL.md"));

    fs.rmSync(path.join(wt, ".claude"), { recursive: true, force: true });
    const inProject = injected(proj, "reviewer");
    expect(inProject).toContain(`Read \`${path.join(proj, ".claude/skills/guard-design/SKILL.md")}\``);
    expect(inProject).not.toContain(path.join(wt, ".claude/skills/guard-design/SKILL.md"));
  });
});

describe("358: the channel-write guard refuses a confined tools.Skill and names the real paths", () => {
  it("still denies a reviewer's tools.Skill snippet and names each injected skill's SKILL.md path", () => {
    seedSession(proj);
    const d = guard(proj, "reviewer", "REPL", { code: GUARD_SKILL_CODE });
    expect(d).not.toBeNull();
    expect(d!.permissionDecision).toBe("deny");
    const reason = d!.permissionDecisionReason;
    expect(reason).toContain("The Skill tool stays refused");
    expect(reason).toContain("Your injected skills:");
    expect(reason).toContain(`- \`guard-design\`: Read \`${path.join(proj, ".claude/skills/guard-design/SKILL.md")}\``);
    expect(reason).toContain(
      `- \`nested-skill\`: Read \`${path.join(proj, "apps/tool/.claude/skills/nested-skill/SKILL.md")}\``
    );
    expect(reason).toContain("- `code-graph:scribe`: not readable where you run");
  });

  it("refuses a reviewer's write snippet with no Skill note (another 223 refusal is unchanged)", () => {
    seedSession(proj);
    const d = guard(proj, "reviewer", "REPL", { code: "await tools.Bash({ command: 'rm -rf src' });" });
    expect(d!.permissionDecision).toBe("deny");
    expect(d!.permissionDecisionReason).not.toContain("Skill tool");
    expect(d!.permissionDecisionReason).not.toContain("Your injected skills");
  });

  it("admits a reviewer's Read of the injected project SKILL.md path", () => {
    seedSession(proj);
    const file = path.join(proj, ".claude/skills/guard-design/SKILL.md");
    expect(guard(proj, "reviewer", "Read", { file_path: file })).toBeNull();
  });
});
