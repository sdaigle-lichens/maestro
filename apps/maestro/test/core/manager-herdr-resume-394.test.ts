// `394`: the manager's herdr resume command, through the REAL hook script (plugins/maestro/scripts/
// maestro-session-name.js) with a fake `herdr` on PATH that records its argv and returns chosen exit
// codes. The planner is also tested in-process. HOME, CLAUDE_CODE_SESSION_ID and the MAESTRO_WORKER_*
// family are pinned or deleted per spawn (pinnedEnv), never inherited.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

import { findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { createEpic, setManager } from "../../src/core/epics.js";
import { CHANNEL_FLAG } from "../../src/core/manager-channels.js";
import {
  HERDR_RESUME_MAX_ATTEMPTS,
  herdrResumeRecordPath,
  planManagerHerdrResume,
  readHerdrResumeRecord,
  type HerdrResumeInput,
} from "../../src/core/manager-herdr-resume.js";
import { defaultish } from "./fixtures/configs.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const PLUGIN_HOOK = path.join(PLUGIN_ROOT, "scripts", "maestro-session-name.js");

const M = "9f8e7d6c-aaaa-bbbb-cccc-ddddeeeeffff"; // the recorded manager
const M2 = "1c2d3e4f-5555-6666-7777-888899990000"; // the same manager after /clear
const W = "1a2b3c4d-0000-1111-2222-333344445555"; // a worker session
const PANE = "w1:p2";

// The argv the module must send (row K order): hold the pane, then the same call with the resume command.
const holdArgv = (sid: string) => [
  "pane",
  "report-agent",
  PANE,
  "--source",
  "maestro-manager",
  "--agent",
  "claude",
  "--state",
  "unknown",
  "--agent-session-id",
  sid,
];
const resumeArgv = (sid: string) => [
  ...holdArgv(sid),
  "--",
  "claude",
  "--resume",
  sid,
  "--autocompact",
  "140k",
  CHANNEL_FLAG,
  "plugin:maestro@maestro",
];

const FAKE_HERDR = `#!/bin/sh
printf '%s\\n' "$*" >> "$FAKE_HERDR_LOG"
if [ -n "$FAKE_HERDR_DELAY" ]; then sleep "$FAKE_HERDR_DELAY"; fi
case "$*" in
  *" -- claude "*) ;;
  *) exit 0 ;;
esac
code=$(head -n 1 "$FAKE_HERDR_QUEUE" 2>/dev/null)
if [ -z "$code" ]; then exit 0; fi
tail -n +2 "$FAKE_HERDR_QUEUE" > "$FAKE_HERDR_QUEUE.next" && mv "$FAKE_HERDR_QUEUE.next" "$FAKE_HERDR_QUEUE"
exit "$code"
`;

let tmp: string;
let home: string;
let binDir: string;
let logFile: string;
let queueFile: string;
let delay = "";

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-394-"));
  home = path.join(tmp, "home");
  binDir = path.join(tmp, "bin");
  logFile = path.join(tmp, "herdr.log");
  queueFile = path.join(tmp, "resume-codes");
  delay = "";
  fs.mkdirSync(path.join(home, ".claude", "plugins"), { recursive: true });
  fs.writeFileSync(
    path.join(home, ".claude", "plugins", "installed_plugins.json"),
    JSON.stringify({ version: 2, plugins: { "maestro@maestro": [{ scope: "user", version: "1" }] } })
  );
  fs.mkdirSync(binDir, { recursive: true });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A fake herdr: logs its argv; the resume call (the one with ` -- claude `) pops the next exit code. */
function fakeHerdr(codes: number[] = []) {
  fs.writeFileSync(path.join(binDir, "herdr"), FAKE_HERDR, { mode: 0o755 });
  fs.writeFileSync(queueFile, codes.map((c) => `${c}\n`).join(""));
}
const calls = (): string[] =>
  fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8").split("\n").filter(Boolean) : [];

/** A project on git, with manager_channels on or off, and an epic whose manager is `manager` (or none). */
function makeProject(opts: { channels?: boolean; manager?: string | null } = {}, name = "proj"): string {
  const root = path.join(tmp, name);
  fs.mkdirSync(root, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: root, env: pinnedEnv(home) });
  writeConfig(root, { ...defaultish, ...(opts.channels === false ? {} : { manager_channels: true }) } as never);
  createEpic(root, "billing", { goal: "g", manager: "billing-boss" });
  if (opts.manager) setManager(root, "billing", "billing-boss", opts.manager);
  return root;
}

const recordOf = (root: string, sid: string) => herdrResumeRecordPath(path.join(root, ".claude"), sid)!;
const recordFor = (root: string, sid: string) => readHerdrResumeRecord(recordOf(root, sid), sid);

/** Runs the real hook script. Herdr-related variables are scrubbed unless a pane is given. */
function runHook(root: string, payload: Record<string, unknown>, pane: string | null = PANE, pathValue?: string) {
  const env = pinnedEnv(home, {
    PATH: pathValue ?? `${binDir}${path.delimiter}${process.env.PATH ?? ""}`,
    FAKE_HERDR_LOG: logFile,
    FAKE_HERDR_QUEUE: queueFile,
    FAKE_HERDR_DELAY: delay,
  });
  for (const k of Object.keys(env)) if (k.startsWith("HERDR_")) delete env[k];
  if (pane !== null) env.HERDR_PANE_ID = pane;
  const res = runScript([PLUGIN_HOOK], { encoding: "utf8", env, input: JSON.stringify({ cwd: root, ...payload }) });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

const sessionStart = (sid: string) => ({ hook_event_name: "SessionStart", session_id: sid, source: "startup" });
const prompt = (sid: string) => ({ hook_event_name: "UserPromptSubmit", session_id: sid, prompt: "hello" });

/** Polls a condition with a bound; no fixed sleep. */
async function until(cond: () => boolean, label: string, ms = 15000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > ms) throw new Error(`timed out waiting for ${label}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

/** A planner input in the state a hook would see; herdr is on PATH by default. */
function plannerInput(root: string, sid: string | null, over: Partial<HerdrResumeInput> = {}): HerdrResumeInput {
  return {
    projectDir: root,
    sessionId: sid,
    event: "SessionStart",
    env: { HERDR_PANE_ID: PANE, PATH: binDir },
    home,
    ...over,
  };
}

describe("planManagerHerdrResume (in-process)", () => {
  it("sends nothing when manager_channels is off, even for a recorded manager", () => {
    fakeHerdr();
    const root = makeProject({ channels: false, manager: M });
    const plan = planManagerHerdrResume(plannerInput(root, M));
    expect(plan).toEqual({ send: false, reason: "manager_channels is off" });
  });

  it("sends nothing for a session that is not a recorded manager", () => {
    fakeHerdr();
    const root = makeProject({ manager: null });
    expect(planManagerHerdrResume(plannerInput(root, M))).toEqual({ send: false, reason: "not a recorded manager" });
    const other = makeProject({ manager: M2 }, "other");
    expect(planManagerHerdrResume(plannerInput(other, M))).toEqual({ send: false, reason: "not a recorded manager" });
  });

  it("sends nothing outside a herdr pane, for a Docker worker, or when herdr is not on PATH", () => {
    fakeHerdr();
    const root = makeProject({ manager: M });
    expect(planManagerHerdrResume(plannerInput(root, M, { env: { PATH: binDir } }))).toEqual({
      send: false,
      reason: "not in a herdr pane",
    });
    expect(
      planManagerHerdrResume(
        plannerInput(root, M, { env: { HERDR_PANE_ID: PANE, PATH: binDir, MAESTRO_WORKER_RUNTIME: "docker" } })
      )
    ).toEqual({ send: false, reason: "a Docker worker is never a manager" });
    expect(
      planManagerHerdrResume(plannerInput(root, M, { env: { HERDR_PANE_ID: PANE, PATH: "/nonexistent-394" } }))
    ).toEqual({
      send: false,
      reason: "herdr is not on PATH",
    });
  });

  it("sends nothing when the maestro marketplace is unknown", () => {
    fakeHerdr();
    const root = makeProject({ manager: M });
    fs.writeFileSync(
      path.join(home, ".claude", "plugins", "installed_plugins.json"),
      JSON.stringify({ version: 2, plugins: {} })
    );
    expect(planManagerHerdrResume(plannerInput(root, M))).toEqual({
      send: false,
      reason: "the maestro marketplace is unknown",
    });
  });

  it("refuses a session id or pane id that is not a plain word", () => {
    fakeHerdr();
    const root = makeProject({ manager: M });
    expect(planManagerHerdrResume(plannerInput(root, null))).toEqual({ send: false, reason: "no session id" });
    expect(planManagerHerdrResume(plannerInput(root, "../../etc"))).toEqual({ send: false, reason: "no session id" });
    expect(planManagerHerdrResume(plannerInput(root, M, { env: { HERDR_PANE_ID: "w1 p2", PATH: binDir } }))).toEqual({
      send: false,
      reason: "HERDR_PANE_ID is not a pane id",
    });
  });

  it("refuses a pane id that is a bare word, as herdr-client does (w<id>:p<id> only)", () => {
    fakeHerdr();
    const root = makeProject({ manager: M });
    const sent = ["focused", "current", "1", "w1", "w1:p", "w1:pX/Y", "w" + "a".repeat(129)].filter(
      (p) => planManagerHerdrResume(plannerInput(root, M, { env: { HERDR_PANE_ID: p, PATH: binDir } })).send
    );
    expect(sent).toEqual([]);
    // The explicit pane form stays accepted.
    expect(planManagerHerdrResume(plannerInput(root, M, { env: { HERDR_PANE_ID: "w1:p2", PATH: binDir } })).send).toBe(
      true
    );
  });

  it("builds the exact hold and resume argv with the channel flag last", () => {
    fakeHerdr();
    const root = makeProject({ manager: M });
    const plan = planManagerHerdrResume(plannerInput(root, M));
    expect(plan.send).toBe(true);
    if (!plan.send) return;
    expect(plan.calls[0]).toEqual(holdArgv(M));
    expect(plan.calls[1]).toEqual(resumeArgv(M));
    expect(plan.record).toMatchObject({ session_id: M, pane: PANE, attempts: 1, ok: false });
  });

  it("carries the current session id after /clear, never the old one", () => {
    fakeHerdr();
    const root = makeProject({ manager: M });
    setManager(root, "billing", "billing-boss", M2);
    const plan = planManagerHerdrResume(plannerInput(root, M2));
    expect(plan.send).toBe(true);
    if (!plan.send) return;
    expect(plan.calls[1]).toEqual(resumeArgv(M2));
    expect(plan.calls[1]).not.toContain(M);
    expect(plan.recordPath).toBe(recordOf(root, M2));
    expect(planManagerHerdrResume(plannerInput(root, M))).toEqual({ send: false, reason: "not a recorded manager" });
  });

  it("counts attempts per pane and stops at the bound", () => {
    fakeHerdr();
    const root = makeProject({ manager: M });
    const write = (rec: object) => {
      fs.mkdirSync(path.dirname(recordOf(root, M)), { recursive: true });
      fs.writeFileSync(recordOf(root, M), JSON.stringify(rec));
    };
    const base = { session_id: M, pane: PANE, ok: false, at: "x" };
    const ev = { event: "UserPromptSubmit" as const };

    write({ ...base, attempts: HERDR_RESUME_MAX_ATTEMPTS - 1 });
    const last = planManagerHerdrResume(plannerInput(root, M, ev));
    expect(last).toMatchObject({ send: true, record: { attempts: HERDR_RESUME_MAX_ATTEMPTS } });

    write({ ...base, attempts: HERDR_RESUME_MAX_ATTEMPTS });
    expect(planManagerHerdrResume(plannerInput(root, M, ev))).toEqual({ send: false, reason: "attempts used up" });

    write({ ...base, attempts: 2, ok: true });
    expect(planManagerHerdrResume(plannerInput(root, M, ev))).toEqual({ send: false, reason: "already accepted" });

    // A different pane starts its own count.
    write({ ...base, pane: "w9:p9", attempts: HERDR_RESUME_MAX_ATTEMPTS });
    expect(planManagerHerdrResume(plannerInput(root, M, ev))).toMatchObject({ send: true, record: { attempts: 1 } });
  });
});

describe("the built plugin lib and the release rule (394)", () => {
  it("the built lib refuses the bare-word and malformed pane ids and accepts w1:p2", () => {
    fakeHerdr();
    const root = makeProject({ manager: M });
    const lib = createRequire(import.meta.url)(path.join(PLUGIN_ROOT, "scripts", "lib", "maestro-epic.cjs")) as {
      planManagerHerdrResume: (i: HerdrResumeInput) => { send: boolean; reason?: string };
    };
    const pane = (p: string) =>
      lib.planManagerHerdrResume(plannerInput(root, M, { env: { HERDR_PANE_ID: p, PATH: binDir } }));
    for (const p of ["focused", "current", "1", "w1", "w1:p", "w1:pX/Y", "w" + "a".repeat(129)]) {
      expect(pane(p)).toEqual({ send: false, reason: "HERDR_PANE_ID is not a pane id" });
    }
    expect(pane("w1:p2").send).toBe(true);
  });

  it("exit releases nothing: a SessionEnd after an accept sends no herdr call and keeps the record", async () => {
    fakeHerdr([0]);
    const root = makeProject({ manager: M });
    runHook(root, sessionStart(M));
    await until(() => recordFor(root, M)?.ok === true, "accept before exit");
    const before = calls().length;
    expect(runHook(root, { hook_event_name: "SessionEnd", session_id: M, reason: "exit" })).toMatchObject({
      code: 0,
      stderr: "",
    });
    expect(calls()).toHaveLength(before);
    expect(recordFor(root, M)).toMatchObject({ attempts: 1, ok: true });
  });
});

describe("the real hook script with a fake herdr", () => {
  it("channels off: a recorded manager sends nothing and gets no record", () => {
    fakeHerdr();
    const root = makeProject({ channels: false, manager: M });
    expect(runHook(root, sessionStart(M))).toMatchObject({ code: 0, stderr: "" });
    expect(runHook(root, prompt(M))).toMatchObject({ code: 0, stderr: "" });
    expect(fs.existsSync(recordOf(root, M))).toBe(false);
    expect(calls()).toEqual([]);
  });

  it("a session that is not a recorded manager sends nothing", () => {
    fakeHerdr();
    const root = makeProject({ manager: M2 });
    expect(runHook(root, sessionStart(W))).toMatchObject({ code: 0, stderr: "" });
    expect(runHook(root, prompt(W))).toMatchObject({ code: 0, stderr: "" });
    expect(fs.existsSync(recordOf(root, W))).toBe(false);
    expect(calls()).toEqual([]);
  });

  it("a recorded manager's SessionStart sends the hold then the exact resume argv, and records the accept", async () => {
    fakeHerdr([0]);
    const root = makeProject({ manager: M });
    const r = runHook(root, sessionStart(M));
    expect(r).toMatchObject({ code: 0, stderr: "" });
    await until(() => recordFor(root, M)?.ok === true, "the accepted record");
    expect(calls()).toEqual([holdArgv(M).join(" "), resumeArgv(M).join(" ")]);
    expect(recordFor(root, M)).toMatchObject({ attempts: 1, ok: true });
  });

  it("after /clear (a new SessionStart id) the new id is the one sent", async () => {
    fakeHerdr([0, 0]);
    const root = makeProject({ manager: M });
    runHook(root, sessionStart(M));
    await until(() => recordFor(root, M)?.ok === true, "first accept");
    setManager(root, "billing", "billing-boss", M2);
    expect(runHook(root, sessionStart(M2))).toMatchObject({ code: 0, stderr: "" });
    await until(() => recordFor(root, M2)?.ok === true, "accept after /clear");
    expect(calls().slice(2)).toEqual([holdArgv(M2).join(" "), resumeArgv(M2).join(" ")]);
    expect(calls().slice(2).join(" ")).not.toContain(M);
  });

  it("a manager recorded after its start (/maestro-manager typed by hand) is caught at its next prompt", async () => {
    fakeHerdr([0]);
    const root = makeProject({ manager: null });
    expect(runHook(root, sessionStart(M))).toMatchObject({ code: 0, stderr: "" });
    expect(fs.existsSync(recordOf(root, M))).toBe(false);
    expect(calls()).toEqual([]);
    setManager(root, "billing", "billing-boss", M);
    expect(runHook(root, prompt(M))).toMatchObject({ code: 0, stderr: "" });
    await until(() => recordFor(root, M)?.ok === true, "accept at the next prompt");
    expect(calls()).toEqual([holdArgv(M).join(" "), resumeArgv(M).join(" ")]);
  });

  it("a refusal is retried within the bound, never fails the hook, and stops after 5 attempts", async () => {
    const codes = [11, 12, 13, 14, 15];
    fakeHerdr(codes);
    const root = makeProject({ manager: M });
    const first = runHook(root, sessionStart(M));
    expect(first).toMatchObject({ code: 0, stderr: "" });
    await until(() => recordFor(root, M)?.last_error === "resume call exited 11", "refusal 1");
    for (const [attempt, code] of [
      [2, 12],
      [3, 13],
      [4, 14],
      [5, 15],
    ] as const) {
      const r = runHook(root, prompt(M));
      expect(r).toMatchObject({ code: 0, stderr: "" });
      await until(
        () =>
          recordFor(root, M)?.attempts === attempt && recordFor(root, M)?.last_error === `resume call exited ${code}`,
        `refusal ${attempt}`
      );
    }
    expect(recordFor(root, M)).toMatchObject({ attempts: 5, ok: false });
    // The sixth moment sends nothing: the claim is never written, so no call is made.
    expect(runHook(root, prompt(M))).toMatchObject({ code: 0, stderr: "" });
    expect(recordFor(root, M)).toMatchObject({ attempts: 5, ok: false });
    expect(calls()).toHaveLength(10);
    expect(calls().filter((l) => l.includes(" -- claude ")).length).toBe(5);
  });

  it("an accept on the fifth attempt stops further sends", async () => {
    fakeHerdr([11, 12, 13, 14, 0]);
    const root = makeProject({ manager: M });
    runHook(root, sessionStart(M));
    await until(() => recordFor(root, M)?.last_error === "resume call exited 11", "refusal 1");
    for (const [attempt, code] of [
      [2, 12],
      [3, 13],
      [4, 14],
    ] as const) {
      runHook(root, prompt(M));
      await until(
        () =>
          recordFor(root, M)?.attempts === attempt && recordFor(root, M)?.last_error === `resume call exited ${code}`,
        `refusal ${attempt}`
      );
    }
    runHook(root, prompt(M));
    await until(() => recordFor(root, M)?.ok === true, "fifth accept");
    expect(recordFor(root, M)).toMatchObject({ attempts: 5, ok: true });
    expect(runHook(root, prompt(M))).toMatchObject({ code: 0, stderr: "" });
    expect(calls()).toHaveLength(10);
  });

  it("a slow herdr never delays the hook", async () => {
    delay = "2";
    fakeHerdr([0]);
    const root = makeProject({ manager: M });
    const start = Date.now();
    const r = runHook(root, sessionStart(M));
    const elapsed = Date.now() - start;
    expect(r).toMatchObject({ code: 0, stderr: "" });
    expect(elapsed).toBeLessThan(1500);
    await until(() => recordFor(root, M)?.ok === true, "slow accept", 20000);
  });
});
