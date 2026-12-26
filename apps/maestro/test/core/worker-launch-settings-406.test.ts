// `406`: a Docker worker's `--settings` argument carries every protection of the mounted managed settings file,
// because an organization's remote managed settings replace that file. Read off the real `docker run` argument
// list of a fresh launch and of a resume; the launcher's own run is in worker-runtime-cli.test.ts.

import { describe, it, expect } from "vitest";

import { HOOK_REGISTRATIONS } from "../../src/core/hook-registrations.js";
import { herdrHookSettings } from "../../src/core/worker-herdr-relay.js";
import { launchManagedSettingsJson, managedSettingsJson, workerRunArgs } from "../../src/core/worker-runtime.js";

const repo = "/work/repo";
const LINE = { type: "command" as const, command: "echo hi" };

interface Entry {
  matcher?: string;
  hooks: { type: string; command: string }[];
}
interface Settings {
  permissions: { deny: string[]; additionalDirectories: string[] };
  sandbox: unknown;
  claudeMdExcludes: string[];
  disableAllHooks: boolean;
  hooks: Record<string, Entry[]>;
  statusLine: unknown;
}

function settings(projectHooks: boolean, resumeSessionId?: string): Settings {
  const args = workerRunArgs({
    tag: "t:1",
    name: "w",
    taskRel: ".claude/maestro-tasks/406-x.md",
    repoRoot: repo,
    mounts: [],
    statusLine: LINE,
    projectHooks,
    ...(resumeSessionId ? { resumeSessionId } : {}),
  });
  expect(args.includes("--resume")).toBe(!!resumeSessionId);
  // One `--settings` only, and after the image: an argument of claude, not of docker.
  expect(args.filter((a) => a === "--settings")).toHaveLength(1);
  expect(args.indexOf("--settings")).toBeGreaterThan(args.indexOf("t:1"));
  return JSON.parse(args[args.indexOf("--settings") + 1]!) as Settings;
}

const managed = JSON.parse(managedSettingsJson()) as Settings;

// `406` round 2: the exact key set. worker-status-line-283.test.ts relies on this file for the content it does not
// pin itself, so a key added or dropped here must fail here.
describe("the exact key set of the launch settings (406)", () => {
  const TOP_WITH_STATUS_LINE = ["claudeMdExcludes", "disableAllHooks", "hooks", "permissions", "sandbox", "statusLine"];
  const PERMISSION_KEYS = ["additionalDirectories", "deny"];

  it.each([
    ["a fresh launch", undefined, true],
    ["a resume", "11111111-2222-4333-8444-555555555555", true],
    ["a fresh launch, projectHooks off", undefined, false],
  ])("%s: exactly these top-level and permissions keys, with a status line set", (_name, resume, projectHooks) => {
    const s = settings(projectHooks, resume);
    expect(Object.keys(s).sort()).toEqual(TOP_WITH_STATUS_LINE);
    expect(Object.keys(s.permissions).sort()).toEqual(PERMISSION_KEYS);
  });

  it("a launch with no status line: the statusLine key is absent, nothing else changes", () => {
    const args = workerRunArgs({
      tag: "t:1",
      name: "w",
      taskRel: ".claude/maestro-tasks/406-x.md",
      repoRoot: repo,
      mounts: [],
    });
    const s = JSON.parse(args[args.indexOf("--settings") + 1]!) as Record<string, unknown>;
    expect(Object.keys(s).sort()).toEqual(TOP_WITH_STATUS_LINE.filter((k) => k !== "statusLine"));
    expect(Object.keys(s.permissions as object).sort()).toEqual(PERMISSION_KEYS);
  });
});

describe.each([
  ["a fresh launch", undefined],
  ["a resume", "11111111-2222-4333-8444-555555555555"],
])("the launch settings of %s (406)", (_name, resume) => {
  it("register every Maestro hook, by absolute path under the main checkout", () => {
    const s = settings(true, resume);
    for (const reg of HOOK_REGISTRATIONS) {
      const script = reg.script.replace(/\.(js|sh)$/, ".cjs");
      const found = (s.hooks[reg.event] ?? []).some(
        (e) =>
          (e.matcher ?? null) === (reg.matcher ?? null) &&
          e.hooks.some((h) => h.command.includes(`${repo}/.claude/scripts/${script}`))
      );
      expect(found, `${reg.event} ${script}`).toBe(true);
    }
    expect(JSON.stringify(s.hooks)).not.toContain("CLAUDE_PROJECT_DIR");
  });

  it("use the managed file's own command strings, so Claude Code runs a hook found in both only once", () => {
    const s = settings(true, resume);
    const file = JSON.parse(launchManagedSettingsJson(repo)) as Settings;
    for (const [event, entries] of Object.entries(file.hooks))
      expect(s.hooks[event]!.slice(0, entries.length)).toEqual(entries);
  });

  it("carry the deny rules, the exclusion and an explicit disableAllHooks: false", () => {
    const s = settings(true, resume);
    expect(managed.permissions.deny.length).toBeGreaterThan(0);
    expect(s.permissions.deny).toEqual(managed.permissions.deny);
    expect(s.permissions.deny.join("\n")).toContain("/run/maestro-credentials");
    expect(managed.claudeMdExcludes.join("\n")).toContain("guardrails");
    expect(s.claudeMdExcludes).toEqual(managed.claudeMdExcludes);
    expect(s.disableAllHooks).toBe(false);
  });

  it("keep the sandbox switch, the extra directory, the status line and the herdr hooks", () => {
    const s = settings(true, resume);
    expect(s.sandbox).toEqual({ enabled: false });
    expect(s.permissions.additionalDirectories).toEqual([repo]);
    expect(s.statusLine).toEqual(LINE);
    for (const [event, entries] of Object.entries(herdrHookSettings()))
      expect(s.hooks[event]!.slice(-entries.length)).toEqual(entries);
  });

  it("hold no Maestro hook when the project has none of its own (projectHooks off), with the rest unchanged", () => {
    const s = settings(false, resume);
    expect(s.hooks).toEqual(herdrHookSettings());
    expect({ ...s, hooks: null }).toEqual({ ...settings(true, resume), hooks: null });
  });
});
