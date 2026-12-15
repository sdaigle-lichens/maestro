// Read / merge / write of <project>/.claude/maestro.json.
//
// PORTED FROM apps/ai-tools-manager/src/utils/maestro.ts (readConfig + the body of
// submitMaestroConfig) and plugins/maestro/scripts/lib/maestro-session.cjs (readJson).
//
// The on-disk format is load-bearing: `JSON.stringify(cfg, null, 2)` with NO trailing newline.
// The web app and the /maestro-app skill both wrote it that way and had to stay byte-identical;
// now there is one writer, but the format is preserved so existing repos show no spurious diff.

import fs from "node:fs";
import path from "node:path";
import type { ConfigSlice, MaestroConfigV3 } from "./types.js";

export const OPEN_CLOSED_MANAGER_MODES = ["ask", "auto", "never"] as const;
export type OpenClosedManagerMode = (typeof OPEN_CLOSED_MANAGER_MODES)[number];
/** What the sender of a `--needs-reply` note does for a closed manager (`245`). */
export type OpenPolicy = "ask" | "open" | "never";

export type { ConfigSlice };

export function maestroJsonPath(projectRoot: string): string {
  return path.join(projectRoot, ".claude", "maestro.json");
}

export function blankConfig(): MaestroConfigV3 {
  return {
    version: 3,
    agents_available: [],
    skills_available: [],
    workflow_instances: [],
    workflows: [],
    rules: [],
  };
}

export function readJsonSafe<T>(p: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as T;
  } catch {
    return null;
  }
}

/**
 * Read a project's config. A missing file yields `null` so the caller can decide between
 * seeding a default canvas (first install) and reporting "not configured" — the web app
 * conflated those by always seeding.
 *
 * A present-but-corrupt or wrong-version file yields a blank config, matching the old
 * `readConfig` fallback: we never hand back a half-parsed object.
 */
export function readConfig(projectRoot: string): MaestroConfigV3 | null {
  const p = maestroJsonPath(projectRoot);
  if (!fs.existsSync(p)) return null;
  const parsed = readJsonSafe<MaestroConfigV3>(p);
  if (!parsed) return blankConfig();
  return parsed.version === 3 ? parsed : blankConfig();
}

/** Serialize in the canonical on-disk format. Exported so tests can assert byte equality. */
export function serializeConfig(cfg: MaestroConfigV3): string {
  return JSON.stringify(cfg, null, 2);
}

export function writeConfig(projectRoot: string, cfg: MaestroConfigV3): string {
  const claudeDir = path.join(projectRoot, ".claude");
  if (!fs.existsSync(claudeDir)) fs.mkdirSync(claudeDir, { recursive: true });
  const p = maestroJsonPath(projectRoot);
  fs.writeFileSync(p, serializeConfig(cfg));
  return p;
}

/**
 * Stamp `runtimeVersion` into an EXISTING `maestro.json`, leaving every other field untouched.
 *
 * No-ops (returns false, writes nothing) when there is no `maestro.json` yet — matching the
 * "no-op when maestro.json is absent" pattern the runtime hooks already follow — and when the
 * stamped version already matches, so a project already current from this call's point of view
 * costs one read and zero writes. This is the one write `install.ts` makes to the config file
 * itself; it never touches `workflows`/`rules`/anything else the user authored.
 */
export function writeRuntimeVersion(projectRoot: string, version: string): boolean {
  const cfg = readConfig(projectRoot);
  if (!cfg || cfg.runtimeVersion === version) return false;
  writeConfig(projectRoot, { ...cfg, runtimeVersion: version });
  return true;
}

/**
 * The one reader of `worker_model`: the trimmed string, or `undefined` when the field is absent,
 * blank or not a string (nothing else is ever a model). A null or wrong-version config is
 * `undefined` too.
 */
export function resolveWorkerModel(cfg: MaestroConfigV3 | null): string | undefined {
  if (!cfg || cfg.version !== 3) return undefined;
  const v = cfg.worker_model;
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t === "" ? undefined : t;
}

/**
 * The one reader of `verify_command` (`170`): `set` with the trimmed command, `absent` when the
 * field is missing (or the config is null or not v3), and `invalid` when it is present but blank or
 * not a string — reported by the caller, never silently replaced by a detected command.
 */
export function resolveConfiguredVerifyCommand(
  cfg: MaestroConfigV3 | null
): { kind: "set"; command: string } | { kind: "absent" } | { kind: "invalid" } {
  if (!cfg || cfg.version !== 3 || cfg.verify_command === undefined) return { kind: "absent" };
  const v: unknown = cfg.verify_command;
  if (typeof v !== "string" || v.trim() === "") return { kind: "invalid" };
  return { kind: "set", command: v.trim() };
}

/** `251`: how many workers an epic runs at once when `max_parallel_workers` is not set. */
export const DEFAULT_MAX_PARALLEL_WORKERS = 5;

/** The one reader of `auto_spawn_workers` (`251`): true only for the boolean `true`. */
export function resolveAutoSpawnWorkers(cfg: MaestroConfigV3 | null): boolean {
  if (!cfg || cfg.version !== 3) return false;
  const v: unknown = cfg.auto_spawn_workers;
  return v === true;
}

/** The one reader of `manager_channels` (`249`): true only for the boolean `true`. */
export function resolveManagerChannels(cfg: MaestroConfigV3 | null): boolean {
  if (!cfg || cfg.version !== 3) return false;
  const v: unknown = cfg.manager_channels;
  return v === true;
}

/** The one reader of `manager_plain_questions` (`266`): true only for the boolean `true`. */
export function resolveManagerPlainQuestions(cfg: MaestroConfigV3 | null): boolean {
  if (!cfg || cfg.version !== 3) return false;
  const v: unknown = cfg.manager_plain_questions;
  return v === true;
}

/**
 * The one reader of `max_parallel_workers` (`251`): a whole number of at least 1. Absent, a string,
 * a fraction, zero or negative, or a null / non-v3 config all read as 5.
 */
export function resolveMaxParallelWorkers(cfg: MaestroConfigV3 | null): number {
  if (!cfg || cfg.version !== 3) return DEFAULT_MAX_PARALLEL_WORKERS;
  const v: unknown = cfg.max_parallel_workers;
  return typeof v === "number" && Number.isInteger(v) && v >= 1 ? v : DEFAULT_MAX_PARALLEL_WORKERS;
}

/**
 * The one reader of `open_closed_managers` (`245`): "ask", "auto" or "never". Absent, blank, not a
 * string, an unknown word, or a null / non-v3 config all read as "ask".
 */
export function resolveOpenClosedManagers(cfg: MaestroConfigV3 | null): OpenClosedManagerMode {
  if (!cfg || cfg.version !== 3) return "ask";
  const v: unknown = cfg.open_closed_managers;
  if (typeof v !== "string") return "ask";
  const t = v.trim().toLowerCase();
  return t === "auto" || t === "never" ? t : "ask";
}

/** The one reader of `open_closed_managers_always` (`245`): the trimmed, de-duplicated slugs; `[]` when absent or not a list. */
export function resolveOpenClosedManagersAlways(cfg: MaestroConfigV3 | null): string[] {
  if (!cfg || cfg.version !== 3 || !Array.isArray(cfg.open_closed_managers_always)) return [];
  const out: string[] = [];
  for (const v of cfg.open_closed_managers_always as unknown[]) {
    if (typeof v !== "string") continue;
    const t = v.trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

/**
 * `245`: what to do for the closed manager of epic `slug`: "never" when the mode is never (the
 * always-list is then ignored), "open" for mode auto or an epic in the always-list, else "ask".
 */
export function resolveOpenClosedManagerPolicy(cfg: MaestroConfigV3 | null, slug: string): OpenPolicy {
  const mode = resolveOpenClosedManagers(cfg);
  if (mode === "never") return "never";
  if (mode === "auto" || resolveOpenClosedManagersAlways(cfg).includes(slug)) return "open";
  return "ask";
}

/**
 * `245`: "Yes, always for that epic": add `slug` to `open_closed_managers_always`, writing only that
 * key. Returns false (writes nothing) when it is already listed; throws when the project has no
 * `maestro.json`. The one writer besides the /maestro page's slice, so nobody hand-edits the file.
 */
export function addOpenClosedManagerAlways(projectRoot: string, slug: string): boolean {
  const cfg = readConfig(projectRoot);
  if (!cfg) throw new Error("this project has no .claude/maestro.json: install Maestro first");
  const list = resolveOpenClosedManagersAlways(cfg);
  if (list.includes(slug)) return false;
  writeConfig(
    projectRoot,
    mergeSlice(cfg, {
      sliceType: "open-closed-managers",
      slice: { open_closed_managers: resolveOpenClosedManagers(cfg), open_closed_managers_always: [...list, slug] },
    })
  );
  return true;
}

/**
 * The one reader of `use_maestro_tasks`. Strict `=== true` comparison: an
 * absent field, a corrupt/null config, a `version !== 3` config, and a non-boolean value (a
 * string, a number, `null`) all resolve to `false` rather than to something truthy.
 *
 * `maestro-step4-gate.cjs` reimplements this rule for the runtime (it can't import from src/core),
 * so a change here needs the same change there.
 */
export function resolveUseMaestroTasks(cfg: MaestroConfigV3 | null): boolean {
  if (!cfg || cfg.version !== 3) return false;
  return cfg.use_maestro_tasks === true;
}

/**
 * The project's `agents_available` from `maestro.json`, or `[]` when it has no `maestro.json`.
 *
 * The /templates Handoffs tab's project picker reads this to learn what agents a project actually
 * has (`template:agents-available` in main/ipc.ts). An empty answer means "none known", which is the
 * right answer for a project without Maestro.
 */
export function readAgentsAvailable(projectRoot: string): string[] {
  return readConfig(projectRoot)?.agents_available ?? [];
}

/**
 * Merge one slice into a config, leaving the other slices untouched.
 *
 * This separation is the reason /workflows saves can't clobber /rules assignments and vice
 * versa — widening any branch to write another's fields reintroduces that bug.
 *
 * EVERY arm is an explicit `sliceType` test and there is no trailing `else`. There used to be one,
 * holding `project-tags`, which is a latent version of exactly the bug above: the next slice added
 * would have silently inherited the project-tags write. Adding an arm is the whole cost of adding
 * a slice — pay it here rather than debugging a clobber later.
 */
export function mergeSlice(current: MaestroConfigV3, input: ConfigSlice): MaestroConfigV3 {
  const next: MaestroConfigV3 = { ...current, version: 3 };
  if (input.sliceType === "workflows") {
    next.agents_available = input.slice.agents_available;
    next.skills_available = input.slice.skills_available;
    next.workflow_instances = input.slice.workflow_instances;
    next.workflows = input.slice.workflows;
  } else if (input.sliceType === "rules") {
    next.rules = input.slice.rules;
  } else if (input.sliceType === "project-tags") {
    next.project_tags = input.slice.project_tags;
  } else if (input.sliceType === "skill-lists") {
    next.start_skills = input.slice.start_skills;
    next.end_skills = input.slice.end_skills;
    if (input.slice.landing_skill !== undefined) next.landing_skill = input.slice.landing_skill;
    if (input.slice.pr_skill !== undefined) next.pr_skill = input.slice.pr_skill;
  } else if (input.sliceType === "task-routing") {
    next.use_maestro_tasks = input.slice.use_maestro_tasks;
  } else if (input.sliceType === "worker-model") {
    const model = resolveWorkerModel({ version: 3, worker_model: input.slice.worker_model } as MaestroConfigV3);
    if (model === undefined) delete next.worker_model;
    else next.worker_model = model;
  } else if (input.sliceType === "worker-image") {
    // `262`: only `worker_image`. Already validated by the caller; empty parts are stored as absence.
    const image = input.slice.worker_image;
    const apt = Array.isArray(image?.apt) ? image.apt : [];
    const rust = typeof image?.rust === "string" && image.rust !== "" ? image.rust : undefined;
    const node = Array.isArray(image?.node) ? image.node : [];
    // `286`: the fragment path, kept like `node` so the page's apt/rust save never drops it.
    const dockerfile = typeof image?.dockerfile === "string" && image.dockerfile !== "" ? image.dockerfile : undefined;
    if (apt.length === 0 && rust === undefined && node.length === 0 && dockerfile === undefined)
      delete next.worker_image;
    else
      next.worker_image = {
        ...(apt.length ? { apt } : {}),
        ...(rust !== undefined ? { rust } : {}),
        ...(node.length ? { node } : {}),
        ...(dockerfile !== undefined ? { dockerfile } : {}),
      };
  } else if (input.sliceType === "worker-secrets") {
    // `285`: only `worker_env_file` and `worker_credentials`. Already validated by the caller; a blank path
    // or a blank folder is stored as absence, an empty `env` map is left out.
    const envFile = input.slice.worker_env_file?.trim();
    if (envFile) next.worker_env_file = envFile;
    else delete next.worker_env_file;
    const creds = input.slice.worker_credentials;
    const dir = creds?.dir?.trim();
    const env = creds?.env ?? {};
    if (dir) next.worker_credentials = { dir, ...(Object.keys(env).length ? { env: { ...env } } : {}) };
    else delete next.worker_credentials;
  } else if (input.sliceType === "worker-services") {
    // `287`: only `worker_services`. Already validated by the caller (`parseWorkerServices`); trimmed,
    // blanks dropped, de-duplicated in order; an empty list is stored as absence.
    const names = Array.isArray(input.slice.worker_services) ? input.slice.worker_services : [];
    const kept = [...new Set(names.map((n) => (typeof n === "string" ? n.trim() : "")).filter(Boolean))];
    if (kept.length) next.worker_services = kept;
    else delete next.worker_services;
  } else if (input.sliceType === "worker-skip-plugins") {
    // `279`: only `worker_skip_plugins`. Already validated by the caller (`parseWorkerSkipPlugins`); trimmed,
    // blanks dropped, de-duplicated in order; an empty list is stored as absence.
    const ids = Array.isArray(input.slice.worker_skip_plugins) ? input.slice.worker_skip_plugins : [];
    const kept = [...new Set(ids.map((n) => (typeof n === "string" ? n.trim() : "")).filter(Boolean))];
    if (kept.length) next.worker_skip_plugins = kept;
    else delete next.worker_skip_plugins;
  } else if (input.sliceType === "worker-runtime") {
    // `194`: approvals_in_manager applies to host and docker workers alike, so the runtime never
    // drops it. Absent from the slice keeps the stored value; only boolean `true` is written.
    const inManager: unknown = input.slice.approvals_in_manager;
    if (inManager === true) next.approvals_in_manager = true;
    else if (inManager !== undefined) delete next.approvals_in_manager;
    // `181`: only these two fields (plus the one above). Strict like the readers (`resolveWorkerRuntime`,
    // `resolveManagerApproval`): "docker" and `true` are the only values written, everything else
    // removes the key, so a host project's file never gains a `worker_runtime`.
    const runtime: unknown = input.slice.worker_runtime;
    if (typeof runtime === "string" && runtime.trim().toLowerCase() === "docker") next.worker_runtime = "docker";
    else delete next.worker_runtime;
    // manager_approval only means anything for docker workers: saving Host never keeps it.
    if (next.worker_runtime === "docker" && (input.slice.manager_approval as unknown) === true)
      next.manager_approval = true;
    else delete next.manager_approval;
    // `187`: Code Mode is a container setting, so saving Host never keeps it. Omitted keeps the
    // stored value for docker; only boolean `true` is written.
    const codeMode: unknown = input.slice.worker_code_mode;
    if (next.worker_runtime !== "docker") delete next.worker_code_mode;
    else if (codeMode === true) next.worker_code_mode = true;
    else if (codeMode !== undefined) delete next.worker_code_mode;
  } else if (input.sliceType === "open-closed-managers") {
    // `245`: only these two keys. The defaults (ask, empty list) are stored as absence; the readers
    // are strict, so an unknown mode saves as ask.
    const mode = resolveOpenClosedManagers({
      version: 3,
      open_closed_managers: input.slice.open_closed_managers,
    } as MaestroConfigV3);
    if (mode === "ask") delete next.open_closed_managers;
    else next.open_closed_managers = mode;
    const list = resolveOpenClosedManagersAlways({
      version: 3,
      open_closed_managers_always: input.slice.open_closed_managers_always,
    } as MaestroConfigV3);
    if (list.length === 0) delete next.open_closed_managers_always;
    else next.open_closed_managers_always = list;
  } else if (input.sliceType === "manager-channels") {
    // `249`: only this key; off is stored as absence and the reader is strict.
    const cfgOf = { version: 3, ...input.slice } as unknown as MaestroConfigV3;
    if (resolveManagerChannels(cfgOf)) next.manager_channels = true;
    else delete next.manager_channels;
  } else if (input.sliceType === "manager-plain-questions") {
    // `266`: only this key; off is stored as absence and the reader is strict.
    const cfgOf = { version: 3, ...input.slice } as unknown as MaestroConfigV3;
    if (resolveManagerPlainQuestions(cfgOf)) next.manager_plain_questions = true;
    else delete next.manager_plain_questions;
  } else if (input.sliceType === "manager-spawn") {
    // `251`: only these two keys; the defaults (off, 5) are stored as absence and the readers are strict.
    const cfgOf = { version: 3, ...input.slice } as unknown as MaestroConfigV3;
    if (resolveAutoSpawnWorkers(cfgOf)) next.auto_spawn_workers = true;
    else delete next.auto_spawn_workers;
    const max = resolveMaxParallelWorkers(cfgOf);
    if (max === DEFAULT_MAX_PARALLEL_WORKERS) delete next.max_parallel_workers;
    else next.max_parallel_workers = max;
  }
  return next;
}
