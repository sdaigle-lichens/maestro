// `336`: the hook texts and handoff seeds cut for a shorter SubagentStart context. Three things must
// survive the cut: (1) a project still holding a pre-336 default seed (a store row, or an untracked
// project file) is brought to the new text by the real sync path, through PRIOR_SEEDS, including the
// new first PRIOR_SEEDS entry for infra/test; (2) every write-guard denial still names what to do
// instead; (3) the shorter SubagentStart output still carries each actionable piece. Real modules,
// real installed hook script; nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { SEED_HANDOFFS, PRIOR_SEEDS } from "../../src/core/handoff-seeds.js";
import { readHandoffDefault, writeHandoffDefault } from "../../src/core/handoff-defaults.js";
import { syncProjectHandoffs, handoffFilePath } from "../../src/core/handoff-sync.js";
import { readConfig, writeConfig } from "../../src/core/config.js";
import { checkChannelWrite } from "../../src/core/channel-write-guard.js";
import { checkWorktreeWrite, MAIN_CHECKOUT_SHARED_DIRS } from "../../src/core/worktree-write-guard.js";
import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { defaultish } from "./fixtures/configs.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

let tmp: string;
let dbPath: string;
let projectRoot: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-336-")));
  dbPath = path.join(tmp, "handoff-defaults.sqlite");
  projectRoot = path.join(tmp, "project");
  fs.mkdirSync(projectRoot, { recursive: true });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

// The pre-336 bodies are PRIOR_SEEDS' first entry for each pair: 336 put the superseded text there.
const UPGRADED = ["backend/test", "frontend/test", "mobile/test", "infra/test"];

/** infra -> test wired in place of backend -> test: the one route the default fixture lacks. */
function infraConfig() {
  const text = JSON.stringify(defaultish).replace(/"backend"/g, '"infra"');
  return JSON.parse(text) as typeof defaultish;
}

const handoffRead = (id: string) => {
  const [sender, receiver] = id.split("/");
  return fs.readFileSync(path.join(projectRoot, ".claude", "handoffs", sender, `${receiver}.md`), "utf8");
};

describe("336: the shorter seeds supersede every pre-336 default", () => {
  it.each(UPGRADED)("%s: the pre-336 body is the first recorded prior and the new body is shorter", (id) => {
    // 438 prepended the pre-438 body, so the pre-336 body is the second prior.
    const old = PRIOR_SEEDS[id][1];
    const current = SEED_HANDOFFS[id];
    expect(old).toContain("never a test framework, runner or structure to create");
    expect(current).not.toContain("never a test framework, runner or structure to create");
    expect(current).toContain("or a new framework");
    expect(current.replace(/,\n {2}"brokenTests": [^\n]*/, "").length).toBeLessThan(old.length);
    expect(PRIOR_SEEDS[id]).not.toContain(current);
  });

  it("infra/test has the pre-438 and the pre-336 bodies as priors, and the current body keeps its test-hint shape", () => {
    expect(PRIOR_SEEDS["infra/test"]).toHaveLength(2);
    expect(PRIOR_SEEDS["infra/test"][1]).toContain("never a test framework, runner or structure to create");
    const current = SEED_HANDOFFS["infra/test"];
    for (const key of ['"hintsOnly"', '"behaviors"', '"notHandled"', '"partialRequest"', '"preHandoffChecks"']) {
      expect(current).toContain(key);
    }
    expect(current).toContain("'none: no tests for this part yet'");
  });
});

describe("336: a project holding an old default seed is upgraded by the real sync path", () => {
  it.each(UPGRADED)("%s: a store row with the pre-336 body moves to the new text, once", (id) => {
    writeHandoffDefault(id, PRIOR_SEEDS[id][0], dbPath); // 1 seeded -> 2 written
    const upgraded = readHandoffDefault(id, dbPath)!;
    expect(upgraded.content).toBe(SEED_HANDOFFS[id]);
    expect(upgraded.version).toBe(3);
    expect(readHandoffDefault(id, dbPath)!.version).toBe(3); // idempotent
  });

  it("the store's pre-336 infra/test row reaches the project file through syncProjectHandoffs", () => {
    writeConfig(projectRoot, infraConfig());
    writeHandoffDefault("infra/test", PRIOR_SEEDS["infra/test"][0], dbPath);
    const summary = syncProjectHandoffs(projectRoot, dbPath);
    expect(summary.materialized).toContain("infra/test");
    expect(handoffRead("infra/test")).toBe(SEED_HANDOFFS["infra/test"]);
    expect(readConfig(projectRoot)!.handoffs!["infra/test"].syncedFrom!.version).toBe(3);
  });

  it("an untracked project file holding the pre-336 infra/test body is adopted and brought to the new text", () => {
    writeConfig(projectRoot, infraConfig());
    fs.mkdirSync(path.dirname(handoffFilePath(projectRoot, "infra/test")), { recursive: true });
    fs.writeFileSync(handoffFilePath(projectRoot, "infra/test"), PRIOR_SEEDS["infra/test"][0]);

    const summary = syncProjectHandoffs(projectRoot, dbPath);
    expect(summary.adopted).toContain("infra/test");
    expect(handoffRead("infra/test")).toBe(SEED_HANDOFFS["infra/test"]);
    expect(readConfig(projectRoot)!.handoffs!["infra/test"].syncedFrom!.version).toBe(1);
    // Second pass: now current, nothing to do.
    expect(syncProjectHandoffs(projectRoot, dbPath).unchanged).toContain("infra/test");
  });

  it("an untracked project file holding the pre-336 backend/test body is adopted and brought to the new text", () => {
    writeConfig(projectRoot, defaultish);
    fs.mkdirSync(path.dirname(handoffFilePath(projectRoot, "backend/test")), { recursive: true });
    fs.writeFileSync(handoffFilePath(projectRoot, "backend/test"), PRIOR_SEEDS["backend/test"][0]);

    expect(syncProjectHandoffs(projectRoot, dbPath).adopted).toContain("backend/test");
    expect(handoffRead("backend/test")).toBe(SEED_HANDOFFS["backend/test"]);
  });

  it("a pre-336 body the user extended is not adopted and stays exactly as the user left it", () => {
    writeConfig(projectRoot, infraConfig());
    const edited = PRIOR_SEEDS["infra/test"][0] + "\nmy own rule\n";
    fs.mkdirSync(path.dirname(handoffFilePath(projectRoot, "infra/test")), { recursive: true });
    fs.writeFileSync(handoffFilePath(projectRoot, "infra/test"), edited);

    const summary = syncProjectHandoffs(projectRoot, dbPath);
    expect(summary.adopted).not.toContain("infra/test");
    expect(handoffRead("infra/test")).toBe(edited);
  });
});

describe("336: every cut write-guard denial still names what to do instead", () => {
  const SCOPE = "task-045";
  const OTHER = "task-048";
  let root: string;
  let main: string;
  let wt: string;

  beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-336-guard-")));
    main = path.join(root, "main");
    wt = path.join(root, "wt");
    for (const d of [path.join(main, "src"), path.join(main, ".claude", "channels"), path.join(wt, "src")]) {
      fs.mkdirSync(d, { recursive: true });
    }
  });
  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  const channel = (agentType: string, file: string, extra: Record<string, unknown> = {}) =>
    checkChannelWrite({
      cwd: main,
      agentType,
      toolName: "Write",
      toolInput: { file_path: file },
      channelScope: SCOPE,
      ...extra,
    });

  it("a meeting participant is told to write its round file", () => {
    const meetingDir = path.join(main, ".claude", "maestro_sessions", "sess-336", "meeting");
    fs.mkdirSync(meetingDir, { recursive: true });
    const v = channel("backend", path.join(main, "src", "x.ts"), { meetingDir });
    expect(v.allow).toBe(false);
    if (v.allow) return;
    expect(v.reason).toContain("your round file");
    expect(v.reason).toContain(meetingDir);
    expect(channel("backend", path.join(meetingDir, "round.md"), { meetingDir }).allow).toBe(true);
  });

  it("a confined reviewer is told to report in its final message and delegate edits", () => {
    const v = channel("reviewer", path.join(main, "src", "x.ts"));
    expect(v.allow).toBe(false);
    if (v.allow) return;
    expect(v.reason).toContain("Report findings in your final message");
    expect(v.reason).toContain("delegate edits to the responsible agent");
    expect(v.reason).toContain(`.claude/channels/${SCOPE}/`);
  });

  it("a confined refactor writing another task's lane is pointed at its own scope path", () => {
    const v = channel("refactor", path.join(main, ".claude", "channels", OTHER, "scribe", "refactor.1.md"));
    expect(v.allow).toBe(false);
    if (v.allow) return;
    expect(v.reason).toContain(`.claude/channels/${SCOPE}/`);
    expect(v.reason).toContain("another scope");
    expect(channel("refactor", path.join(main, ".claude", "channels", SCOPE, "scribe", "refactor.1.md")).allow).toBe(
      true
    );
  });

  it("a worktree session writing an absolute main-checkout path is told the same relative path under its worktree", () => {
    const raw = path.join(main, "src", "x.ts");
    const v = checkWorktreeWrite({
      cwd: wt,
      toolName: "Write",
      toolInput: { file_path: raw },
      worktree: { path: wt, main_root: main },
      channelScope: SCOPE,
    });
    expect(v.allow).toBe(false);
    if (v.allow) return;
    expect(v.reason).toContain(`Write the same relative path under ${wt} instead`);
    for (const d of MAIN_CHECKOUT_SHARED_DIRS) expect(v.reason).toContain(`.claude/${d}/`);
  });

  it("a worktree session writing a relative path that resolves into the main checkout is refused the same way", () => {
    const v = checkWorktreeWrite({
      cwd: main,
      toolName: "Edit",
      toolInput: { file_path: "src/x.ts" },
      worktree: { path: wt, main_root: main },
      channelScope: SCOPE,
    });
    expect(v.allow).toBe(false);
    if (v.allow) return;
    expect(v.reason).toContain(`Write the same relative path under ${wt} instead`);
  });

  it("a worktree session writing another channel scope is told its own scope path", () => {
    const v = checkWorktreeWrite({
      cwd: wt,
      toolName: "Write",
      toolInput: { file_path: path.join(wt, ".claude", "channels", OTHER, "scribe", "x.1.md") },
      worktree: { path: wt, main_root: main },
      channelScope: SCOPE,
    });
    expect(v.allow).toBe(false);
    if (v.allow) return;
    expect(v.reason).toContain("another channel scope");
    expect(v.reason).toContain(`.claude/channels/${SCOPE}/`);
  });

  it("a worktree session writing inside its own worktree is still allowed", () => {
    expect(
      checkWorktreeWrite({
        cwd: wt,
        toolName: "Write",
        toolInput: { file_path: path.join(wt, "src", "x.ts") },
        worktree: { path: wt, main_root: main },
        channelScope: SCOPE,
      }).allow
    ).toBe(true);
  });
});

describe("336: the shorter SubagentStart context keeps each actionable piece", () => {
  it("routes, channel file, the payload shape printed once, and the verdict contract are all present", async () => {
    const root = path.join(tmp, "p");
    fs.mkdirSync(root);
    execFileSync("git", ["init", "-q"], { cwd: root });
    writeConfig(root, defaultish);
    await installRuntime(root, PLUGIN_ROOT, path.join(tmp, "r.sqlite"), path.join(tmp, "pt.sqlite"), dbPath);

    const r = runScript([path.join(root, ".claude", "scripts", "maestro-inject-agent-context.cjs")], {
      input: JSON.stringify({ cwd: root, agent_type: "backend" }),
      encoding: "utf8",
      env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: "sess-336-ctx" }),
    });
    expect(r.status).toBe(0);
    const context = JSON.parse(r.stdout).hookSpecificOutput.additionalContext as string;

    // The route: which verdict routes where, and the channel file the payload goes to.
    expect(context).toContain("`HANDOFF: success` — the success path (routes to `test`).");
    expect(context).toMatch(
      /Route `HANDOFF: success` → `test` — write this to `\.claude\/channels\/[^`]+\/test\/backend\.1\.md`:/
    );
    // The payload shape, printed once, with its partialRequest field.
    expect(context.split("Implementer hints, not the test scope").length - 1).toBe(1);
    expect(context).toContain('"partialRequest"');
    // The report format and the channel scope for the skill-gap report.
    expect(context).toContain("Mandatory output format for the `backend` agent");
    expect(context).toContain("Channel scope for this session: `session-sess-336`");
    expect(context).toContain("scribe/backend.1.md");
    // The skill lists and the verdict contract.
    expect(context).toContain("expressjs");
    expect(context).toContain("Your verdict and HANDOFF line must agree");
    expect(context.length).toBeLessThan(10_000);
  });
});
