// QA (249, round 2): adversarial cases the backend suite does not name. Same rule as manager-channels-249.test.ts:
// temp folders only, the marketplace read from a fake home passed in, never the developer's ~/.claude.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { resolveManagerChannels } from "../../src/core/config.js";
import {
  installedMaestroMarketplace,
  managerStartCommand,
  managerChannelsView,
  readChannelsBlocked,
  recordChannelsBlocked,
  clearChannelsBlocked,
  channelFlagFor,
} from "../../src/core/manager-channels.js";

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-249-qa-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function homeWith(plugins: Record<string, unknown>): string {
  const home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude", "plugins"), { recursive: true });
  fs.writeFileSync(
    path.join(home, ".claude", "plugins", "installed_plugins.json"),
    JSON.stringify({ version: 2, plugins })
  );
  return home;
}

describe("QA 249: the setting reader", () => {
  it("treats a missing config and every non-boolean-true value as off", () => {
    expect(resolveManagerChannels(null)).toBe(false);
    expect(resolveManagerChannels({ version: 3 } as never)).toBe(false);
    for (const v of ["true", 1, "yes", {}, []]) {
      expect(resolveManagerChannels({ version: 3, manager_channels: v } as never)).toBe(false);
    }
  });
});

describe("QA 249: the blocked-channels record", () => {
  it("clearing when no record exists returns false and does not throw", () => {
    expect(clearChannelsBlocked(tmp)).toBe(false);
  });

  it("a record written without a session name carries no 'by' and reads back with by null", () => {
    recordChannelsBlocked(tmp, "alpha", null, "2026-12-05T10:00:00.000Z");
    const raw = JSON.parse(fs.readFileSync(path.join(tmp, ".claude", "maestro_channels_blocked.json"), "utf8"));
    expect("by" in raw).toBe(false);
    expect(readChannelsBlocked(tmp)).toEqual({ reportedAt: "2026-12-05T10:00:00.000Z", epic: "alpha", by: null });
  });

  it("a record whose blocked flag is not literally true reads as no report", () => {
    fs.mkdirSync(path.join(tmp, ".claude"), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, ".claude", "maestro_channels_blocked.json"),
      JSON.stringify({ blocked: "true", reported_at: "x", epic: "alpha" })
    );
    expect(readChannelsBlocked(tmp)).toBeNull();
  });
});

describe("QA 249: marketplace resolution", () => {
  it("a project-scope install of THIS project plus a user-scope install of another marketplace is two marketplaces: null", () => {
    const home = homeWith({
      "maestro@alpha": [{ scope: "project", projectPath: tmp }],
      "maestro@beta": [{ scope: "user" }],
    });
    expect(installedMaestroMarketplace(tmp, home)).toBeNull();
  });

  it("an entry whose plugin key is not exactly maestro@<name> is ignored", () => {
    const home = homeWith({ "maestro-extra@alpha": [{ scope: "user" }], "other@alpha": [{ scope: "user" }] });
    expect(installedMaestroMarketplace(tmp, home)).toBeNull();
  });
});

describe("QA 249: the manual command and the page view", () => {
  it("a slug with spaces and quotes is shell-quoted and the channel flag still goes last", () => {
    const cmd = managerStartCommand('it\'s "odd" epic', "maestro");
    expect(cmd.endsWith(" " + channelFlagFor("maestro"))).toBe(true);
    expect(cmd.startsWith("claude --autocompact 140k '")).toBe(true);
  });

  it("with the setting off the view shows no command and no warnings, even with no marketplace", () => {
    const v = managerChannelsView(false, null, null);
    expect(v.manualCommand).toBeNull();
    expect(v.launchPrefix).toBeNull();
    expect(v.marketplaceWarning).toBeNull();
    expect(v.blockedWarning).toBeNull();
  });

  it("with the setting on and a marketplace but no report, there is no blocked warning", () => {
    const v = managerChannelsView(true, "maestro", null);
    expect(v.blockedWarning).toBeNull();
    expect(v.manualCommand).toContain("<epic>");
  });
});
