// Generated step agents (`351`): one agent placed at several named steps of a workflow.
//
// An instance with a `step` ("cold review") is backed by its own project agent,
// `.claude/agents/<base>--<step-slug>.md`, which this module writes from the base agent's current body
// and stamps with a `generated` fork record in `.claude/agent-forks.json`. The record is what every
// other reader keys on: `roleOf`/`forkTemplateOf` (`350`) give the generated agent its base's role,
// pair fallback and report fallback; `agent-sync.ts` skips it; the app's lists hide it.
//
// `planGeneratedAgents` is pure: it takes the config and a `GeneratedSources` snapshot of the files
// it reads, and returns what to write, which records to keep, what to remove and what it refused.
// `syncGeneratedAgents` is the fs adapter, run by every save path before the HANDOFFS render (the
// app's `saveConfig`, and `maestro-render-orchestrator.cjs` for the terminal paths). Writes are
// idempotent: an unchanged file or record is not rewritten.
//
// fs/path and `@repo/claude-fs` only, never `node:sqlite`: the `maestro-generated-agents` bundle is
// copied into projects and run under bare `node`.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getInstalledPlugins } from "@repo/claude-fs";
import { findAgentFile, replaceDescriptionInFrontmatter } from "./agent-descriptions.js";
import { agentForksPath, hashAgentBody, readAgentForks, renameAgentInFrontmatter } from "./agent-fork-record.js";
import { pluginSourcesFor } from "./agent-sync.js";
import { templateNameOf } from "./fork-template.js";
import { NO_PAYLOAD_MARKER } from "./handoff-payload.js";
import { handoffRoutes } from "./handoff-routes.js";
import {
  PATHS_ONLY_PAYLOAD,
  PREVIOUS_PATHS_ONLY_PAYLOADS,
  STEP_PAYLOADS,
  baseOfGenerated,
  generatedAgentName,
  isGeneratedRecord,
  isStepInstance,
  stepPayloadOf,
  stepSlug,
} from "./step-names.js";
import type { AgentForkRecord, GeneratedAgentInfo, NamedStepRequest, StepPayload } from "./contracts.js";
import type { MaestroConfigV3, MaestroInstanceV3 } from "./types.js";

export * from "./step-names.js";
export type { GeneratedAgentInfo, NamedStepRequest };

function bare(name: string): string {
  return name.slice(name.lastIndexOf(":") + 1);
}

/** Every instance with a `step`, as `GeneratedAgentInfo`. `fileExists` is checked against `projectRoot`. */
export function listGeneratedAgents(cfg: MaestroConfigV3 | null, projectRoot: string): GeneratedAgentInfo[] {
  const out: GeneratedAgentInfo[] = [];
  for (const inst of cfg?.workflow_instances ?? []) {
    if (!isStepInstance(inst)) continue;
    const name = bare(inst.agent);
    out.push({
      name,
      base: baseOfGenerated(name) ?? name,
      step: inst.step,
      payload: stepPayloadOf(inst),
      fileExists:
        !!projectRoot && isPlainName(name) && fs.existsSync(path.join(projectRoot, ".claude", "agents", `${name}.md`)),
    });
  }
  return out;
}

/**
 * The instance for a named step of `base`, built the way the canvas and the spec parser place one:
 * instance name and agent are `generatedAgentName(base, step)`, `step` keeps the user's text.
 * Null when the name would be empty.
 */
export function namedStepInstance(
  base: string,
  step: string,
  opts: { payload?: StepPayload; stepDescription?: string } = {}
): MaestroInstanceV3 | null {
  const name = generatedAgentName(base, step);
  if (!name) return null;
  const inst: MaestroInstanceV3 = { name, agent: name, step: step.trim(), loaded_skills: [], referenced_skills: [] };
  if (opts.payload && STEP_PAYLOADS.includes(opts.payload)) inst.payload = opts.payload;
  if (opts.stepDescription && opts.stepDescription.trim()) inst.step_description = opts.stepDescription.trim();
  return inst;
}

/** A base agent as `sources` resolves it. */
export interface GeneratedBase {
  /** The base's file contents. */
  body: string;
  /** Which tier it came from. */
  tier: "project" | "user" | "plugin";
  /** The plugin shipping it (plugin tier only). */
  plugin?: string | null;
  /** That plugin's version (plugin tier only). */
  version?: string | null;
  /** The base's own fork record, when it is a project fork. */
  record?: AgentForkRecord | null;
}

/** What `planGeneratedAgents` reads, as a snapshot. The production adapter is `readGeneratedSources`. */
export interface GeneratedSources {
  /** A base agent, resolved project first, then user, then plugin. */
  base(name: string): GeneratedBase | null;
  /** The current contents of `.claude/agents/<name>.md`, or null. */
  agentFile(name: string): string | null;
  /** The project's fork records (`readAgentForks`). */
  records: Record<string, AgentForkRecord>;
  /** The current contents of a project-relative file under `.claude/handoffs/`, or null. */
  handoffFile(rel: string): string | null;
  /** The sender directories under `.claude/handoffs/`. */
  handoffSenders: string[];
  /** Timestamp for a new record. */
  now?: string;
}

export interface GeneratedPlan {
  /** Project-relative files to write, each one whose content differs from what is there. */
  writes: { path: string; content: string }[];
  /** The full set of generated records the sidecar should hold after the sync. */
  records: Record<string, AgentForkRecord>;
  /** Project-relative files to delete. */
  removals: string[];
  /** Why a step got no agent, or a file was left alone. Never fatal. */
  problems: string[];
}

function agentRel(name: string): string {
  return `.claude/agents/${name}.md`;
}

function handoffRel(sender: string, receiver: string): string {
  return `.claude/handoffs/${sender}/${receiver}.md`;
}

function isPlainName(name: string): boolean {
  return !!name && !/[\\/]/.test(name) && !name.startsWith(".");
}

/** The only folders the sync writes or removes in, relative to the project. */
const GENERATED_ROOTS = [path.join(".claude", "agents"), path.join(".claude", "handoffs")];

/**
 * Is `rel` resolved under `<project>/.claude/agents` or `<project>/.claude/handoffs`? The sync runs
 * outside the sandbox (the render script), and its paths are built from maestro.json and
 * agent-forks.json names, which a session can edit: every write and removal is checked here first.
 */
function confinedPath(projectRoot: string, rel: string): boolean {
  const target = path.resolve(projectRoot, rel);
  return GENERATED_ROOTS.some((root) => {
    const inside = path.relative(path.resolve(projectRoot, root), target);
    return !!inside && !inside.startsWith("..") && !path.isAbsolute(inside);
  });
}

function descriptionOf(contents: string): string {
  const m = contents.match(/^---\s*\n([\s\S]*?)\n---/);
  const line = m?.[1].split("\n").find((l) => /^description\s*:/.test(l));
  if (!line) return "";
  return line
    .slice(line.indexOf(":") + 1)
    .trim()
    .replace(/^["']|["']$/g, "");
}

/** The overlay body for a payload choice, or null when the step takes the base's pair ("full"). */
function overlayFor(payload: StepPayload): string | null {
  if (payload === "paths only") return PATHS_ONLY_PAYLOAD;
  if (payload === "none") return `${NO_PAYLOAD_MARKER}\n`;
  return null;
}

/** Is `contents` one of the overlay bodies this module writes (so it may replace or remove it)? */
function isOwnOverlay(contents: string | null): boolean {
  if (contents === null) return false;
  const t = contents.trim();
  return (
    t === PATHS_ONLY_PAYLOAD.trim() ||
    t === NO_PAYLOAD_MARKER ||
    PREVIOUS_PATHS_ONLY_PAYLOADS.some((p) => t === p.trim())
  );
}

function sameRecord(a: AgentForkRecord | undefined, b: AgentForkRecord): a is AgentForkRecord {
  if (!a) return false;
  const strip = (r: AgentForkRecord) => JSON.stringify({ ...r, forkedAt: "" });
  return strip(a) === strip(b);
}

/**
 * What the generated agents should be for `cfg`. Pure: everything it reads comes from `sources`.
 *
 * For each instance with a `step`: its agent must be `generatedAgentName(base, step)` and its base
 * must resolve and must not itself be generated, or the step is a problem and nothing is written for
 * it. A file at the name that has no generated record is a hand-made agent: a problem, never
 * overwritten. Otherwise the file is the base's body with the generated `name:` and a description
 * (`step_description`, else the base's plus `Step: <step>.`), and the record copies the base's tier
 * and stamps `acknowledgedFrom` with the template state, so an older app reads it as in step.
 *
 * A generated record no instance names any more is an orphan: its file and its own overlays go.
 */
export function planGeneratedAgents(cfg: MaestroConfigV3 | null, sources: GeneratedSources): GeneratedPlan {
  const plan: GeneratedPlan = { writes: [], records: {}, removals: [], problems: [] };
  const instances = cfg?.workflow_instances ?? [];
  const routes = handoffRoutes(cfg?.workflows ?? [], instances);
  const now = sources.now ?? new Date().toISOString();
  const wanted = new Set<string>();

  for (const inst of instances) {
    if (!isStepInstance(inst)) continue;
    const name = bare(inst.agent);
    const base = baseOfGenerated(name);
    if (!base || generatedAgentName(base, inst.step) !== name || inst.name !== name) {
      const expected = base ? generatedAgentName(base, inst.step) : `<base>--${stepSlug(inst.step)}`;
      plan.problems.push(
        `Instance "${inst.name}" names the step "${inst.step}" but its agent is "${inst.agent}"; a named step's instance and agent are both "${expected}".`
      );
      continue;
    }
    if (wanted.has(name)) continue;

    const existing = sources.agentFile(name);
    const existingRecord = sources.records[name];
    if (existing !== null && !isGeneratedRecord(existingRecord)) {
      plan.problems.push(
        `.claude/agents/${name}.md is a hand-made agent, not one Maestro generated: it was left alone, so the "${inst.step}" step runs it as it is. Rename or remove it to let Maestro generate the step's agent.`
      );
      continue;
    }

    const src = sources.base(base);
    if (!src) {
      plan.problems.push(`No agent "${base}" was found for the "${inst.step}" step: nothing was generated for it.`);
      continue;
    }
    if (isGeneratedRecord(src.record)) {
      plan.problems.push(
        `"${base}" is itself a generated step agent and cannot be the base of the "${inst.step}" step.`
      );
      continue;
    }

    const own = typeof inst.step_description === "string" ? inst.step_description.trim() : "";
    const description = (own || `${descriptionOf(src.body) || base} Step: ${inst.step.trim()}.`).replace(/\s+/g, " ");
    let content: string;
    try {
      content = replaceDescriptionInFrontmatter(renameAgentInFrontmatter(src.body, name), description);
    } catch (err) {
      plan.problems.push(
        `The "${base}" agent's frontmatter could not carry the "${inst.step}" step: ${(err as Error).message}`
      );
      continue;
    }
    wanted.add(name);
    if (existing !== content) plan.writes.push({ path: agentRel(name), content });

    // The record. A base that is itself a fork lends its tier and its template; its template's name
    // goes on the `name:` line of the recorded body, so `roleOf` gives the step its base's role.
    const baseRec = src.record ?? null;
    const templateName = baseRec ? templateNameOf(baseRec) : base;
    let templateBody = src.body;
    try {
      templateBody = renameAgentInFrontmatter(src.body, templateName);
    } catch {
      // A base with no name line: the body stands as it is.
    }
    const bodyHash = hashAgentBody(src.body);
    const pluginTier = src.tier === "plugin";
    const record: AgentForkRecord = {
      agentName: name,
      sourceTier: baseRec ? baseRec.sourceTier : src.tier,
      sourcePlugin: baseRec ? baseRec.sourcePlugin : pluginTier ? (src.plugin ?? null) : null,
      pluginVersion: baseRec ? baseRec.pluginVersion : pluginTier ? (src.version ?? null) : null,
      templateBodyHash: bodyHash,
      templateBody,
      forkedAt: existingRecord?.forkedAt ?? now,
      acknowledgedFrom: baseRec
        ? (baseRec.acknowledgedFrom ?? {
            pluginVersion: baseRec.pluginVersion,
            templateBodyHash: baseRec.templateBodyHash,
          })
        : { pluginVersion: pluginTier ? (src.version ?? null) : null, templateBodyHash: bodyHash },
      generated: { instance: inst.name, step: inst.step },
    };
    plan.records[name] = sameRecord(existingRecord, record) ? existingRecord : record;

    // Overlay pairs: one per sender whose route reaches this step.
    const overlay = overlayFor(stepPayloadOf(inst));
    const senders = new Set(routes.filter((r) => r.receiver === name).map((r) => r.sender));
    for (const sender of senders) {
      if (!isPlainName(sender)) {
        plan.problems.push(
          `The step "${inst.step}" has a sender "${sender}" that is not a plain agent name: its hand-off file was not written.`
        );
        continue;
      }
      const rel = handoffRel(sender, name);
      const current = sources.handoffFile(rel);
      if (overlay !== null) {
        if (current === null || (isOwnOverlay(current) && current !== overlay))
          plan.writes.push({ path: rel, content: overlay });
      } else if (isOwnOverlay(current)) {
        plan.removals.push(rel);
      }
    }
  }

  // Orphans: generated records no instance names any more.
  for (const [name, record] of Object.entries(sources.records)) {
    if (!isGeneratedRecord(record) || wanted.has(name)) continue;
    if (!isPlainName(name)) {
      plan.problems.push(`The generated record "${name}" is not a plain agent name: nothing was removed for it.`);
      continue;
    }
    // A step that is still configured but failed this run keeps its record and file.
    if (instances.some((i) => isStepInstance(i) && bare(i.agent) === name)) {
      plan.records[name] = record;
      continue;
    }
    if (sources.agentFile(name) !== null) plan.removals.push(agentRel(name));
    for (const sender of sources.handoffSenders) {
      const rel = handoffRel(sender, name);
      if (isOwnOverlay(sources.handoffFile(rel))) plan.removals.push(rel);
    }
  }
  return plan;
}

/** A predicate for `validateConfig`'s `agentFileExists`: does `.claude/agents/<name>.md` exist here? */
export function agentFileExistsIn(projectRoot: string): (agentName: string) => boolean {
  return (agentName) =>
    !!projectRoot &&
    isPlainName(agentName) &&
    fs.existsSync(path.join(projectRoot, ".claude", "agents", `${agentName}.md`));
}

/** Where `syncGeneratedAgents` finds bases outside the project. */
export interface GeneratedAgentsOptions {
  /** The maestro plugin's agents as this build ships them (the app's bundled copy, the plugin's own dir). */
  /** A function is called once, and only when a named step has a base to look up (the app's save path). */
  bundled?: BundledAgents | (() => BundledAgents);
}

type BundledAgents = { agentsDir: string | null; version: string | null };

function readOrNull(file: string): string | null {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

/** The fs adapter for `GeneratedSources`: bases through `findAgentFile`'s tier order. */
export async function readGeneratedSources(
  projectRoot: string,
  cfg: MaestroConfigV3 | null,
  opts: GeneratedAgentsOptions = {}
): Promise<GeneratedSources> {
  const records = readAgentForks(projectRoot);
  const bases = new Map<string, GeneratedBase | null>();
  let pluginVersions: Record<string, { version: string | null }> | null = null;
  let resolved: BundledAgents | undefined;
  const bundled = (): BundledAgents | undefined =>
    (resolved ??= typeof opts.bundled === "function" ? opts.bundled() : opts.bundled);
  for (const inst of cfg?.workflow_instances ?? []) {
    if (!isStepInstance(inst)) continue;
    const base = baseOfGenerated(bare(inst.agent));
    if (!base || !isPlainName(base) || bases.has(base)) continue;
    const ref = await findAgentFile(projectRoot, bundled()?.agentsDir ?? null, base);
    const body = ref ? readOrNull(ref.file) : null;
    if (!ref || body === null) {
      bases.set(base, null);
    } else if (ref.source === "project") {
      bases.set(base, { body, tier: "project", record: records[base] ?? null });
    } else if (ref.source === "user") {
      bases.set(base, { body, tier: "user" });
    } else {
      let version: string | null = null;
      const bundledDir = bundled()?.agentsDir;
      if (ref.source === "maestro" && bundledDir && path.resolve(ref.file).startsWith(path.resolve(bundledDir))) {
        version = bundled()?.version ?? null;
      } else {
        if (pluginVersions === null) {
          try {
            pluginVersions = pluginSourcesFor(await getInstalledPlugins(), projectRoot);
          } catch {
            pluginVersions = {};
          }
        }
        version = pluginVersions[ref.source]?.version ?? null;
      }
      bases.set(base, { body, tier: "plugin", plugin: ref.source, version });
    }
  }
  let handoffSenders: string[] = [];
  try {
    handoffSenders = fs
      .readdirSync(path.join(projectRoot, ".claude", "handoffs"), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
  } catch {
    handoffSenders = [];
  }
  return {
    base: (name) => bases.get(name) ?? null,
    agentFile: (name) =>
      isPlainName(name) ? readOrNull(path.join(projectRoot, ".claude", "agents", `${name}.md`)) : null,
    records,
    handoffFile: (rel) => readOrNull(path.join(projectRoot, rel)),
    handoffSenders,
  };
}

/**
 * Make the project's generated step agents match `cfg` (read from `.claude/maestro.json` when not
 * given): plan, then apply. Only changed files and a changed record set are written. A project with no
 * step instances and no generated records is left untouched.
 */
/**
 * The first component of `rel` under `root` that is a symbolic link, or a file with a second hard
 * link, else null. `maestro-render-orchestrator.cjs` runs this sync outside the Bash sandbox (`289`),
 * so a write must not follow a link a sandboxed session planted. A check by path: a swap after it is
 * the accepted `310` race.
 */
function linkedOnPath(root: string, rel: string): string | null {
  let cur = root;
  for (const part of rel.split(/[\\/]+/).filter(Boolean)) {
    cur = path.join(cur, part);
    let st: fs.Stats;
    try {
      st = fs.lstatSync(cur);
    } catch {
      return null;
    }
    if (st.isSymbolicLink() || (st.isFile() && st.nlink > 1)) return cur;
  }
  return null;
}

export async function syncGeneratedAgents(
  projectRoot: string,
  opts: GeneratedAgentsOptions & { config?: MaestroConfigV3 | null } = {}
): Promise<GeneratedPlan> {
  const empty: GeneratedPlan = { writes: [], records: {}, removals: [], problems: [] };
  if (!projectRoot) return empty;
  let cfg = opts.config ?? null;
  if (!cfg) {
    try {
      cfg = JSON.parse(fs.readFileSync(path.join(projectRoot, ".claude", "maestro.json"), "utf8")) as MaestroConfigV3;
    } catch {
      return empty;
    }
  }
  const sources = await readGeneratedSources(projectRoot, cfg, opts);
  const hasGenerated = Object.values(sources.records).some(isGeneratedRecord);
  if (!hasGenerated && !(cfg.workflow_instances ?? []).some(isStepInstance)) return empty;

  const plan = planGeneratedAgents(cfg, sources);
  for (const w of plan.writes) {
    if (!confinedPath(projectRoot, w.path)) {
      plan.problems.push(`${w.path} is outside .claude/agents and .claude/handoffs: it was not written.`);
      continue;
    }
    const file = path.join(projectRoot, w.path);
    const link = linkedOnPath(projectRoot, w.path);
    if (link) {
      plan.problems.push(`${link} is a link; ${w.path} was not written.`);
      continue;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, w.content, "utf8");
  }
  for (const rel of plan.removals) {
    if (!confinedPath(projectRoot, rel)) {
      plan.problems.push(`${rel} is outside .claude/agents and .claude/handoffs: it was not removed.`);
      continue;
    }
    if (linkedOnPath(projectRoot, path.dirname(rel))) continue;
    try {
      fs.unlinkSync(path.join(projectRoot, rel));
    } catch {
      // Already gone.
    }
  }

  const next: Record<string, AgentForkRecord> = {};
  for (const [name, record] of Object.entries(sources.records)) {
    if (!isGeneratedRecord(record)) next[name] = record;
  }
  Object.assign(next, plan.records);
  if (JSON.stringify(next) !== JSON.stringify(sources.records)) {
    const file = agentForksPath(projectRoot);
    const link = linkedOnPath(projectRoot, path.relative(projectRoot, file));
    if (link) {
      plan.problems.push(`${link} is a link; the generated agents' records were not written.`);
      return plan;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(next, null, 2) + "\n", "utf8");
  }
  return plan;
}

/**
 * The PreToolUse decision for an Agent/Task call (`maestro-agent-step-guard`): a deny reason when
 * `subagent_type` is the agent of a named step whose `.claude/agents/<name>.md` is missing, else null.
 * Without it Claude Code fails on an unknown agent, or a caller falls back to the base, which runs the
 * step without its own agent. A namespaced type is a plugin agent, never a step. The step is known
 * from the config's instance, else from a `generated` record; neither present means not a step.
 */
export function agentStepDenial(projectRoot: string, toolInput: unknown): string | null {
  const type = (toolInput as { subagent_type?: unknown } | null)?.subagent_type;
  if (typeof type !== "string" || !projectRoot || type.includes(":") || !isPlainName(type)) return null;
  let cfg: MaestroConfigV3 | null = null;
  let cfgUnreadable = false;
  try {
    cfg = JSON.parse(fs.readFileSync(path.join(projectRoot, ".claude", "maestro.json"), "utf8")) as MaestroConfigV3;
  } catch (e) {
    cfg = null;
    cfgUnreadable = (e as NodeJS.ErrnoException)?.code !== "ENOENT";
  }
  if (fs.existsSync(path.join(projectRoot, ".claude", "agents", `${type}.md`))) return null;
  const inst = (cfg?.workflow_instances ?? []).find((i) => isStepInstance(i) && bare(i.agent) === type);
  let step = inst?.step ?? null;
  if (!step) {
    const record = readAgentForks(projectRoot)[type];
    if (isGeneratedRecord(record)) step = record.generated?.step || type;
  }
  if (!step) {
    // Fail closed for the case this guards (guard-design rule 1): a config that exists but cannot be
    // read cannot say a `<base>--<step>` name is not a step, so one with no project or user file is refused.
    if (!cfgUnreadable || !type.includes("--")) return null;
    if (fs.existsSync(path.join(os.homedir(), ".claude", "agents", `${type}.md`))) return null;
    return (
      `Maestro: .claude/maestro.json could not be read, and "${type}" looks like a named step's generated agent ` +
      `with no file in this checkout. Fix maestro.json, then save the workflow in the Maestro app or run /maestro-update.`
    );
  }
  return (
    `Maestro: "${type}" is the generated agent for the "${step}" step and this checkout has no file for it. ` +
    `Save the workflow in the Maestro app or run /maestro-update, commit, then start a new session.`
  );
}
