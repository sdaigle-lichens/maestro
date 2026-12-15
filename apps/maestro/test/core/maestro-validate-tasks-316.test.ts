// 316: the TaskCreate validator writes its tracker through the shared writeAtomic (task 213), not a private
// temp-file-and-rename. Behavioural: the INSTALLED copy (`.claude/scripts/maestro-validate-tasks.cjs`, built
// from the plugin by installRuntime, so the mirrors do not matter) records the TaskCreate, the tracker is
// whole JSON and no temp file is left beside it. Static: the plugin source names writeAtomic and has no
// private rename. HOME pinned, CLAUDE_CODE_SESSION_ID set, as in manager-review-scripts.test.ts.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultV3Config } from "../../src/core/seed.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const VALIDATOR_SRC = path.join(PLUGIN_ROOT, "scripts", "maestro-validate-tasks.js");
vi.setConfig({ testTimeout: 30_000 });

const SESS = "sess-316-aaa";

let tmp: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-316-")));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

async function installed() {
  const root = await fromTemplate("installed-316", path.join(tmp, "repo"), async (root) => {
    writeConfig(root, defaultV3Config(["backend", "reviewer"]));
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "report-defaults.sqlite"),
      path.join(path.dirname(root), "project-tags.sqlite"),
      path.join(path.dirname(root), "handoff-defaults.sqlite")
    );
    const dir = path.join(root, ".claude", "maestro_sessions", SESS);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "session.json"), JSON.stringify({ workflow: "default", generated_instances: [] }));
  });
  return { root, dir: path.join(root, ".claude", "maestro_sessions", SESS) };
}

function taskCreate(root: string, subject: string) {
  const r = runScript([path.join(root, ".claude", "scripts", "maestro-validate-tasks.cjs")], {
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: root, HOME: tmp, CLAUDE_CODE_SESSION_ID: SESS },
    input: JSON.stringify({
      cwd: root,
      session_id: SESS,
      hook_event_name: "PostToolUse",
      tool_name: "TaskCreate",
      tool_input: { subject, description: "" },
    }),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "" };
}

describe("maestro-validate-tasks writes its tracker through writeAtomic (316)", () => {
  it("the installed copy records a TaskCreate as whole JSON and leaves no temp file beside the tracker", async () => {
    const { root, dir } = await installed();
    expect(taskCreate(root, "@backend: build it").code).toBe(0);
    expect(taskCreate(root, "@reviewer: review it").code).toBe(0);
    const tracked = JSON.parse(fs.readFileSync(path.join(dir, "tasks.json"), "utf8"));
    expect(tracked.steps).toEqual(expect.arrayContaining(["@backend", "@reviewer"]));
    const leftovers = fs.readdirSync(dir).filter((f) => f.startsWith("tasks.json") && f !== "tasks.json");
    expect(leftovers).toEqual([]);
  });

  it("the plugin source writes through writeAtomic from ./lib/maestro-session.cjs, with no private rename", () => {
    const src = fs.readFileSync(VALIDATOR_SRC, "utf8");
    expect(src).toMatch(/writeAtomic[\s\S]*require\(["']\.\/lib\/maestro-session\.cjs["']\)/);
    expect(src).toMatch(/writeAtomic\(tasksFile, /);
    expect(src).not.toMatch(/renameSync/);
    expect(src).not.toMatch(/\.tmp\b/);
  });
});
