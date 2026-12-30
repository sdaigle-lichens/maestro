// `451` end-to-end through the REAL installed scripts: concurrent processes, unreadable session files, hooks.
// Nothing here is mocked. Racing commands are real child processes (`spawn`), since in-process runScript cannot race.
// Lock-level rules (dead holder, live holder past 3 s, planted link) are in session-state-451.test.ts.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SID = "sess-451-cli";
const FORBIDDEN = /no active task|not recorded|none recorded/;

let templateDir = "";
let template = "";
let tmp = "";

beforeAll(async () => {
  templateDir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-451cli-tpl-"));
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
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-451cli-"));
});

afterAll(() => {
  fs.rmSync(templateDir, { recursive: true, force: true });
  fs.rmSync(tmp, { recursive: true, force: true });
});

function project(name: string): string {
  const root = path.join(tmp, name);
  fs.cpSync(template, root, { recursive: true });
  return root;
}

function envFor(root: string, sid: string | null): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, CLAUDE_PROJECT_DIR: root, HOME: tmp };
  if (sid === null) delete env.CLAUDE_CODE_SESSION_ID;
  else env.CLAUDE_CODE_SESSION_ID = sid;
  return env;
}

const sessDir = (root: string, sid = SID) => path.join(root, ".claude", "maestro_sessions", sid);
const stateFile = (root: string, sid = SID) => path.join(sessDir(root, sid), "session.json");
const script = (root: string, name: string) => path.join(root, ".claude", "scripts", name);

function seed(root: string, obj: object) {
  fs.mkdirSync(sessDir(root), { recursive: true });
  fs.writeFileSync(stateFile(root), JSON.stringify(obj, null, 2));
}

/** A real CLI process, spawned asynchronously so several can race. */
function runAsync(
  file: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  input = ""
): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [file, ...args], { env });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? -1, out, err }));
    child.stdin.end(input);
  });
}

function runSync(file: string, args: string[], env: NodeJS.ProcessEnv, input = "") {
  const r = spawnSync(process.execPath, [file, ...args], { env, input, encoding: "utf8" });
  return { code: r.status ?? -1, out: r.stdout ?? "", err: r.stderr ?? "" };
}

describe("451 concurrent real commands on one session", () => {
  it("several real set-session-workflow processes writing one session at once: all exit 0, the file always parses, a seeded key is kept", async () => {
    const root = project("race");
    seed(root, { run_id: "keep-me", generated_instances: { a: 1 } });
    const env = envFor(root, SID);
    for (let round = 0; round < 4; round++) {
      const runs = await Promise.all(
        Array.from({ length: 6 }, (_, i) =>
          runAsync(
            script(root, "maestro-set-session-workflow.cjs"),
            ["default", "--task", `${String(i).padStart(3, "0")}-x.md`],
            env
          )
        )
      );
      for (const r of runs) expect(r.code, r.err).toBe(0);
      const parsed = JSON.parse(fs.readFileSync(stateFile(root), "utf8"));
      expect(parsed.run_id).toBe("keep-me");
      expect(parsed.generated_instances).toEqual({ a: 1 });
      expect(parsed.workflow).toBe("default");
    }
    expect(fs.readdirSync(sessDir(root)).filter((f) => f.includes(".tmp") || f.includes(".broken-"))).toEqual([]);
    expect(fs.existsSync(path.join(sessDir(root), "session.json.lock"))).toBe(false);
  }, 60_000);

  it("a hook write (subagent-log) and a command write (set-session-workflow) at the same time: both changes are kept", async () => {
    const root = project("hook-cmd");
    seed(root, { run_id: "r1" });
    const env = envFor(root, SID);
    const payload = JSON.stringify({
      session_id: SID,
      hook_event_name: "SubagentStop",
      agent_id: "agent-x",
      agent_type: "maestro:backend",
      transcript_path: "/tmp/none.jsonl",
    });
    for (let round = 0; round < 3; round++) {
      const [h, c] = await Promise.all([
        runAsync(script(root, "maestro-subagent-log.cjs"), [], env, payload),
        runAsync(script(root, "maestro-set-session-workflow.cjs"), ["default", "--task", `0${round}1-x.md`], env),
      ]);
      expect(c.code, c.err).toBe(0);
      expect(h.code, h.err).toBe(0);
      const parsed = JSON.parse(fs.readFileSync(stateFile(root), "utf8"));
      expect(parsed.run_id).toBe("r1");
      expect(parsed.workflow).toBe("default");
    }
  }, 60_000);
});

describe("451 an unreadable session file is never taken for an empty session", () => {
  const BAD = "{ this is not json";
  const commands: [string, string[]][] = [
    ["maestro-task-status.cjs", ["stop"]],
    ["maestro-task-status.cjs", ["next"]],
    ["maestro-task-status.cjs", ["plan-show"]],
    ["maestro-task-status.cjs", ["plan-step", "0", "done"]],
    ["maestro-task-status.cjs", ["handoff-issues"]],
    ["maestro-task-status.cjs", ["done", "001-x.md"]],
    ["maestro-set-session-workflow.cjs", ["default"]],
  ];
  for (const [file, args] of commands) {
    it(`${file} ${args.join(" ")} exits non-zero naming the file, prints no 'no active task' and leaves the file byte-identical`, () => {
      const root = project(`bad-${file}-${args[0]}`);
      fs.mkdirSync(sessDir(root), { recursive: true });
      fs.writeFileSync(stateFile(root), BAD);
      const r = runSync(script(root, file), args, envFor(root, SID));
      expect(r.code).not.toBe(0);
      expect(r.err + r.out).toContain(stateFile(root));
      expect(r.err + r.out).toMatch(/unreadable/);
      expect(r.err + r.out).not.toMatch(FORBIDDEN);
      expect(fs.readFileSync(stateFile(root), "utf8")).toBe(BAD);
    });
  }

  it("a missing session file is not an error for stop (behaves as a blank session, no 'unreadable')", () => {
    const root = project("missing");
    const r = runSync(script(root, "maestro-task-status.cjs"), ["stop"], envFor(root, SID));
    expect(r.err + r.out).not.toMatch(/unreadable/);
    expect(fs.existsSync(stateFile(root))).toBe(false);
  });

  it("a writing hook with an unreadable session file fails open: exit 0, no block, file byte-identical", async () => {
    const root = project("bad-hook");
    fs.mkdirSync(sessDir(root), { recursive: true });
    fs.writeFileSync(stateFile(root), BAD);
    const payload = JSON.stringify({
      session_id: SID,
      hook_event_name: "SubagentStop",
      agent_id: "agent-y",
      agent_type: "maestro:backend",
      transcript_path: "/tmp/none.jsonl",
    });
    const r = await runAsync(script(root, "maestro-subagent-log.cjs"), [], envFor(root, SID), payload);
    expect(r.code).toBe(0);
    expect(r.out).not.toMatch(/"decision"\s*:\s*"block"/);
    expect(fs.readFileSync(stateFile(root), "utf8")).toBe(BAD);
  });
});
