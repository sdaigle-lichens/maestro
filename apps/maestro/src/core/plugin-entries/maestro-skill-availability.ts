// Bundle entry for plugins/maestro/scripts/lib/maestro-skill-availability.cjs.
//
// `maestro-install.js` (the terminal installer) seeds a fresh config with the same optional-skill
// decision the desktop app makes, and `maestro-stale-refs.cjs` (run by /maestro-update) reports the
// skill ids an existing config references that no longer resolve. Both call the functions the app
// calls, so the two paths cannot disagree about what is available. Pure `fs`; no sqlite.
//
// `309`: `isSandboxed` is re-exported for `maestro-task-status.cjs`, whose per-file rule for a hidden
// user settings file needs the same "is this command inside Claude Code's Bash sandbox" signal.

export {
  seedSkillsFor,
  findStaleSkillRefs,
  readSkillSources,
  whyUnavailable,
  isSandboxed,
} from "../skill-availability.js";
export type { SeedSkills, StaleRefsReport } from "../skill-availability.js";

export { planPrLanding, type PrLandingPlan } from "../landing-pr.js";

// `312`: the one list of user settings files, for `maestro-sandbox-allow.cjs --user-settings` and
// `maestro-task-status.cjs user-settings` (both already load this lib).
export { userConfigDirs, userSettingsFiles, type UserConfigDirs } from "../user-settings-files.js";
