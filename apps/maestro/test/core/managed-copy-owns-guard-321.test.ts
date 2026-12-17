// `321`: the in-process half of the Docker guard stand-down. `managedCopyOwnsGuard` decides whether a
// plugin guard's copy may stand down; every branch that cannot POSITIVELY prove the read-only managed copy
// runs must answer false, so the guard runs. The spawned half (the real plugin scripts under a fixture
// managed file) is in guard-once-321.test.ts. The managed file is passed in by path here, because the real
// one is fixed at /etc/claude-code/managed-settings.json.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { managedCopyOwnsGuard } from "../../src/core/hook-arbitration.js";

const PLUGIN_SCRIPT = path.join(__dirname, "../../../../plugins/maestro/scripts/maestro-approval-guard.js");
const LIB_SRC = path.join(__dirname, "../../../../plugins/maestro/scripts/lib");
const TWIN = "maestro-approval-guard.cjs";

const DOCKER_PROJECT = { MAESTRO_WORKER_HOOKS: "project", MAESTRO_WORKER_RUNTIME: "docker" };

let tmp: string;
let proj: string;
let twin: string;
let managed: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "mcog-321-")));
  proj = path.join(tmp, "proj");
  twin = path.join(proj, ".claude", "scripts", TWIN);
  managed = path.join(tmp, "managed-settings.json");
  fs.mkdirSync(path.join(proj, ".claude", "scripts", "lib"), { recursive: true });
  for (const f of fs.readdirSync(LIB_SRC))
    fs.copyFileSync(path.join(LIB_SRC, f), path.join(proj, ".claude", "scripts", "lib", f));
  fs.writeFileSync(twin, "// twin\nrequire('./lib/maestro-session.cjs');\n");
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const DEFAULT_MATCHER = "Write|Edit|MultiEdit|NotebookEdit|Bash|Monitor|REPL";
/** A managed settings file registering `command` under `matcher` on `event`. `undefined` omits the key. */
function registering(command: string, matcher: unknown = DEFAULT_MATCHER, event: string = "PreToolUse") {
  const entry: Record<string, unknown> = { hooks: [{ type: "command", command }] };
  if (matcher !== undefined) entry.matcher = matcher;
  return JSON.stringify({ hooks: { [event]: [entry] } });
}
const GOOD = () => `node '${twin}'`;
const run = (
  env: NodeJS.ProcessEnv = DOCKER_PROJECT,
  script = PLUGIN_SCRIPT,
  tool = "Bash",
  event: string | undefined = "PreToolUse"
) => managedCopyOwnsGuard(script, event, tool, env, managed);

describe("managedCopyOwnsGuard: stands down only on positive proof (321)", () => {
  it("stands down when the managed copy is registered for the event, covers the tool, and runs", () => {
    fs.writeFileSync(managed, registering(GOOD()));
    expect(run()).toBe(true);
  });

  it("accepts an absent, empty or `*` matcher as covering every tool", () => {
    // The absent key is written inline: passing `undefined` to registering() would take its default.
    const absent = JSON.stringify({ hooks: { PreToolUse: [{ hooks: [{ type: "command", command: GOOD() }] }] } });
    for (const text of [absent, registering(GOOD(), ""), registering(GOOD(), "*")]) {
      fs.writeFileSync(managed, text);
      expect(run(DOCKER_PROJECT, PLUGIN_SCRIPT, "Read")).toBe(true);
    }
  });

  it("accepts a plain pipe list that names the payload's tool", () => {
    fs.writeFileSync(managed, registering(GOOD(), "Read|Bash|Write"));
    expect(run(DOCKER_PROJECT, PLUGIN_SCRIPT, "Bash")).toBe(true);
  });

  // Fail-closed branches: each must answer false so the plugin copy runs.
  it("runs when the managed file is missing", () => {
    expect(run()).toBe(false);
  });

  it("runs when the managed file is unparseable", () => {
    fs.writeFileSync(managed, "{ not json");
    expect(run()).toBe(false);
  });

  it("runs when the managed file is a JSON array, not an object", () => {
    fs.writeFileSync(managed, "[]");
    expect(run()).toBe(false);
  });

  it("runs when the managed path is unreadable (a directory), and never throws", () => {
    fs.mkdirSync(managed);
    expect(() => run()).not.toThrow();
    expect(run()).toBe(false);
  });

  it("runs when the event is missing from the payload", () => {
    fs.writeFileSync(managed, registering(GOOD()));
    // Called directly: run()'s default parameter would replace an explicit undefined event.
    expect(managedCopyOwnsGuard(PLUGIN_SCRIPT, undefined, "Bash", DOCKER_PROJECT, managed)).toBe(false);
  });

  it("runs when the managed file registers the command on a different event", () => {
    fs.writeFileSync(managed, registering(GOOD(), undefined, "PostToolUse"));
    expect(run()).toBe(false);
  });

  it("runs when the twin file is missing", () => {
    fs.writeFileSync(managed, registering(GOOD()));
    fs.rmSync(twin);
    expect(run()).toBe(false);
  });

  it("runs when the twin path is a directory, not a regular file", () => {
    fs.writeFileSync(managed, registering(GOOD()));
    fs.rmSync(twin);
    fs.mkdirSync(twin);
    expect(run()).toBe(false);
  });

  it("runs when a lib the twin requires is missing", () => {
    fs.writeFileSync(managed, registering(GOOD()));
    fs.rmSync(path.join(proj, ".claude", "scripts", "lib", "maestro-session.cjs"));
    expect(run()).toBe(false);
  });

  it("runs when the matcher does not cover the tool", () => {
    fs.writeFileSync(managed, registering(GOOD(), "Write|Edit"));
    expect(run(DOCKER_PROJECT, PLUGIN_SCRIPT, "Bash")).toBe(false);
  });

  it("runs when the matcher holds regex characters, even one that would match", () => {
    fs.writeFileSync(managed, registering(GOOD(), "Bash.*"));
    expect(run(DOCKER_PROJECT, PLUGIN_SCRIPT, "Bash")).toBe(false);
  });

  it("runs when the payload has no tool_name and the matcher is non-empty", () => {
    fs.writeFileSync(managed, registering(GOOD(), "Bash"));
    expect(run(DOCKER_PROJECT, PLUGIN_SCRIPT, "")).toBe(false);
  });

  it("runs on the host (no MAESTRO_WORKER_HOOKS) even with a perfect managed file", () => {
    fs.writeFileSync(managed, registering(GOOD()));
    expect(run({})).toBe(false);
  });

  it("runs when the container hooks are project but the runtime is not docker", () => {
    fs.writeFileSync(managed, registering(GOOD()));
    expect(run({ MAESTRO_WORKER_HOOKS: "project", MAESTRO_WORKER_RUNTIME: "host" })).toBe(false);
  });

  it("runs when the runtime is docker but the hooks are not the project's", () => {
    fs.writeFileSync(managed, registering(GOOD()));
    expect(run({ MAESTRO_WORKER_HOOKS: "plugin", MAESTRO_WORKER_RUNTIME: "docker" })).toBe(false);
  });

  it("never stands down the .cjs twin itself", () => {
    fs.writeFileSync(managed, registering(GOOD()));
    expect(run(DOCKER_PROJECT, twin)).toBe(false);
  });

  it("does not count a registration for a different guard's twin", () => {
    fs.writeFileSync(
      managed,
      registering(`node '${path.join(proj, ".claude", "scripts", "maestro-secret-guard.cjs")}'`)
    );
    expect(run()).toBe(false);
  });

  it("refuses spellings outside the launcher's exact form (double quotes, extra words, a relative path)", () => {
    for (const command of [
      `node "${twin}"`,
      `node ${twin}`,
      `node '${twin}' --flag`,
      `node './.claude/scripts/${TWIN}'`,
    ]) {
      fs.writeFileSync(managed, registering(command));
      expect(run(), command).toBe(false);
    }
  });

  it("refuses a non-normalised absolute path (`..` or `//`)", () => {
    fs.writeFileSync(managed, registering(`node '${proj}/x/../.claude/scripts/${TWIN}'`));
    expect(run()).toBe(false);
    fs.writeFileSync(managed, registering(`node '${proj}//.claude/scripts/${TWIN}'`));
    expect(run()).toBe(false);
  });

  it("refuses a registration whose path does not end in the project's .claude/scripts", () => {
    const elsewhere = path.join(tmp, "elsewhere", TWIN);
    fs.mkdirSync(path.dirname(elsewhere), { recursive: true });
    fs.copyFileSync(twin, elsewhere);
    fs.cpSync(path.join(proj, ".claude", "scripts", "lib"), path.join(path.dirname(elsewhere), "lib"), {
      recursive: true,
    });
    fs.writeFileSync(managed, registering(`node '${elsewhere}'`));
    expect(run()).toBe(false);
  });

  it("refuses a hook whose type is not `command`", () => {
    fs.writeFileSync(
      managed,
      JSON.stringify({ hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "http", command: GOOD() }] }] } })
    );
    expect(run()).toBe(false);
  });

  it("returns false for an empty script path rather than throwing", () => {
    fs.writeFileSync(managed, registering(GOOD()));
    expect(run(DOCKER_PROJECT, "")).toBe(false);
  });
});
