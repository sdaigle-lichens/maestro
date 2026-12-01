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
import type {
  MaestroConfigV3,
  MaestroSkillListsSlice,
  MaestroProjectTagsSlice,
  MaestroRulesSlice,
  MaestroTaskRoutingSlice,
  MaestroWorkerModelSlice,
  MaestroWorkerRuntimeSlice,
  MaestroWorkflowsSlice,
} from "./types.js";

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

export type ConfigSlice =
  | { sliceType: "workflows"; slice: MaestroWorkflowsSlice }
  | { sliceType: "rules"; slice: MaestroRulesSlice }
  | { sliceType: "project-tags"; slice: MaestroProjectTagsSlice }
  | { sliceType: "skill-lists"; slice: MaestroSkillListsSlice }
  | { sliceType: "task-routing"; slice: MaestroTaskRoutingSlice }
  | { sliceType: "worker-model"; slice: MaestroWorkerModelSlice }
  | { sliceType: "worker-runtime"; slice: MaestroWorkerRuntimeSlice };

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
  }
  return next;
}
