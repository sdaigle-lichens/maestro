// `187`: Code Mode for containerized workers. The opt-in setting and how it is read, the launch
// arguments with and without it, model alias handling, the consent keys baked into the image, the
// per-worker record, and the gates matching a REPL call.

import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { blankConfig, mergeSlice, writeConfig } from "../../src/core/config.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import {
  CODE_MODE_ENV,
  claudeJsonFor,
  resolveCodeModeModel,
  resolveWorkerCodeMode,
  workerRunArgs,
} from "../../src/core/worker-runtime.js";
import { addWorker, createEpic, currentLaunchSettings, readEpicState, recordedWorker } from "../../src/core/epics.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { approvalGuardHit, type ApprovalGuardDirs } from "../../src/core/approval-guard.js";
import { checkChannelWrite } from "../../src/core/channel-write-guard.js";
import { APPROVAL_GUARD_MATCHER, CHANNEL_GUARD_MATCHER } from "../../src/core/install.js";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});
const mk = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "code-mode-187-"));
  dirs.push(d);
  return d;
};

const cfg = (extra: Partial<MaestroConfigV3>): MaestroConfigV3 => ({ ...blankConfig(), ...extra });

describe("resolveWorkerCodeMode", () => {
  it("is on only for docker with boolean true", () => {
    expect(resolveWorkerCodeMode(cfg({ worker_runtime: "docker", worker_code_mode: true }))).toBe(true);
    expect(resolveWorkerCodeMode(cfg({ worker_code_mode: true }))).toBe(false);
    expect(resolveWorkerCodeMode(cfg({ worker_runtime: "docker" }))).toBe(false);
    expect(
      resolveWorkerCodeMode(cfg({ worker_runtime: "docker", worker_code_mode: "true" as unknown as boolean }))
    ).toBe(false);
    expect(resolveWorkerCodeMode(null)).toBe(false);
  });
});

describe("the worker-runtime slice keeps worker_code_mode", () => {
  it("writes true, omitted keeps it, false removes it, host removes it", () => {
    const base = cfg({ worker_runtime: "docker" });
    const on = mergeSlice(base, {
      sliceType: "worker-runtime",
      slice: { worker_runtime: "docker", worker_code_mode: true },
    });
    expect(on.worker_code_mode).toBe(true);
    const kept = mergeSlice(on, { sliceType: "worker-runtime", slice: { worker_runtime: "docker" } });
    expect(kept.worker_code_mode).toBe(true);
    const off = mergeSlice(on, {
      sliceType: "worker-runtime",
      slice: { worker_runtime: "docker", worker_code_mode: false },
    });
    expect("worker_code_mode" in off).toBe(false);
    const host = mergeSlice(on, {
      sliceType: "worker-runtime",
      slice: { worker_runtime: "host", worker_code_mode: true },
    });
    expect("worker_code_mode" in host).toBe(false);
  });
});

describe("workerRunArgs", () => {
  const base = { tag: "img:1", name: "e1-187", taskRel: ".claude/maestro-tasks/187-x.md", repoRoot: "/r", mounts: [] };

  it("passes the Code Mode env only when on, and is otherwise unchanged", () => {
    const off = workerRunArgs(base);
    expect(off.join(" ")).not.toContain(CODE_MODE_ENV);
    expect(workerRunArgs({ ...base, codeMode: false })).toEqual(off);
    const on = workerRunArgs({ ...base, codeMode: true });
    expect(on).toContain(`${CODE_MODE_ENV}=1`);
    // removing the pair gives exactly the off launch
    const i = on.indexOf(`${CODE_MODE_ENV}=1`);
    expect([...on.slice(0, i - 1), ...on.slice(i + 1)]).toEqual(off);
  });
});

describe("resolveCodeModeModel", () => {
  it("leaves no model alone and passes a full id through", () => {
    expect(resolveCodeModeModel(undefined)).toEqual({ ok: true, model: undefined });
    expect(resolveCodeModeModel("claude-opus-5-5")).toEqual({ ok: true, model: "claude-opus-5-5" });
  });
  it("resolves a family alias, keeping a [1m] suffix", () => {
    expect(resolveCodeModeModel("sonnet")).toEqual({ ok: true, model: "claude-sonnet-5-5" });
    expect(resolveCodeModeModel("opus")).toEqual({ ok: true, model: "claude-opus-5-5" });
    expect(resolveCodeModeModel("opus[1m]")).toEqual({ ok: true, model: "claude-opus-5-5[1m]" });
  });
  it("refuses anything else with a message naming the fix", () => {
    const r = resolveCodeModeModel("opusplan");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain("worker_model");
      expect(r.message).toContain("worker_code_mode");
    }
  });
});

describe("the image carries the Code Mode consent", () => {
  it("pre-fills both caveat keys", () => {
    const parsed = JSON.parse(claudeJsonFor("/proj")) as Record<string, unknown>;
    expect(parsed.codeModeCaveatsAcceptedV1).toBe(true);
    expect(parsed.codeModeAutoModeCaveatAcceptedV1).toBe(true);
  });
});

describe("the per-worker record", () => {
  it("records code_mode at launch and keeps it after the config changes", () => {
    const root = mk();
    writeConfig(root, cfg({ worker_runtime: "docker", worker_code_mode: true }));
    const task = "001-a.md";
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", task), "# a\n");
    createEpic(root, "e1");
    setTaskEpic(root, [task], "e1");
    expect(currentLaunchSettings(root).code_mode).toBe(true);
    addWorker(root, "e1", "w1", task);
    writeConfig(root, cfg({ worker_runtime: "docker" }));
    addWorker(root, "e1", "w1", task);
    expect(readEpicState(root, "e1")!.workers[0]!.code_mode).toBe(true);
    expect(recordedWorker(root, task)?.code_mode).toBe(true);
  });
});

describe("the gates match REPL", () => {
  const U: ApprovalGuardDirs = {
    home: "/home/u187",
    approvals: "/home/u187/.config/maestro/approvals",
    keys: "/home/u187/.config/maestro/keys",
  };
  const judge = (code: unknown) => approvalGuardHit("REPL", { code }, U.home, U);

  it("registers REPL on both guards", () => {
    expect(APPROVAL_GUARD_MATCHER.split("|")).toContain("REPL");
    expect(CHANNEL_GUARD_MATCHER.split("|")).toContain("REPL");
  });
  it("judges REPL code text like a command", () => {
    expect(judge("const k = fs.readFileSync('/home/u187/.config/maestro/keys/a')")).toBe("key");
    expect(judge("fs.writeFileSync('/home/u187/.config/maestro/approvals/x.json', '{}')")).toBe("record");
    expect(judge("console.log(1 + 1)")).toBeNull();
  });
  it("denies a REPL call for a confined agent", () => {
    const r = checkChannelWrite({
      cwd: "/p",
      agentType: "reviewer",
      toolName: "REPL",
      toolInput: { code: "fs.writeFileSync('/p/a.txt', 'x')" },
    });
    expect(r.allow).toBe(false);
    const free = checkChannelWrite({
      cwd: "/p",
      agentType: "backend",
      toolName: "REPL",
      toolInput: { code: "fs.writeFileSync('/p/a.txt', 'x')" },
    });
    expect(free.allow).toBe(true);
  });
  it("denies a confined agent a stream write, an 'w' open and code it cannot judge", () => {
    for (const code of [
      "fs.createWriteStream('/p/a.txt')",
      "fs.openSync('/p/a.txt', 'w')",
      "fs.writeFileSync(path.join(os.homedir(), 'x'), '1')",
      "eval(atob('Zm9v'))",
    ]) {
      for (const agentType of ["reviewer", "refactor"]) {
        const v = checkChannelWrite({ cwd: "/p", agentType, toolName: "REPL", toolInput: { code } });
        expect(v.allow, `${agentType}: ${code}`).toBe(false);
      }
      const free = checkChannelWrite({ cwd: "/p", agentType: "backend", toolName: "REPL", toolInput: { code } });
      expect(free.allow, code).toBe(true);
    }
  });
  it("judges the folded spellings the approval guard resolves", () => {
    expect(judge("fs.readFileSync(path.join(os.homedir(), '.config', 'maestro', 'keys', 'k'))")).toBe("key");
    expect(judge("fs.writeFileSync('/home/u187/.config/maestro/appro' + 'vals/x.json', '{}')")).toBe("record");
    expect(judge("fs.writeFileSync(path.join(os.homedir(), 'x'), '1')")).toBe("dynamic");
    expect(judge("fs.readFileSync(path.join(os.homedir(), 'x'))")).toBeNull();
  });
  it("lets a benign REPL snippet pass both gates untouched", () => {
    const benign = [
      "console.log(1)",
      "const t = fs.readFileSync('/p/src/a.ts', 'utf8'); console.log(t.split('\\n').map((l) => l.trim()).length)",
      "const files = fs.readdirSync('/p'); files.filter((f) => f.endsWith('.ts'))",
    ];
    for (const code of benign) {
      expect(judge(code), code).toBeNull();
      for (const agentType of ["reviewer", "refactor", "backend"]) {
        const v = checkChannelWrite({ cwd: "/p", agentType, toolName: "REPL", toolInput: { code } });
        expect(v.allow, `${agentType}: ${code}`).toBe(true);
      }
      const meeting = checkChannelWrite({
        cwd: "/p",
        agentType: "backend",
        toolName: "REPL",
        toolInput: { code },
        meetingDir: "/p/.claude/meetings/m",
      });
      expect(meeting.allow, `meeting: ${code}`).toBe(true);
    }
  });
});
