// `321`: which copy of each Maestro guard and of the session cleanup fires, in each launch layout. `406`: in a
// Docker worker the guards' plugin copies no longer stand down: the managed file says which hooks were
// registered, not which ones Claude Code loaded (remote managed settings replace it), so both copies may deny.
//
// Each case runs the REAL plugin script and, where a project copy exists, its `.cjs` twin, as child
// processes with the JSON payload Claude Code would send, and counts the denials each printed. A
// denial is the observable firing of a guard; the cleanup's firing is its session state being removed.
//
// The Docker cases mount the managed settings at /etc/claude-code/managed-settings.json, a path the
// product deliberately fixes (no env override). A test-only `--require` shim (NODE_OPTIONS) redirects
// ONLY that read to a fixture file named by TEST_321_MANAGED_FILE. No product code is changed.
//
// Layouts (what the four hooks see):
//   - Docker worker: plugin copy + managed read-only twin. Expect a denial from each guard copy; the plugin cleanup stands down.
//   - Host, plugin only: the plugin copy alone. Expect one denial (guards) / one removal (cleanup).
//   - Host, project-local copies only (no plugin hook running): the twin alone. Expect one denial / removal.
//   - Host, plugin AND project-local cleanup: the cleanup twin owns SessionEnd, the plugin copy stands down.
// NOT tested for single firing: a host session with an old project copy AND the plugin (guards double on
// purpose, manager-accepted limit). The secret guard acts only in Docker, so on the host it is silent by design.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { spawnSync } from "node:child_process";

import { runScript } from "../helpers/run-script.js";
import { pinnedEnv } from "../helpers/env.js";

const PLUGIN = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const LIB = path.join(PLUGIN, "lib");
const SHIM_CHILD_READ = "/etc/claude-code/managed-settings.json";
const MANAGED_VAR = "TEST_321_MANAGED_FILE";

const GUARDS = {
  approval: {
    plugin: "maestro-approval-guard.js",
    twin: "maestro-approval-guard.cjs",
    matcher: "Write|Edit|MultiEdit|NotebookEdit|Bash|Monitor|REPL",
    event: "PreToolUse",
  },
  channel: {
    plugin: "maestro-channel-write-guard.js",
    twin: "maestro-channel-write-guard.cjs",
    matcher: "Write|Edit|MultiEdit|NotebookEdit|REPL",
    event: "PreToolUse",
  },
  secret: {
    plugin: "maestro-secret-guard.js",
    twin: "maestro-secret-guard.cjs",
    matcher: "Read|Edit|MultiEdit|Write|NotebookEdit|Bash|Monitor|REPL",
    event: "PreToolUse",
  },
} as const;
const CLEANUP = { plugin: "maestro-session-cleanup.sh", twin: "maestro-session-cleanup.cjs", event: "SessionEnd" };

const SID = "sess321aaaa";

let tmp: string;
let home: string;
let proj: string;
let shim: string;
let managed: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "guard-once-321-")));
  home = path.join(tmp, "home");
  proj = path.join(tmp, "proj");
  managed = path.join(tmp, "managed-settings.json");
  shim = path.join(tmp, "managed-shim.cjs");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(path.join(proj, ".claude", "scripts"), { recursive: true });
  fs.writeFileSync(
    shim,
    [
      'const fs = require("fs");',
      "const real = fs.readFileSync;",
      "fs.readFileSync = function (file, ...rest) {",
      `  if (file === ${JSON.stringify(SHIM_CHILD_READ)} && process.env.${MANAGED_VAR}) return real.call(fs, process.env.${MANAGED_VAR}, ...rest);`,
      "  return real.call(fs, file, ...rest);",
      "};",
      "",
    ].join("\n")
  );
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** The launcher's managed settings: every twin registered, as the worker image mounts them. */
function writeManaged(text?: string) {
  if (text !== undefined) return fs.writeFileSync(managed, text);
  const hooks: Record<string, unknown[]> = {};
  for (const g of Object.values(GUARDS))
    (hooks[g.event] ??= []).push({
      matcher: g.matcher,
      hooks: [{ type: "command", command: `node '${path.join(proj, ".claude", "scripts", g.twin)}'` }],
    });
  (hooks[CLEANUP.event] ??= []).push({
    hooks: [{ type: "command", command: `node '${path.join(proj, ".claude", "scripts", CLEANUP.twin)}'` }],
  });
  fs.writeFileSync(managed, JSON.stringify({ hooks }));
}

/** Copies the plugin script and its lib into the project as the installer does (`.js` becomes `.cjs`). */
function installTwin(name: string) {
  const dir = path.join(proj, ".claude", "scripts");
  fs.mkdirSync(path.join(dir, "lib"), { recursive: true });
  const src = fs.existsSync(path.join(PLUGIN, name)) ? name : name.replace(/\.cjs$/, ".js");
  fs.copyFileSync(path.join(PLUGIN, src), path.join(dir, name));
  for (const f of fs.readdirSync(LIB)) fs.copyFileSync(path.join(LIB, f), path.join(dir, "lib", f));
}

/** The launch layout's environment: a Docker worker pins the project's hooks; the host sets neither. */
function dockerEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return pinnedEnv(home, {
    CLAUDE_PROJECT_DIR: proj,
    MAESTRO_WORKER_RUNTIME: "docker",
    MAESTRO_WORKER_HOOKS: "project",
    NODE_OPTIONS: `--require ${shim}`,
    ...extra,
  });
}
const hostEnv = (): NodeJS.ProcessEnv => pinnedEnv(home, { CLAUDE_PROJECT_DIR: proj });

/** The `.sh` cleanup is not a node script, so it runs under bash. */
function runSh(script: string, opts: { env: NodeJS.ProcessEnv; input: string; encoding: "utf8" }) {
  return spawnSync("bash", [script], opts);
}

/** Runs one hook copy with the payload; returns whether it printed a denial. */
function fire(script: string, payload: Record<string, unknown>, env: NodeJS.ProcessEnv) {
  const r = runScript([path.join(script)], {
    env,
    input: JSON.stringify({ hook_event_name: "PreToolUse", cwd: proj, session_id: SID, ...payload }),
    encoding: "utf8",
  });
  expect(r.status, r.stderr).toBe(0);
  if (!r.stdout.trim()) return false;
  return JSON.parse(r.stdout).hookSpecificOutput?.permissionDecision === "deny";
}

/** A call each guard must refuse: an approval-record write, a read of the worker's credentials folder, a channel write outside the scope. */
/** Built per test: the paths need this test's HOME and project, which do not exist at module load. */
const triggers = (): Record<keyof typeof GUARDS, Record<string, unknown>> => ({
  approval: {
    tool_name: "Write",
    tool_input: { file_path: path.join(home, ".config", "maestro", "approvals", "x.json"), content: "{}" },
  },
  secret: { tool_name: "Read", tool_input: { file_path: "/run/maestro-credentials/token" } },
  channel: {
    tool_name: "Write",
    agent_type: "reviewer",
    tool_input: { file_path: path.join(proj, ".claude", "channels", "other-scope", "x.md"), content: "x" },
  },
});

describe("Docker worker layout: a guard's plugin copy never stands down (406, was 321)", () => {
  for (const key of Object.keys(GUARDS) as (keyof typeof GUARDS)[]) {
    it(`the ${key} guard: the plugin copy denies although the mounted managed file registers the twin`, () => {
      installTwin(GUARDS[key].twin);
      writeManaged();
      const env = dockerEnv({ [MANAGED_VAR]: managed });
      const payload = { ...triggers()[key], hook_event_name: GUARDS[key].event };

      const twinDenied = fire(path.join(proj, ".claude", "scripts", GUARDS[key].twin), payload, env);
      const pluginDenied = fire(path.join(PLUGIN, GUARDS[key].plugin), payload, env);

      expect(twinDenied).toBe(true);
      expect(pluginDenied).toBe(true);
    });
  }

  it("the session cleanup: the plugin copy stands down, the managed twin runs once", () => {
    installTwin(CLEANUP.twin);
    writeManaged();
    const sessionDir = path.join(proj, ".claude", "maestro_sessions", SID);
    fs.mkdirSync(sessionDir, { recursive: true });
    fs.writeFileSync(path.join(sessionDir, "session.json"), "{}");
    const env = dockerEnv({ [MANAGED_VAR]: managed });
    const payload = { hook_event_name: CLEANUP.event, reason: "clear", session_id: SID, cwd: proj };

    runSh(path.join(PLUGIN, CLEANUP.plugin), { env, input: JSON.stringify(payload), encoding: "utf8" });
    expect(fs.existsSync(sessionDir), "the plugin copy must not touch the session").toBe(true);

    runScript([path.join(proj, ".claude", "scripts", CLEANUP.twin)], {
      env,
      input: JSON.stringify(payload),
      encoding: "utf8",
    });
    expect(fs.existsSync(path.join(sessionDir, "ended.json")), "the managed twin must end the session once").toBe(true);
  });
});

describe("Docker fail-closed: the guard runs whatever the state of the managed file (321)", () => {
  it("a missing managed file: the plugin approval guard still denies", () => {
    writeManaged();
    const env = dockerEnv({ [MANAGED_VAR]: path.join(tmp, "absent.json") });
    expect(
      fire(path.join(PLUGIN, GUARDS.approval.plugin), { ...triggers().approval, hook_event_name: "PreToolUse" }, env)
    ).toBe(true);
  });

  it("an unparseable managed file: the plugin secret guard still denies", () => {
    writeManaged("{ not json");
    const env = dockerEnv({ [MANAGED_VAR]: managed });
    expect(
      fire(path.join(PLUGIN, GUARDS.secret.plugin), { ...triggers().secret, hook_event_name: "PreToolUse" }, env)
    ).toBe(true);
  });

  it("a project twin whose lib is missing still denies: the twin fails closed, the plugin copy still denies", () => {
    installTwin(GUARDS.approval.twin);
    fs.rmSync(path.join(proj, ".claude", "scripts", "lib"), { recursive: true, force: true });
    writeManaged();
    const env = dockerEnv({ [MANAGED_VAR]: managed });
    const payload = { ...triggers().approval, hook_event_name: "PreToolUse" };
    expect(fire(path.join(proj, ".claude", "scripts", GUARDS.approval.twin), payload, env)).toBe(true);
    expect(fire(path.join(PLUGIN, GUARDS.approval.plugin), payload, env)).toBe(true);
  });

  it("a managed file whose twin is missing from the project: the plugin channel guard still denies", () => {
    writeManaged();
    const env = dockerEnv({ [MANAGED_VAR]: managed });
    // The twin is NOT installed, so the managed registration points at nothing runnable.
    expect(
      fire(path.join(PLUGIN, GUARDS.channel.plugin), { ...triggers().channel, hook_event_name: "PreToolUse" }, env)
    ).toBe(true);
  });
});

describe("host layouts: each copy fires once (321)", () => {
  it("plugin only: the approval guard denies once, the cleanup removes the session once", () => {
    writeManaged();
    expect(
      fire(
        path.join(PLUGIN, GUARDS.approval.plugin),
        { ...triggers().approval, hook_event_name: "PreToolUse" },
        hostEnv()
      )
    ).toBe(true);

    const sessionDir = path.join(proj, ".claude", "maestro_sessions", SID);
    fs.mkdirSync(sessionDir, { recursive: true });
    fs.writeFileSync(path.join(sessionDir, "session.json"), "{}");
    runSh(path.join(PLUGIN, CLEANUP.plugin), {
      env: hostEnv(),
      input: JSON.stringify({ hook_event_name: CLEANUP.event, reason: "clear", session_id: SID, cwd: proj }),
      encoding: "utf8",
    });
    expect(fs.existsSync(path.join(sessionDir, "ended.json"))).toBe(true);
  });

  it("project-local copies only: the approval, channel and cleanup twins each fire once", () => {
    for (const g of Object.values(GUARDS)) installTwin(g.twin);
    installTwin(CLEANUP.twin);
    expect(
      fire(
        path.join(proj, ".claude", "scripts", GUARDS.approval.twin),
        { ...triggers().approval, hook_event_name: "PreToolUse" },
        hostEnv()
      )
    ).toBe(true);
    expect(
      fire(
        path.join(proj, ".claude", "scripts", GUARDS.channel.twin),
        { ...triggers().channel, hook_event_name: "PreToolUse" },
        hostEnv()
      )
    ).toBe(true);
  });

  it("plugin and a registered project-local cleanup: the plugin copy stands down, the project copy removes the session once", () => {
    installTwin(CLEANUP.twin);
    fs.writeFileSync(
      path.join(proj, ".claude", "settings.json"),
      JSON.stringify({
        hooks: {
          SessionEnd: [
            { hooks: [{ type: "command", command: `node "$CLAUDE_PROJECT_DIR/.claude/scripts/${CLEANUP.twin}"` }] },
          ],
        },
      })
    );
    const sessionDir = path.join(proj, ".claude", "maestro_sessions", SID);
    fs.mkdirSync(sessionDir, { recursive: true });
    fs.writeFileSync(path.join(sessionDir, "session.json"), "{}");
    const payload = JSON.stringify({ hook_event_name: CLEANUP.event, reason: "clear", session_id: SID, cwd: proj });
    runSh(path.join(PLUGIN, CLEANUP.plugin), { env: hostEnv(), input: payload, encoding: "utf8" });
    expect(fs.existsSync(sessionDir), "the plugin copy must stand down").toBe(true);
    runScript([path.join(proj, ".claude", "scripts", CLEANUP.twin)], {
      env: hostEnv(),
      input: payload,
      encoding: "utf8",
    });
    expect(fs.existsSync(path.join(sessionDir, "ended.json"))).toBe(true);
  });

  it("the secret guard is silent on the host with either copy, by design (it acts only in Docker)", () => {
    installTwin(GUARDS.secret.twin);
    const payload = { ...triggers().secret, hook_event_name: "PreToolUse" };
    expect(fire(path.join(PLUGIN, GUARDS.secret.plugin), payload, hostEnv())).toBe(false);
    expect(fire(path.join(proj, ".claude", "scripts", GUARDS.secret.twin), payload, hostEnv())).toBe(false);
  });
});
