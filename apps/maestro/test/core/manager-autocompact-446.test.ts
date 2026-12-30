// `446`: every command Maestro builds to open, start or resume a manager carries `--autocompact 140k` from one
// shared constant, channels on and off where the command exists in both cases, the channel flag last. Workers
// keep their launch commands unchanged (no --autocompact). The herdr stored command and the channel server's
// printed command are covered in manager-herdr-resume-394.test.ts and epic-doorbell-246-qa.test.ts.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { writeConfig, readConfig } from "../../src/core/config.js";
import { createEpic, setManager, openManagerPlan } from "../../src/core/epics.js";
import {
  CHANNEL_FLAG,
  MANAGER_AUTOCOMPACT,
  MANAGER_AUTOCOMPACT_ARGS,
  MANAGER_AUTOCOMPACT_FLAG,
  channelFlagFor,
  managerStartCommand,
} from "../../src/core/manager-channels.js";
import { launchCommandFor } from "../../src/core/epics.js";
import { defaultish } from "./fixtures/configs.js";
import { findUpPluginRoot } from "../../src/core/install.js";
import { fileURLToPath } from "node:url";

const FLAG = channelFlagFor("maestro");
const SID = "0b5e1d3a-9c2f-4a77-8d10-0123456789ab";

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-446-launch-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A fake home whose installed_plugins.json names the maestro marketplace (or none). */
function home(marketplaces: string[] | null): string {
  const h = path.join(tmp, "home");
  fs.mkdirSync(path.join(h, ".claude", "plugins"), { recursive: true });
  const plugins = Object.fromEntries((marketplaces ?? []).map((m) => [`maestro@${m}`, [{ scope: "user" }]]));
  fs.writeFileSync(
    path.join(h, ".claude", "plugins", "installed_plugins.json"),
    JSON.stringify({ version: 2, plugins })
  );
  return h;
}

/** A project with the epic billing, managed by "billing-boss" under session SID, and the given channel setting. */
function project(channels: boolean | null, sessionId: string | null): string {
  const root = fs.mkdtempSync(path.join(tmp, "p-"));
  writeConfig(root, { ...defaultish, ...(channels === null ? {} : { manager_channels: channels }) } as never);
  createEpic(root, "billing", { goal: "g" } as never);
  setManager(root, "billing", "billing-boss", sessionId);
  return root;
}

describe("the shared constant", () => {
  it("is 140k, and the argv words and the command fragment derive from it", () => {
    expect(MANAGER_AUTOCOMPACT).toBe("140k");
    expect(MANAGER_AUTOCOMPACT_ARGS).toEqual(["--autocompact", "140k"]);
    expect(MANAGER_AUTOCOMPACT_FLAG).toBe("--autocompact 140k");
  });

  it("adds no setting: the config carries no autocompact key after a manager_channels write", () => {
    const root = project(true, SID);
    expect(Object.keys(readConfig(root) ?? {}).some((k) => /autocompact|autoCompact/i.test(k))).toBe(false);
  });
});

describe("openManagerPlan: the open and resume command", () => {
  it("resumed and fresh, channels off: --autocompact 140k, no channel flag", () => {
    const resumed = openManagerPlan(project(null, SID), "billing", Date.now(), home(null));
    expect(resumed.command).toBe(`claude --resume '${SID}' --autocompact 140k`);
    const fresh = openManagerPlan(project(null, null), "billing", Date.now(), home(null));
    expect(fresh.command).toBe("claude -n 'billing-boss' --autocompact 140k '/maestro-manager billing'");
  });

  it("resumed and fresh, channels on: --autocompact 140k, and the channel flag stays last", () => {
    const resumed = openManagerPlan(project(true, SID), "billing", Date.now(), home(["maestro"]));
    expect(resumed.command).toBe(`claude --resume '${SID}' --autocompact 140k ${FLAG}`);
    expect(resumed.command.endsWith(FLAG)).toBe(true);
    const fresh = openManagerPlan(project(true, null), "billing", Date.now(), home(["maestro"]));
    expect(fresh.command).toBe(`claude -n 'billing-boss' --autocompact 140k '/maestro-manager billing' ${FLAG}`);
    expect(fresh.command.endsWith(FLAG)).toBe(true);
  });

  it("channels on without a findable marketplace: still --autocompact 140k, no flag", () => {
    const plan = openManagerPlan(project(true, SID), "billing", Date.now(), home(null));
    expect(plan.channels).toBe("unknown-marketplace");
    expect(plan.command).toBe(`claude --resume '${SID}' --autocompact 140k`);
  });

  it("the command the plan prints carries the same value as the command it returns", () => {
    const plan = openManagerPlan(project(true, SID), "billing", Date.now(), home(["maestro"]));
    expect(plan.command).toContain(`--autocompact ${MANAGER_AUTOCOMPACT}`);
  });
});

describe("managerStartCommand: the copied start command", () => {
  it("is the exact command with the autocompact flag before the skill and the channel flag last", () => {
    expect(managerStartCommand("billing", "maestro")).toBe(
      `claude --autocompact 140k '/maestro-manager billing' ${FLAG}`
    );
  });

  it("names another marketplace in the flag, and the flag is still last", () => {
    const cmd = managerStartCommand("billing", "acme");
    expect(cmd).toBe(`claude --autocompact 140k '/maestro-manager billing' ${CHANNEL_FLAG} plugin:maestro@acme`);
    expect(cmd.endsWith("plugin:maestro@acme")).toBe(true);
  });
});

describe("the manager references agree with the command", () => {
  const refs = path.join(
    findUpPluginRoot(path.dirname(fileURLToPath(import.meta.url)))!,
    "skills",
    "maestro-manager",
    "references"
  );
  const read = (f: string) => fs.readFileSync(path.join(refs, f), "utf8");

  it("every relaunch line of a manager in opening.md and closed-manager.md carries --autocompact 140k", () => {
    for (const f of ["opening.md", "closed-manager.md"]) {
      const launches = read(f)
        .split("\n")
        .filter((l) => /claude (--resume|-n |--dangerously)/.test(l));
      expect(launches.length, f).toBeGreaterThan(0);
      for (const l of launches) expect(l, f).toContain("--autocompact 140k");
    }
  });

  it("the notes rule: an outdated note is edited or removed, and a merged task's notes move to EPIC-decisions.md", () => {
    const text = read("reports.md");
    expect(text).toContain("edit or remove the outdated note in place");
    expect(text).toContain("move its running notes to `EPIC-decisions.md`");
    // The old rule that conflicts with moving history is reworded, not kept beside the new one.
    expect(text).not.toContain("nothing recorded is deleted");
  });
});

describe("worker launch commands stay unchanged", () => {
  it("a host worker's launch command has no --autocompact and the default run form", () => {
    const cmd = launchCommandFor("maestro-w1", "001-a.md");
    expect(cmd).toBe("claude -n 'maestro-w1' '/maestro .claude/maestro-tasks/001-a.md'");
    expect(cmd).not.toContain("--autocompact");
  });

  it("a worker with a model keeps its model flag and no --autocompact", () => {
    const cmd = launchCommandFor("maestro-w1", "001-a.md", "sonnet");
    expect(cmd).toBe("claude -n 'maestro-w1' --model 'sonnet' '/maestro .claude/maestro-tasks/001-a.md'");
    expect(cmd).not.toContain("autocompact");
  });

  it("a Docker worker's launch command has no --autocompact", () => {
    const cmd = launchCommandFor("maestro-w1", "001-a.md", undefined, "docker");
    expect(cmd).not.toContain("--autocompact");
  });
});
