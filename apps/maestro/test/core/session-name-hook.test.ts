// `113` through the REAL installed scripts: maestro-session-name.cjs fed the JSON payloads Claude
// Code sends on its five registrations, then the epic and claim CLIs (maestro-epic.cjs,
// maestro-task-status.cjs) preferring the name that hook stored over a passed-in one. Spawned against
// temp projects; HOME pinned and CLAUDE_CODE_SESSION_ID always set or deleted, never inherited.

import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { pinnedEnv } from "../helpers/env.js";
import { fileURLToPath } from "node:url";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const PLUGIN_HOOK = path.join(PLUGIN_ROOT, "scripts", "maestro-session-name.js");

const W = "1a2b3c4d-0000-1111-2222-333344445555"; // a worker session
const M = "9f8e7d6c-aaaa-bbbb-cccc-ddddeeeeffff"; // a manager session
const W_NAME = "maestro-1a2b3c4d";
const M_NAME = "maestro-mgr-9f8e7d6c";

let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-113-hook-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

// The runtime is installed ONCE into a template (the install is the slow part); each test copies it.
// Same approach as epics-cli.test.ts: the copy keeps the .git and the installed scripts intact.
let templateDir = "";
let template = "";
beforeAll(async () => {
  templateDir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-113-template-"));
  template = path.join(templateDir, "p");
  fs.mkdirSync(template, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: template });
  writeConfig(template, defaultish);
  await installRuntime(
    template,
    PLUGIN_ROOT,
    path.join(templateDir, "report-defaults.sqlite"),
    path.join(templateDir, "project-tags.sqlite"),
    path.join(templateDir, "handoff-defaults.sqlite")
  );
});
afterAll(() => {
  fs.rmSync(templateDir, { recursive: true, force: true });
});

async function installed(name = "p"): Promise<string> {
  const root = path.join(tmp, name);
  fs.cpSync(template, root, { recursive: true });
  return root;
}

function env(root: string, sessionId: string | null): NodeJS.ProcessEnv {
  return sessionId === null
    ? pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root })
    : pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: sessionId });
}

/** Feed one payload to a hook script. `envSession` is what CLAUDE_CODE_SESSION_ID is pinned to (null deletes it). */
function hook(root: string, payload: unknown, opts: { script?: string; envSession?: string | null } = {}) {
  const script = opts.script ?? path.join(root, ".claude", "scripts", "maestro-session-name.cjs");
  const input = typeof payload === "string" ? payload : JSON.stringify(payload);
  const res = runScript([script], { encoding: "utf8", env: env(root, opts.envSession ?? null), input });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

function cli(root: string, script: string, args: string[], session: string | null, input = "") {
  const res = runScript([path.join(root, ".claude", "scripts", script), ...args], {
    encoding: "utf8",
    env: env(root, session),
    input,
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}
const epic = (root: string, args: string[], session: string | null, input = "") =>
  cli(root, "maestro-epic.cjs", args, session, input);
const status = (root: string, args: string[], session: string | null) =>
  cli(root, "maestro-task-status.cjs", args, session);

const sessionJson = (root: string, id: string) => path.join(root, ".claude", "maestro_sessions", id, "session.json");
const stateOf = (root: string, id: string) => JSON.parse(fs.readFileSync(sessionJson(root, id), "utf8"));
const epicState = (root: string, slug: string) =>
  JSON.parse(fs.readFileSync(path.join(root, ".claude", "epics", slug, "state.json"), "utf8"));
const claimOf = (root: string, f: string) =>
  JSON.parse(fs.readFileSync(path.join(root, ".claude", "maestro-tasks", "claims", `${f}.json`), "utf8"));
const titleOut = (stdout: string) => (stdout ? JSON.parse(stdout).hookSpecificOutput : null);

const expansion = (id: string, command_name: string, cwd: string) => ({
  hook_event_name: "UserPromptExpansion",
  session_id: id,
  cwd,
  command_name,
  expansion_type: "slash_command",
  prompt: `/${command_name}`,
});
const skillCall = (id: string, skill: string, cwd: string) => ({
  hook_event_name: "PreToolUse",
  session_id: id,
  cwd,
  tool_name: "Skill",
  tool_input: { skill },
});
const submit = (id: string, prompt: string, cwd: string, extra: Record<string, unknown> = {}) => ({
  hook_event_name: "UserPromptSubmit",
  session_id: id,
  cwd,
  prompt,
  ...extra,
});
const sessionStart = (id: string, cwd: string, extra: Record<string, unknown> = {}) => ({
  hook_event_name: "SessionStart",
  session_id: id,
  cwd,
  source: "resume",
  ...extra,
});

/** Name a session the way a real one is named: the entrance, then its first UserPromptSubmit. */
function enter(root: string, id: string, command: "maestro" | "maestro-manager") {
  expect(hook(root, expansion(id, command, root)).code).toBe(0);
}

function writeTask(root: string, filename: string) {
  const dir = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, filename), `# ${filename}\n\n## Blocked by\n\nNone\n`);
}
function liveSession(root: string, id: string) {
  const dir = path.join(root, ".claude", "maestro_sessions", id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "log.jsonl"), '{"kind":"tool_call"}\n');
}

describe("maestro-session-name hook: the five registrations", () => {
  it("UserPromptExpansion for /maestro records maestro-<id8> and prints nothing", async () => {
    const root = await installed();
    const r = hook(root, expansion(W, "maestro", root));
    expect(r).toMatchObject({ code: 0, stdout: "" });
    expect(stateOf(root, W)).toMatchObject({
      session_name: W_NAME,
      session_name_role: "worker",
      session_name_applied: false,
    });
  });

  it("UserPromptExpansion for /maestro-manager (bare or plugin-namespaced) records maestro-mgr-<id8>", async () => {
    const root = await installed();
    expect(hook(root, expansion(M, "maestro:maestro-manager", root)).stdout).toBe("");
    expect(stateOf(root, M).session_name).toBe(M_NAME);
  });

  it("PreToolUse Skill (the model invoking the skill) records the name; other skills and tools touch nothing", async () => {
    const root = await installed();
    for (const p of [
      skillCall(W, "maestro-tasks", root),
      skillCall(W, "maestro:maestro-post-mortem", root),
      {
        hook_event_name: "PreToolUse",
        session_id: W,
        cwd: root,
        tool_name: "Bash",
        tool_input: { command: "maestro" },
      },
      expansion(W, "maestro-help", root),
    ]) {
      expect(hook(root, p)).toMatchObject({ code: 0, stdout: "" });
    }
    expect(fs.existsSync(path.join(root, ".claude", "maestro_sessions", W))).toBe(false);

    expect(hook(root, skillCall(M, "maestro:maestro-manager", root))).toMatchObject({ code: 0, stdout: "" });
    expect(stateOf(root, M).session_name).toBe(M_NAME);
  });

  it("the first entrance wins across hooks: /maestro then a model-invoked maestro-manager keeps the worker name", async () => {
    const root = await installed();
    enter(root, W, "maestro");
    hook(root, skillCall(W, "maestro-manager", root));
    expect(stateOf(root, W)).toMatchObject({ session_name: W_NAME, session_name_role: "worker" });
  });

  it("UserPromptSubmit of a typed `/maestro ...` (which fires BEFORE its expansion) names the session on the first prompt, once", async () => {
    const root = await installed();
    const prompt = "/maestro Complete the task described in file .claude/maestro-tasks/001-a.md";
    const first = hook(root, submit(W, prompt, root));
    expect(first.code).toBe(0);
    expect(titleOut(first.stdout)).toEqual({ hookEventName: "UserPromptSubmit", sessionTitle: W_NAME });

    // Then the same prompt's expansion, and later prompts: nothing more is emitted.
    expect(hook(root, expansion(W, "maestro", root)).stdout).toBe("");
    expect(hook(root, submit(W, "carry on", root)).stdout).toBe("");
    expect(hook(root, submit(W, prompt, root)).stdout).toBe("");
    expect(stateOf(root, W)).toMatchObject({ session_name: W_NAME, session_name_applied: true });
  });

  it("UserPromptSubmit applies a name recorded by a model-invoked entrance on the next prompt", async () => {
    const root = await installed();
    hook(root, skillCall(M, "maestro-manager", root));
    expect(titleOut(hook(root, submit(M, "next", root)).stdout)?.sessionTitle).toBe(M_NAME);
    expect(hook(root, submit(M, "again", root)).stdout).toBe("");
  });

  it("UserPromptSubmit for a session that never entered Maestro emits nothing and writes nothing", async () => {
    const root = await installed();
    expect(hook(root, submit(W, "hello", root))).toMatchObject({ code: 0, stdout: "" });
    expect(hook(root, submit(W, "please run /maestro later", root)).stdout).toBe("");
    expect(fs.existsSync(path.join(root, ".claude", "maestro_sessions", W))).toBe(false);
  });

  it("SessionStart re-applies the stored name on every startup / resume / fork", async () => {
    const root = await installed();
    enter(root, W, "maestro");
    hook(root, submit(W, "x", root)); // applied once already
    for (const source of ["startup", "resume", "fork", "resume"]) {
      const r = hook(root, sessionStart(W, root, { source }));
      expect(titleOut(r.stdout), source).toEqual({ hookEventName: "SessionStart", sessionTitle: W_NAME });
    }
  });

  it("a custom title the user set is kept and recorded instead, and never emitted over", async () => {
    const root = await installed();
    enter(root, W, "maestro");
    expect(hook(root, submit(W, "x", root, { session_title: "billing-worker" })).stdout).toBe("");
    expect(stateOf(root, W)).toMatchObject({ session_name: "billing-worker", session_name_custom: true });
    expect(hook(root, sessionStart(W, root, { session_title: "billing-worker" })).stdout).toBe("");
    expect(stateOf(root, W).session_name).toBe("billing-worker");
  });

  it("SessionStart after the session directory was swept re-derives the name from the claim", async () => {
    const root = await installed();
    writeTask(root, "001-a.md");
    expect(status(root, ["sync"], W).code).toBe(0);
    enter(root, W, "maestro");
    liveSession(root, W);
    expect(status(root, ["claim", "001-a.md"], W).code).toBe(0);
    expect(claimOf(root, "001-a.md").session_name).toBe(W_NAME);

    fs.rmSync(path.join(root, ".claude", "maestro_sessions", W), { recursive: true, force: true });
    const r = hook(root, sessionStart(W, root));
    expect(titleOut(r.stdout)?.sessionTitle).toBe(W_NAME);
    expect(stateOf(root, W).session_name).toBe(W_NAME);
  });

  it("SessionStart after a sweep re-derives a manager's name from its epic", async () => {
    const root = await installed();
    enter(root, M, "maestro-manager");
    expect(epic(root, ["create", "billing"], M).code).toBe(0);
    expect(epicState(root, "billing").manager.name).toBe(M_NAME);

    fs.rmSync(path.join(root, ".claude", "maestro_sessions", M), { recursive: true, force: true });
    expect(titleOut(hook(root, sessionStart(M, root)).stdout)?.sessionTitle).toBe(M_NAME);
  });

  it("takes the session id from CLAUDE_CODE_SESSION_ID when the payload has none, and cwd from CLAUDE_PROJECT_DIR", async () => {
    const root = await installed();
    const r = hook(root, { hook_event_name: "UserPromptExpansion", command_name: "maestro" }, { envSession: W });
    expect(r.code).toBe(0);
    expect(stateOf(root, W).session_name).toBe(W_NAME);
  });
});

describe("maestro-session-name hook: silent exit 0", () => {
  it("no session id (none in the payload, CLAUDE_CODE_SESSION_ID deleted)", async () => {
    const root = await installed();
    for (const p of [
      { hook_event_name: "UserPromptExpansion", cwd: root, command_name: "maestro" },
      { hook_event_name: "SessionStart", cwd: root, source: "startup" },
    ]) {
      expect(hook(root, p, { envSession: null })).toMatchObject({ code: 0, stdout: "", stderr: "" });
    }
    const sessions = path.join(root, ".claude", "maestro_sessions");
    const ids = fs.existsSync(sessions) ? fs.readdirSync(sessions).filter((f) => !f.startsWith(".")) : [];
    expect(ids).toEqual([]);
  });

  it("an invalid session id in the payload does not fall through to the environment's", async () => {
    const root = await installed();
    const r = hook(root, { ...expansion(W, "maestro", root), session_id: "../../escape" }, { envSession: W });
    expect(r).toMatchObject({ code: 0, stdout: "" });
    expect(fs.existsSync(path.join(root, ".claude", "maestro_sessions", W))).toBe(false);
    expect(fs.existsSync(path.join(root, ".claude", "escape"))).toBe(false);
  });

  it("a project with no .claude/maestro.json grows no maestro_sessions directory", async () => {
    const root = path.join(tmp, "plain");
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    for (const p of [expansion(W, "maestro", root), submit(W, "/maestro go", root), sessionStart(W, root)]) {
      expect(hook(root, p, { script: PLUGIN_HOOK })).toMatchObject({ code: 0, stdout: "", stderr: "" });
    }
    expect(fs.existsSync(path.join(root, ".claude", "maestro_sessions"))).toBe(false);
  });

  it("garbage, empty, non-object and unknown-event stdin", async () => {
    const root = await installed();
    for (const input of [
      "{not json",
      "",
      "null",
      "42",
      '"str"',
      "[]",
      JSON.stringify({ hook_event_name: "Stop", session_id: W, cwd: root }),
    ]) {
      expect(hook(root, input), input).toMatchObject({ code: 0, stdout: "" });
    }
    expect(fs.existsSync(path.join(root, ".claude", "maestro_sessions", W))).toBe(false);
  });
});

describe("maestro-session-name: the plugin's copy", () => {
  it("names the session in a project that does not register its own copy", async () => {
    const root = path.join(tmp, "plugin-only");
    fs.mkdirSync(root, { recursive: true });
    writeConfig(root, defaultish);
    const r = hook(root, submit(M, "/maestro-manager run billing", root), { script: PLUGIN_HOOK });
    expect(r.code).toBe(0);
    expect(titleOut(r.stdout)).toEqual({ hookEventName: "UserPromptSubmit", sessionTitle: M_NAME });
  });

  it("stands down when the project registers its own copy, so one prompt is never handled twice", async () => {
    const root = await installed();
    for (const p of [expansion(W, "maestro", root), submit(W, "/maestro go", root), sessionStart(W, root)]) {
      expect(hook(root, p, { script: PLUGIN_HOOK })).toMatchObject({ code: 0, stdout: "" });
    }
    expect(fs.existsSync(path.join(root, ".claude", "maestro_sessions", W))).toBe(false);
  });
});

describe("the epic and claim CLIs record the stored name in preference to a passed one", () => {
  async function epicWithTask(): Promise<string> {
    const root = await installed();
    writeTask(root, "001-a.md");
    writeTask(root, "002-b.md");
    expect(status(root, ["sync"], W).code).toBe(0);
    enter(root, M, "maestro-manager");
    enter(root, W, "maestro");
    liveSession(root, W);
    return root;
  }

  it("claim: the stored name wins over --name, and fills it in when --name is omitted", async () => {
    const root = await epicWithTask();
    expect(status(root, ["claim", "001-a.md", "--name", "stale-from-listing"], W).code).toBe(0);
    expect(claimOf(root, "001-a.md")).toMatchObject({ session_id: W, session_name: W_NAME });

    // A session with nothing stored still records its --name (the fallback).
    const plain = "77777777-0000-0000-0000-000000000000";
    liveSession(root, plain);
    expect(status(root, ["claim", "002-b.md", "--name", "typed"], plain).code).toBe(0);
    expect(claimOf(root, "002-b.md").session_name).toBe("typed");
  });

  it("claim with no --name records the stored name", async () => {
    const root = await epicWithTask();
    expect(status(root, ["claim", "001-a.md"], W).code).toBe(0);
    expect(claimOf(root, "001-a.md").session_name).toBe(W_NAME);
  });

  it("create --manager: a stored custom name wins and is printed", async () => {
    const root = await epicWithTask();
    hook(root, submit(M, "x", root, { session_title: "billing-boss" }));
    const r = epic(root, ["create", "billing", "--manager", "typed-boss"], M);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(`manager: "billing-boss" (the session's recorded name, not "typed-boss")`);
    expect(epicState(root, "billing").manager.name).toBe("billing-boss");
  });

  it("create --manager: a typed name wins over a stored name that is only the generated one", async () => {
    const root = await epicWithTask();
    const r = epic(root, ["create", "billing", "--manager", "typed-boss"], M);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(`manager: "typed-boss"\n`);
    expect(epicState(root, "billing").manager.name).toBe("typed-boss");
  });

  it("create with no --manager and no stored name records no manager", async () => {
    const root = await installed();
    expect(epic(root, ["create", "billing"], null).code).toBe(0);
    expect(epicState(root, "billing").manager ?? null).toBeNull();
  });

  it("set-manager: a typed name wins over the generated one, the name may be omitted, and without either it is refused", async () => {
    const root = await epicWithTask();
    expect(epic(root, ["create", "billing"], null).code).toBe(0);

    expect(epic(root, ["set-manager", "billing", "typed-boss"], M).stdout).toContain(`"typed-boss"`);
    expect(epicState(root, "billing").manager.name).toBe("typed-boss");

    expect(epic(root, ["set-manager", "billing"], null).code).toBe(1);
    expect(epicState(root, "billing").manager.name).toBe("typed-boss");
    expect(epic(root, ["set-manager", "billing", "fallback"], null).code).toBe(0);
    expect(epicState(root, "billing").manager.name).toBe("fallback");
    expect(epic(root, ["set-manager", "billing"], M).code).toBe(0);
    expect(epicState(root, "billing").manager.name).toBe(M_NAME);
  });

  it("add-worker run by the manager keeps the typed name over a generated name on the worker's --task claim (201)", async () => {
    const root = await epicWithTask();
    epic(root, ["create", "billing"], M);
    epic(root, ["link", "billing", "001-a.md"], M);
    status(root, ["claim", "001-a.md"], W);

    const r = epic(root, ["add-worker", "billing", "worker-from-listing", "--task", "001-a.md"], M);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(`recorded worker "worker-from-listing"`);
    expect(r.stdout).not.toContain("recorded name, not");
    expect(epicState(root, "billing").workers.map((w: { name: string }) => w.name)).toEqual(["worker-from-listing"]);
    // `show` flags the worker whose recorded name differs from its live claim's name.
    const shown = epic(root, ["show", "billing"], M);
    expect(shown.stdout).toContain("name mismatch");
    expect(shown.stdout).toContain(`"worker-from-listing"`);
    expect(shown.stdout).toContain(`"${W_NAME}"`);
    // The manager's own stored name was NOT recorded as a worker.
    expect(JSON.stringify(epicState(root, "billing").workers)).not.toContain(M_NAME);
  });

  it("add-worker run by the manager with no --task records the typed name", async () => {
    const root = await epicWithTask();
    epic(root, ["create", "billing"], M);
    const r = epic(root, ["add-worker", "billing", "typed-worker"], M);
    expect(r.code).toBe(0);
    expect(r.stdout).not.toContain("recorded name, not");
    expect(epicState(root, "billing").workers.map((w: { name: string }) => w.name)).toEqual(["typed-worker"]);
  });

  it("add-worker run by a worker whose stored name is only the generated one keeps the typed name (201)", async () => {
    const root = await epicWithTask();
    epic(root, ["create", "billing"], M);
    expect(epic(root, ["add-worker", "billing", "whatever"], W).code).toBe(0);
    expect(epicState(root, "billing").workers.map((w: { name: string }) => w.name)).toEqual(["whatever"]);
  });

  it("add-worker run by a worker with a custom stored name still records that name", async () => {
    const root = await epicWithTask();
    epic(root, ["create", "billing"], M);
    hook(root, submit(W, "x", root, { session_title: "billing-worker" }));
    expect(epic(root, ["add-worker", "billing", "whatever"], W).code).toBe(0);
    expect(epicState(root, "billing").workers.map((w: { name: string }) => w.name)).toEqual(["billing-worker"]);
  });

  it("add-worker with no typed name falls back to the generated stored name", async () => {
    const root = await epicWithTask();
    epic(root, ["create", "billing"], M);
    expect(epic(root, ["add-worker", "billing"], W).code).toBe(0);
    expect(epicState(root, "billing").workers.map((w: { name: string }) => w.name)).toEqual([W_NAME]);
  });

  it("add-worker run by a manager whose stored name has the worker role (it ran /maestro first) does not record itself", async () => {
    const root = await epicWithTask();
    // Session W entered as a worker, then became this epic's manager.
    epic(root, ["create", "billing"], W);
    expect(epicState(root, "billing").manager.name).toBe(W_NAME);
    expect(epic(root, ["add-worker", "billing", "typed-worker"], W).code).toBe(0);
    expect(epicState(root, "billing").workers.map((w: { name: string }) => w.name)).toEqual(["typed-worker"]);
  });

  it("add-worker with no name anywhere is refused", async () => {
    const root = await epicWithTask();
    epic(root, ["create", "billing"], M);
    expect(epic(root, ["add-worker", "billing"], M).code).toBe(1);
  });

  it("report --from, note --from and ack --by: the caller's stored name wins", async () => {
    const root = await epicWithTask();
    epic(root, ["create", "billing"], M);
    epic(root, ["create", "search"], null);
    epic(root, ["link", "billing", "001-a.md"], M);

    expect(
      epic(root, ["report", "--task", "001-a.md", "--from", "stale-worker", "--file", "-"], W, "done\n").code
    ).toBe(0);
    const report = epicState(root, "billing").log.find((e: { kind: string }) => e.kind === "report");
    expect(report.from).toBe(W_NAME);
    expect(fs.readFileSync(path.join(root, ".claude", "epics", "billing", report.file), "utf8")).toContain(
      `From session: ${W_NAME}`
    );

    expect(
      epic(root, ["note", "search", "--from-epic", "billing", "--from", "stale-boss", "--file", "-"], M, "hi\n").code
    ).toBe(0);
    expect(epicState(root, "search").log.find((e: { kind: string }) => e.kind === "note").from).toBe(M_NAME);

    expect(epic(root, ["ack", "billing", report.id, "--by", "stale-boss"], M).code).toBe(0);
    expect(epicState(root, "billing").log.find((e: { kind: string }) => e.kind === "ack").by).toBe(M_NAME);
  });

  it("report with no --from and no stored name still falls back to the claim's name (100)", async () => {
    const root = await epicWithTask();
    epic(root, ["create", "billing"], M);
    epic(root, ["link", "billing", "001-a.md"], M);
    status(root, ["claim", "001-a.md"], W);
    expect(epic(root, ["report", "--task", "001-a.md", "--file", "-"], null, "x\n").code).toBe(0);
    expect(epicState(root, "billing").log[0].from).toBe(W_NAME);
  });
});

/**
 * Feed a payload with `cwd` set to `cwd` and CLAUDE_PROJECT_DIR deleted unless `projectDir` is given.
 * The test runner may itself run inside a Claude Code session that exports CLAUDE_PROJECT_DIR, so the
 * project walk must be exercised with that variable explicitly unset.
 */
function hookFrom(
  script: string,
  cwd: string,
  payload: Record<string, unknown>,
  opts: { projectDir?: string; session?: string } = {}
) {
  const env = pinnedEnv(tmp, { CLAUDE_CODE_SESSION_ID: opts.session ?? W });
  if (opts.projectDir) env.CLAUDE_PROJECT_DIR = opts.projectDir;
  else delete env.CLAUDE_PROJECT_DIR;
  const res = runScript([script], { encoding: "utf8", env, input: JSON.stringify({ ...payload, cwd }) });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

const installedHook = (root: string) => path.join(root, ".claude", "scripts", "maestro-session-name.cjs");

/** A project with tasks synced, a manager (M) and a worker (W) entered, and W's session live. */
async function namedProject(): Promise<string> {
  const root = await installed();
  writeTask(root, "001-a.md");
  expect(status(root, ["sync"], W).code).toBe(0);
  enter(root, M, "maestro-manager");
  enter(root, W, "maestro");
  liveSession(root, W);
  return root;
}

describe("a /rename after the session was named (acceptance 1, 3, 4)", () => {
  it("a rename reaches session.json on the next prompt, silently, and does not rewrite the epic or the claim", async () => {
    const root = await namedProject();
    expect(titleOut(hook(root, submit(M, "first", root)).stdout)?.sessionTitle).toBe(M_NAME);
    expect(epic(root, ["create", "billing"], M).code).toBe(0);
    expect(status(root, ["claim", "001-a.md"], W).code).toBe(0);

    expect(hook(root, submit(M, "renamed", root, { session_title: "renamed-boss" })).stdout).toBe("");
    expect(stateOf(root, M)).toMatchObject({ session_name: "renamed-boss", session_name_custom: true });
    expect(epicState(root, "billing").manager.name).toBe(M_NAME);

    expect(hook(root, submit(W, "renamed", root, { session_title: "renamed-worker" })).stdout).toBe("");
    expect(stateOf(root, W).session_name).toBe("renamed-worker");
    expect(claimOf(root, "001-a.md").session_name).toBe(W_NAME);
  });

  it("set-manager with no name after the rename records the new name, and the output prints it", async () => {
    const root = await namedProject();
    hook(root, submit(M, "first", root));
    expect(epic(root, ["create", "billing"], M).code).toBe(0);
    hook(root, submit(M, "renamed", root, { session_title: "renamed-boss" }));

    const r = epic(root, ["set-manager", "billing"], M);
    expect(r.code).toBe(0);
    expect(r.stdout).toBe(`Maestro epic: manager of "billing" is now "renamed-boss"\n`);
    expect(epicState(root, "billing").manager.name).toBe("renamed-boss");
  });

  it("a second rename followed by set-manager again records the latest name", async () => {
    const root = await namedProject();
    hook(root, submit(M, "first", root));
    expect(epic(root, ["create", "billing"], M).code).toBe(0);
    hook(root, submit(M, "one", root, { session_title: "boss-one" }));
    expect(epic(root, ["set-manager", "billing"], M).code).toBe(0);
    hook(root, submit(M, "two", root, { session_title: "boss-two" }));
    expect(epic(root, ["set-manager", "billing"], M).stdout).toBe(
      `Maestro epic: manager of "billing" is now "boss-two"\n`
    );
  });

  it("a typed name with a stored custom name: the custom name is recorded and the output says the typed one was not", async () => {
    const root = await namedProject();
    hook(root, submit(M, "first", root));
    expect(epic(root, ["create", "billing"], null).code).toBe(0);
    hook(root, submit(M, "renamed", root, { session_title: "billing-boss" }));

    expect(epic(root, ["set-manager", "billing", "typed-again"], M).stdout).toBe(
      `Maestro epic: manager of "billing" is now "billing-boss" (the session's recorded name, not "typed-again")\n`
    );
    expect(epicState(root, "billing").manager.name).toBe("billing-boss");
    // No typed name: the stored custom name, and no note.
    expect(epic(root, ["set-manager", "billing"], M).stdout).toBe(
      `Maestro epic: manager of "billing" is now "billing-boss"\n`
    );
  });

  it("set-manager with a typed name over the generated stored name records the typed one and prints no note", async () => {
    const root = await namedProject();
    hook(root, submit(M, "first", root));
    expect(epic(root, ["create", "billing"], null).code).toBe(0);
    expect(epic(root, ["set-manager", "billing", "typed-boss"], M).stdout).toBe(
      `Maestro epic: manager of "billing" is now "typed-boss"\n`
    );
    expect(epicState(root, "billing").manager.name).toBe("typed-boss");
  });

  it("a blank typed name over the generated stored name falls back to the generated name, without a note", async () => {
    const root = await namedProject();
    hook(root, submit(M, "first", root));
    expect(epic(root, ["create", "billing"], null).code).toBe(0);
    expect(epic(root, ["set-manager", "billing", "   "], M).stdout).toBe(
      `Maestro epic: manager of "billing" is now "${M_NAME}"\n`
    );
  });

  it("set-manager with neither a typed name nor a stored one is refused with the usage line on stderr", async () => {
    const root = await namedProject();
    expect(epic(root, ["create", "billing"], null).code).toBe(0);
    const r = epic(root, ["set-manager", "billing"], null);
    expect(r.code).toBe(1);
    expect(r.stdout).toBe("");
    expect(r.stderr).toBe("maestro-epic: missing argument. Usage: set-manager <slug> <name>\n");
  });

  it("a typed /maestro prompt carrying a custom title records the title, not the generated name", async () => {
    const root = path.join(tmp, "typed");
    const installedRoot = await installed("typed");
    expect(installedRoot).toBe(root);
    const r = hook(root, submit(W, "/maestro go", root, { session_title: "typed-rename" }));
    expect(r.stdout).toBe("");
    expect(stateOf(root, W)).toMatchObject({ session_name: "typed-rename", session_name_custom: true });
  });

  it("a rename made before the first entrance is recorded once the session is named and the next prompt carries it", async () => {
    const root = await installed();
    expect(hook(root, submit(W, "hello", root, { session_title: "early-name" })).stdout).toBe("");
    expect(fs.existsSync(path.join(root, ".claude", "maestro_sessions", W))).toBe(false);
    enter(root, W, "maestro");
    expect(hook(root, submit(W, "next", root, { session_title: "early-name" })).stdout).toBe("");
    expect(stateOf(root, W).session_name).toBe("early-name");
  });
});

describe("a rename from another directory reaches the record the CLIs read", () => {
  it("a subfolder cwd with no CLAUDE_PROJECT_DIR updates the Maestro root's session.json and creates nothing in the subfolder", async () => {
    const root = await namedProject();
    hook(root, submit(W, "first", root));
    const sub = path.join(root, "src", "deep");
    fs.mkdirSync(sub, { recursive: true });

    const r = hookFrom(installedHook(root), sub, submit(W, "renamed", sub, { session_title: "sub-rename" }));
    expect(r).toMatchObject({ code: 0, stdout: "" });
    expect(stateOf(root, W).session_name).toBe("sub-rename");
    expect(fs.existsSync(path.join(sub, ".claude"))).toBe(false);
  });

  it("the plugin's copy run from a subfolder stands down when the project owns its copy, so nothing is recorded twice", async () => {
    const root = await namedProject();
    hook(root, submit(W, "first", root));
    const sub = path.join(root, "src");
    fs.mkdirSync(sub, { recursive: true });

    const r = hookFrom(PLUGIN_HOOK, sub, submit(W, "renamed", sub, { session_title: "plugin-rename" }), {
      projectDir: root,
    });
    expect(r).toMatchObject({ code: 0, stdout: "" });
    expect(stateOf(root, W).session_name).toBe(W_NAME);
  });

  it("a linked worktree whose hook runs with CLAUDE_PROJECT_DIR set to the main checkout records in the main checkout, not in the worktree", async () => {
    const root = await namedProject();
    hook(root, submit(W, "first", root));
    const git = ["-c", "user.email=qa@example.invalid", "-c", "user.name=qa"];
    execFileSync("git", [...git, "commit", "--allow-empty", "-qm", "init"], { cwd: root });
    const wt = path.join(tmp, "wt-185");
    execFileSync("git", ["worktree", "add", "-q", "-b", "qa-wt-185", wt], { cwd: root });

    const r = hookFrom(installedHook(root), wt, submit(W, "renamed", wt, { session_title: "wt-rename" }), {
      projectDir: root,
    });
    expect(r).toMatchObject({ code: 0, stdout: "" });
    expect(stateOf(root, W).session_name).toBe("wt-rename");
    expect(fs.existsSync(path.join(wt, ".claude"))).toBe(false);
  });

  it("a cwd inside a nested repository under a Maestro project records nothing in that project", async () => {
    const root = await namedProject();
    hook(root, submit(W, "first", root));
    const nested = path.join(root, "vendor", "lib");
    fs.mkdirSync(path.join(root, "vendor", ".git"), { recursive: true });
    fs.mkdirSync(nested, { recursive: true });

    const r = hookFrom(installedHook(root), nested, submit(W, "renamed", nested, { session_title: "escaped" }));
    expect(r).toMatchObject({ code: 0, stdout: "" });
    expect(stateOf(root, W).session_name).toBe(W_NAME);
    expect(fs.existsSync(path.join(root, "vendor", ".claude"))).toBe(false);
  });
});

/**
 * A linked worktree of `root` whose committed tree holds `tracked` (paths relative to `root`). The
 * worktree gets exactly those files on checkout, as a real worktree gets the tracked `.claude/` tree.
 */
function linkedWorktree(root: string, name: string, tracked: string[]): string {
  const git = ["-c", "user.email=qa@example.invalid", "-c", "user.name=qa"];
  execFileSync("git", [...git, "add", "-f", "--", ...tracked], { cwd: root });
  execFileSync("git", [...git, "commit", "-qm", `track ${name}`], { cwd: root });
  const wt = path.join(tmp, `wt-${name}`);
  execFileSync("git", ["worktree", "add", "-q", "-b", `qa-185-${name}`, wt], { cwd: root });
  return wt;
}

describe("a linked worktree runs the session-name hook from its own checkout (review round 2)", () => {
  const TRACKED_CONFIG = [".claude/settings.json", ".claude/maestro.json"];

  it("a worktree that registers the hook but has no copy of the script: the plugin's copy runs and records in the main checkout", async () => {
    // The reviewer's case. The old rule saw the registration in the worktree's settings.json, stood
    // the plugin's copy down, and no copy ran at all. The worktree has no .claude/scripts/ twin, so
    // the plugin's copy must keep running.
    const root = await namedProject();
    const wt = linkedWorktree(root, "no-copy", TRACKED_CONFIG);
    expect(fs.existsSync(path.join(wt, ".claude", "scripts"))).toBe(false);
    expect(fs.readFileSync(path.join(wt, ".claude", "settings.json"), "utf8")).toContain("maestro-session-name.cjs");

    const r = hookFrom(PLUGIN_HOOK, wt, submit(W, "renamed", wt, { session_title: "no-copy-rename" }), {
      projectDir: root,
    });
    expect(r).toMatchObject({ code: 0, stdout: "" });
    expect(stateOf(root, W).session_name).toBe("no-copy-rename");
    expect(fs.existsSync(path.join(wt, ".claude", "maestro_sessions"))).toBe(false);
  });

  it("the same worktree with CLAUDE_PROJECT_DIR unset: the plugin's copy still runs and records in the main checkout", async () => {
    const root = await namedProject();
    const wt = linkedWorktree(root, "no-env", TRACKED_CONFIG);

    const r = hookFrom(PLUGIN_HOOK, wt, submit(W, "renamed", wt, { session_title: "no-env-rename" }));
    expect(r).toMatchObject({ code: 0, stdout: "" });
    expect(stateOf(root, W).session_name).toBe("no-env-rename");
  });

  it("a worktree with its OWN installed copy: its copy runs, records in the main checkout, and the plugin's copy stands down", async () => {
    const root = await namedProject();
    const wt = linkedWorktree(root, "own-copy", [...TRACKED_CONFIG, ".claude/scripts"]);
    const ownCopy = path.join(wt, ".claude", "scripts", "maestro-session-name.cjs");
    expect(fs.existsSync(ownCopy)).toBe(true);

    // The worktree's own copy, run the way its registered command runs it.
    const own = hookFrom(ownCopy, wt, submit(W, "renamed", wt, { session_title: "own-copy-rename" }), {
      projectDir: root,
    });
    expect(own).toMatchObject({ code: 0, stdout: "" });
    expect(stateOf(root, W).session_name).toBe("own-copy-rename");

    // The plugin's copy for the same payload must not also run: the worktree's copy owns the hook.
    const plugin = hookFrom(PLUGIN_HOOK, wt, submit(W, "again", wt, { session_title: "plugin-copy-rename" }), {
      projectDir: root,
    });
    expect(plugin).toMatchObject({ code: 0, stdout: "" });
    expect(stateOf(root, W).session_name).toBe("own-copy-rename");
    expect(fs.existsSync(path.join(wt, ".claude", "maestro_sessions"))).toBe(false);
  });

  it("the worktree's own copy with CLAUDE_PROJECT_DIR unset records in the main checkout and creates nothing in the worktree", async () => {
    const root = await namedProject();
    const wt = linkedWorktree(root, "own-no-env", [...TRACKED_CONFIG, ".claude/scripts"]);

    const r = hookFrom(
      path.join(wt, ".claude", "scripts", "maestro-session-name.cjs"),
      wt,
      submit(W, "renamed", wt, { session_title: "own-no-env" })
    );
    expect(r).toMatchObject({ code: 0, stdout: "" });
    expect(stateOf(root, W).session_name).toBe("own-no-env");
    expect(fs.existsSync(path.join(wt, ".claude", "maestro_sessions"))).toBe(false);
  });
});

describe("pluginCopyStandsDown (the decision the plugin's copy makes)", () => {
  it("never stands down for the project's own copy, whatever the registration says", async () => {
    const root = await installed();
    const { pluginCopyStandsDown } = await import("../../src/core/hook-arbitration.js");
    const own = installedHook(root);
    expect(pluginCopyStandsDown(own, { cwd: root, recordDir: root }, "UserPromptSubmit")).toBe(false);
  });

  it("does not stand down when the checkout holding cwd has no copy to run, even if its settings register the hook", async () => {
    const root = await installed();
    const { pluginCopyStandsDown } = await import("../../src/core/hook-arbitration.js");
    fs.rmSync(path.join(root, ".claude", "scripts"), { recursive: true, force: true });
    expect(pluginCopyStandsDown(PLUGIN_HOOK, { cwd: root, recordDir: root }, "UserPromptSubmit")).toBe(false);
  });

  it("stands down when the session's own project has its copy and registers the hook", async () => {
    const root = await installed();
    const { pluginCopyStandsDown } = await import("../../src/core/hook-arbitration.js");
    expect(
      pluginCopyStandsDown(PLUGIN_HOOK, { cwd: root, recordDir: root, projectDirEnv: root }, "UserPromptSubmit")
    ).toBe(true);
  });

  it("does not stand down on the payload cwd's registration alone, without the session's project (290)", async () => {
    const root = await installed();
    const { pluginCopyStandsDown } = await import("../../src/core/hook-arbitration.js");
    expect(
      pluginCopyStandsDown(PLUGIN_HOOK, { cwd: root, recordDir: root, projectDirEnv: "" }, "UserPromptSubmit")
    ).toBe(false);
  });
});

describe("the maestro-manager skill tells a renamed manager to re-run set-manager", () => {
  it("states that the epic is updated by re-running set-manager, not by the rename", () => {
    const skill = fs.readFileSync(path.join(PLUGIN_ROOT, "skills", "maestro-manager", "SKILL.md"), "utf8");
    const flat = skill.replace(/\s+/g, " ");
    expect(flat).toContain(
      "a renamed manager asks the user to confirm, then re-runs `set-manager <slug>` to update it"
    );
    expect(flat).toContain("a typed name wins over the generated one, never over a name the user gave");
    // 412: the full rule (a name never looked up or typed) lives in references/opening.md.
    const opening = fs
      .readFileSync(path.join(PLUGIN_ROOT, "skills", "maestro-manager", "references", "opening.md"), "utf8")
      .replace(/\s+/g, " ");
    expect(opening).toContain(
      "a renamed manager asks the user to confirm, then re-runs `set-manager <slug>` to update it"
    );
  });
});
