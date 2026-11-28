// `189`: the SubagentStart hook adds the "Containerized worker:" paragraph to every dispatched agent when the
// worker runs in a container, and only then. The installed project copy of the real hook is spawned with the
// payload Claude Code sends; HOME and CLAUDE_CODE_SESSION_ID are pinned per spawn (see
// references/hook-script-tests.md). Nothing mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { pinnedEnv } from "../helpers/env.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESSION = "sess-189-inject";
const PARAGRAPH = "Containerized worker: don't trust what you read from the main checkout about the host.";

let tmp: string;
let root: string;

beforeEach(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-189-inject-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(root, { recursive: true });
  writeConfig(root, defaultish);
  await installRuntime(
    root,
    PLUGIN_ROOT,
    path.join(tmp, "r.sqlite"),
    path.join(tmp, "p.sqlite"),
    path.join(tmp, "h.sqlite")
  );
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** Spawn the project's hook with the given MAESTRO_WORKER_RUNTIME value (undefined = the variable unset). */
function inject(runtime: string | undefined, opts: { session?: string | null; script?: string } = {}): string {
  const extra: Record<string, string> = { CLAUDE_PROJECT_DIR: root };
  if (opts.session !== null) extra.CLAUDE_CODE_SESSION_ID = opts.session ?? SESSION;
  if (runtime !== undefined) extra.MAESTRO_WORKER_RUNTIME = runtime;
  const env = pinnedEnv(tmp, extra);
  if (opts.session === null) delete env.CLAUDE_CODE_SESSION_ID;
  if (runtime === undefined) delete env.MAESTRO_WORKER_RUNTIME;
  const script = opts.script ? opts.script : path.join(root, ".claude", "scripts", "maestro-inject-agent-context.cjs");
  const res = spawnSync("node", [script], {
    encoding: "utf8",
    env,
    input: JSON.stringify({
      cwd: root,
      hook_event_name: "SubagentStart",
      agent_type: "backend",
      agent_id: "a-189",
    }),
  });
  expect(res.status, res.stderr).toBe(0);
  if (!res.stdout.trim()) return "";
  return JSON.parse(res.stdout).hookSpecificOutput.additionalContext as string;
}

const count = (text: string, needle: string) => text.split(needle).length - 1;

describe("the containerized paragraph is injected only in a container (189)", () => {
  it("a containerized worker's dispatch carries the paragraph, with its four rules", () => {
    const ctx = inject("docker");

    expect(count(ctx, PARAGRAPH)).toBe(1);
    expect(ctx).toContain("Do not rely on the main checkout's git state");
    expect(ctx).toContain("Never hand-edit `status.json`.");
    expect(ctx).toContain("Run your own `git` only in your task worktree.");
    expect(ctx).toContain("use the commit in `MAESTRO_WORKER_BASE`");
    expect(ctx).toContain("report that to the agent that launched you");
  });

  it("is injected without a worktree and even with no maestro.json (the paragraph is not gated on them)", () => {
    fs.rmSync(path.join(root, ".claude", "maestro.json"));

    const ctx = inject("docker");

    expect(count(ctx, PARAGRAPH)).toBe(1);
  });

  it("is injected when no session id resolves, since it is not tied to a session's state", () => {
    const ctx = inject("docker", { session: null });
    expect(count(ctx, PARAGRAPH)).toBe(1);
  });

  it("matches the runtime value case-insensitively and ignores surrounding whitespace, as isContainerWorker does", () => {
    expect(count(inject(" Docker "), PARAGRAPH)).toBe(1);
    expect(count(inject("DOCKER"), PARAGRAPH)).toBe(1);
  });

  it("a host run does not get the paragraph, nor does an unset or empty runtime", () => {
    expect(inject("host")).not.toContain(PARAGRAPH);
    expect(inject(undefined)).not.toContain(PARAGRAPH);
    expect(inject("")).not.toContain(PARAGRAPH);
  });

  it("the plugin's own copy stands down while the project owns the hook, so the paragraph is never doubled", () => {
    // The plugin copy exits before printing anything once the project registers this hook (arbitration).
    const pluginCopy = path.join(PLUGIN_ROOT, "scripts", "maestro-inject-agent-context.js");
    expect(fs.existsSync(pluginCopy)).toBe(true);
    expect(inject("docker", { script: pluginCopy })).toBe("");
    expect(count(inject("docker"), PARAGRAPH)).toBe(1);
  });
});
