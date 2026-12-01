// The checks `land-the-task-with-pr` makes before it opens a pull request (`193`): which skill opens
// it and which branch the PR is based on. The base is what `origin/HEAD` points at, never guessed,
// and is handed to the PR skill explicitly so it never picks its own. Either missing stops the
// landing before anything is pushed.
//
// Pure: the git runner and the availability verdict are injected, as in `landing.ts`.

import { defaultBranch, originHeadUnsetMessage, type GitRunner } from "./landing-guards.js";
import type { UnavailableReason } from "./contracts.js";

export type PrLandingPlan =
  | { ok: true; prSkill: string; base: string; args: string }
  | { ok: false; reason: "missing-base" | "missing-skill"; message: string };

/** Why `unavailable` means the skill cannot be invoked, in words. */
function whyText(reason: UnavailableReason): string {
  switch (reason) {
    case "plugin-not-installed":
      return "its plugin is not installed";
    case "plugin-not-enabled":
      return "its plugin is not enabled";
    case "skill-not-in-plugin":
      return "its plugin does not ship that skill";
    case "not-found":
      return "no project, user or plugin skill has that name";
    default:
      return `it is switched off (${reason})`;
  }
}

/**
 * The PR skill and base for a landing, or the stop that names what is missing. `root` is the main
 * checkout. `unavailable` is `whyUnavailable(sources, prSkill)`: null when the skill can be invoked.
 */
export function planPrLanding(input: {
  git: GitRunner;
  root: string;
  prSkill: string;
  unavailable: UnavailableReason | null;
}): PrLandingPlan {
  const base = defaultBranch(input.git, input.root);
  if (!base) {
    return {
      ok: false,
      reason: "missing-base",
      message: `no base branch for the pull request: ${originHeadUnsetMessage(input.root)}. Nothing was pushed.`,
    };
  }
  if (input.unavailable) {
    return {
      ok: false,
      reason: "missing-skill",
      message:
        `the pull request skill \`${input.prSkill}\` is not available (${whyText(input.unavailable)}). ` +
        "Install or enable it (the default, `git:create-pr`, is in the `git` plugin), or set another skill " +
        "with the PR skill setting on the app's /maestro page (`pr_skill` in .claude/maestro.json). Nothing was pushed.",
    };
  }
  return { ok: true, prSkill: input.prSkill, base, args: `base: ${base}` };
}
