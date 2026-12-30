// `159` through the REAL SessionEnd hooks and the real SubagentStop / resume hooks.
// A resumable end (`077`: prompt_input_exit, other, resume) must keep the ending session's OWN
// `.claude/channels/<scope>/.consumed/` (the sweep half), and a session resumed under the same id
// must get its pre-restart delivered payloads back (the restore half: `restoreInterruptedDeliveries`,
// reached from `maestro-resume-target.cjs`). A final end still retires it outright.
//
// The rules themselves (the age cap, the own-scope and sibling-scope split, the legacy layout, the
// session_end line, and every restore guard) live in TypeScript and are asserted IN-PROCESS against
// `sweep`, `endSessionState` and `restoreInterruptedDeliveries`. The spawned runs below prove only
// what the two cleanup copies add: the `.cjs` the installer writes and the plugin's `.sh` each feed
// the same lib calls with the right arguments, and one end-to-end restore through the resume hook.
// Temp projects, a temp HOME, nothing mocked; HOME and CLAUDE_CODE_SESSION_ID are pinned on every
// spawn via pinnedEnv.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { CHANNEL_AGE_CAP_MS, readLane, sweep } from "../../src/core/handoff-channels.js";
import { restoreInterruptedDeliveries } from "../../src/core/resume-delivery.js";
import { endSessionState } from "../../src/core/session-end.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { runScript } from "../helpers/run-script.js";
import { unregisterProjectHook } from "../helpers/plugin-only-hook.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

vi.setConfig({ testTimeout: 60_000 });

const SA = "sess-159-aaa"; // the session that ends resumably, on task 159
const SB = "sess-160-bbb"; // a sibling session on task 160, never to be touched
const A_TASK = "159-keep.md";
const B_TASK = "160-other.md";
const A_SCOPE = "task-159";
const B_SCOPE = "task-160";
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const RUN = "run-159-1"; // the run_id stamped on the session's own payloads

const RESUMABLE = ["prompt_input_exit", "other", "resume"] as const;
const FINAL = ["clear", "logout"] as const;

const A_PAYLOAD = '{"behaviors_to_test":["PRE-RESTART-159"]}\n';
const B_PAYLOAD = '{"behaviors_to_test":["SIBLING-160"]}\n';
const FRESH_PAYLOAD = '{"behaviors_to_test":["FRESH-159"]}\n';
const GAP_TOKEN = "GAP-159-TOKEN";
/** test's inline context after a restart must carry the pre-restart payload, and nothing else of it. */
const PRE_TOKEN = "PRE-RESTART-159";

// main -> backend -> test -> scribe, and test -> backend on "tests failed" (the loop-back).
const cfg = {
  version: 3,
  agents_available: ["backend", "test", "scribe", "reviewer"],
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
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-159-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** An installed project hook, run with the project as its dir and the session id pinned. */
function script(root: string, sess: string, name: string, args: string[], input?: unknown) {
  const r = runScript([path.join(root, ".claude", "scripts", name), ...args], {
    encoding: "utf8",
    env: pinnedEnv(home, {
      CLAUDE_PROJECT_DIR: root,
      CLAUDE_CODE_SESSION_ID: sess,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@t",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@t",
    }),
    ...(input !== undefined ? { input: JSON.stringify(input) } : {}),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

function ok<T extends { code: number; stderr: string }>(r: T): T {
  expect(r.code, r.stderr).toBe(0);
  return r;
}

async function repo(tasks: string[]): Promise<string> {
  return fromTemplate(JSON.stringify(tasks), path.join(tmp, "repo"), async (root) => {
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, cfg);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "report-defaults.sqlite"),
      path.join(path.dirname(root), "project-tags.sqlite"),
      path.join(path.dirname(root), "handoff-defaults.sqlite")
    );
    fs.writeFileSync(path.join(root, "app.txt"), "main\n");
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    for (const f of tasks)
      fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", f), `# ${f}\n\n## Blocked by\n\nNone\n`);
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
  });
}

/** A bare project folder for the in-process cases: the lib reads only the `.claude/` layout under it. */
function scratch(): string {
  const root = path.join(tmp, "proj");
  fs.mkdirSync(root, { recursive: true });
  return root;
}

/** The orchestrator's Step 2: record the workflow and the task this session is running. */
function recordTask(root: string, sess: string, task: string) {
  ok(script(root, sess, "maestro-set-session-workflow.cjs", ["feature", "--task", task]));
}

function liveSession(root: string, id: string) {
  const dir = path.join(root, ".claude", "maestro_sessions", id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "log.jsonl"), '{"kind":"tool_call"}\n');
}

/** Both SubagentStart hooks in registration order; returns the injected context. */
function start(root: string, sess: string, agent: string, id: string): string {
  const payload = { cwd: root, session_id: sess, hook_event_name: "SubagentStart", agent_type: agent, agent_id: id };
  ok(script(root, sess, "maestro-subagent-log.cjs", [], payload));
  const inj = ok(script(root, sess, "maestro-inject-agent-context.cjs", [], payload));
  return inj.stdout.trim() ? (JSON.parse(inj.stdout).hookSpecificOutput.additionalContext as string) : "";
}

function stop(root: string, sess: string, agent: string, id: string, message: string) {
  ok(
    script(root, sess, "maestro-subagent-log.cjs", [], {
      cwd: root,
      session_id: sess,
      hook_event_name: "SubagentStop",
      agent_type: agent,
      agent_id: id,
      last_assistant_message: message,
    })
  );
}

/** The orchestrator's resume of `test` (`maestro-resume-target.cjs`): its printed lines, in order. */
function resumeTest(root: string, sess: string): string[] {
  // `361`: `write:` lines (the round the resumed agent writes in) are not what these tests check.
  return ok(script(root, sess, "maestro-resume-target.cjs", ["test"]))
    .stdout.split("\n")
    .filter(Boolean)
    .filter((l) => !l.startsWith("write: "));
}

type LogEntry = Record<string, unknown>;
/** This session's `log.jsonl`, parsed. Empty when the session directory is gone. */
function logOf(root: string, sess: string): LogEntry[] {
  const f = path.join(root, ".claude", "maestro_sessions", sess, "log.jsonl");
  if (!fs.existsSync(f)) return [];
  return fs
    .readFileSync(f, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as LogEntry);
}

const ch = (root: string, ...parts: string[]) => path.join(root, ".claude", "channels", ...parts);
const chRel = (...parts: string[]) => path.posix.join(".claude", "channels", ...parts);
function put(file: string, body: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
}
const read = (f: string) => fs.readFileSync(f, "utf8");
function age(file: string, ms: number) {
  const t = new Date(Date.now() - ms);
  fs.utimesSync(file, t, t);
}

/** Where backend's payload for test lands once test's SubagentStart has retired it (the real path). */
const consumedToTest = (root: string, scope: string) => ch(root, scope, ".consumed", "test", "backend.1.md");
/** The lane file backend writes for test, in `scope`. */
const laneToTest = (root: string, scope: string) => ch(root, scope, "test", "backend.1.md");
/** The same file, as `deliver:` prints it (project-relative). */
const laneToTestRel = (scope: string) => chRel(scope, "test", "backend.1.md");

/**
 * backend hands `body` to test in `sess`'s scope, and test's SubagentStart delivers it: the file ends
 * up in the session's own `.consumed/test/` exactly as it would during a real run.
 */
function deliveredToTest(root: string, sess: string, task: string, scope: string, tag: string, body: string) {
  recordTask(root, sess, task);
  start(root, sess, "backend", `${tag}-b1`);
  put(laneToTest(root, scope), body);
  stop(root, sess, "backend", `${tag}-b1`, '"verdict": "SUCCESS"\nHANDOFF: success');
  const ctx = start(root, sess, "test", `${tag}-t1`);
  expect(ctx).toContain(body.trim().slice(0, 20));
  // The stamp (`<!-- maestro:run_id=… -->`) is prepended, so compare the payload, not the whole file.
  expect(read(consumedToTest(root, scope))).toContain(body);
}

/**
 * The resumed run of the end-to-end case. test runs once and fails (a labelled HANDOFF, before any
 * payload exists). backend then writes its payload for test. The orchestrator resumes test, which is
 * handed that payload by path (`deliver:`), and the resumed run is cut off by the restart: its
 * SubagentStop fires with no HANDOFF line, so its delivered file is retired to `.consumed/`.
 */
function resumedRunCutOff(root: string) {
  recordTask(root, SA, A_TASK);
  start(root, SA, "test", "159-t1");
  stop(root, SA, "test", "159-t1", '"verdict": "FAIL"\nHANDOFF: tests failed');
  start(root, SA, "backend", "159-b1");
  put(laneToTest(root, A_SCOPE), A_PAYLOAD);
  stop(root, SA, "backend", "159-b1", '"verdict": "SUCCESS"\nHANDOFF: success');
  expect(resumeTest(root, SA)).toEqual(["159-t1", `deliver: ${laneToTestRel(A_SCOPE)}`]);
  stop(root, SA, "test", "159-t1", "Cut off by the restart before the report.");
  expect(fs.existsSync(consumedToTest(root, A_SCOPE))).toBe(true);
  expect(fs.existsSync(laneToTest(root, A_SCOPE))).toBe(false);
}

/**
 * The two cleanup twins. Each takes the SessionEnd payload and runs it the way Claude Code would:
 * the `.cjs` is the copy installed into the project, the `.sh` is the plugin's own script.
 */
interface Twin {
  name: string;
  end(root: string, sess: string, payload: Record<string, unknown>): { code: number; stderr: string };
}
const twins: Twin[] = [
  {
    name: "project-local maestro-session-cleanup.cjs",
    end: (root, sess, payload) => script(root, sess, "maestro-session-cleanup.cjs", [], payload),
  },
  {
    name: "plugin maestro-session-cleanup.sh",
    end: (root, sess, payload) => {
      // `321`: the plugin copy runs only where the project does not register its own twin.
      unregisterProjectHook(root, "maestro-session-cleanup.cjs");
      const r = spawnSync("bash", [path.join(PLUGIN_ROOT, "scripts", "maestro-session-cleanup.sh")], {
        input: JSON.stringify(payload),
        encoding: "utf8",
        env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: sess }),
      });
      return { code: r.status ?? -1, stderr: r.stderr ?? "" };
    },
  },
];

const endPayload = (root: string, sess: string, reason: string) => ({
  cwd: root,
  session_id: sess,
  hook_event_name: "SessionEnd",
  reason,
});

// ---------------------------------------------------------------------------------------------
// In-process: the rules, asserted against the TypeScript the hooks call.
// ---------------------------------------------------------------------------------------------

/** Lay out the same ten files the age-out rule is about: own scope, sibling, and the legacy layout. */
function ageLayout(root: string) {
  const f = {
    aOld: ch(root, A_SCOPE, ".consumed", "test", "old.1.md"),
    aYoung: ch(root, A_SCOPE, ".consumed", "test", "young.1.md"),
    aLaneOld: ch(root, A_SCOPE, "backend", "old-lane.1.md"),
    aLaneYoung: ch(root, A_SCOPE, "backend", "young-lane.1.md"),
    bOld: ch(root, B_SCOPE, ".consumed", "test", "old.1.md"),
    bYoung: ch(root, B_SCOPE, ".consumed", "test", "young.1.md"),
    legacyOld: ch(root, ".consumed", "test", "old.1.md"),
    legacyYoung: ch(root, ".consumed", "test", "young.1.md"),
    legacyLaneOld: ch(root, "test", "old.1.md"),
    legacyLaneYoung: ch(root, "test", "young.1.md"),
  };
  for (const file of Object.values(f)) put(file, "{}\n");
  for (const k of ["aOld", "aLaneOld", "bOld", "legacyOld", "legacyLaneOld"] as const)
    age(f[k], CHANNEL_AGE_CAP_MS + DAY);
  for (const k of ["aYoung", "aLaneYoung", "bYoung", "legacyYoung", "legacyLaneYoung"] as const)
    age(f[k], CHANNEL_AGE_CAP_MS - DAY);
  return f;
}

describe("159 in-process: sweep keeps or retires the ending session's own .consumed", () => {
  describe("a resumable end keeps the own scope's delivered payloads and the sibling's", () => {
    it.each(RESUMABLE)("reason %s keeps both .consumed payloads", (reason) => {
      const root = scratch();
      const own = consumedToTest(root, A_SCOPE);
      const sib = consumedToTest(root, B_SCOPE);
      put(own, A_PAYLOAD);
      put(sib, B_PAYLOAD);

      sweep(root, { scope: A_SCOPE, reason });

      expect(read(own)).toBe(A_PAYLOAD);
      expect(read(sib)).toBe(B_PAYLOAD);
    });
  });

  describe("a final end retires the own .consumed outright and leaves the sibling's", () => {
    it.each([...FINAL, undefined])("reason %s removes the own scope's .consumed, keeps the sibling's", (reason) => {
      const root = scratch();
      put(consumedToTest(root, A_SCOPE), A_PAYLOAD);
      put(consumedToTest(root, B_SCOPE), B_PAYLOAD);

      sweep(root, { scope: A_SCOPE, reason });

      expect(fs.existsSync(consumedToTest(root, A_SCOPE))).toBe(false);
      expect(read(consumedToTest(root, B_SCOPE))).toBe(B_PAYLOAD);
    });
  });

  describe("the age cap applies on a resumable end, in every scope and layout", () => {
    it.each(RESUMABLE)("reason %s ages out what is past the cap everywhere, keeps what is inside it", (reason) => {
      const root = scratch();
      const f = ageLayout(root);

      sweep(root, { scope: A_SCOPE, reason });

      // Past the cap: gone everywhere, the own scope included (age-out only, never outright).
      for (const k of ["aOld", "aLaneOld", "bOld", "legacyOld", "legacyLaneOld"] as const)
        expect(fs.existsSync(f[k]), k).toBe(false);
      // Inside the cap: kept everywhere, including the sibling's and the legacy layout's.
      for (const k of ["aYoung", "aLaneYoung", "bYoung", "legacyYoung", "legacyLaneYoung"] as const)
        expect(fs.existsSync(f[k]), k).toBe(true);
    });
  });
});

describe("159 in-process: endSessionState writes the session_end line and removes state only when final", () => {
  it.each(RESUMABLE)("reason %s keeps the session directory and writes exactly one session_end line", (reason) => {
    const root = scratch();
    liveSession(root, SA);
    const at = new Date(Date.now() - HOUR);

    endSessionState(path.join(root, ".claude"), SA, reason, at);

    const ends = logOf(root, SA).filter((e) => e.kind === "session_end");
    expect(ends).toHaveLength(1);
    expect(ends[0]).toMatchObject({ kind: "session_end", reason, origin: "main_session" });
    expect(ends[0].ts).toBe(at.toISOString());
  });

  it("a resumable end with no session directory creates none", () => {
    const root = scratch();
    endSessionState(path.join(root, ".claude"), "sess-159-none", "other");
    expect(fs.existsSync(path.join(root, ".claude", "maestro_sessions", "sess-159-none"))).toBe(false);
  });

  it.each([...FINAL, undefined])(
    "final reason %s keeps the directory, marked ended, and logs one final session_end line",
    (reason) => {
      const root = scratch();
      liveSession(root, SA);

      endSessionState(path.join(root, ".claude"), SA, reason);

      // 443: a final end keeps the folder for the 7-day retention; ended.json marks it.
      expect(fs.existsSync(path.join(root, ".claude", "maestro_sessions", SA, "ended.json"))).toBe(true);
      const ends = logOf(root, SA).filter((e) => e.kind === "session_end");
      expect(ends).toHaveLength(1);
      expect(String(ends[0].log)).toContain("final");
    }
  );
});

describe("159 in-process: restore puts back only what a restart cut off", () => {
  /** A consumed entry stamped with `runId`, its mtime `ageMs` before `now` (what `readConsumed` reads). */
  function consumed(
    root: string,
    scope: string,
    lane: string,
    name: string,
    runId: string,
    body: string,
    ageMs: number,
    now: number
  ) {
    const f = ch(root, scope, ".consumed", lane, name);
    put(f, `<!-- maestro:run_id=${runId} -->\n${body}`);
    const t = new Date(now - ageMs);
    fs.utimesSync(f, t, t);
    return f;
  }
  /** The session's log after a SessionEnd for `reason` at `at`, through the real gate. */
  function endLines(root: string, reason: string, at: Date): LogEntry[] {
    endSessionState(path.join(root, ".claude"), SA, reason, at);
    return logOf(root, SA);
  }
  const iso = (ms: number) => new Date(ms).toISOString();

  it.each(RESUMABLE)(
    "reason %s: a payload written before the end, under this run, is put back into the live lane",
    (reason) => {
      const root = scratch();
      liveSession(root, SA);
      const now = Date.now();
      const f = consumed(root, A_SCOPE, "test", "backend.1.md", RUN, A_PAYLOAD, 2 * HOUR, now);
      const lines = endLines(root, reason, new Date(now - HOUR));

      const restored = restoreInterruptedDeliveries(root, A_SCOPE, "test", RUN, lines, now);

      expect(restored.map((e) => e.fileName)).toEqual(["backend.1.md"]);
      expect(read(laneToTest(root, A_SCOPE))).toContain(A_PAYLOAD);
      expect(fs.existsSync(f)).toBe(false);
      // Now in the live lane, so the cold inline and a resume's `deliver:` can both read it.
      expect(readLane(root, A_SCOPE, "test").map((e) => e.fileName)).toContain("backend.1.md");
    }
  );

  it("no session_end line means nothing is put back and the consumed payload stays (deliver-once)", () => {
    const root = scratch();
    liveSession(root, SA);
    const now = Date.now();
    const f = consumed(root, A_SCOPE, "test", "backend.1.md", RUN, A_PAYLOAD, 2 * HOUR, now);

    const restored = restoreInterruptedDeliveries(root, A_SCOPE, "test", RUN, logOf(root, SA), now);

    expect(restored).toEqual([]);
    expect(fs.existsSync(f)).toBe(true);
    expect(fs.existsSync(laneToTest(root, A_SCOPE))).toBe(false);
  });

  it.each(FINAL)("G2 final reason %s: the state is gone and nothing comes back", (reason) => {
    const root = scratch();
    liveSession(root, SA);
    const now = Date.now();
    consumed(root, A_SCOPE, "test", "backend.1.md", RUN, A_PAYLOAD, 2 * HOUR, now);
    // The cleanup copies run endSessionState, then sweep, in that order.
    const lines = endLines(root, reason, new Date(now - HOUR));
    sweep(root, { scope: A_SCOPE, reason, now });

    expect(restoreInterruptedDeliveries(root, A_SCOPE, "test", RUN, lines, now)).toEqual([]);
    expect(fs.existsSync(consumedToTest(root, A_SCOPE))).toBe(false);
    expect(fs.existsSync(laneToTest(root, A_SCOPE))).toBe(false);
  });

  it.each(RESUMABLE)(
    "G3 %s: a payload whose receiver run finished with a HANDOFF after the write is not put back",
    (reason) => {
      const root = scratch();
      liveSession(root, SA);
      const now = Date.now();
      consumed(root, A_SCOPE, "test", "backend.1.md", RUN, A_PAYLOAD, 2 * HOUR, now);
      const lines: LogEntry[] = [
        // test finished its run (a labelled HANDOFF) after it received the payload.
        { ts: iso(now - 90 * 60 * 1000), kind: "handoff", label: "success", origin: "test" },
        ...endLines(root, reason, new Date(now - HOUR)),
      ];

      expect(restoreInterruptedDeliveries(root, A_SCOPE, "test", RUN, lines, now)).toEqual([]);
      expect(fs.existsSync(laneToTest(root, A_SCOPE))).toBe(false);
    }
  );

  it.each(RESUMABLE)("G4 %s: a payload re-delivered after the session_end is not put back again", (reason) => {
    const root = scratch();
    liveSession(root, SA);
    const now = Date.now();
    consumed(root, A_SCOPE, "test", "backend.1.md", RUN, A_PAYLOAD, 2 * HOUR, now);
    const lines: LogEntry[] = [
      ...endLines(root, reason, new Date(now - HOUR)),
      // The resumed run was handed it after the restart; that delivery is logged after the end.
      { ts: iso(now - 30 * 60 * 1000), kind: "channel_delivery", sender: "backend", receiver: "test", via: "resume" },
    ];

    expect(restoreInterruptedDeliveries(root, A_SCOPE, "test", RUN, lines, now)).toEqual([]);
    expect(fs.existsSync(laneToTest(root, A_SCOPE))).toBe(false);
  });

  it.each(RESUMABLE)("G5 %s: an acknowledged skill-gap report is not put back into the scribe lane", (reason) => {
    const root = scratch();
    liveSession(root, SA);
    const now = Date.now();
    const gap =
      "Skill gap report.\n\n```json\n" +
      JSON.stringify({ skill_gaps: [{ skill: "agents-view", missing: GAP_TOKEN }] }, null, 2) +
      "\n```\n";
    consumed(root, A_SCOPE, "scribe", "test.1.md", RUN, gap, 2 * HOUR, now);

    expect(
      restoreInterruptedDeliveries(root, A_SCOPE, "scribe", RUN, endLines(root, reason, new Date(now - HOUR)), now)
    ).toEqual([]);
    expect(fs.existsSync(ch(root, A_SCOPE, "scribe", "test.1.md"))).toBe(false);
  });

  it.each(RESUMABLE)("G6 %s: another session's scope is never restored from", (reason) => {
    const root = scratch();
    liveSession(root, SA);
    const now = Date.now();
    const sibling = consumed(root, B_SCOPE, "test", "backend.1.md", RUN, B_PAYLOAD, 2 * HOUR, now);

    const restored = restoreInterruptedDeliveries(
      root,
      A_SCOPE,
      "test",
      RUN,
      endLines(root, reason, new Date(now - HOUR)),
      now
    );

    expect(restored).toEqual([]);
    expect(read(sibling)).toContain(B_PAYLOAD);
    expect(fs.existsSync(laneToTest(root, B_SCOPE))).toBe(false);
    expect(fs.existsSync(laneToTest(root, A_SCOPE))).toBe(false);
  });

  it.each(RESUMABLE)("G7 %s: a live lane file of the same name is never overwritten by a restore", (reason) => {
    const root = scratch();
    liveSession(root, SA);
    const now = Date.now();
    consumed(root, A_SCOPE, "test", "backend.1.md", RUN, A_PAYLOAD, 2 * HOUR, now);
    // A fresh backend run has already written the same file name into the live lane.
    put(laneToTest(root, A_SCOPE), FRESH_PAYLOAD);

    const restored = restoreInterruptedDeliveries(
      root,
      A_SCOPE,
      "test",
      RUN,
      endLines(root, reason, new Date(now - HOUR)),
      now
    );

    expect(restored).toEqual([]);
    expect(read(laneToTest(root, A_SCOPE))).toBe(FRESH_PAYLOAD);
    expect(read(laneToTest(root, A_SCOPE))).not.toContain(PRE_TOKEN);
  });
});

// ---------------------------------------------------------------------------------------------
// Spawned: each cleanup copy, through the real hooks. Three runs per copy: a resumable end, a final
// end, and the end-to-end restore through the resume hook.
// ---------------------------------------------------------------------------------------------

describe.each(twins)("159: $name", (twin) => {
  it("a resumable end keeps the own scope's .consumed and the sibling's, and logs one session_end", async () => {
    const root = await repo([A_TASK, B_TASK]);
    liveSession(root, SA);
    deliveredToTest(root, SA, A_TASK, A_SCOPE, "159", A_PAYLOAD);
    deliveredToTest(root, SB, B_TASK, B_SCOPE, "160", B_PAYLOAD);

    ok(twin.end(root, SA, endPayload(root, SA, "other")));

    expect(read(consumedToTest(root, A_SCOPE))).toContain(A_PAYLOAD);
    expect(read(consumedToTest(root, B_SCOPE))).toContain(B_PAYLOAD);
    // Resumable keeps session state too, so the resumed session still resolves its scope.
    expect(fs.existsSync(path.join(root, ".claude", "maestro_sessions", SA, "session.json"))).toBe(true);
    const ends = logOf(root, SA).filter((e) => e.kind === "session_end");
    expect(ends).toHaveLength(1);
    expect(ends[0]).toMatchObject({ kind: "session_end", reason: "other", origin: "main_session" });
  });

  it("a final end (clear) retires the own .consumed outright, leaves the sibling's, and removes the session", async () => {
    const root = await repo([A_TASK, B_TASK]);
    liveSession(root, SA);
    deliveredToTest(root, SA, A_TASK, A_SCOPE, "159", A_PAYLOAD);
    deliveredToTest(root, SB, B_TASK, B_SCOPE, "160", B_PAYLOAD);

    ok(twin.end(root, SA, endPayload(root, SA, "clear")));

    expect(fs.existsSync(consumedToTest(root, A_SCOPE))).toBe(false);
    expect(read(consumedToTest(root, B_SCOPE))).toContain(B_PAYLOAD);
    // 443: a final end keeps the folder, marked ended, and logs its one session_end line as final.
    expect(fs.existsSync(path.join(root, ".claude", "maestro_sessions", SA, "ended.json"))).toBe(true);
    const finals = logOf(root, SA).filter((e) => e.kind === "session_end");
    expect(finals).toHaveLength(1);
    expect(finals[0]).toMatchObject({ reason: "clear" });
    expect(String(finals[0].log)).toContain("final");
  });

  it("end to end: a session resumed under the same id gets its pre-restart payload as deliver:, never missing:", async () => {
    const root = await repo([A_TASK, B_TASK]);
    liveSession(root, SA);
    resumedRunCutOff(root);
    ok(twin.end(root, SA, endPayload(root, SA, "resume")));

    const lines = resumeTest(root, SA);
    expect(lines).toEqual(["159-t1", `deliver: ${laneToTestRel(A_SCOPE)}`]);
    expect(lines.some((l) => l.startsWith("missing:"))).toBe(false);
    // Restored into the live lane, byte for byte, and the restore is what the resume read.
    expect(read(laneToTest(root, A_SCOPE))).toContain(A_PAYLOAD);
    expect(start(root, SA, "test", "159-t-rerun")).toContain(PRE_TOKEN);
  });

  it("a cold start inlines the pre-restart payload exactly once, and a second cold start does not inline it again", async () => {
    const root = await repo([A_TASK, B_TASK]);
    liveSession(root, SA);
    resumedRunCutOff(root);
    ok(twin.end(root, SA, endPayload(root, SA, "resume")));
    resumeTest(root, SA);

    const first = start(root, SA, "test", "159-t-first");
    expect(first.split(PRE_TOKEN).length - 1).toBe(1);
    const second = start(root, SA, "test", "159-t-second");
    expect(second.includes(PRE_TOKEN)).toBe(false);
  });
});
