// `355` Part 2 through the REAL installed launcher and epic CLI: a launch refused before the container starts
// writes one `launch-failed` inbox entry; reports, show, ack, orphan recovery, the channel server's watch and its
// instruction string see it. The token is absent on purpose for the refusal (its reason is `token`, the first
// setup check), and a docker stub on PATH records calls; nothing real starts. HOME is a temp folder and
// CLAUDE_CODE_SESSION_ID is never passed.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SCRIPTS = path.join(PLUGIN_ROOT, "scripts");
const LAUNCHER = ".claude/scripts/maestro-worker-runtime.cjs";
const EPIC = ".claude/scripts/maestro-epic.cjs";
const STATUS = ".claude/scripts/maestro-task-status.cjs";
// The characters cap base is defined once, in maestro-manager-size-bases.json (beside this file).
const BASE_SKILL_COMMIT: string = JSON.parse(
  fs.readFileSync(path.join(here, "maestro-manager-size-bases.json"), "utf8")
).characters;

let tmp: string;
let home: string;
let bin: string;
let root: string;
const children: ChildProcessWithoutNullStreams[] = [];

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-355-lf-"));
  home = path.join(tmp, "home");
  bin = path.join(tmp, "bin");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, "claude"), '#!/bin/sh\necho "2.1.322 (Claude Code)"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(bin, "docker"), '#!/bin/sh\necho "$*" >> "$DOCKER_LOG"\nexit 1\n', { mode: 0o755 });
  root = await project();
});

afterEach(() => {
  for (const c of children.splice(0)) c.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
});

async function project(): Promise<string> {
  const dest = path.join(tmp, "p");
  await fromTemplate("installed-355-launch-failed", dest, async (r) => {
    execFileSync("git", ["init", "-q", "-b", "main"], { cwd: r });
    execFileSync("git", ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"], { cwd: r });
    writeConfig(r, {
      ...defaultish,
      worker_runtime: "docker",
      start_skills: { maestro: [], to_maestro_tasks: [], maestro_manager: [] },
      end_skills: { maestro: [], maestro_manager: ["sweep"] },
    } as typeof defaultish);
    await installRuntime(
      r,
      PLUGIN_ROOT,
      path.join(path.dirname(r), "report-defaults.sqlite"),
      path.join(path.dirname(r), "project-tags.sqlite"),
      path.join(path.dirname(r), "handoff-defaults.sqlite")
    );
    const td = path.join(r, ".claude", "maestro-tasks");
    fs.mkdirSync(td, { recursive: true });
    fs.writeFileSync(path.join(td, "001-a.md"), "# a\n\n## Blocked by\n\nNone\n");
    expect(script(r, STATUS, ["sync"]).code).toBe(0);
    expect(script(r, EPIC, ["create", "e1", "--manager", "boss"]).code).toBe(0);
    expect(script(r, EPIC, ["link", "e1", "001-a.md"]).code).toBe(0);
  });
  return dest;
}

function env(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    HOME: home,
    TMPDIR: tmp,
    CLAUDE_PROJECT_DIR: root,
    DOCKER_LOG: path.join(tmp, "docker.log"),
    ...extra,
  };
}

function script(r: string, name: string, args: string[], extra: Record<string, string> = {}) {
  const res = runScript([path.join(r, name), ...args], { encoding: "utf8", cwd: r, env: env(extra) });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

const launch = () => script(root, LAUNCHER, ["run", "--name", "e1-001", ".claude/maestro-tasks/001-a.md"]);
const epic = (args: string[]) => script(root, EPIC, args);
const inboxDir = () => path.join(root, ".claude", "epics", "e1", "inbox");
const inboxNames = () => (fs.existsSync(inboxDir()) ? fs.readdirSync(inboxDir()).sort() : []);
const statePath = () => path.join(root, ".claude", "epics", "e1", "state.json");

describe("a launch refused before the container starts (355)", () => {
  it("writes one launch-failed entry with the reason, the printed message, remove-worker and the relaunch", () => {
    const r = launch();
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain("launch-failed f001");
    expect(inboxNames()).toEqual(["f001-001-a.md"]);
    const text = fs.readFileSync(path.join(inboxDir(), "f001-001-a.md"), "utf8");
    expect(text).toContain("- Reason: token");
    expect(text).toContain("- Worker: e1-001");
    expect(text).toContain("no worker token");
    expect(text).toContain(`remove-worker e1 "e1-001"`);
    expect(text).toContain(
      "relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'e1-001' '.claude/maestro-tasks/001-a.md'"
    );
    expect(text).toContain("ack e1 f001");
  });

  it("a second identical refusal adds no entry while the first is unacknowledged", () => {
    launch();
    const again = launch();
    expect(again.stderr).toContain("already waits");
    expect(again.stderr).toContain("f001");
    expect(inboxNames()).toEqual(["f001-001-a.md"]);
  });

  it("after the entry is acknowledged, the next identical refusal writes f002", () => {
    launch();
    expect(epic(["ack", "e1", "f001"]).code).toBe(0);
    launch();
    expect(inboxNames()).toEqual(["f001-001-a.md", "f002-001-a.md"]);
  });

  it("is never a report: the epic's report list and the done-report view do not count it", () => {
    launch();
    const show = epic(["show", "e1", "--json"]);
    expect(show.code).toBe(0);
    expect(show.stdout).not.toContain('"kind":"report"');
  });
});

describe("reports, show, ack and orphan recovery see the entry (355)", () => {
  it("reports lists it with its recovery; show counts it; ack clears it", () => {
    launch();
    const listed = epic(["reports", "e1"]);
    expect(listed.code).toBe(0);
    expect(listed.stdout).toContain("f001");
    expect(listed.stdout).toContain("launch failed for 001-a.md");
    expect(listed.stdout).toContain('remove-worker e1 "e1-001"');
    expect(epic(["show", "e1"]).stdout).toContain("unacknowledged reports, notes and review requests (1)");
    expect(epic(["ack", "e1", "f001"]).code).toBe(0);
    expect(epic(["reports", "e1"]).stdout).not.toContain("f001");
    expect(epic(["show", "e1"]).stdout).not.toContain("launch failed");
  });

  it("orphan recovery finds the f file when state.json has dropped its log entry", () => {
    launch();
    const state = JSON.parse(fs.readFileSync(statePath(), "utf8")) as { log: Array<{ kind: string }> };
    state.log = state.log.filter((e) => e.kind !== "launch-failed");
    fs.writeFileSync(statePath(), JSON.stringify(state, null, 2));
    const listed = epic(["reports", "e1"]);
    expect(listed.stdout).toContain("f001");
    expect(listed.stdout).toContain("launch failed");
  });
});

describe("the channel server names the kind and goes quiet after ack (355)", () => {
  type Msg = { id?: number; method?: string; params?: any; result?: any };

  function start() {
    const child = spawn("node", [path.join(SCRIPTS, "maestro-epic-channel.cjs")], {
      cwd: root,
      env: env({ MAESTRO_CHANNEL_POLL_MS: "100", MAESTRO_CHANNEL_FLAG: "on" }),
      stdio: ["pipe", "pipe", "pipe"],
    });
    children.push(child);
    const out: Msg[] = [];
    let buf = "";
    child.stdout.on("data", (d: Buffer) => {
      buf += d.toString();
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        if (line.trim()) out.push(JSON.parse(line) as Msg);
      }
    });
    let next = 1;
    const call = async (method: string, params: object) => {
      const id = next++;
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      await until(() => out.some((m) => m.id === id));
      return out.find((m) => m.id === id) as Msg;
    };
    return { child, call };
  }

  it("the instruction string names launch-failed, and watch_epic announces the entry until it is acked", async () => {
    launch();
    const s = start();
    const init = await s.call("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "t", version: "0" },
    });
    expect(init.result.instructions).toContain('kind="report|note|review|question|launch-failed"');
    s.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
    const first = await s.call("tools/call", { name: "watch_epic", arguments: { slug: "e1" } });
    const text = String(first.result.content[0].text);
    expect(text).toContain("launch failure f001");
    expect(text).toContain("f001");
    expect(epic(["ack", "e1", "f001"]).code).toBe(0);
    const second = await s.call("tools/call", { name: "watch_epic", arguments: { slug: "e1" } });
    expect(String(second.result.content[0].text)).not.toContain("f001");
  });
});

describe("the manager skill does not grow (355)", () => {
  it("SKILL.md is no longer than at the base commit", () => {
    const now = fs.readFileSync(path.join(PLUGIN_ROOT, "skills", "maestro-manager", "SKILL.md"), "utf8");
    const base = execFileSync("git", ["show", `${BASE_SKILL_COMMIT}:plugins/maestro/skills/maestro-manager/SKILL.md`], {
      cwd: PLUGIN_ROOT,
      encoding: "utf8",
    });
    expect(
      now.length,
      `maestro-manager SKILL.md character cap: ${base.length} (BASE_SKILL_COMMIT ${BASE_SKILL_COMMIT.slice(0, 8)}); ` +
        `now ${now.length}; headroom ${base.length - now.length}. See .claude/rules/maestro-manager-size-caps.md`
    ).toBeLessThanOrEqual(base.length);
  });
});

async function until(fn: () => boolean, ms = 5000): Promise<boolean> {
  for (let t = 0; t < ms; t += 25) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return false;
}
