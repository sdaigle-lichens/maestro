// The wording of the `/maestro` page's one-line runtime status. Every fact comes from `InstallStatus`,
// which main computes; this file only chooses the words.

import type { InstallStatus } from "../../../shared/ipc";

export type RuntimeState = "not-installed" | "update" | "app-behind" | "current";

export const RUNTIME_LINE: Record<RuntimeState, string> = {
  "not-installed": "Not installed",
  update: "Update available",
  "app-behind": "Newer than this app",
  current: "Up to date",
};

/** The command that updates the runtime from a Claude Code session. */
export const UPDATE_COMMAND = "/maestro:maestro-update";

export function runtimeState(status: InstallStatus): RuntimeState {
  if (!status.installed) return "not-installed";
  if (status.appBehind) return "app-behind";
  return status.stale ? "update" : "current";
}

/** "3 runtime files missing: a, b, c", naming at most five. */
function named(what: string, trouble: string, names: string[]): string {
  const more = names.length > 5 ? ` and ${names.length - 5} more` : "";
  return `${names.length} ${what}${names.length === 1 ? "" : "s"} ${trouble}: ${names.slice(0, 5).join(", ")}${more}.`;
}

/**
 * Which part is missing or out of date; empty when nothing is wrong. A project with no part of the runtime
 * is only "not installed", and with an app that is behind, differing files are expected, so neither is listed.
 */
export function runtimeProblems(status: InstallStatus): string[] {
  if (!status.orchestratorSkill && !status.scriptsDir) return [];
  const listOutdated = !status.appBehind;
  const problems: string[] = [];
  if (!status.orchestratorSkill) {
    problems.push("The orchestrator skill (.claude/skills/maestro/SKILL.md) is missing.");
  } else if (status.orchestratorSkillOutOfDate && listOutdated) {
    problems.push("The orchestrator skill is out of date. Updating it keeps your handoff table.");
  }
  if (status.scriptsMissing.length > 0) {
    problems.push(named("runtime file", "missing", status.scriptsMissing));
  }
  if (status.scriptsOutOfDate.length > 0 && listOutdated) {
    problems.push(named("runtime file", "out of date", status.scriptsOutOfDate));
  }
  if (status.hooksMissing.length > 0) {
    problems.push(named("session hook", "not registered", status.hooksMissing));
  }
  // `stale` with every part current means one thing (`290`): the protected plugin runs the hooks, and the
  // project's own settings still register them too.
  if (status.stale && problems.length === 0) {
    problems.push("This project still registers session hooks the maestro plugin now runs. Updating removes them.");
  }
  if (!status.configFile) {
    problems.push("No .claude/maestro.json yet. It is written the first time you save on Workflows.");
  }
  return problems;
}
