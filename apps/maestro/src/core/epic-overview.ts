// `236`: what the app's Epics tab shows of each epic. Read-only, and app-only: it is a separate file
// from epics.ts because that module is bundled into the plugin's scripts and this one must not be.
//
// The epic's tasks are deliberately absent. The page groups the tasks it already loaded by their
// `epic` field, so its counts always agree with its task list.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { readConfig, resolveManagerChannels } from "./config.js";
import type { EpicOverview } from "./contracts.js";
import { epicDirFor, listEpicSummaries } from "./epics.js";
import { installedMaestroMarketplace, managerChannelsView, managerStartCommand } from "./manager-channels.js";
import { mainCheckoutRoot } from "./worktree.js";

/** The text `createEpic` writes when no goal was given: not a goal. */
const GOAL_PLACEHOLDER = "_State the goal of this epic._";

/** The body of EPIC.md's `## Goal` section, or null when it is missing, empty or still the placeholder. */
export function parseEpicGoal(markdown: string): string | null {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((l) => /^##\s+Goal\s*$/i.test(l));
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^#{1,2}\s/.test(l));
  const goal = (end === -1 ? rest : rest.slice(0, end)).join("\n").trim();
  return goal && goal !== GOAL_PLACEHOLDER ? goal : null;
}

function readGoal(projectRoot: string, slug: string): string | null {
  const dir = epicDirFor(projectRoot, slug);
  if (!dir) return null;
  try {
    return parseEpicGoal(fs.readFileSync(path.join(dir, "EPIC.md"), "utf8"));
  } catch {
    return null; // EPIC.md is edited by hand and may be gone; the epic itself still exists
  }
}

/** Every epic of the project, sorted by slug. `""` (no project open) has none. `home` is for tests. */
export function listEpicOverviews(projectRoot: string, home: string = os.homedir()): EpicOverview[] {
  if (!projectRoot) return [];
  // The main checkout's setting and install, as `openManagerPlan` reads them.
  const main = mainCheckoutRoot(projectRoot);
  const enabled = resolveManagerChannels(readConfig(main));
  const marketplace = enabled ? installedMaestroMarketplace(main, home) : null;
  const channelWarning = managerChannelsView(enabled, marketplace, null).marketplaceWarning;
  return listEpicSummaries(projectRoot).map((s) => ({
    ...s,
    goal: readGoal(projectRoot, s.slug),
    channelCommand: marketplace ? managerStartCommand(s.slug, marketplace) : null,
    channelWarning,
  }));
}
