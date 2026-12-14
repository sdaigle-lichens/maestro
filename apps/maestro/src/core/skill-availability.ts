// Which skills a project can actually invoke — the one place Maestro asks.
//
// Maestro's seeds and defaults used to name skills that shipped inside its own plugin, so a skill
// id in `maestro.json` always resolved. The design-check skills now come from an opt-in plugin, so
// an id can dangle: the plugin is not installed, or not enabled for this project, or the project
// never had the skill. Two things need the answer, and they must agree:
//
//   - the SEED (`defaultV3Config`) names an optional skill only when it is available, so a fresh
//     config never starts life with a dangling reference;
//   - `maestro-stale-refs.cjs` (run by `/maestro-update`) reports the references that already
//     dangle in an existing config, and suggests the fix.
//
// Synchronous, `fs`-only and free of workspace imports, so it bundles to a plain CJS lib
// (plugins/maestro/scripts/lib/maestro-skill-availability.cjs) the standalone scripts `require`.
// Never throws: an unreadable file is "nothing known", and a caller must treat that as
// "unavailable" rather than as a failure.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walkProjectSkillIds } from "./skill-resolve.js";
import type { UnavailableReason, DanglingSkillRef, UnconfirmedSkillRef, SkillRefReport } from "./contracts.js";

/** Everything availability is decided from. Built once per question by `readSkillSources`. */
export interface SkillSources {
  /** Bare ids of the project's own skills, from every `.claude/skills` in the tree. */
  projectSkillIds: string[];
  /** Bare ids under `~/.claude/skills`. */
  userSkillIds: string[];
  /** Names (before the `@marketplace`) of plugins switched on in the project or user settings. */
  enabledPlugins: string[];
  /** Skill ids each INSTALLED plugin ships, by plugin name. Enabled or not. */
  installedPluginSkills: Record<string, string[]>;
  /** Plugin names whose merged `enabledPlugins` value is explicitly `false`. Absent is not disabled. */
  disabledPlugins: string[];
  /** Merged `skillOverrides` (key: skill name or `plugin:skill`, value as written, e.g. "off"). */
  skillOverrides: Record<string, string>;
  /** Merged `disableBundledSkills`: Claude Code's own built-in skills are switched off. */
  disableBundledSkills: boolean;
  /**
   * Settings files that exist but could not be read (permission error, not just missing and not
   * just unparseable). While any is listed, "plugin not enabled" is a guess, not a finding.
   */
  unreadableSettings: UnreadableFile[];
  /** For each plugin a readable settings file mentions, the highest layer that did (see `UnreadableFile.layer`). */
  pluginSettingLayer: Record<string, number>;
  /** Plugin names `installed_plugins.json` records at user scope (`"scope": "user"`). */
  userScopePlugins: string[];
}

/** A file that exists but could not be read, and the error code the read failed with (e.g. EPERM). */
export interface UnreadableFile {
  file: string;
  reason: string;
  /** Position in the merge order (0 user, 1 project, 2 project local): a higher one overrides a lower. */
  layer: number;
  /**
   * `306`: the user-scope file looked missing (ENOENT) inside a sandbox, which hides the home folder.
   * It may exist and enable plugins, but it only casts doubt on a plugin installed at user scope:
   * a user-scope install with no user settings file does not happen outside a sandbox.
   */
  hidden?: boolean;
}

/**
 * True when this process runs inside Claude Code's Bash sandbox (sandbox-runtime sets
 * `SANDBOX_RUNTIME=1` in every sandboxed command). Not the project's `sandbox.enabled` setting,
 * which is just as true for a command the user runs outside the sandbox with `!`.
 */
export function isSandboxed(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.SANDBOX_RUNTIME === "1";
}

/** What decides whether a skill is switched off. A subset of `SkillSources`. */
export type DisableRules = Pick<SkillSources, "skillOverrides" | "disabledPlugins">;

function readJson(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Like `readJson`, but tells "unreadable" apart: a missing file (ENOENT/ENOTDIR) and an unparseable
 * one are `json: null` as before; any other read error (EPERM, EACCES, ...) is also reported.
 * `hiddenWhenMissing` (the user-scope file, read inside a sandbox) reports ENOENT as `hidden`
 * instead, because the sandbox makes that file look missing whether it exists or not.
 */
function readJsonChecked(
  file: string,
  layer: number,
  hiddenWhenMissing = false
): { json: unknown; unreadable: UnreadableFile | null } {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT" && hiddenWhenMissing) {
      return { json: null, unreadable: { file, reason: "ENOENT inside the sandbox", layer, hidden: true } };
    }
    if (code === "ENOENT" || code === "ENOTDIR") return { json: null, unreadable: null };
    return { json: null, unreadable: { file, reason: code ?? "read error", layer } };
  }
  try {
    return { json: JSON.parse(text), unreadable: null };
  } catch {
    return { json: null, unreadable: null };
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function pluginName(key: string): string {
  const at = key.lastIndexOf("@");
  return at === -1 ? key : key.slice(0, at);
}

function skillDirIds(skillsDir: string): string[] {
  try {
    return fs
      .readdirSync(skillsDir, { withFileTypes: true })
      .filter((e) => (e.isDirectory() || e.isSymbolicLink()) && fs.existsSync(path.join(skillsDir, e.name, "SKILL.md")))
      .map((e) => e.name);
  } catch {
    return [];
  }
}

/** What the settings files say about skills, merged. */
export interface SkillSettings {
  /** `enabledPlugins` by plugin name: `true` on, `false` off, absent when never mentioned. */
  plugins: Map<string, boolean>;
  skillOverrides: Record<string, string>;
  disableBundledSkills: boolean;
  unreadable: UnreadableFile[];
  pluginLayer: Record<string, number>;
}

/**
 * The user's `settings.json`, then the project's `settings.json`, then its `settings.local.json`: a
 * later file overrides an earlier one key by key, so a project can switch off what the user switched
 * on and the reverse. An unreadable or malformed file, or a value of the wrong type, is skipped.
 * `sandboxed` (default: `isSandboxed()`): a missing user file is listed as `hidden`, not as absent.
 * Only the user file: the project's files are readable inside the sandbox.
 */
export function readSkillSettings(
  projectRoot: string,
  homeDir: string = os.homedir(),
  sandboxed: boolean = isSandboxed()
): SkillSettings {
  const out: SkillSettings = {
    plugins: new Map(),
    skillOverrides: {},
    disableBundledSkills: false,
    unreadable: [],
    pluginLayer: {},
  };
  const files = [
    path.join(homeDir, ".claude", "settings.json"),
    path.join(projectRoot, ".claude", "settings.json"),
    path.join(projectRoot, ".claude", "settings.local.json"),
  ];
  for (const [layer, file] of files.entries()) {
    const { json, unreadable } = readJsonChecked(file, layer, sandboxed && layer === 0);
    if (unreadable) out.unreadable.push(unreadable);
    if (!isObject(json)) continue;
    if (isObject(json.enabledPlugins)) {
      for (const [key, value] of Object.entries(json.enabledPlugins)) {
        if (typeof value === "boolean") {
          out.plugins.set(pluginName(key), value);
          out.pluginLayer[pluginName(key)] = layer;
        }
      }
    }
    if (isObject(json.skillOverrides)) {
      for (const [key, value] of Object.entries(json.skillOverrides)) {
        if (typeof value === "string") out.skillOverrides[key] = value;
      }
    }
    if (typeof json.disableBundledSkills === "boolean") out.disableBundledSkills = json.disableBundledSkills;
  }
  return out;
}

/** Plugins whose merged `enabledPlugins` value is `true`. */
export function readEnabledPlugins(projectRoot: string, homeDir: string = os.homedir()): string[] {
  return namesWhere(readSkillSettings(projectRoot, homeDir).plugins, true);
}

function namesWhere(plugins: Map<string, boolean>, on: boolean): string[] {
  return Array.from(plugins, ([name, v]) => (v === on ? name : "")).filter(Boolean);
}

/** `installed_plugins.json`: the skills each installed plugin ships, and which have a user-scope install. */
function readInstalledPlugins(homeDir: string): { skills: Record<string, string[]>; userScope: string[] } {
  const skills: Record<string, string[]> = {};
  const userScope = new Set<string>();
  const json = readJson(path.join(homeDir, ".claude", "plugins", "installed_plugins.json"));
  if (!isObject(json) || !isObject(json.plugins)) return { skills, userScope: [] };
  for (const [key, installs] of Object.entries(json.plugins)) {
    if (!Array.isArray(installs)) continue;
    const name = pluginName(key);
    for (const install of installs) {
      if (!isObject(install)) continue;
      if (install.scope === "user") userScope.add(name);
      if (typeof install.installPath !== "string") continue;
      skills[name] = Array.from(
        new Set([...(skills[name] ?? []), ...skillDirIds(path.join(install.installPath, "skills"))])
      );
    }
  }
  return { skills, userScope: Array.from(userScope) };
}

/**
 * Read every source. `homeDir` is a parameter so a test can point it at a scratch directory, and
 * `sandboxed` so a test can decide whether a missing user settings file counts as hidden.
 */
export function readSkillSources(
  projectRoot: string,
  homeDir: string = os.homedir(),
  sandboxed: boolean = isSandboxed()
): SkillSources {
  const settings = readSkillSettings(projectRoot, homeDir, sandboxed);
  const installed = readInstalledPlugins(homeDir);
  return {
    projectSkillIds: walkProjectSkillIds(projectRoot).map((e) => e.id),
    userSkillIds: skillDirIds(path.join(homeDir, ".claude", "skills")),
    enabledPlugins: namesWhere(settings.plugins, true),
    installedPluginSkills: installed.skills,
    disabledPlugins: namesWhere(settings.plugins, false),
    skillOverrides: settings.skillOverrides,
    disableBundledSkills: settings.disableBundledSkills,
    unreadableSettings: settings.unreadable,
    pluginSettingLayer: settings.pluginLayer,
    userScopePlugins: installed.userScope,
  };
}

export type { UnavailableReason };

/**
 * Claude Code's own built-in skills. `disableBundledSkills` switches them off; otherwise a reference
 * to one resolves. Maestro lists none of them itself, so this only answers `whyUnavailable`.
 *
 * Source: the official commands reference (https://code.claude.com/docs/en/commands.md), which marks
 * bundled skills "Skill". The docs never state the exact set `disableBundledSkills` hides, so this
 * is deliberately conservative: only entries marked as bundled skills, and NOT `doctor` (typable
 * even when the setting is on) nor the availability-dependent ones (design, design-sync, slides,
 * claude-in-chrome, workflow-authoring). A real project, user or plugin skill with one of these
 * names always wins in `whyUnavailable`, so it is never flagged as bundled.
 */
export const CLAUDE_CODE_BUNDLED_SKILLS = [
  "artifact-capabilities",
  "artifact-diagramming",
  "batch",
  "claude-api",
  "code-review",
  "dataviz",
  "debug",
  "fewer-permission-prompts",
  "loop",
  "run",
  "run-skill-generator",
  "simplify",
  "update-config",
  "verify",
];

/**
 * Why a skill the project has SWITCHED OFF is not usable, or `null` when nothing switches it off.
 * This is the one disable decision: the skill lists (`discoverSkills`) and the dangling-reference
 * check both ask it, so they cannot disagree.
 *
 *  - `skillOverrides` set to "off", looked up as `plugin:name` first, then the bare `name`; the
 *    first key present decides, so an explicit "on" beats an "off" on the other spelling;
 *  - the owning plugin set to `false` in `enabledPlugins` ("plugin-not-enabled", as for a
 *    plugin-qualified id).
 *
 * `plugin` is the plugin that ships the skill; omit it for a project or user skill.
 */
export function skillDisabledReason(sources: DisableRules, name: string, plugin?: string): UnavailableReason | null {
  const keys = plugin ? [`${plugin}:${name}`, name] : [name];
  const key = keys.find((k) => Object.prototype.hasOwnProperty.call(sources.skillOverrides, k));
  if (key !== undefined && sources.skillOverrides[key] === "off") return "skill-disabled";
  if (plugin && sources.disabledPlugins.includes(plugin)) return "plugin-not-enabled";
  return null;
}

/** True when nothing in the settings switches `name` off. The list filter's question. */
export function isSkillListed(sources: DisableRules, name: string, plugin?: string): boolean {
  return skillDisabledReason(sources, name, plugin) === null;
}

/** Just the settings a list filter needs, without walking the skill directories. */
export function readDisableRules(projectRoot: string, homeDir: string = os.homedir()): DisableRules {
  const settings = readSkillSettings(projectRoot, homeDir);
  return { skillOverrides: settings.skillOverrides, disabledPlugins: namesWhere(settings.plugins, false) };
}

/**
 * `null` when `id` resolves, otherwise why not.
 *
 *  - a skill switched off (see `skillDisabledReason`) is unavailable with that reason even when it
 *    exists on disk: it is what a reference must be flagged for rather than silently dropped.
 *  - `plugin:skill` resolves when that plugin is enabled and ships the skill. When the installed
 *    plugin list is unreadable the plugin being enabled is taken as enough — better a missed
 *    warning than a false one.
 *  - a bare id resolves as a project or user skill, or as a skill of any installed plugin (Claude
 *    Code resolves an unambiguous bare plugin skill name), or as a Claude Code built-in skill
 *    unless `disableBundledSkills`.
 */
export function whyUnavailable(sources: SkillSources, id: string): UnavailableReason | null {
  const reason = whyUnavailableRaw(sources, id);
  // A settings file we could not read may be the one that enables the plugin: "not enabled" is then
  // unconfirmed, and (as for an unreadable installed-plugin list) a missed warning beats a false one.
  return isUnconfirmed(sources, id, reason) ? null : reason;
}

/**
 * True when `reason` ("plugin not enabled/installed" for a `plugin:skill` id) rests on settings we
 * could not fully read: some unreadable file sits ABOVE every readable file that mentions the
 * plugin (or none mentions it), so it could still change the answer. A readable project file that
 * names the plugin outranks an unreadable user file, so that answer is definitive.
 */
function isUnconfirmed(sources: SkillSources, id: string, reason: UnavailableReason | null): boolean {
  return doubtingFiles(sources, id, reason).length > 0;
}

/**
 * The unreadable files that leave `reason` for `id` open (see `isUnconfirmed`). A `hidden` user file
 * (missing inside a sandbox) counts only for a plugin `installed_plugins.json` records at user scope:
 * a plugin with no such install record is not enabled by the user file, so it stays definitive.
 */
function doubtingFiles(sources: SkillSources, id: string, reason: UnavailableReason | null): UnreadableFile[] {
  if (reason !== "plugin-not-enabled" && reason !== "plugin-not-installed") return [];
  const colon = id.indexOf(":");
  if (colon <= 0) return [];
  const plugin = id.slice(0, colon);
  const setAt = sources.pluginSettingLayer[plugin] ?? -1;
  return sources.unreadableSettings.filter(
    (u) => u.layer > setAt && (!u.hidden || sources.userScopePlugins.includes(plugin))
  );
}

/** `whyUnavailable` before the unreadable-settings caveat: what the files we could read say. */
function whyUnavailableRaw(sources: SkillSources, id: string): UnavailableReason | null {
  const colon = id.indexOf(":");
  if (colon > 0) {
    const plugin = id.slice(0, colon);
    const skill = id.slice(colon + 1);
    const disabled = skillDisabledReason(sources, skill, plugin);
    if (disabled) return disabled;
    const shipped = sources.installedPluginSkills[plugin];
    const enabled = sources.enabledPlugins.includes(plugin);
    if (!shipped && !enabled) return "plugin-not-installed";
    if (!enabled) return "plugin-not-enabled";
    if (shipped && !shipped.includes(skill)) return "skill-not-in-plugin";
    return null;
  }
  if (sources.projectSkillIds.includes(id) || sources.userSkillIds.includes(id)) {
    return skillDisabledReason(sources, id);
  }
  const shippers = Object.entries(sources.installedPluginSkills).filter(([, skills]) => skills.includes(id));
  if (shippers.length > 0) {
    const reasons = shippers.map(([plugin]) => skillDisabledReason(sources, id, plugin));
    return reasons.includes(null) ? null : reasons[0];
  }
  if (CLAUDE_CODE_BUNDLED_SKILLS.includes(id)) {
    return sources.disableBundledSkills ? "bundled-skills-disabled" : skillDisabledReason(sources, id);
  }
  return "not-found";
}

/** The first candidate that resolves, or null. Order is preference. */
export function firstAvailableSkill(sources: SkillSources, candidates: string[]): string | null {
  // Strict: a plugin skill we could not confirm is not named by a seed (a seed must never dangle).
  return candidates.find((id) => whyUnavailableRaw(sources, id) === null) ?? null;
}

// ---------------------------------------------------------------------------
// Optional skills the seed can name
// ---------------------------------------------------------------------------

/**
 * Optional skills a fresh seed names when — and only when — the project can invoke them. Each value
 * is the plugin-namespaced id to write; absent when it does not resolve.
 */
export interface SeedSkills {
  /** The design check the Refactor workflow leads with and `/to-maestro-tasks` runs at its start. */
  designCheck?: string;
}

/** Preference order, first available wins. */
const DESIGN_CHECK_CANDIDATES = ["code-graph:use-code-architecture-design-check"];

/** Resolve the optional seed skills against what `projectRoot` can actually invoke. */
export function seedSkillsFor(projectRoot: string, homeDir?: string): SeedSkills {
  if (!projectRoot) return {};
  const found = firstAvailableSkill(readSkillSources(projectRoot, homeDir), DESIGN_CHECK_CANDIDATES);
  return found ? { designCheck: found } : {};
}

// ---------------------------------------------------------------------------
// Dangling references in an existing config
// ---------------------------------------------------------------------------

export type { DanglingSkillRef };
export type StaleRefsReport = SkillRefReport;

/** Options for `findStaleSkillRefs`. */
export interface StaleRefsOptions {
  /** Whether a missing user settings file is hidden by a sandbox. Default `isSandboxed()`. */
  sandboxed?: boolean;
  /**
   * The command that re-runs this check outside the sandbox, named in `unconfirmedNote` after `!`
   * when the user settings file is hidden. Default: a `cat` of that file.
   */
  recheckCommand?: string;
}

/** The one printed line for ids that cannot be confirmed because a settings file is unreadable. */
function unconfirmedNote(files: UnreadableFile[], ids: string[], recheckCommand?: string): string {
  const named = files.map((u) => `${u.file} (${u.reason})`).join(", ");
  const note = `Cannot confirm, settings unreadable: ${named}. These plugin skills may be enabled there, so they are not reported as dangling: ${ids.join(", ")}.`;
  const hidden = files.find((u) => u.hidden);
  if (!hidden) return note;
  const command = recheckCommand ?? `cat "${hidden.file}"`;
  return `${note} The sandbox hides ${hidden.file}. To check for certain, run outside the sandbox: ! ${command}`;
}

function strings(v: unknown): string[] {
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim())
    : [];
}

/** Every skill id `cfg` references, with where. Tolerates any shape: it is fed `JSON.parse` output. */
export function collectSkillRefs(cfg: unknown): Map<string, string[]> {
  const refs = new Map<string, string[]>();
  const add = (id: string, where: string) => refs.set(id, [...(refs.get(id) ?? []), where]);
  if (!isObject(cfg)) return refs;

  for (const id of strings(cfg.skills_available)) add(id, "skills_available");
  if (Array.isArray(cfg.workflow_instances)) {
    for (const inst of cfg.workflow_instances) {
      if (!isObject(inst)) continue;
      const name = typeof inst.name === "string" ? inst.name : "?";
      for (const id of strings(inst.loaded_skills)) add(id, `instance ${name} loaded_skills`);
      for (const id of strings(inst.referenced_skills)) add(id, `instance ${name} referenced_skills`);
    }
  }
  if (isObject(cfg.start_skills)) {
    for (const id of strings(cfg.start_skills.maestro)) add(id, "start_skills.maestro");
    for (const id of strings(cfg.start_skills.to_maestro_tasks)) add(id, "start_skills.to_maestro_tasks");
    for (const id of strings(cfg.start_skills.maestro_manager)) add(id, "start_skills.maestro_manager");
  }
  if (isObject(cfg.end_skills)) {
    for (const id of strings(cfg.end_skills.maestro)) add(id, "end_skills.maestro");
    for (const id of strings(cfg.end_skills.maestro_manager)) add(id, "end_skills.maestro_manager");
  }
  if (typeof cfg.landing_skill === "string" && cfg.landing_skill) add(cfg.landing_skill, "landing_skill");
  if (typeof cfg.pr_skill === "string" && cfg.pr_skill) add(cfg.pr_skill, "pr_skill");
  if (Array.isArray(cfg.workflows)) {
    for (const wf of cfg.workflows) {
      if (!isObject(wf) || !Array.isArray(wf.nodes)) continue;
      const wfName = typeof wf.name === "string" ? wf.name : "?";
      for (const node of wf.nodes) {
        if (isObject(node) && node.type === "skill" && typeof node.skill === "string" && node.skill) {
          add(node.skill, `workflow ${wfName} skill node`);
        }
      }
    }
  }
  return refs;
}

/**
 * A project that keeps a concept-skill list but cannot use the plugin that maintains it:
 *  - a root `scribe.config.json` is a code-graph project; suggest enabling the plugin if it is off.
 *  - the legacy `.claude/concept-skills.json` with code-graph off suggests migrating to code-graph
 *    (installed from its own marketplace, not maestro's).
 */
function pluginSuggestions(projectRoot: string, sources: SkillSources): string[] {
  const codeGraphOn = sources.enabledPlugins.includes("code-graph");
  const out: string[] = [];
  // Text only: Maestro has no code dependency on code-graph. The commands match code-graph's README.
  const installCommands =
    "claude plugin marketplace add sdaigle-lichens/code-graph, then claude plugin install code-graph@code-graph";
  if (!codeGraphOn && isObject(readJson(path.join(projectRoot, "scribe.config.json")))) {
    out.push(
      "This project has a scribe.config.json (a code-graph project) but the code-graph plugin is not enabled. " +
        `Install it from the code-graph marketplace (${installCommands}) and enable it for this project.`
    );
  }
  if (!codeGraphOn && isObject(readJson(path.join(projectRoot, ".claude", "concept-skills.json")))) {
    out.push(
      "This project keeps a concept-skill list (.claude/concept-skills.json) but the code-graph plugin is not enabled. " +
        `Install code-graph from its own marketplace (it is not in Maestro's): ${installCommands}. Then migrate via /code-graph-install.`
    );
  }
  return out;
}

/**
 * An authored config (it has workflows) with no `start_skills` was upgraded by copying files alone:
 * nothing reads the old `gates`, so Step 1 silently runs no skills. A re-install writes the defaults.
 * An empty or blank config is not "upgraded", so it is not flagged.
 */
function missingListsSuggestions(cfg: unknown): string[] {
  if (!isObject(cfg) || !Array.isArray(cfg.workflows) || cfg.workflows.length === 0) return [];
  if (isObject(cfg.start_skills)) return [];
  return [
    "This project's maestro.json has no start_skills, so /maestro and /to-maestro-tasks run no start skills. " +
      "Re-install Maestro (/maestro-install, or Update on the app's /maestro page) to write the defaults, then adjust them on the /maestro page.",
  ];
}

/**
 * Report skill ids in `cfg` that do not resolve, plus plugin suggestions. Advisory only: a bare id
 * is flagged only when NOTHING installed ships it, so a skill from a plugin that is installed but
 * not switched on is not called dangling.
 */
export function findStaleSkillRefs(
  projectRoot: string,
  cfg: unknown,
  homeDir?: string,
  options: StaleRefsOptions = {}
): StaleRefsReport {
  const sources = readSkillSources(projectRoot, homeDir, options.sandboxed ?? isSandboxed());
  const dangling: DanglingSkillRef[] = [];
  const unconfirmed: UnconfirmedSkillRef[] = [];
  const doubting = new Set<UnreadableFile>();
  for (const [id, where] of collectSkillRefs(cfg)) {
    const reason = whyUnavailableRaw(sources, id);
    if (!reason) continue;
    const files = doubtingFiles(sources, id, reason);
    if (files.length > 0) {
      unconfirmed.push({ id, where });
      for (const f of files) doubting.add(f);
    } else dangling.push({ id, reason, where });
  }
  const suggestions = dangling.map((d) => {
    const used = d.where.join(", ");
    switch (d.reason) {
      case "plugin-not-installed":
        return `"${d.id}" (${used}) names plugin "${d.id.split(":")[0]}", which is not installed. Install it, or remove the reference in the Maestro app.`;
      case "plugin-not-enabled":
        return `"${d.id}" (${used}) names plugin "${d.id.split(":")[0]}", which is installed but not enabled for this project. Enable it, or remove the reference in the Maestro app.`;
      case "skill-not-in-plugin":
        return `"${d.id}" (${used}): the plugin is enabled but ships no such skill. Fix the id in the Maestro app.`;
      case "skill-disabled":
        return `"${d.id}" (${used}) is switched off by skillOverrides in this project's or the user's settings. Remove the override, or remove the reference in the Maestro app.`;
      case "bundled-skills-disabled":
        return `"${d.id}" (${used}) is a Claude Code built-in skill and disableBundledSkills is true in this project's or the user's settings. Unset it, or remove the reference in the Maestro app.`;
      default:
        return `"${d.id}" (${used}) is not a project, user or installed-plugin skill. Remove the reference in the Maestro app, or add the skill.`;
    }
  });
  const report: StaleRefsReport = {
    dangling,
    suggestions: [...suggestions, ...missingListsSuggestions(cfg), ...pluginSuggestions(projectRoot, sources)],
  };
  if (unconfirmed.length > 0) {
    report.unconfirmed = unconfirmed;
    report.unconfirmedNote = unconfirmedNote(
      sources.unreadableSettings.filter((u) => doubting.has(u)),
      unconfirmed.map((u) => u.id),
      options.recheckCommand
    );
  }
  return report;
}
