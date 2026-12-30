// Manager channels (`249`): the `manager_channels` setting's launch flag, the marketplace it names, and the
// record a manager writes when the org's policy blocks channels.
//
// THE FLAG. A manager started with `--dangerously-load-development-channels plugin:maestro@<marketplace>`
// can be woken by the plugin's doorbell (`246`). `<marketplace>` is read from the install, never guessed:
// `installedMaestroMarketplace` reads `~/.claude/plugins/installed_plugins.json` and returns null when the
// plugin is not installed there or two marketplaces both carry it for this project. A caller with no
// marketplace launches WITHOUT the flag and says why. The flag takes a list, so it always goes LAST on a
// command line: anything after it would be read as another channel entry.
//
// THE DIALOG. Claude Code shows a confirmation dialog at every start with this flag (checked in the 2.1.337
// binary: the accept is never stored, and the dialog is skipped only when channels are already blocked or
// off). It cannot be pre-accepted, so a manager Maestro opens waits at it until the user confirms.
//
// THE POLICY. Whether the org blocks channels is decided from the managed settings (`channelsEnabled`) and
// the account type, and the app cannot read both for the user's login. So the app does not guess: a manager
// that sees the "blocked by org policy" notice runs `maestro-epic.cjs channel-blocked`, which writes the
// record below, and the /maestro page warns from that record. `fs`/`path`/`os` only (bundled for bare node).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { ChannelsBlockedReport, ManagerChannelsView } from "./types.js";
import { maestroInstallEntries } from "./installed-plugins.js";
import { shellQuoteAlways, writeAtomic } from "./runtime-helpers.js";

export const CHANNEL_PLUGIN = "maestro";
export const CHANNEL_FLAG = "--dangerously-load-development-channels";

/**
 * `446`: the context size a manager session compacts at. One value for every command Maestro builds to open,
 * start or resume a manager (`openManagerPlan`, `managerStartCommand`, herdr's stored resume command) and the
 * one the epic channel server prints. Workers keep the default: their launch commands, `autoCompactWindow` and
 * the settings files are untouched, and this is deliberately not a setting.
 */
export const MANAGER_AUTOCOMPACT = "140k";
/** `--autocompact 140k` as argv words (herdr's stored command). */
export const MANAGER_AUTOCOMPACT_ARGS: readonly string[] = ["--autocompact", MANAGER_AUTOCOMPACT];
/** `--autocompact 140k` as one command-line fragment. */
export const MANAGER_AUTOCOMPACT_FLAG = MANAGER_AUTOCOMPACT_ARGS.join(" ");

/** The record `channel-blocked` writes, in the main checkout (gitignored: the policy follows the login, not the repo). */
export const CHANNELS_BLOCKED_FILE = path.join(".claude", "maestro_channels_blocked.json");

const MARKETPLACE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * The marketplace the maestro plugin is installed from, for this project: `maestro@<marketplace>` in
 * `~/.claude/plugins/installed_plugins.json`, counting a user-scope install and a project- or local-scope
 * install of THIS project. Null when none, when two different marketplaces qualify (never pick one), or
 * when the name is not a plain marketplace name.
 */
export function installedMaestroMarketplace(projectRoot: string, home: string = os.homedir()): string | null {
  const found = new Set<string>();
  // `331`: the shared parser (installed-plugins.ts); this reader keeps its `~/.claude` root and its own scope rule.
  for (const e of maestroInstallEntries(path.join(home, ".claude"))) {
    if (!MARKETPLACE_NAME.test(e.marketplace)) continue;
    const usable =
      e.scope === "user" ||
      e.scope === null ||
      ((e.scope === "project" || e.scope === "local") && e.projectPath === projectRoot);
    if (usable) found.add(e.marketplace);
  }
  return found.size === 1 ? [...found][0]! : null;
}

/** The flag and its entry: `--dangerously-load-development-channels plugin:maestro@<marketplace>`. */
export function channelFlagFor(marketplace: string): string {
  return `${CHANNEL_FLAG} plugin:${CHANNEL_PLUGIN}@${marketplace}`;
}

/** `claude --dangerously-load-development-channels plugin:maestro@<marketplace>`, the bare start of any session with the doorbell. */
export function channelLaunchPrefix(marketplace: string): string {
  return `claude ${channelFlagFor(marketplace)}`;
}

/**
 * The command that starts the manager of `slug` by hand with the doorbell (the flag goes last, see the file head),
 * compacting at `MANAGER_AUTOCOMPACT` (`446`).
 */
export function managerStartCommand(slug: string, marketplace: string): string {
  return `claude ${MANAGER_AUTOCOMPACT_FLAG} ${shellQuoteAlways(`/maestro-manager ${slug}`)} ${channelFlagFor(marketplace)}`;
}

/** The recorded report, or null when none is stored (or the file is unreadable or malformed). */
export function readChannelsBlocked(mainRoot: string): ChannelsBlockedReport | null {
  try {
    const d = JSON.parse(fs.readFileSync(path.join(mainRoot, CHANNELS_BLOCKED_FILE), "utf8")) as Record<
      string,
      unknown
    >;
    if (d.blocked !== true || typeof d.reported_at !== "string" || typeof d.epic !== "string") return null;
    return { reportedAt: d.reported_at, epic: d.epic, by: typeof d.by === "string" && d.by ? d.by : null };
  } catch {
    return null;
  }
}

/** Record that the channel is blocked (the `channel-blocked` command: never written by hand). */
export function recordChannelsBlocked(
  mainRoot: string,
  epic: string,
  by: string | null,
  at: string = new Date().toISOString()
): ChannelsBlockedReport {
  writeAtomic(
    path.join(mainRoot, CHANNELS_BLOCKED_FILE),
    `${JSON.stringify({ blocked: true, reported_at: at, epic, ...(by ? { by } : {}) }, null, 2)}\n`
  );
  return { reportedAt: at, epic, by };
}

/** Remove the record (`channel-blocked --clear`, once the user's org allows channels). True when one was removed. */
export function clearChannelsBlocked(mainRoot: string): boolean {
  try {
    fs.rmSync(path.join(mainRoot, CHANNELS_BLOCKED_FILE));
    return true;
  } catch {
    return false;
  }
}

/** Shown on /maestro beside the flag: why an auto-opened manager seems stuck. */
export const CHANNEL_DIALOG_NOTICE =
  "Claude Code asks you to confirm this flag at every start and the confirmation cannot be skipped or saved, so a manager Maestro opens on its own waits at that dialog until you confirm it.";

/** Shown on /maestro: where the blocked warning comes from. */
export const CHANNEL_POLICY_NOTICE =
  "Maestro cannot read your organization's channels policy. This page warns once a manager has reported its channel as blocked.";

export function managerChannelsView(
  enabled: boolean,
  marketplace: string | null,
  blockedReport: ChannelsBlockedReport | null
): ManagerChannelsView {
  return {
    enabled,
    marketplace,
    launchPrefix: marketplace ? channelLaunchPrefix(marketplace) : null,
    manualCommand: marketplace ? managerStartCommand("<epic>", marketplace) : null,
    marketplaceWarning:
      enabled && !marketplace
        ? "The maestro plugin is not installed from a single marketplace on this machine, so managers start without the channel flag. Install it with /plugin first."
        : null,
    blockedReport,
    blockedWarning:
      enabled && blockedReport
        ? `Your organization blocks channels: the manager of "${blockedReport.epic}" reported it on ${blockedReport.reportedAt}. The doorbell stays off until an administrator sets channelsEnabled: true in managed settings; the inbox watcher keeps working.`
        : null,
    dialogNotice: CHANNEL_DIALOG_NOTICE,
    policyNotice: CHANNEL_POLICY_NOTICE,
  };
}
