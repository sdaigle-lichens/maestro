// `446`: the SessionStart reminder to call watch_epic (manager-watch-reminder.ts), in process, and through the
// installed session-name hook (the project copy the hook runs in a session). Cases: startup, resume, clear (the
// session-name fallback), compact, fork, worker, ordinary session, failed lookup, and two scopes recording the
// same manager name (no reminder). HOME and the Docker worker env are pinned per spawn; never inherited.

import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { createEpic, setManager } from "../../src/core/epics.js";
import {
  managerReminderScope,
  managerReminderText,
  managerWatchReminder,
} from "../../src/core/manager-watch-reminder.js";
import { noteEntrance } from "../../src/core/session-name.js";
import { defaultish } from "./fixtures/configs.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

const M = "9f8e7d6c-aaaa-bbbb-cccc-ddddeeeeffff"; // the recorded manager of alpha
const M2 = "1c2d3e4f-5555-6666-7777-888899990000"; // the same manager after /clear (a new id)
const W = "1a2b3c4d-0000-1111-2222-333344445555"; // a worker session
const X = "2b3c4d5e-7777-8888-9999-000011112222"; // an ordinary session (no record, no title)
const ALPHA_NAME = "maestro-mgr-alpha";
const BETA_SAME_NAME = ALPHA_NAME; // a second epic recording the same name

let tmp: string;
let root: string;

/** A project with a maestro config, epic alpha managed by M under ALPHA_NAME. */
function project(): string {
  const r = path.join(tmp, "proj");
  fs.mkdirSync(r, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: r });
  writeConfig(r, defaultish);
  createEpic(r, "alpha", { goal: "g" } as never);
  setManager(r, "alpha", ALPHA_NAME, M);
  return r;
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-446-reminder-"));
  root = project();
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const start = (source: string, sessionId: string, extra: Record<string, unknown> = {}) => ({
  hook_event_name: "SessionStart",
  source,
  session_id: sessionId,
  ...extra,
});

describe("managerReminderScope: the lookup", () => {
  it("startup and resume of the recorded manager's id give its epic", () => {
    expect(managerReminderScope({ projectDir: root, payload: start("startup", M) })).toBe("alpha");
    expect(managerReminderScope({ projectDir: root, payload: start("resume", M) })).toBe("alpha");
  });

  it("clear: a new id with the session name equal to the recorded manager name gives the epic", () => {
    expect(managerReminderScope({ projectDir: root, payload: start("clear", M2, { session_title: ALPHA_NAME }) })).toBe(
      "alpha"
    );
  });

  it("clear: the title is trimmed before the exact comparison", () => {
    expect(
      managerReminderScope({ projectDir: root, payload: start("clear", M2, { session_title: `  ${ALPHA_NAME}  ` }) })
    ).toBe("alpha");
  });

  it("compact and fork never get a reminder, even for the recorded manager's id", () => {
    expect(managerReminderScope({ projectDir: root, payload: start("compact", M) })).toBeNull();
    expect(
      managerReminderScope({ projectDir: root, payload: start("compact", M, { session_title: ALPHA_NAME }) })
    ).toBeNull();
    expect(managerReminderScope({ projectDir: root, payload: start("fork", M) })).toBeNull();
  });

  it("a missing, unknown or non-SessionStart source, or another event, gives nothing", () => {
    expect(
      managerReminderScope({ projectDir: root, payload: { hook_event_name: "SessionStart", session_id: M } })
    ).toBeNull();
    expect(managerReminderScope({ projectDir: root, payload: start("other", M) })).toBeNull();
    expect(
      managerReminderScope({
        projectDir: root,
        payload: { hook_event_name: "UserPromptSubmit", source: "startup", session_id: M },
      })
    ).toBeNull();
  });

  it("an ordinary session (no record, no title) gives nothing", () => {
    expect(managerReminderScope({ projectDir: root, payload: start("startup", X) })).toBeNull();
    expect(
      managerReminderScope({ projectDir: root, payload: start("clear", X, { session_title: "my session" }) })
    ).toBeNull();
  });

  it("clear: a title that differs from the manager name, or only contains it, gives nothing", () => {
    expect(
      managerReminderScope({ projectDir: root, payload: start("clear", M2, { session_title: "maestro-mgr-beta" }) })
    ).toBeNull();
    expect(
      managerReminderScope({ projectDir: root, payload: start("clear", M2, { session_title: `${ALPHA_NAME}-old` }) })
    ).toBeNull();
    expect(managerReminderScope({ projectDir: root, payload: start("clear", M2, { session_title: "" }) })).toBeNull();
    expect(managerReminderScope({ projectDir: root, payload: start("clear", M2, { session_title: 42 }) })).toBeNull();
  });

  it("clear: a worker's own generated name never matches, and a session recorded as a worker never gets it", () => {
    const workerId = "1a2b3c4d-9999-0000-1111-222233334444";
    expect(
      managerReminderScope({
        projectDir: root,
        payload: start("clear", workerId, { session_title: "maestro-1a2b3c4d" }),
      })
    ).toBeNull();
    const claudeDir = path.join(root, ".claude");
    noteEntrance(claudeDir, W, "worker");
    expect(
      managerReminderScope({ projectDir: root, payload: start("clear", W, { session_title: ALPHA_NAME }) })
    ).toBeNull();
  });

  it("the same manager name recorded by two scopes gives nothing (never guess)", () => {
    createEpic(root, "beta", { goal: "g" } as never);
    setManager(root, "beta", BETA_SAME_NAME, "3d4e5f60-1111-2222-3333-444455556666");
    expect(
      managerReminderScope({ projectDir: root, payload: start("clear", M2, { session_title: ALPHA_NAME }) })
    ).toBeNull();
    // A recorded id still names its own epic: the id match comes first.
    expect(managerReminderScope({ projectDir: root, payload: start("startup", M) })).toBe("alpha");
  });

  it("a Docker worker never gets a reminder, even for a recorded manager id", () => {
    expect(
      managerReminderScope({
        projectDir: root,
        payload: start("startup", M),
        env: { MAESTRO_WORKER_RUNTIME: "docker" },
      })
    ).toBeNull();
  });

  it("a failed lookup gives nothing and never throws", () => {
    expect(managerReminderScope({ projectDir: root, payload: null })).toBeNull();
    expect(managerReminderScope({ projectDir: root, payload: "not an object" as never })).toBeNull();
    expect(managerReminderScope({ projectDir: root, payload: start("startup", "../bad") })).toBeNull();
    expect(
      managerReminderScope({ projectDir: path.join(tmp, "missing", "dir"), payload: start("startup", M) })
    ).toBeNull();
    const epicState = path.join(root, ".claude", "epics", "alpha");
    const stateFile = fs.readdirSync(epicState).find((f) => f.endsWith(".json"));
    expect(stateFile).toBeDefined();
    fs.writeFileSync(path.join(epicState, stateFile!), "{not json");
    expect(managerReminderScope({ projectDir: root, payload: start("startup", M) })).toBeNull();
    expect(managerWatchReminder({ projectDir: root, payload: start("startup", M) })).toBeNull();
  });
});

describe("managerWatchReminder: the text", () => {
  it("names the epic in one line that tells the manager to call watch_epic", () => {
    const text = managerWatchReminder({ projectDir: root, payload: start("resume", M) });
    expect(text).toBe(managerReminderText("alpha"));
    expect(text).toContain('Call the watch_epic tool with slug "alpha"');
    expect(text).not.toContain("\n");
  });

  it("is null for every case that gives no scope", () => {
    expect(managerWatchReminder({ projectDir: root, payload: start("compact", M) })).toBeNull();
    expect(managerWatchReminder({ projectDir: root, payload: start("startup", X) })).toBeNull();
  });
});

describe("the installed session-name hook prints the reminder", () => {
  let templateDir = "";
  let template = "";
  beforeAll(async () => {
    templateDir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-446-template-"));
    template = path.join(templateDir, "p");
    fs.mkdirSync(template, { recursive: true });
    execFileSync("git", ["init", "-q"], { cwd: template });
    writeConfig(template, defaultish);
    createEpic(template, "alpha", { goal: "g" } as never);
    setManager(template, "alpha", ALPHA_NAME, M);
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

  /** Runs the project's hook copy on a payload. */
  function runHook(root: string, payload: unknown) {
    // The project copy is the one a session runs; it stands the plugin copy down for the same payload.
    const res = runScript([path.join(root, ".claude", "scripts", "maestro-session-name.cjs")], {
      encoding: "utf8",
      env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root }),
      input: JSON.stringify(payload),
    });
    return { code: res.status ?? -1, stdout: res.stdout ?? "" };
  }

  it("startup of the recorded manager prints additionalContext naming alpha; compact prints none", () => {
    const dir = path.join(tmp, "spawn-a");
    fs.cpSync(template, dir, { recursive: true });
    const startup = runHook(dir, { ...start("startup", M), cwd: dir });
    expect(startup.code).toBe(0);
    expect(JSON.parse(startup.stdout).hookSpecificOutput.additionalContext).toBe(managerReminderText("alpha"));
    const compact = runHook(dir, { ...start("compact", M), cwd: dir });
    expect(compact.code).toBe(0);
    expect(compact.stdout).not.toContain("additionalContext");
  });

  it("clear with the manager name as session title prints the reminder beside sessionTitle; an ordinary session prints nothing", () => {
    const dir = path.join(tmp, "spawn-b");
    fs.cpSync(template, dir, { recursive: true });
    const clear = runHook(dir, { ...start("clear", M2, { session_title: ALPHA_NAME }), cwd: dir });
    expect(clear.code).toBe(0);
    const out = JSON.parse(clear.stdout).hookSpecificOutput;
    expect(out.additionalContext).toBe(managerReminderText("alpha"));
    const ordinary = runHook(dir, { ...start("startup", X), cwd: dir });
    expect(ordinary.code).toBe(0);
    expect(ordinary.stdout).not.toContain("additionalContext");
  });

  it("a UserPromptSubmit of the recorded manager prints no reminder (SessionStart only)", () => {
    const dir = path.join(tmp, "spawn-d");
    fs.cpSync(template, dir, { recursive: true });
    const res = runHook(dir, { hook_event_name: "UserPromptSubmit", session_id: M, prompt: "hello", cwd: dir });
    expect(res.code).toBe(0);
    expect(res.stdout).not.toContain("additionalContext");
  });

  it("a failed lookup leaves the session start as it is: exit 0 and no reminder", () => {
    const dir = path.join(tmp, "spawn-c");
    fs.cpSync(template, dir, { recursive: true });
    const epicDir = path.join(dir, ".claude", "epics", "alpha");
    const stateFile = fs.readdirSync(epicDir).find((f) => f.endsWith(".json"))!;
    fs.writeFileSync(path.join(epicDir, stateFile), "{not json");
    const res = runHook(dir, { ...start("startup", M), cwd: dir });
    expect(res.code).toBe(0);
    expect(res.stdout).not.toContain("additionalContext");
  });
});
