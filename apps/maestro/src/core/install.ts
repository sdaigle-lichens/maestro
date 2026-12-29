// Installing Maestro's runtime half into a project, from the app.
//
// PORTED FROM plugins/maestro/scripts/maestro-install.js, and extended. The port keeps
// every behaviour of the original (orchestrator skill install/sync/migrate, refreshed runtime
// scripts, a merged settings.json, the `# Maestro` .gitignore section); a differential test in
// test/install.test.ts holds it to that. The extension is the point of the milestone:
//
//   THE PROJECT OWNS ITS RUNTIME. The plugin's hooks.json registers the session hooks from
//   ${CLAUDE_PLUGIN_ROOT}, which resolves into the marketplace cache — a copy keyed by
//   plugin.json's version, so any edit to hooks/ or scripts/ that ships without a version bump
//   is invisible to every installed project. Registering the same hooks in the PROJECT's own
//   .claude/settings.json, pointing at $CLAUDE_PROJECT_DIR/.claude/scripts/, makes "update this
//   project's runtime" a file copy the app can do and the user can see.
//
//   What the registrations this file writes then MEAN to the plugin's own copy of the same hooks
//   is hook-arbitration.ts: the plugin's copy stands down for any hook the project registers here,
//   so both being installed is a precedence rule and not the double-firing it used to be. The one
//   exception is the channel write guard (task 122): the plugin's copy of it never stands down.
//
// Three rules this file exists to enforce:
//
//   1. PROJECT-LOCAL, NEVER GLOBAL. Every path written is under `projectRoot`, and the user's
//      ~/.claude is never written — an installer that registered hooks globally would silently
//      change every other repo on the machine.
//   2. MERGE, NEVER CLOBBER. settings.json is a file users hand-edit. Unknown keys, unrelated
//      hooks and other matchers survive; an unparseable file aborts the install instead of being
//      replaced with `{}` (which is what the legacy script did, losing the user's content).
//   3. IDEMPOTENT. A second run adds no hook entry and rewrites no identical file. The presence
//      test keys on the script's basename inside the command string, so a user who re-quoted the
//      command by hand doesn't get a duplicate.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { sha256 } from "./shared-stamp.js";
import { syncManagedRegions, syncOrchestratorDescription } from "./skill-regions.js";
import { orchestratorSkillPath } from "./render.js";
import { maestroJsonPath, readConfig, readJsonSafe, writeConfig, writeRuntimeVersion } from "./config.js";
import { compareRuntimeVersions, runtimeNeedsRefresh } from "./runtime-version.js";
import { syncProjectReports } from "./report-sync.js";
import { syncProjectHandoffs } from "./handoff-sync.js";
import { WORKER_MODULES_REL, WORKER_TRANSCRIPTS_REL, workerProjectSegment } from "./worker-runtime.js";
import { LAUNCHES_DIR_ENV, LAUNCHES_REL } from "./merge-trust.js";
import { validateConfig } from "./config-validate.js";
import { agentFileExistsIn } from "./generated-agents.js";
import { detectImplAgents } from "./detect.js";
import { discoverSkills, discoverProjectSkillsTree, type SkillIdCollision } from "./discovery.js";
import { readAllSkillTags, skillMapFromTags, type AgentAttrs } from "./skill-tags.js";
import { maestroConfigRefusal, type ConfigRefusal } from "./config-usable.js";
import { defaultV3Config, seededAgentNames, seedMissingSkillLists } from "./seed.js";
import { seedSkillsFor } from "./skill-availability.js";
import { HOOK_REGISTRATIONS, type HookRegistration } from "./hook-registrations.js";
import { realPathOrResolved, writeAtomic } from "./runtime-helpers.js";
import { removeHooksWhere, scriptNameIn, settingsRegisterScript, type Settings } from "./hook-arbitration.js";
import {
  hookDelivery,
  linkedWorktrees,
  oldFormWorktrees,
  registersMaestroHooks,
  removeMaestroHooks,
} from "./hook-delivery.js";
import { readAllProjectTags, DEFAULT_PROJECT_TAGS_DB_PATH } from "./project-tags.js";
import { applySecretScan, appRunnerNode, secretScanSetting } from "./secret-scan-hook.js";
import { readAllAgentTypes } from "./agent-types.js";
import { readAllAgentProjectTags } from "./agent-project-tags.js";
import { GLOBAL_TAG } from "./contracts.js";
import type { MaestroConfigV3 } from "./types.js";
import type { ConfigIssue, InstallReport, InstallStatus, OrchestratorSkillAction } from "./contracts.js";

export type { InstallReport, InstallStatus, OrchestratorSkillAction };

// ── locating what the app ships ────────────────────────────────────────────

/** Where the runtime files live, relative to whichever repo root we find. */
const PLUGIN_REL = path.join("plugins", "maestro");

/**
 * Walk up from `start` looking for the plugin directory that holds the runtime files.
 *
 * Same reasoning as `findUpBundledAgents` in ./discovery.ts: this module runs from
 * `apps/maestro/src/core/` under vitest and from `apps/maestro/out/main/index.js` once
 * electron-vite has bundled it, which are different depths — a fixed `../../..` silently resolves
 * to the wrong place. Exported so a test can drive it from an arbitrary depth.
 */
export function findUpPluginRoot(start: string): string | null {
  let dir = start;
  for (;;) {
    const candidate = path.join(dir, PLUGIN_REL);
    if (fs.existsSync(path.join(candidate, "templates", "maestro", "SKILL.md"))) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/**
 * The runtime files the app installs. Found by walking up to the monorepo root when running from
 * source or from a dev/build bundle; a packaged build ships the plugin inside its resources
 * directory, outside any such tree, and sets MAESTRO_PLUGIN_ROOT instead. Env-driven rather than
 * reading Electron's `process.resourcesPath`, so src/core stays free of Electron.
 */
export function defaultPluginRoot(): string | null {
  const fromEnv = process.env.MAESTRO_PLUGIN_ROOT;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  return findUpPluginRoot(import.meta.dirname);
}

export function requirePluginRoot(pluginRoot?: string): string {
  const root = pluginRoot ?? defaultPluginRoot();
  if (!root) {
    throw new Error(
      "Cannot find the Maestro runtime files the app ships (plugins/maestro). " +
        "Set MAESTRO_PLUGIN_ROOT to that directory and retry."
    );
  }
  return root;
}

/**
 * The plugin.json `version` the app currently ships — what a fresh install or a refresh stamps
 * into a project's `maestro.json` as `runtimeVersion`. The single source both delivery paths
 * compare against: this function for the app, and `maestro-check-runtime.cjs`'s read of
 * `~/.claude/plugins/installed_plugins.json` for a bare terminal session (which has no access to
 * this repo's checkout — it reads the version the marketplace cache actually installed instead).
 */
export function shippedRuntimeVersion(pluginRoot?: string): string {
  const root = requirePluginRoot(pluginRoot);
  const manifestPath = path.join(root, ".claude-plugin", "plugin.json");
  const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as { version?: string };
  if (!parsed.version) throw new Error(`${manifestPath} has no "version" field.`);
  return parsed.version;
}

// ── the manifest ───────────────────────────────────────────────────────────

export interface RuntimeAsset {
  /** Path under the plugin root, with `/` separators. */
  src: string;
  /** Destination path under the project root, with `/` separators. */
  dest: string;
  /** Copied with the executable bit, so a hook can run it directly. */
  executable?: boolean;
}

/**
 * The hook scripts the plugin runs as `.js`, copied into the project as `.cjs`.
 *
 * They keep their `.js` name in the plugin because that directory has no package.json declaring a
 * module type. Inside a project the same file sits under a package.json that may say
 * `"type": "module"`, which would make node parse their `require()` as ESM and fail the hook on
 * every tool call. The plugin's own `.cjs` scripts are copied under their existing names.
 */
const HOOK_SCRIPTS = [
  "maestro-inject-agent-context",
  "maestro-subagent-log",
  "maestro-session-log",
  "maestro-validate-tasks",
  // The orchestrator's Step 0, run as a hook rather than as prose the model executes. It
  // `require`s maestro-check-runtime.cjs (a STATIC_ASSET, already copied beside it) and, when it
  // is there, lib/maestro-agent-sync.cjs.
  "maestro-step0",
  // Auto-enables Step 4 task routing the first time /to-maestro-tasks is invoked (`047`). Same two
  // entrances as maestro-step0 above, registered on the SAME two events — it injects nothing, only
  // flips `use_maestro_tasks` in maestro.json.
  "maestro-enable-task-routing",
  // Same two entrances again, watching for /maestro-post-mortem: injects the active task's
  // `## Post-Mortem` section and a tail of `.claude/postmortems.log` as context before that skill
  // runs, so its own prose doesn't re-derive them by hand every time.
  "maestro-post-mortem-context",
  // Deterministic session names (`113`): records `maestro[-mgr]-<id8>` on the /maestro and
  // /maestro-manager entrances and applies it as the session title on UserPromptSubmit and
  // SessionStart, so a restarted session keeps the name its epic and claims recorded.
  "maestro-session-name",
  // `348`: after each hand-back the orchestrator's next action comes from code (UserPromptSubmit).
  "maestro-next-action",
  // The write guard (`078`/`082`): confines the reviewer and refactor agents (and team-meeting
  // participants) and refuses worktree-run writes into the main checkout. It is registered here
  // because those agents' frontmatter carries no `disallowedTools` — a project that gets its
  // hooks only from this install (a forked `reviewer`, a `~/.claude/agents` copy, the plugin
  // disabled) would otherwise run them with nothing confining their writes.
  "maestro-channel-write-guard",
  // `194`: keeps sessions off the approval records and the signing key (the manager excepted).
  "maestro-approval-guard",
  // `233`: refuses file tools and commands naming .env and other secret files, in a Docker worker only.
  "maestro-secret-guard",
  // `351`: refuses an Agent call for a named step whose generated agent file this checkout lacks.
  "maestro-agent-step-guard",
  // Denies AskUserQuestion at a human review until that round's review file exists (`130`).
  "maestro-human-review-gate",
  // `250`: refuses a non-approval AskUserQuestion in a Docker worker covered by manager_approval.
  "maestro-worker-question-gate",
  // `266`: with manager_plain_questions on, refuses the epic manager's question menu.
  "maestro-manager-question-gate",
  // `275`: refuses a workflow subagent's unroutable hand-back once per wrong label and run, naming the accepted labels.
  "maestro-handback-gate",
  // SessionStart: spawns the detached heartbeat that keeps an open session's claim live while it
  // waits on the user, and frees it within about a minute of the session ending (`141`).
  "maestro-session-heartbeat",
] as const;

const STATIC_ASSETS: RuntimeAsset[] = [
  // Invoked by the orchestrator skill / the app, not by a hook.
  { src: "scripts/maestro-set-session-workflow.cjs", dest: ".claude/scripts/maestro-set-session-workflow.cjs" },
  { src: "scripts/maestro-render-orchestrator.cjs", dest: ".claude/scripts/maestro-render-orchestrator.cjs" },
  { src: "scripts/maestro-task-status.cjs", dest: ".claude/scripts/maestro-task-status.cjs" },
  // The cheap staleness check — see maestro-architecture / task 027. Not registered as a hook
  // itself: it is `require`d by maestro-step0 (which is). Its CLI half stays for a human debugging
  // a project by hand; the orchestrator skill no longer runs it.
  { src: "scripts/maestro-check-runtime.cjs", dest: ".claude/scripts/maestro-check-runtime.cjs" },
  // Forked-agent sync (`031`) — list / diff / update / keep / detach, driven by the `maestro` and
  // `maestro-update` skills. Copied into the project rather than left at ${CLAUDE_PLUGIN_ROOT} for
  // the same reason every other orchestrator-invoked script is: the orchestrator calls it by
  // $CLAUDE_PROJECT_DIR path, and a project-local copy is refreshable without a version bump.
  { src: "scripts/maestro-agent-forks.cjs", dest: ".claude/scripts/maestro-agent-forks.cjs" },
  // Report reconcile (`340`) — list / apply, driven by `maestro-update`: brings an edited report copy up to the
  // newest default once the user says yes. A project copy for the same reason as maestro-agent-forks.cjs above.
  { src: "scripts/maestro-report-reconcile.cjs", dest: ".claude/scripts/maestro-report-reconcile.cjs" },
  // The orchestrator's Step 1 gate configuration (`032`), read at invocation time and injected
  // into the skill body by the !`command` line in the STEPS region. Not a hook, and not required
  // by one: it is spawned by the harness expanding the skill. Its absence is the one asset gap
  // that BREAKS an invocation rather than degrading it (node exits 1, and an injected command
  // exiting non-zero aborts the skill), which is why maestro-check-runtime.cjs checks for this
  // file by name.
  { src: "scripts/maestro-step1-gates.cjs", dest: ".claude/scripts/maestro-step1-gates.cjs" },
  // The orchestrator's end-skills line, injected the same way and under the same contract as
  // maestro-step1-gates.cjs above (exit 0, no stderr, one line).
  { src: "scripts/maestro-end-skills.cjs", dest: ".claude/scripts/maestro-end-skills.cjs" },
  // The orchestrator's Step 4 task-routing configuration (`046`), read at invocation time and
  // injected into the skill body by a !`command` line appended after Step 4's mark-task-done
  // prose. Same shape as maestro-step1-gates.cjs above — a project copy invoked by
  // $CLAUDE_PROJECT_DIR path, granted in the template's `allowed-tools`, exits 0 unconditionally.
  { src: "scripts/maestro-step4-gate.cjs", dest: ".claude/scripts/maestro-step4-gate.cjs" },
  // Resume-target lookup (`039`) for a condition-edge loop-back: whether the agent the edge points
  // to already ran this session, and if so which `agent_id` to resume instead of dispatching a
  // cold `Task`. Invoked by the orchestrator directly (granted in the template's `allowed-tools`),
  // not by a hook — a project copy for the same $CLAUDE_PROJECT_DIR reason as every other
  // orchestrator-invoked script above.
  { src: "scripts/maestro-resume-target.cjs", dest: ".claude/scripts/maestro-resume-target.cjs" },
  // Skill-id -> SKILL.md path resolver (`061`) for a project skill discovered outside the
  // repository root's `.claude/skills` — the Skill tool only indexes the root plus installed
  // plugins, so a nested id answers "Unknown skill" there. Invoked directly (by the orchestrator's
  // Step 3, and by `maestro-inject-agent-context.js`'s own require of the same underlying
  // function) rather than by a hook — a project copy for the same $CLAUDE_PROJECT_DIR reason as
  // every other orchestrator-invoked script above.
  { src: "scripts/maestro-resolve-skill-path.cjs", dest: ".claude/scripts/maestro-resolve-skill-path.cjs" },
  // The `create-workflow`/`update-workflow` skills' CLI: reads .claude/maestro.json, applies a
  // WorkflowSpec, writes it back, and re-renders the orchestrator — the same read/mutate/write/
  // re-render shape as maestro-render-orchestrator.cjs above, hence the same project-copy
  // treatment. Invoked directly by those skills, not by a hook.
  { src: "scripts/maestro-workflow-spec.cjs", dest: ".claude/scripts/maestro-workflow-spec.cjs" },
  // The epics CLI (`084`): create an epic, link tasks, show it, and the report inbox. Invoked
  // directly by the orchestrator's done step, `maestro-manager` and `to-maestro-tasks`, so it is a
  // project copy for the same $CLAUDE_PROJECT_DIR reason as every orchestrator-invoked script above.
  { src: "scripts/maestro-epic.cjs", dest: ".claude/scripts/maestro-epic.cjs" },
  // The read-only workflow drift report (`162`) run by `maestro-update`: compares each project
  // workflow with the seed workflow of the same name and prints what differs. Writes nothing, exits
  // 0. A project copy for the same $CLAUDE_PROJECT_DIR reason as every orchestrator-invoked script.
  { src: "scripts/maestro-workflow-drift.cjs", dest: ".claude/scripts/maestro-workflow-drift.cjs" },
  // DELIBERATELY NOT HERE (`209`): scripts/maestro-write-tasks.cjs. The `to-maestro-tasks` skill runs
  // it only as `node "${CLAUDE_PLUGIN_ROOT}/scripts/maestro-write-tasks.cjs"`, never by a
  // $CLAUDE_PROJECT_DIR path, so no project copy exists to go stale and parity has nothing to compare.
  // Its `./lib/maestro-tasks.cjs` is a copied asset below, resolved beside it in the plugin.
  // Shared libs every copied script requires via `./lib/…`.
  //
  // THE RULE THIS LIST ANSWERS TO: every `require("./lib/…")` reachable from a copied script has
  // to resolve from `.claude/scripts/`, including the ones written inside a try/catch. A lib the
  // manifest forgets does not fail — the catch swallows the resolution error and the tier it
  // backs silently stops existing, but only for a project running its own copy of the hook. The
  // plugin's copy, running from the marketplace cache with the whole `lib/` beside it, keeps
  // answering, so which copy won the arbitration decides what an agent is told. `035` found the
  // two sqlite tiers below missing for exactly that reason. `test/core/install.test.ts` now scans
  // the copied scripts for `require("./lib/…")` and pins every name it finds against this list.
  { src: "scripts/lib/maestro-session.cjs", dest: ".claude/scripts/lib/maestro-session.cjs" },
  { src: "scripts/lib/maestro-tasks.cjs", dest: ".claude/scripts/lib/maestro-tasks.cjs" },
  { src: "scripts/lib/maestro-skill-regions.cjs", dest: ".claude/scripts/lib/maestro-skill-regions.cjs" },
  { src: "scripts/lib/maestro-agent-sync.cjs", dest: ".claude/scripts/lib/maestro-agent-sync.cjs" },
  // Backs maestro-workflow-spec.cjs above (`applyWorkflowSpec`/`workflowToSpec`), generated from
  // apps/maestro/src/core/workflow-spec.ts.
  { src: "scripts/lib/maestro-workflow-spec.cjs", dest: ".claude/scripts/lib/maestro-workflow-spec.cjs" },
  // Backs maestro-epic.cjs above, generated from apps/maestro/src/core/epics.ts (`084`).
  { src: "scripts/lib/maestro-epic.cjs", dest: ".claude/scripts/lib/maestro-epic.cjs" },
  // The containerized worker launcher (`175`): `image` builds or reuses the project's worker image,
  // `run` starts one worker; the `ready` spawn list prints a command that calls it when the
  // project's `worker_runtime` is "docker". Run from the project copy, like maestro-epic.cjs.
  { src: "scripts/maestro-worker-runtime.cjs", dest: ".claude/scripts/maestro-worker-runtime.cjs" },
  // Backs maestro-worker-runtime.cjs above, generated from apps/maestro/src/core/worker-runtime.ts.
  { src: "scripts/lib/maestro-worker-runtime.cjs", dest: ".claude/scripts/lib/maestro-worker-runtime.cjs" },
  // Backs maestro-workflow-drift.cjs above (`162`): the seed builder, generated from seed.ts.
  { src: "scripts/lib/maestro-seed.cjs", dest: ".claude/scripts/lib/maestro-seed.cjs" },
  // Backs maestro-step1-gates.cjs and maestro-end-skills.cjs above: the one `resolveSkillLists`
  // the desktop app also uses, generated from apps/maestro/src/core/skill-lists.ts.
  { src: "scripts/lib/maestro-skill-lists.cjs", dest: ".claude/scripts/lib/maestro-skill-lists.cjs" },
  // Backs `maestro-task-status.cjs pr-plan` (`193`): whether the pull-request skill is available, and
  // the base branch, generated from skill-availability.ts and landing-pr.ts.
  { src: "scripts/lib/maestro-skill-availability.cjs", dest: ".claude/scripts/lib/maestro-skill-availability.cjs" },
  // Backs `maestro-task-status.cjs stop <name>` (`373`): each orchestrator stop's full instructions,
  // printed when a run reaches it, generated from stop-instructions.ts.
  { src: "scripts/lib/maestro-stop-instructions.cjs", dest: ".claude/scripts/lib/maestro-stop-instructions.cjs" },
  // Backs maestro-render-orchestrator.cjs's generation of named-step agents and the
  // maestro-agent-step-guard hook (`351`), generated from generated-agents.ts.
  { src: "scripts/lib/maestro-generated-agents.cjs", dest: ".claude/scripts/lib/maestro-generated-agents.cjs" },
  // The two global sqlite tiers maestro-inject-agent-context requires (`035`). Reports have no
  // seed tier at all, so without this file a project-local hook resolves NO output format for an
  // agent whose report is only global — the failure that motivated the slice. Handoffs do have a
  // seed (it rides inside maestro-session.cjs), so the same gap there degraded to the shipped
  // protocol instead of to nothing; it is copied all the same, because the global row is the tier
  // `/templates`' Handoffs tab writes and a route wired after the last install has no
  // materialized project file to answer from. Both requires stay inside a try/catch: `node`
  // < 22.5 has no `node:sqlite`, and the copy being present does not make it importable.
  { src: "scripts/lib/maestro-report-defaults.cjs", dest: ".claude/scripts/lib/maestro-report-defaults.cjs" },
  { src: "scripts/lib/maestro-report-reconcile.cjs", dest: ".claude/scripts/lib/maestro-report-reconcile.cjs" },
  { src: "scripts/lib/maestro-handoff-defaults.cjs", dest: ".claude/scripts/lib/maestro-handoff-defaults.cjs" },
  // SessionEnd cleanup. NOT the plugin's maestro-session-cleanup.sh, which does the same three
  // deletions and nothing more (its container teardown went with M5) — the twin is node because
  // the .sh parses the hook payload with python3, which a project cannot assume is installed.
  // It is also the one hook with no arbitration guard: both copies `rm -f` the same three files,
  // so a double fire is unobservable and a bash reimplementation of hook-arbitration.ts to
  // suppress a no-op would cost more than it saves.
  { src: "scripts/maestro-session-cleanup.cjs", dest: ".claude/scripts/maestro-session-cleanup.cjs" },
  ...HOOK_SCRIPTS.map((name) => ({
    src: `scripts/${name}.js`,
    dest: `.claude/scripts/${name}.cjs`,
  })),
];

/**
 * Every file the app copies into a project, in a stable order.
 *
 * THE HANDOFF TEMPLATES USED TO BE HERE (`033`). Roughly 23 of the ~37 files an install wrote were
 * `templates/handoffs/<sender>/<receiver>.md` copied to `.claude/templates/handoffs/`, which is
 * where the injector's fallback looked. They are gone, and the argument is the same one
 * `syncedFrom` was built on one directory over: a fallback that every install blind-overwrites can
 * never hold an opinion, so a user who edited one lost the edit silently. The tier that holds an
 * opinion now is `~/.claude/maestro-handoff-defaults.sqlite`, and what an install materializes from
 * it is `.claude/handoffs/<sender>/<receiver>.md` — tracked in `maestro.json`'s `handoffs` slice,
 * for exactly the routes the project's workflows wire, and never overwritten once edited. See
 * `handoff-sync.ts`. `pluginRoot` is kept in the signature because callers pass it and because a
 * future asset may need it again; nothing reads it today.
 */
export function runtimeAssets(_pluginRoot?: string): RuntimeAsset[] {
  return [...STATIC_ASSETS];
}

// ── the hooks ──────────────────────────────────────────────────────────────

/** The form earlier releases wrote; a re-install rewrites exactly this, never a user's own command. */
const LEGACY_SCRIPTS_VAR = "$CLAUDE_PROJECT_DIR/.claude/scripts";

/**
 * Hook scripts earlier releases registered and copied that this one no longer ships.
 *
 * Dropping a script from the manifest only stops NEW installs getting it; a project installed
 * before the removal keeps the settings.json entry and the file, and the entry then fires at a
 * script nothing refreshes. Install therefore removes both (`removeRetiredHooks`), and uninstall
 * still recognises these names so it can clean up a project that was never re-installed.
 */
export const RETIRED_HOOK_SCRIPTS = ["bash-validation.sh"];
const RETIRED_SCRIPT_NAMES: ReadonlySet<string> = new Set(RETIRED_HOOK_SCRIPTS);

export {
  HOOK_REGISTRATIONS,
  SESSION_NAME_EXPANSION_MATCHER,
  CHANNEL_GUARD_MATCHER,
  APPROVAL_GUARD_MATCHER,
  type HookEvent,
  type HookRegistration,
} from "./hook-registrations.js";

// Re-exported for uninstall.ts, which is this file's mirror: it has to read the same settings.json
// with the same tolerance for keys neither module wrote.
export type { HookCommand, HookEntry, Settings } from "./hook-arbitration.js";

/**
 * Is this registration already in `settings`?
 *
 * `settingsRegisterScript` is shared with the runtime guard in hook-arbitration.ts on purpose: the
 * installer uses it so a re-quoted command doesn't get a duplicate entry that fires the hook twice,
 * and the plugin's copy of a hook uses the same test to decide the project owns that hook and stand
 * down (except the channel write guard, task 122, whose plugin copy never stands down). Two
 * answers to "is this script registered here?" that could disagree would put those two mechanisms
 * at odds.
 */
function hasHook(settings: Settings, reg: HookRegistration): boolean {
  return settingsRegisterScript(settings, reg.event, reg.script);
}

/** Add every missing registration to `settings` in place. Returns the ids added. */
function addMissingHooks(settings: Settings, regs: HookRegistration[] = HOOK_REGISTRATIONS): string[] {
  const added: string[] = [];
  for (const reg of regs) {
    if (hasHook(settings, reg)) continue;
    settings.hooks ??= {};
    const list = (settings.hooks[reg.event] ??= []);
    // Reuse an existing entry for the same matcher rather than adding a second one, so a user's
    // own Bash hook and ours live side by side under one matcher — as the legacy installer did.
    let entry = list.find((e) => e && e.matcher === reg.matcher && Array.isArray(e.hooks));
    if (!entry) {
      entry = { matcher: reg.matcher, hooks: [] };
      list.push(entry);
    }
    entry.hooks!.push({ type: "command", command: reg.command });
    added.push(reg.id);
  }
  return added;
}

/**
 * The permission allow rules for agent channel writes (`139`, corrected by `197`). The auto-mode
 * classifier intermittently denied a worktree agent's write into the MAIN checkout's
 * `.claude/channels/`; an explicit allow rule is evaluated before it. Two things the original rule
 * got wrong (Claude Code's permission docs, "Read and Edit"):
 *  - a `Write(path)` rule with a path never matches anything: file rules are checked as `Edit(path)`,
 *    which covers Write, MultiEdit and NotebookEdit. So the rule is `Edit(...)`.
 *  - a single leading slash anchors at the session's PRIMARY working directory, so a session started
 *    in a worktree does not cover the main checkout's absolute channel paths a worktree agent is
 *    shown (`163`). `//path` is absolute from the filesystem root, so a second rule names the main
 *    checkout's channels directory absolutely. It is machine-specific, so it goes in the gitignored
 *    `.claude/settings.local.json`, never the committed `settings.json`, which keeps only the
 *    portable anchored rule.
 */
export const CHANNEL_WRITE_ALLOW_RULE = "Edit(/.claude/channels/**)";

/** The pre-`197` rule: accepted by Claude Code but never matched. An install replaces it. */
const LEGACY_CHANNEL_WRITE_ALLOW_RULE = "Write(/.claude/channels/**)";

/**
 * The main checkout's real root for `projectRoot`: the parent of the git common dir (so an install run
 * from a linked worktree still names the main checkout), else `projectRoot` itself. Symlinks resolved.
 *
 * Not `mainCheckoutRoot` in worktree.ts, on purpose (`213`): that one is spawn-free (it rides the
 * maestro-session bundle, which may not spawn) and answers the folder as given. This one asks git, so it
 * works from any subfolder, and resolves symlinks, because the `//` sandbox rule it feeds is matched
 * against real paths.
 */
function realMainCheckoutRoot(projectRoot: string): string {
  try {
    const common = execFileSync("git", ["rev-parse", "--git-common-dir"], {
      cwd: projectRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const abs = realPathOrResolved(path.resolve(projectRoot, common));
    if (path.basename(abs) === ".git") return path.dirname(abs);
  } catch {
    // not a git checkout: fall through
  }
  return realPathOrResolved(projectRoot);
}

/** The absolute (`//`) rule covering the main checkout's channels directory. */
function channelWriteAbsoluteRule(mainRoot: string): string {
  return `Edit(//${mainRoot.replace(/^\/+/, "").replace(/\/+$/, "")}/.claude/channels/**)`;
}

/** The machine-specific absolute rule for `projectRoot`'s main checkout (goes in settings.local.json). */
function channelLocalAllowRule(projectRoot: string): string {
  return channelWriteAbsoluteRule(realMainCheckoutRoot(projectRoot));
}

/** Every channel allow rule an install writes for `projectRoot`, anchored rule first. */
export function channelAllowRules(projectRoot: string): string[] {
  return [CHANNEL_WRITE_ALLOW_RULE, channelLocalAllowRule(projectRoot)];
}

/**
 * `248`: the sandbox entries for this project's workers cache folder
 * (`~/.cache/maestro/workers/<project>-<hash8>`), which `finish-worker` deletes folders under and where
 * the worker-image lock lives (`worker-lock.ts`, `.locks/`). The key is the main checkout's path, and the
 * path as given when that differs (a symlinked folder), so the entry matches whichever one the manager
 * hashes. The segment is `workerProjectSegment`, the one `workerTranscriptDir` uses. Goes in the
 * gitignored settings.local.json: it names this machine's cache. The same list is built in
 * `maestro-install.js` (a parity test holds them equal).
 */
export function workersCacheAllowEntries(projectRoot: string): string[] {
  return homeRelativeEntries(projectRoot, WORKER_TRANSCRIPTS_REL);
}

/**
 * `271`: the same for the worker-modules project folder (`~/.cache/maestro/worker-modules/<project>-<hash8>`),
 * which `finish-worker` also deletes a worker's container-only node_modules from (`216`).
 */
export function workerModulesAllowEntries(projectRoot: string): string[] {
  return homeRelativeEntries(projectRoot, WORKER_MODULES_REL);
}

/**
 * `271`: every folder the sandbox must let a manager read AND write to finish a Docker worker and prune its
 * images: the workers cache folder and the worker-modules project folder. A recursive delete must read the
 * tree, and the home folder is read-denied, so each entry goes in both `allowRead` and `allowWrite`.
 */
export function workerSandboxEntries(projectRoot: string): string[] {
  return [...workersCacheAllowEntries(projectRoot), ...workerModulesAllowEntries(projectRoot)];
}

/**
 * `327`: the sandbox entry that lets a manager session READ the host launch records (`merge-trust.ts`'s
 * `launchesDir`: `~/.config/maestro/launches`, or `MAESTRO_LAUNCHES_DIR` when set), so `close-worker` can tell a
 * merged Docker worker's task from a host one. It goes in `allowRead` ONLY: a sandboxed session must never
 * write a launch record (it could forge a `host` or `docker` one). Never the whole `~/.config/maestro`, which
 * holds the signing keys and approvals that stay denied. Mirrored by `maestro-install.js`.
 */
export function launchesAllowReadEntries(env: Record<string, string | undefined> = process.env): string[] {
  const override = env[LAUNCHES_DIR_ENV]?.trim();
  return [override ? override : `~/${LAUNCHES_REL.split(path.sep).join("/")}`];
}

function homeRelativeEntries(projectRoot: string, rel: string): string[] {
  const roots = [realMainCheckoutRoot(projectRoot), path.resolve(projectRoot)];
  return [...new Set(roots)].map((r) => `~/${rel.split(path.sep).join("/")}/${workerProjectSegment(r)}`);
}

type SandboxList = "allowWrite" | "allowRead";

function addSandboxList(settings: Settings, key: SandboxList, entries: string[]): string[] {
  const s = settings as Record<string, unknown>;
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  if (s.sandbox !== undefined && !isObj(s.sandbox)) return [];
  const sandbox = (s.sandbox as Record<string, unknown> | undefined) ?? {};
  if (sandbox.filesystem !== undefined && !isObj(sandbox.filesystem)) return [];
  const fsPart = (sandbox.filesystem as Record<string, unknown> | undefined) ?? {};
  if (fsPart[key] !== undefined && !Array.isArray(fsPart[key])) return [];
  const current = (fsPart[key] as unknown[] | undefined) ?? [];
  const added = entries.filter((e) => !current.includes(e));
  if (!added.length) return [];
  fsPart[key] = [...current, ...added];
  sandbox.filesystem = fsPart;
  s.sandbox = sandbox;
  return added;
}

/**
 * `248`: put `entries` in `sandbox.filesystem.allowWrite` in place. Every other key and entry survives; a
 * non-object `sandbox` or `filesystem`, or a non-array `allowWrite`, is the user's and is left alone.
 * Returns the entries added.
 */
export function addSandboxAllowWrite(settings: Settings, entries: string[]): string[] {
  return addSandboxList(settings, "allowWrite", entries);
}

/** `271`: `addSandboxAllowWrite` for `sandbox.filesystem.allowRead`. */
export function addSandboxAllowRead(settings: Settings, entries: string[]): string[] {
  return addSandboxList(settings, "allowRead", entries);
}

/**
 * `271`: both lists at once, for the worker folders. Returns the distinct entries added to either.
 */
export function addSandboxReadWrite(settings: Settings, entries: string[]): string[] {
  return [
    ...new Set([...addSandboxList(settings, "allowWrite", entries), ...addSandboxList(settings, "allowRead", entries)]),
  ];
}

/**
 * `248`, `271`: the inverse of `addSandboxReadWrite` for uninstall: drop exactly `entries` from
 * `sandbox.filesystem.allowWrite` and `allowRead`, and the list, `filesystem` and `sandbox` objects only
 * where WE emptied them. Returns whether anything was removed.
 */
export function removeSandboxReadWrite(settings: Settings, entries: string[]): boolean {
  return removeSandboxLists(settings, entries, ["allowWrite", "allowRead"]);
}

/** `327`: the inverse of `addSandboxAllowRead` for uninstall: `allowRead` only, the user's `allowWrite` untouched. */
export function removeSandboxAllowRead(settings: Settings, entries: string[]): boolean {
  return removeSandboxLists(settings, entries, ["allowRead"]);
}

function removeSandboxLists(settings: Settings, entries: string[], keys: readonly SandboxList[]): boolean {
  const s = settings as Record<string, unknown>;
  const sandbox = s.sandbox as Record<string, unknown> | undefined;
  const fsPart = sandbox?.filesystem as Record<string, unknown> | undefined;
  if (!sandbox || typeof sandbox !== "object" || !fsPart || typeof fsPart !== "object") return false;
  let removed = false;
  for (const key of keys) {
    const list = fsPart[key];
    if (!Array.isArray(list)) continue;
    const kept = list.filter((e) => !entries.includes(e as string));
    if (kept.length === list.length) continue;
    removed = true;
    if (kept.length > 0) fsPart[key] = kept;
    else delete fsPart[key];
  }
  if (!removed) return false;
  if (Object.keys(fsPart).length === 0) delete sandbox.filesystem;
  if (Object.keys(sandbox).length === 0) delete s.sandbox;
  return true;
}

/** `248`: `removeSandboxReadWrite` kept under its old name; it now covers both lists. */
export const removeSandboxAllowWrite = removeSandboxReadWrite;

/** `settingsPathFor`'s clone-local sibling, where the machine-specific absolute rule lives. */
export function localSettingsPathFor(projectRoot: string): string {
  return path.join(projectRoot, ".claude", "settings.local.json");
}

/**
 * Put `rules` into `permissions.allow` in place and drop the legacy `Write(...)` rule. The portable
 * anchored rule goes in the committed settings.json and the absolute one in the gitignored
 * settings.local.json (`197`), so each caller passes its own file's rules. Every other key and rule
 * survives. A non-object `permissions` or non-array `allow` is left alone (it is the user's, and not
 * ours to repair). Returns the rules added and whether the file changed at all, since removing the
 * legacy rule alone is a change with nothing added.
 */
export function addChannelAllowRules(
  settings: Settings,
  rules: string[],
  drop: string[] = []
): { added: string[]; changed: boolean } {
  const list = permissionList(settings, "allow");
  if (!list) return { added: [], changed: false };
  const { perms, rules: before } = list;
  // `drop`: rules that must not live in this file (the absolute rule in the committed settings.json,
  // where an earlier build put it); removed on every install so an update migrates them out.
  const allow = before.filter((r) => r !== LEGACY_CHANNEL_WRITE_ALLOW_RULE && !drop.includes(r as string));
  const added = rules.filter((r) => !allow.includes(r));
  const changed = added.length > 0 || allow.length !== before.length;
  if (!changed) return { added, changed };
  perms.allow = [...allow, ...added];
  settings.permissions = perms;
  return { added, changed };
}

type PermissionKey = "allow" | "deny";

/**
 * `settings.permissions[key]` for adding rules to: the (possibly new) permissions object and the
 * current rule list, or null when `permissions` is not an object or the list is not an array (it is
 * the user's, and not ours to repair).
 */
function permissionList(
  settings: Settings,
  key: PermissionKey
): { perms: Partial<Record<PermissionKey, unknown>>; rules: unknown[] } | null {
  const permissions = settings.permissions;
  if (
    permissions !== undefined &&
    (permissions === null || typeof permissions !== "object" || Array.isArray(permissions))
  )
    return null;
  const perms = (permissions ?? {}) as Partial<Record<PermissionKey, unknown>>;
  if (perms[key] !== undefined && !Array.isArray(perms[key])) return null;
  return { perms, rules: (perms[key] ?? []) as unknown[] };
}

/**
 * Remove `ours` from `settings.permissions[key]` in place. The list and `permissions` are dropped
 * only when WE emptied them, so nothing of the user's is tidied away. Returns whether any rule went.
 */
function removePermissionRules(settings: Settings, key: PermissionKey, ours: readonly string[]): boolean {
  const perms = settings.permissions as Partial<Record<PermissionKey, unknown>> | null | undefined;
  if (!perms || typeof perms !== "object" || !Array.isArray(perms[key])) return false;
  const list = perms[key] as unknown[];
  const kept = list.filter((r) => !ours.includes(r as string));
  if (kept.length === list.length) return false;
  if (kept.length > 0) perms[key] = kept;
  else delete perms[key];
  if (Object.keys(perms).length === 0) delete settings.permissions;
  return true;
}

/**
 * Undo `addChannelAllowRule` in place (uninstall). Removes only the exact rule; `allow` and
 * `permissions` are dropped only when WE emptied them, so nothing of the user's is tidied away.
 * Returns whether the rule was removed.
 */
export function removeChannelAllowRule(settings: Settings, projectRoot: string): boolean {
  return removePermissionRules(settings, "allow", [LEGACY_CHANNEL_WRITE_ALLOW_RULE, ...channelAllowRules(projectRoot)]);
}

/**
 * `194`: the permission deny rules for the approval records and the key that signs the user's
 * answers, both under the user's home. No session edits a record or reads the key through its tools.
 * An `Edit` deny also keeps a sandboxed command from writing there, which is why the sandbox
 * allow-list excludes the epic manager's approval commands. Permission-level protection on the host,
 * not the isolation a worker container gives.
 */
export const APPROVAL_DENY_RULES = [
  "Read(~/.config/maestro/keys/**)",
  "Edit(~/.config/maestro/keys/**)",
  "Edit(~/.config/maestro/approvals/**)",
];

/** Add the missing `APPROVAL_DENY_RULES` to `permissions.deny` in place. Returns the rules added. */
export function addApprovalDenyRules(settings: Settings): string[] {
  const list = permissionList(settings, "deny");
  if (!list) return [];
  const { perms, rules: deny } = list;
  const missing = APPROVAL_DENY_RULES.filter((r) => !deny.includes(r));
  if (!missing.length) return [];
  perms.deny = [...deny, ...missing];
  settings.permissions = perms;
  return missing;
}

/** Undo `addApprovalDenyRules` in place (uninstall), as `removeChannelAllowRule` does. */
export function removeApprovalDenyRules(settings: Settings): boolean {
  return removePermissionRules(settings, "deny", APPROVAL_DENY_RULES);
}

/**
 * Move each of our hooks registered under an older matcher to its current one, in place (`132`:
 * the review gate went from `AskUserQuestion` to `AskUserQuestion|SendMessage`). `addMissingHooks`
 * skips a script already registered on its event whatever the matcher, so without this a re-install
 * would keep the old one forever. An entry holding only our hook has its matcher rewritten; from an
 * entry shared with other hooks ours is removed, and `addMissingHooks` adds it back. Returns the ids
 * moved.
 */
function updateHookMatchers(settings: Settings, regs: HookRegistration[] = HOOK_REGISTRATIONS): string[] {
  const moved: string[] = [];
  for (const reg of regs) {
    const entries = settings.hooks?.[reg.event];
    if (!Array.isArray(entries)) continue;
    const ours = (h: { command?: unknown } | null | undefined) =>
      !!h && typeof h.command === "string" && h.command.includes(`.claude/scripts/${reg.script}`);
    if (entries.some((e) => e && e.matcher === reg.matcher && Array.isArray(e.hooks) && e.hooks.some(ours))) continue;
    for (const entry of entries) {
      if (!entry || entry.matcher === reg.matcher || !Array.isArray(entry.hooks) || !entry.hooks.some(ours)) continue;
      if (entry.hooks.every(ours)) entry.matcher = reg.matcher;
      else entry.hooks = entry.hooks.filter((h) => !ours(h));
      moved.push(reg.id);
      break;
    }
  }
  return moved;
}

/**
 * Rewrite our hooks still carrying the legacy `$CLAUDE_PROJECT_DIR` command to the current one, in
 * place. `addMissingHooks` skips a registered script, so without this a re-install would leave the
 * subfolder-breaking command forever. Only the exact legacy string is replaced. Returns the ids.
 */
function updateHookCommands(settings: Settings, regs: HookRegistration[] = HOOK_REGISTRATIONS): string[] {
  const updated: string[] = [];
  for (const reg of regs) {
    const legacy = `node "${LEGACY_SCRIPTS_VAR}/${reg.script}"`;
    for (const entry of settings.hooks?.[reg.event] ?? []) {
      if (!entry || !Array.isArray(entry.hooks)) continue;
      for (const h of entry.hooks) {
        if (h && h.command === legacy) {
          h.command = reg.command;
          updated.push(reg.id);
        }
      }
    }
  }
  return updated;
}

/**
 * Strip every retired script's hook from `settings` in place. Returns the ids removed.
 *
 * Same discipline as uninstall.ts, and the same shared helper: a command is ours only if it points
 * into `.claude/scripts/` and names a retired script, and an entry or event list is dropped only
 * where WE emptied it.
 */
function removeRetiredHooks(settings: Settings): string[] {
  return removeHooksWhere(settings, (command) => scriptNameIn(command, RETIRED_SCRIPT_NAMES));
}

export function settingsPathFor(projectRoot: string): string {
  return path.join(projectRoot, ".claude", "settings.json");
}

/**
 * Read the project's settings, or throw.
 *
 * The legacy installer swallowed a parse error and continued with `{}`, which then overwrote the
 * user's whole settings file with just our hook. A settings.json that doesn't parse is a mistake
 * the user has to see, and the only safe response is to write nothing.
 */
export function readSettings(settingsPath: string): Settings {
  if (!fs.existsSync(settingsPath)) return {};
  const raw = fs.readFileSync(settingsPath, "utf8");
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    return parsed as Settings;
  } catch {
    throw new Error(
      `${settingsPath} is not valid JSON, so installing would overwrite it. ` +
        "Fix or move that file, then run the install again. Nothing has been written."
    );
  }
}

/** Write JSON where a crash mid-write cannot leave a truncated file behind. */
export function writeJsonAtomic(target: string, value: unknown): void {
  writeAtomic(target, JSON.stringify(value, null, 2));
}

// ── the pieces of an install ───────────────────────────────────────────────

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

export function projectPath(projectRoot: string, dest: string): string {
  return path.join(projectRoot, ...dest.split("/"));
}

/**
 * Install / refresh the orchestrator skill. Unchanged from the legacy script:
 *   absent            → the template, copied whole
 *   has the markers   → plugin-owned regions re-synced, the rendered HANDOFFS body preserved, and
 *                       the frontmatter description moved forward when it still equals a known
 *                       earlier template description (a hand-edited one is kept, `278`)
 *   predates them     → backed up to SKILL.md.bak and replaced (nothing can locate the regions)
 */
export function installOrchestratorSkill(
  templatePath: string,
  destPath: string
): { action: OrchestratorSkillAction; regions: string[]; backup: string | null } {
  const template = fs.readFileSync(templatePath, "utf8");
  ensureDir(path.dirname(destPath));
  if (!fs.existsSync(destPath)) {
    fs.writeFileSync(destPath, template);
    return { action: "installed", regions: [], backup: null };
  }

  const installed = fs.readFileSync(destPath, "utf8");
  const { text: regionsSynced, synced, missing } = syncManagedRegions(installed, template);

  if (missing.length > 0) {
    const backup = `${destPath}.bak`;
    fs.writeFileSync(backup, installed);
    fs.writeFileSync(destPath, template);
    return { action: "migrated", regions: [], backup };
  }

  const { text } = syncOrchestratorDescription(regionsSynced, template);
  if (text === installed) return { action: "unchanged", regions: [], backup: null };
  fs.writeFileSync(destPath, text);
  return { action: "synced", regions: synced, backup: null };
}

// `036`: not everything under this header is removed at SessionEnd any more — a channel file
// survives it (only `.consumed/` and anything past the age cap is swept) — so the header no longer
// claims that of the whole block. It is still all ephemeral, project-local state that regenerates
// on its own and has no business in git.
const GITIGNORE_HEADER = "# Maestro ephemeral session state — recreated as needed, never committed";

export const GITIGNORE_ENTRIES = [
  "**/.claude/maestro_session.json",
  "**/.claude/maestro_session.log.jsonl",
  "**/.claude/maestro_session_tasks.json",
  "**/.claude/channels/",
  // `064`: the per-session replacement for the three flat names above. This list is only ever
  // appended AT INSTALL TIME, so it alone would leak the directory into git on every project
  // installed before `064` until someone re-installed — which is why `ensureSessionsRoot` also
  // writes a `.gitignore` containing `*` into the directory as it creates it. This entry is for
  // new installs; that one is the mechanism.
  "**/.claude/maestro_sessions/",
  // `066`: task claims — the same "entry for new installs, ensureClaimsDir()'s own `*` .gitignore
  // is the mechanism for everyone else" split as maestro_sessions/ above. Nested under
  // maestro-tasks/ (user-authored, committed content) rather than directly under .claude/, so it
  // needs its own line here rather than reusing that directory's ignore rules.
  "**/.claude/maestro-tasks/claims/",
  // `420`: the test record of a task in no epic (lone-test-record.ts), which writes its own `*` .gitignore too.
  "**/.claude/maestro-tasks/tested/",
  // `172`: the generated HTML plan pages /to-maestro-tasks writes. Regenerated on demand, never
  // committed; a re-install appends it to an existing block (appendGitignoreEntries is idempotent).
  "**/.claude/maestro-tasks/views/",
  // `080`: the durable run-metrics directory. recordRun also writes a `*` .gitignore into it, which is
  // the mechanism for a project installed before this line existed.
  "**/.claude/maestro-metrics/",
  // `197`: the clone-local settings file holds the machine-specific absolute channel allow rule.
  "**/.claude/settings.local.json",
  // `204`: the channel-write guard's log (`202`), written under `.claude/logs/`. Never committed.
  "**/.claude/logs/",
];

/** Append the missing entries under the Maestro header. Returns true if the file changed. */
function appendGitignoreEntries(gitignorePath: string, entries: string[]): boolean {
  const existed = fs.existsSync(gitignorePath);
  const existing = existed ? fs.readFileSync(gitignorePath, "utf8") : "";
  const present = new Set(existing.split(/\r?\n/).map((l) => l.trim()));
  const missing = entries.filter((e) => !present.has(e));
  if (missing.length === 0) return false;
  const needsHeader = !present.has(GITIGNORE_HEADER);
  let block = (needsHeader ? GITIGNORE_HEADER + "\n" : "") + missing.join("\n") + "\n";
  if (existed && existing && !existing.endsWith("\n")) block = "\n" + block;
  ensureDir(path.dirname(gitignorePath));
  fs.appendFileSync(gitignorePath, block);
  return true;
}

/** The git toplevel for `startDir`, or null when it isn't a repo. */
export function findRepoRoot(startDir: string): string | null {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: startDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

/**
 * Belt-and-suspenders for monorepos: ignore EVERY nested .claude session file across the tree
 * from the repo-root .gitignore. Each entry starts with a recursive-wildcard segment, so it
 * matches .claude/ at any depth (including the root) and a session log left behind in any
 * package is covered without a per-package .gitignore.
 */
function ensureRepoRootGitignore(repoRoot: string | null): boolean {
  if (!repoRoot) return false;
  return appendGitignoreEntries(path.join(repoRoot, ".gitignore"), GITIGNORE_ENTRIES);
}

// ── status ─────────────────────────────────────────────────────────────────

/**
 * Digest of a set of runtime files, by content.
 *
 * `read` returns the bytes on one side (what the app ships) or null for a file the project is
 * missing, so an incomplete install can never hash equal to a complete one. Order comes from the
 * manifest, and each entry mixes in its destination path, so moving a file changes the id.
 */
function runtimeDigest(assets: RuntimeAsset[], read: (a: RuntimeAsset) => Buffer | null): string {
  const h = createHash("sha256");
  for (const asset of assets) {
    const bytes = read(asset);
    h.update(asset.dest)
      .update("\0")
      .update(bytes ? sha256(bytes) : "absent")
      .update("\n");
  }
  // Hook registration is part of the runtime's identity: adding a hook to HOOK_REGISTRATIONS
  // without touching a script still makes every installed project out of date.
  for (const reg of HOOK_REGISTRATIONS) h.update(reg.id).update("\0").update(reg.command).update("\n");
  return h.digest("hex").slice(0, 12);
}

export async function installStatus(projectRoot: string, pluginRoot?: string): Promise<InstallStatus> {
  const root = requirePluginRoot(pluginRoot);
  const assets = runtimeAssets(root);

  const scriptsMissing: string[] = [];
  const scriptsOutOfDate: string[] = [];
  for (const asset of assets) {
    const dest = projectPath(projectRoot, asset.dest);
    if (!fs.existsSync(dest)) {
      scriptsMissing.push(asset.dest);
      continue;
    }
    if (sha256(fs.readFileSync(dest)) !== sha256(fs.readFileSync(path.join(root, ...asset.src.split("/"))))) {
      scriptsOutOfDate.push(asset.dest);
    }
  }

  const skillPath = orchestratorSkillPath(projectRoot);
  const hasSkill = fs.existsSync(skillPath);
  let skillOutOfDate = false;
  if (hasSkill) {
    const installed = fs.readFileSync(skillPath, "utf8");
    const template = fs.readFileSync(path.join(root, "templates", "maestro", "SKILL.md"), "utf8");
    const sync = syncManagedRegions(installed, template);
    // A pre-managed-regions install (missing markers) is out of date too — installing migrates it.
    // So is a description an install would move forward (`278`).
    skillOutOfDate = sync.missing.length > 0 || syncOrchestratorDescription(sync.text, template).text !== installed;
  }

  const settingsPath = settingsPathFor(projectRoot);
  let settings: Settings = {};
  let settingsUnreadable = false;
  try {
    settings = readSettings(settingsPath);
  } catch {
    settingsUnreadable = true;
  }
  // `290`: with the protected plugin delivering every hook, "registered" means delivered by it, and a
  // project-local registration still in either settings file is what makes the install stale.
  const delivery = hookDelivery(projectRoot);
  let localSettings: Settings = {};
  try {
    localSettings = readSettings(localSettingsPathFor(projectRoot));
  } catch {
    localSettings = {};
  }
  const oldForm = delivery.protected && (registersMaestroHooks(settings) || registersMaestroHooks(localSettings));
  const hooksRegistered: string[] = [];
  const hooksMissing: string[] = [];
  for (const reg of HOOK_REGISTRATIONS) {
    const registered = delivery.protected || (!settingsUnreadable && hasHook(settings, reg));
    (registered ? hooksRegistered : hooksMissing).push(reg.id);
  }

  const scriptsDir = fs.existsSync(path.join(projectRoot, ".claude", "scripts"));
  const installed = hasSkill && scriptsDir;
  // `087`: the same semantic comparison `refreshStaleRuntime()` uses. A project stamped newer than
  // this app's runtime differs from it by content too, but "update" would be a downgrade.
  const stamped = readJsonSafe<MaestroConfigV3>(maestroJsonPath(projectRoot))?.runtimeVersion;
  const shippedVersion = shippedRuntimeVersion(root);
  const appBehind =
    installed && typeof stamped === "string" && compareRuntimeVersions(stamped, shippedVersion) === "newer"
      ? { projectVersion: stamped, shippedVersion }
      : null;
  const stale =
    installed &&
    !appBehind &&
    (scriptsMissing.length > 0 || scriptsOutOfDate.length > 0 || hooksMissing.length > 0 || oldForm || skillOutOfDate);

  return {
    projectRoot,
    installed,
    orchestratorSkill: hasSkill,
    scriptsDir,
    configFile: fs.existsSync(maestroJsonPath(projectRoot)),
    orchestratorSkillOutOfDate: skillOutOfDate,
    scriptsMissing,
    scriptsOutOfDate,
    hooksRegistered,
    hooksMissing,
    hooksProtected: delivery.protected,
    hooksWhy: delivery.why,
    shippedRuntimeId: runtimeDigest(assets, (a) => fs.readFileSync(path.join(root, ...a.src.split("/")))),
    installedRuntimeId: runtimeDigest(assets, (a) => {
      const dest = projectPath(projectRoot, a.dest);
      return fs.existsSync(dest) ? fs.readFileSync(dest) : null;
    }),
    stale,
    appBehind,
    settingsUnreadable,
  };
}

// ── install ────────────────────────────────────────────────────────────────

/**
 * Install or update Maestro's runtime in `projectRoot`. Idempotent.
 *
 * Ordering is deliberate. Everything that can refuse — a missing plugin root, an unparseable
 * settings.json — is checked BEFORE the first byte is written, so a rejected install leaves the
 * project exactly as it was and the user can fix the cause and press the button again. Past that
 * point every step is a copy or an append that re-running completes.
 *
 * `reportsDbPath` overrides the global report-defaults store the report sync step reads —
 * exposed only so tests don't touch the real machine's `~/.claude/maestro-report-defaults.sqlite`
 * (mirrors `skill-tags.ts`'s tests taking an explicit `dbPath`); every real caller omits it.
 * `projectTagsDbPath` is the same test-isolation escape hatch for the first-install seed's read of
 * the global Project Tags catalog, below, and `handoffsDbPath` for the handoff sync's read of
 * `~/.claude/maestro-handoff-defaults.sqlite`.
 */
export async function installRuntime(
  projectRoot: string,
  pluginRoot?: string,
  reportsDbPath?: string,
  projectTagsDbPath?: string,
  handoffsDbPath?: string
): Promise<InstallReport> {
  if (!projectRoot) throw new Error("No project is open.");
  if (!fs.existsSync(projectRoot)) throw new Error(`${projectRoot} does not exist.`);
  const root = requirePluginRoot(pluginRoot);

  // Preflight: parse settings.json before writing anything. Throws with a message the UI shows.
  const settingsPath = settingsPathFor(projectRoot);
  const settings = readSettings(settingsPath);
  const localSettingsPath = localSettingsPathFor(projectRoot);
  const localSettings = readSettings(localSettingsPath);

  // Preflight, same rule as settings.json: an existing maestro.json that is not a parseable
  // version-3 config is the user's authored graph and is neither blanked nor stamped over (`096`).
  // Refuse before the first write, so the project is left exactly as it was.
  const configFile = maestroJsonPath(projectRoot);
  if (fs.existsSync(configFile)) {
    const configRefusal = maestroConfigRefusal(fs.readFileSync(configFile, "utf8"));
    if (configRefusal) return refusedReport(projectRoot, root, configRefusal);
  }

  const assets = runtimeAssets(root);

  const orchestratorSkill = installOrchestratorSkill(
    path.join(root, "templates", "maestro", "SKILL.md"),
    orchestratorSkillPath(projectRoot)
  );

  // Copy only what differs. "Always refreshed" in the legacy script meant an unconditional
  // copyFileSync; comparing first is what lets a second run report nothing left to do.
  const scriptsWritten: string[] = [];
  for (const asset of assets) {
    const from = path.join(root, ...asset.src.split("/"));
    const to = projectPath(projectRoot, asset.dest);
    const source = fs.readFileSync(from);
    if (fs.existsSync(to) && sha256(fs.readFileSync(to)) === sha256(source)) continue;
    ensureDir(path.dirname(to));
    fs.writeFileSync(to, source);
    if (asset.executable) fs.chmodSync(to, 0o755);
    scriptsWritten.push(asset.dest);
  }
  // The scripts dir exists even when every file was already current, so status can rely on it.
  ensureDir(path.join(projectRoot, ".claude", "scripts"));

  const hooksRemoved = removeRetiredHooks(settings);
  // `290`: the protected plugin delivers every hook from a folder no sandboxed session can replace, so the
  // project's settings register none of them and the ones found are removed (the migration), from the
  // gitignored settings.local.json too. Otherwise the project-local `.claude/scripts` form, as before.
  const delivery = hookDelivery(projectRoot);
  let hooksMoved: string[] = [];
  let hooksAdded: string[] = [];
  let hooksMigrated: string[] = [];
  let localHooksMigrated: string[] = [];
  if (delivery.protected) {
    hooksMigrated = removeMaestroHooks(settings);
    localHooksMigrated = removeMaestroHooks(localSettings);
  } else {
    hooksMoved = [...updateHookMatchers(settings), ...updateHookCommands(settings)];
    hooksAdded = addMissingHooks(settings);
  }
  const channelShared = addChannelAllowRules(
    settings,
    [CHANNEL_WRITE_ALLOW_RULE],
    [channelLocalAllowRule(projectRoot)]
  );
  const permissionsAdded = [...channelShared.added, ...addApprovalDenyRules(settings)];
  if (
    hooksRemoved.length > 0 ||
    hooksMoved.length > 0 ||
    hooksAdded.length > 0 ||
    hooksMigrated.length > 0 ||
    permissionsAdded.length > 0 ||
    channelShared.changed
  )
    writeJsonAtomic(settingsPath, settings);
  // The retired scripts themselves, after the settings write: a crash between the two leaves a
  // harmless unreferenced file, never a hook pointing at a file that is gone.
  const retiredScriptsRemoved: string[] = [];
  for (const name of RETIRED_HOOK_SCRIPTS) {
    const rel = `.claude/scripts/${name}`;
    const abs = projectPath(projectRoot, rel);
    if (!fs.existsSync(abs)) continue;
    fs.rmSync(abs, { force: true });
    retiredScriptsRemoved.push(rel);
  }

  const gitignoreUpdated = ensureRepoRootGitignore(findRepoRoot(projectRoot));

  // `197`: the machine-specific absolute channel rule goes in the gitignored settings.local.json,
  // after the gitignore entry above so the file is never visible to git. Preflight-parsed above.
  const channelLocal = addChannelAllowRules(localSettings, [channelLocalAllowRule(projectRoot)]);
  // `248`: and the workers cache folder the manager's finish-worker deletes from, as a sandbox allowed write.
  const workersCacheAdded = addSandboxReadWrite(localSettings, workerSandboxEntries(projectRoot));
  // `327`: and the host launch records close-worker reads, as a sandbox allowed READ only.
  const launchesAdded = addSandboxAllowRead(localSettings, launchesAllowReadEntries());
  if (channelLocal.changed || workersCacheAdded.length > 0 || launchesAdded.length > 0 || localHooksMigrated.length > 0)
    writeJsonAtomic(localSettingsPath, localSettings);
  const migrated = [...new Set([...hooksMigrated, ...localHooksMigrated])];
  const staleWorktrees = delivery.protected ? oldFormWorktrees(linkedWorktrees(projectRoot)) : [];
  permissionsAdded.push(...channelLocal.added, ...workersCacheAdded, ...launchesAdded);

  // First install only: no maestro.json yet, so seed one right here instead of waiting for
  // /workflows' first Save — bringing the app in line with what the terminal `/maestro-install`
  // path already does today. An existing config, including its own `project_tags`, is the user's
  // own and is never touched by a re-install — same discipline as `runtimeVersion` and every other
  // field this function otherwise leaves alone. This is the same computation `main/ipc.ts`'s
  // `workflowsData` handler already does inline for the `/workflows` bootstrap fallback (kept,
  // unchanged, as the safety net for a project that somehow reaches `/workflows` with no config
  // and no install) — intentionally similar, not shared, per this module's own "PORTED" convention.
  let configSeeded: InstallReport["configSeeded"] = null;
  let skillCollisions: SkillIdCollision[] = [];
  if (readConfig(projectRoot) === null) {
    const detection = detectImplAgents(projectRoot);
    const skills = await discoverSkills(projectRoot);
    skillCollisions = (await discoverProjectSkillsTree(projectRoot)).collisions;
    const types = readAllAgentTypes();
    const projectTagsByAgent = readAllAgentProjectTags();
    const agentAttrs: Record<string, AgentAttrs> = {};
    for (const name of seededAgentNames(detection.implAgents)) {
      agentAttrs[name] = { type: types[name] ?? "developer", projectTag: projectTagsByAgent[name] ?? GLOBAL_TAG };
    }
    const skillMap = skillMapFromTags(
      readAllSkillTags(),
      skills.map((s) => s.id),
      agentAttrs
    );
    // Split, never decide: detection is the sole source of evidence for what the repo IS (058) —
    // the catalog is only ever read here to sort a detected category into "recorded" vs "flag it",
    // never to influence `detection.implAgents` itself. This function has no user in front of it
    // and must not choose on their behalf, so an uncataloged category is dropped from the seed
    // exactly as before and reported on `configSeeded.uncatalogedProjectTags` for whichever caller
    // has a user to ask — see `contracts.ts`'s `InstallReport.configSeeded` doc.
    const catalog = readAllProjectTags(projectTagsDbPath ?? DEFAULT_PROJECT_TAGS_DB_PATH);
    const projectTags = detection.implAgents.filter((t) => catalog.includes(t));
    const uncatalogedProjectTags = detection.implAgents.filter((t) => !catalog.includes(t));
    const seeded: MaestroConfigV3 = {
      ...defaultV3Config(detection.implAgents, skillMap, seedSkillsFor(projectRoot)),
      project_tags: projectTags,
    };
    writeConfig(projectRoot, seeded);
    configSeeded = { implAgents: detection.implAgents, projectTags, uncatalogedProjectTags };
  }

  // Re-install into a project whose config predates `start_skills` / `end_skills`: fill in what is
  // missing with the fresh-seed defaults and drop the dead `gates` key (`092`). A raw parse, not
  // readConfig(): a corrupt or foreign-version file reads as blank there, and writing back from a
  // blank would destroy it. Present lists — even empty ones — are left byte-for-byte alone, and the
  // file is rewritten only when something changed.
  let skillListsSeeded: InstallReport["skillListsSeeded"] = null;
  if (configSeeded === null) {
    const existing = readJsonSafe<MaestroConfigV3>(maestroJsonPath(projectRoot));
    if (existing && existing.version === 3) {
      const fill = seedMissingSkillLists(existing, seedSkillsFor(projectRoot));
      if (fill.changed) {
        writeConfig(projectRoot, fill.config);
        skillListsSeeded = fill.seeded;
      }
    }
  }

  // `432`: the secret scan's git hook follows `secret_scan` in maestro.json through the terminal's shared code.
  // The app never asks: no value installs nothing. The runner's recorded node is never the app's own binary.
  const secretScan = applySecretScan(projectRoot, {
    setting: secretScanSetting(readJsonSafe<MaestroConfigV3>(maestroJsonPath(projectRoot))),
    run: runSecretScanProcess,
    node: appRunnerNode(projectRoot, process.execPath),
  });

  // Stamp last, after the files it describes are actually current on disk. The seed step above
  // guarantees maestro.json exists by this point on a first install, so this always finds one to
  // stamp now.
  const runtimeVersion = shippedRuntimeVersion(root);
  const runtimeVersionUpdated = writeRuntimeVersion(projectRoot, runtimeVersion);

  // Sync project reports from the global default tier — after maestro.json is guaranteed to
  // exist in whatever form it's going to (stamped runtimeVersion above), so a reports slice
  // written here isn't immediately clobbered by writeRuntimeVersion's own read-modify-write.
  const reportsSync = syncProjectReports(projectRoot, reportsDbPath);
  // Same placement, same reasoning, one tier over: the candidate routes come from the config this
  // run has just guaranteed exists, and the slice it writes must not be clobbered by
  // writeRuntimeVersion's own read-modify-write above.
  const handoffsSync = syncProjectHandoffs(projectRoot, handoffsDbPath);

  // Report, never repair: a hand-edited maestro.json (or one a merge conflict produced) can carry
  // the duplicate-agent-type collision the canvas itself refuses to create — see
  // config-validate.ts / task 041. Read fresh rather than reusing `seeded` above, since this must
  // also catch the collision in an EXISTING config this run didn't touch.
  const configIssues: ConfigIssue[] = validateConfig(readConfig(projectRoot), agentFileExistsIn(projectRoot));

  const status = await installStatus(projectRoot, root);

  const warnings: string[] = [];
  if (orchestratorSkill.action === "migrated") {
    warnings.push(
      `The orchestrator skill predates Maestro's managed regions, so it was replaced. Your previous version is at ${orchestratorSkill.backup} — copy any custom prose back across.`
    );
  }
  for (const c of skillCollisions) {
    warnings.push(
      `Skill id "${c.id}" is defined in more than one .claude/skills directory (${c.dirs.join(", ")}) — using "${c.dirs[0]}".`
    );
  }

  return {
    projectRoot,
    orchestratorSkill,
    scriptsWritten,
    hooksAdded,
    permissionsAdded,
    hooksRemoved,
    retiredScriptsRemoved,
    hooksProtected: delivery.protected,
    hooksWhy: delivery.why,
    hooksMigrated: migrated,
    oldFormWorktrees: staleWorktrees,
    gitignoreUpdated,
    runtimeVersion,
    runtimeVersionUpdated,
    configSeeded,
    skillListsSeeded,
    secretScan,
    unchanged:
      orchestratorSkill.action === "unchanged" &&
      (secretScan.state === "current" || secretScan.state === "unset" || secretScan.state === "off") &&
      scriptsWritten.length === 0 &&
      hooksAdded.length === 0 &&
      migrated.length === 0 &&
      permissionsAdded.length === 0 &&
      hooksRemoved.length === 0 &&
      retiredScriptsRemoved.length === 0 &&
      !gitignoreUpdated &&
      !runtimeVersionUpdated &&
      configSeeded === null &&
      skillListsSeeded === null &&
      reportsSync.materialized.length === 0 &&
      reportsSync.refreshed.length === 0 &&
      handoffsSync.materialized.length === 0 &&
      handoffsSync.refreshed.length === 0,
    warnings,
    status,
    reportsSync,
    handoffsSync,
    configIssues,
    configRefusal: null,
  };
}

/**
 * The process runner the secret scan helper gets (`432`): git config reads and the first install's tree scan.
 * Never throws; null when the program cannot start.
 */
function runSecretScanProcess(
  cmd: string,
  args: string[],
  opts: { cwd: string; env: NodeJS.ProcessEnv }
): { status: number | null; stdout: string; stderr: string } | null {
  const r = spawnSync(cmd, args, {
    cwd: opts.cwd,
    env: opts.env,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (r.error) return null;
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

/** The report for an install that refused on an unusable maestro.json: nothing was written. */
async function refusedReport(projectRoot: string, root: string, refusal: ConfigRefusal): Promise<InstallReport> {
  return {
    projectRoot,
    orchestratorSkill: { action: "unchanged", regions: [], backup: null },
    scriptsWritten: [],
    hooksAdded: [],
    permissionsAdded: [],
    hooksRemoved: [],
    retiredScriptsRemoved: [],
    hooksMigrated: [],
    oldFormWorktrees: [],
    gitignoreUpdated: false,
    runtimeVersion: shippedRuntimeVersion(root),
    runtimeVersionUpdated: false,
    configSeeded: null,
    skillListsSeeded: null,
    unchanged: false,
    warnings: [],
    status: await installStatus(projectRoot, root),
    reportsSync: { materialized: [], refreshed: [], adopted: [], staleCustomized: [], unchanged: [] },
    handoffsSync: { materialized: [], refreshed: [], adopted: [], staleCustomized: [], unchanged: [] },
    configIssues: [],
    configRefusal: refusal,
  };
}

/**
 * Refresh an ALREADY-installed project's runtime iff its stamped `runtimeVersion` is OLDER than
 * what the plugin currently ships (`087`: compared semantically; an unstamped or unparseable stamp
 * keeps the old any-difference rule, and a NEWER stamp is never refreshed down) — the cheap trigger task 027 exists to add, decoupled from the
 * content-hash comparison `installStatus()` does. A project already current costs one config read
 * and a version-string compare: zero file reads of the runtime assets themselves, zero writes.
 *
 * Deliberately never installs FRESH: a project with no runtime at all (or none of it, or an
 * authored graph but no runtime) is what the install button is for. Auto-triggering that from
 * project selection would install Maestro into every repo a user happens to open in the app,
 * which is not what "close the staleness gap" asked for — only refreshing an existing install is.
 */
export async function refreshStaleRuntime(
  projectRoot: string,
  pluginRoot?: string,
  reportsDbPath?: string,
  projectTagsDbPath?: string,
  handoffsDbPath?: string
): Promise<InstallReport | null> {
  const root = requirePluginRoot(pluginRoot);
  // A raw parse, not readConfig()'s blank-on-corrupt fallback: this trigger fires on every project
  // SELECTION, not an explicit user action, so it must never treat "the file is corrupt" the same
  // as "the file is a legitimately empty v3 config" — the former getting silently rewritten to the
  // latter just because the project was opened would violate "the workflow graph is untouched by a
  // refresh" far more than the field it's here to add.
  const parsed = readJsonSafe<MaestroConfigV3>(maestroJsonPath(projectRoot));
  if (!parsed || parsed.version !== 3) return null;
  const cfg = parsed;
  const shipped = shippedRuntimeVersion(root);
  // `087`: semantic, not `!==`. A project whose runtime is NEWER than what this app ships (an
  // older app opening a project a newer plugin installed) must not be refreshed — that would copy
  // the older runtime over the newer one. Same verdict as the Step 0 readiness check.
  if (!runtimeNeedsRefresh(cfg.runtimeVersion, shipped)) return null;
  const status = await installStatus(projectRoot, root);
  if (!status.installed) return null;
  return installRuntime(projectRoot, root, reportsDbPath, projectTagsDbPath, handoffsDbPath);
}
