// `249`: the manager_channels setting end to end: the config reader and slice, the marketplace read from
// the install, the launch command of a closed manager (flag last, unchanged when off), the blocked-channels
// record written by the real `maestro-epic.cjs channel-blocked` command, and the values the /maestro page
// shows. Same harness rules as open-closed-managers-245.test.ts: HOME pinned to a temp folder.

import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig, readConfig, mergeSlice, resolveManagerChannels } from "../../src/core/config.js";
import { createEpic, setManager, openManagerPlan, formatOpenManagerPlan } from "../../src/core/epics.js";
import {
  installedMaestroMarketplace,
  channelFlagFor,
  channelLaunchPrefix,
  managerStartCommand,
  managerChannelsView,
  readChannelsBlocked,
  recordChannelsBlocked,
  clearChannelsBlocked,
  CHANNELS_BLOCKED_FILE,
} from "../../src/core/manager-channels.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const FLAG = "--dangerously-load-development-channels plugin:maestro@maestro";
const SID = "0b5e1d3a-9c2f-4a77-8d10-0123456789ab";

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-249-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A fake home whose installed_plugins.json holds `plugins`. */
function homeWith(plugins: Record<string, unknown>): string {
  const home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude", "plugins"), { recursive: true });
  fs.writeFileSync(
    path.join(home, ".claude", "plugins", "installed_plugins.json"),
    JSON.stringify({ version: 2, plugins })
  );
  return home;
}

describe("resolveManagerChannels and its slice", () => {
  it("is true only for the boolean true", () => {
    expect(resolveManagerChannels(null)).toBe(false);
    expect(resolveManagerChannels({ ...defaultish } as never)).toBe(false);
    expect(resolveManagerChannels({ ...defaultish, manager_channels: true } as never)).toBe(true);
    for (const v of ["true", 1, "yes", null, {}]) {
      expect(resolveManagerChannels({ ...defaultish, manager_channels: v } as never)).toBe(false);
    }
  });

  it("the slice writes only manager_channels and stores off as absence", () => {
    const on = mergeSlice(defaultish as never, { sliceType: "manager-channels", slice: { manager_channels: true } });
    expect(on.manager_channels).toBe(true);
    expect({ ...on, manager_channels: undefined }).toEqual({ ...defaultish, manager_channels: undefined });
    const off = mergeSlice(on, { sliceType: "manager-channels", slice: { manager_channels: false } });
    expect("manager_channels" in off).toBe(false);
    const junk = mergeSlice(on, { sliceType: "manager-channels", slice: { manager_channels: "yes" as never } });
    expect("manager_channels" in junk).toBe(false);
  });
});

describe("installedMaestroMarketplace", () => {
  const project = "/work/proj";

  it("reads the marketplace of a user-scope install", () => {
    const home = homeWith({ "maestro@maestro": [{ scope: "user", version: "1" }] });
    expect(installedMaestroMarketplace(project, home)).toBe("maestro");
  });

  it("reads another marketplace name, never a default", () => {
    const home = homeWith({ "maestro@acme-tools": [{ scope: "user" }] });
    expect(installedMaestroMarketplace(project, home)).toBe("acme-tools");
  });

  it("counts a project-scope install of THIS project only", () => {
    const mine = homeWith({ "maestro@maestro": [{ scope: "project", projectPath: project }] });
    expect(installedMaestroMarketplace(project, mine)).toBe("maestro");
    const other = homeWith({ "maestro@maestro": [{ scope: "project", projectPath: "/work/other" }] });
    expect(installedMaestroMarketplace(project, other)).toBeNull();
  });

  it("is null for two marketplaces, no maestro plugin, a missing or broken file, or an unsafe name", () => {
    expect(
      installedMaestroMarketplace(
        project,
        homeWith({ "maestro@a": [{ scope: "user" }], "maestro@b": [{ scope: "user" }] })
      )
    ).toBeNull();
    expect(installedMaestroMarketplace(project, homeWith({ "other@maestro": [{ scope: "user" }] }))).toBeNull();
    expect(installedMaestroMarketplace(project, path.join(tmp, "nowhere"))).toBeNull();
    const broken = homeWith({});
    fs.writeFileSync(path.join(broken, ".claude", "plugins", "installed_plugins.json"), "{nope");
    expect(installedMaestroMarketplace(project, broken)).toBeNull();
    expect(installedMaestroMarketplace(project, homeWith({ "maestro@a b;rm": [{ scope: "user" }] }))).toBeNull();
  });

  it("two entries of one marketplace are one marketplace", () => {
    const home = homeWith({
      "maestro@maestro": [{ scope: "user" }, { scope: "project", projectPath: project }],
    });
    expect(installedMaestroMarketplace(project, home)).toBe("maestro");
  });
});

describe("commands", () => {
  it("builds the flag, the prefix and the manual manager command with the flag last", () => {
    expect(channelFlagFor("maestro")).toBe(FLAG);
    expect(channelLaunchPrefix("maestro")).toBe(`claude ${FLAG}`);
    expect(managerStartCommand("billing", "maestro")).toBe(
      `claude --autocompact 140k '/maestro-manager billing' ${FLAG}`
    );
  });
});

describe("the manual start command the /maestro page shows (derived in main)", () => {
  it("the view carries managerStartCommand with the <epic> placeholder when a marketplace is found", () => {
    const v = managerChannelsView(true, "maestro", null) as unknown as { manualCommand?: string | null };
    expect(v.manualCommand).toBe(managerStartCommand("<epic>", "maestro"));
  });

  it("the view has no manual command without a marketplace", () => {
    const v = managerChannelsView(true, null, null) as unknown as { manualCommand?: string | null };
    expect(v.manualCommand ?? null).toBeNull();
  });
});

describe("openManagerPlan with manager_channels", () => {
  function project(config: Record<string, unknown>, sessionId: string | null): string {
    const root = path.join(tmp, "p");
    fs.mkdirSync(root, { recursive: true });
    execFileSync("git", ["init", "-q"], { cwd: root });
    writeConfig(root, { ...defaultish, ...config } as never);
    createEpic(root, "billing", { goal: "g", manager: "billing-boss" });
    if (sessionId) setManager(root, "billing", "billing-boss", sessionId);
    return root;
  }
  const home = () => homeWith({ "maestro@maestro": [{ scope: "user" }] });

  it("off: the command is the unchanged one, resumed or fresh", () => {
    const resumed = openManagerPlan(project({}, SID), "billing", Date.now(), home());
    expect(resumed.command).toBe(`claude --resume '${SID}' --autocompact 140k`);
    expect(resumed.channels).toBe("off");
    expect(formatOpenManagerPlan(resumed)).not.toContain("Channels:");
    fs.rmSync(path.join(tmp, "p"), { recursive: true, force: true });
    const fresh = openManagerPlan(project({ manager_channels: false }, null), "billing", Date.now(), home());
    expect(fresh.command).toBe("claude -n 'billing-boss' --autocompact 140k '/maestro-manager billing'");
    expect(fresh.channels).toBe("off");
  });

  it("on: the flag, with the install's marketplace, goes last on a resume and a fresh command", () => {
    const resumed = openManagerPlan(project({ manager_channels: true }, SID), "billing", Date.now(), home());
    expect(resumed.command).toBe(`claude --resume '${SID}' --autocompact 140k ${FLAG}`);
    expect(resumed.channels).toBe("on");
    const text = formatOpenManagerPlan(resumed);
    expect(text).toContain(`command:     claude --resume '${SID}' --autocompact 140k ${FLAG}`);
    expect(text).toContain("waits at that dialog");
    fs.rmSync(path.join(tmp, "p"), { recursive: true, force: true });
    const fresh = openManagerPlan(project({ manager_channels: true }, null), "billing", Date.now(), home());
    expect(fresh.command).toBe(`claude -n 'billing-boss' --autocompact 140k '/maestro-manager billing' ${FLAG}`);
  });

  it("on with another marketplace: names that one", () => {
    const h = homeWith({ "maestro@acme": [{ scope: "user" }] });
    const plan = openManagerPlan(project({ manager_channels: true }, SID), "billing", Date.now(), h);
    expect(plan.command).toBe(
      `claude --resume '${SID}' --autocompact 140k --dangerously-load-development-channels plugin:maestro@acme`
    );
  });

  it("on without a findable marketplace: the unchanged command and a line saying why, never a guess", () => {
    const plan = openManagerPlan(
      project({ manager_channels: true }, SID),
      "billing",
      Date.now(),
      path.join(tmp, "empty")
    );
    expect(plan.command).toBe(`claude --resume '${SID}' --autocompact 140k`);
    expect(plan.channels).toBe("unknown-marketplace");
    expect(formatOpenManagerPlan(plan)).toContain("no channel flag");
  });

  it("off: the plan carries no channelsBlocked, even with a recorded report", () => {
    const root = project({}, SID);
    recordChannelsBlocked(root, "billing", "billing-boss", "2026-12-06T10:00:00.000Z");
    const plan = openManagerPlan(root, "billing", Date.now(), home());
    expect(plan.channelsBlocked).toBeNull();
    expect(formatOpenManagerPlan(plan)).not.toContain("blocked by org policy");
  });

  it("on with a recorded blocked report: the plan says the doorbell will not wake it", () => {
    const root = project({ manager_channels: true }, SID);
    recordChannelsBlocked(root, "billing", "billing-boss", "2026-12-06T10:00:00.000Z");
    const plan = openManagerPlan(root, "billing", Date.now(), home());
    expect(plan.channelsBlocked).toEqual({
      reportedAt: "2026-12-06T10:00:00.000Z",
      epic: "billing",
      by: "billing-boss",
    });
    expect(formatOpenManagerPlan(plan)).toContain("blocked by org policy");
  });
});

describe("the blocked-channels record", () => {
  it("round-trips, clears, and a malformed file reads as no report", () => {
    const root = path.join(tmp, "p");
    fs.mkdirSync(root, { recursive: true });
    expect(readChannelsBlocked(root)).toBeNull();
    recordChannelsBlocked(root, "billing", null, "2026-12-06T10:00:00.000Z");
    expect(readChannelsBlocked(root)).toEqual({ reportedAt: "2026-12-06T10:00:00.000Z", epic: "billing", by: null });
    expect(clearChannelsBlocked(root)).toBe(true);
    expect(clearChannelsBlocked(root)).toBe(false);
    fs.writeFileSync(path.join(root, CHANNELS_BLOCKED_FILE), "{ not json");
    expect(readChannelsBlocked(root)).toBeNull();
    fs.writeFileSync(path.join(root, CHANNELS_BLOCKED_FILE), JSON.stringify({ blocked: false }));
    expect(readChannelsBlocked(root)).toBeNull();
  });
});

describe("the blocked-channels record is gitignored", () => {
  it("the repository .gitignore ignores the record path", () => {
    const repo = path.resolve(PLUGIN_ROOT, "..", "..");
    const res = spawnSync(
      "git",
      ["check-ignore", "-q", "--no-index", path.join(".claude", "maestro_channels_blocked.json")],
      {
        cwd: repo,
      }
    );
    expect(res.status).toBe(0);
  });
});

describe("managerChannelsView", () => {
  const report = { reportedAt: "2026-12-06T10:00:00.000Z", epic: "billing", by: null };

  it("off: no warnings, whatever is recorded", () => {
    const v = managerChannelsView(false, "maestro", report);
    expect(v.enabled).toBe(false);
    expect(v.blockedWarning).toBeNull();
    expect(v.marketplaceWarning).toBeNull();
    expect(v.blockedReport).toEqual(report);
    expect(v.launchPrefix).toBe(`claude ${FLAG}`);
  });

  it("on and reported blocked: the warning names the epic and the date", () => {
    const v = managerChannelsView(true, "maestro", report);
    expect(v.blockedWarning).toContain('"billing"');
    expect(v.blockedWarning).toContain("2026-12-06");
    expect(v.dialogNotice).toContain("cannot be skipped");
    expect(v.policyNotice).toContain("cannot read");
  });

  it("on with no report: no blocked warning; on with no marketplace: a marketplace warning and no prefix", () => {
    expect(managerChannelsView(true, "maestro", null).blockedWarning).toBeNull();
    const v = managerChannelsView(true, null, null);
    expect(v.launchPrefix).toBeNull();
    expect(v.marketplaceWarning).toContain("not installed");
  });
});

describe("maestro-epic.cjs channel-blocked (real command)", () => {
  let templateDir = "";
  let template = "";
  beforeAll(async () => {
    templateDir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-249-template-"));
    const root = path.join(templateDir, "p");
    fs.mkdirSync(root, { recursive: true });
    execFileSync("git", ["init", "-q"], { cwd: root });
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(templateDir, "report-defaults.sqlite"),
      path.join(templateDir, "project-tags.sqlite"),
      path.join(templateDir, "handoff-defaults.sqlite")
    );
    template = root;
  });
  afterAll(() => {
    fs.rmSync(templateDir, { recursive: true, force: true });
  });

  function run(root: string, args: string[]) {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      CLAUDE_PROJECT_DIR: root,
      HOME: path.join(tmp, "home"),
      CLAUDE_CODE_SESSION_ID: "sess-a",
    };
    delete env.MAESTRO_WORKER_RUNTIME;
    const res = runScript([path.join(root, ".claude", "scripts", "maestro-epic.cjs"), ...args], {
      encoding: "utf8",
      env,
    });
    return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
  }

  it("writes the record the page reads, refuses an unknown epic, and --clear removes it", () => {
    const root = path.join(tmp, "p");
    fs.cpSync(template, root, { recursive: true });
    expect(run(root, ["create", "billing", "--goal", "g"]).code).toBe(0);

    const unknown = run(root, ["channel-blocked", "nope"]);
    expect(unknown.code).toBe(1);
    expect(readChannelsBlocked(root)).toBeNull();

    const r = run(root, ["channel-blocked", "billing", "--from", "billing-boss"]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("reported blocked");
    const rec = readChannelsBlocked(root);
    expect(rec).toMatchObject({ epic: "billing", by: "billing-boss" });
    expect(managerChannelsView(true, "maestro", rec).blockedWarning).toContain("billing");

    const cleared = run(root, ["channel-blocked", "billing", "--clear"]);
    expect(cleared.code).toBe(0);
    expect(readChannelsBlocked(root)).toBeNull();
    expect(run(root, ["channel-blocked", "billing", "--clear"]).stdout).toContain("no blocked-channels record");
  });

  it("channel-blocked without --from records the report with no named session", () => {
    const root = path.join(tmp, "p");
    fs.cpSync(template, root, { recursive: true });
    expect(run(root, ["create", "billing", "--goal", "g"]).code).toBe(0);
    const r = run(root, ["channel-blocked", "billing"]);
    expect(r.code).toBe(0);
    expect(readChannelsBlocked(root)).toMatchObject({ epic: "billing", by: null });
    expect(run(root, ["channel-blocked", "billing", "--clear"]).code).toBe(0);
  });

  it("open-manager prints the flag only when the setting is on and the install names the marketplace", () => {
    const root = path.join(tmp, "p");
    fs.cpSync(template, root, { recursive: true });
    run(root, ["create", "billing", "--goal", "g", "--manager", "billing-boss"]);
    homeWith({ "maestro@maestro": [{ scope: "user" }] });
    const off = run(root, ["open-manager", "billing", "--json"]);
    expect(JSON.parse(off.stdout).command).toBe("claude --resume 'sess-a' --autocompact 140k");
    writeConfig(root, { ...readConfig(root)!, manager_channels: true } as never);
    const on = run(root, ["open-manager", "billing", "--json"]);
    expect(JSON.parse(on.stdout).command).toBe(`claude --resume 'sess-a' --autocompact 140k ${FLAG}`);
  });
});
