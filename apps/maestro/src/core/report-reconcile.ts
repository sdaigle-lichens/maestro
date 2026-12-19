// `340`: bring a customised report copy up to the newest default, with the project's edits carried over.
//
// The sync (`report-sync.ts`) never overwrites a copy the project edited: it reports it `stale-customized` and moves
// on. This module is the state half of `/maestro-update`'s reconcile offer; the skill owns the prose merge and the
// yes/no question, and calls nothing on a "no".
//
//   - `listReportReconciles` reads, never writes: every stale-customized copy with the newest default, a line diff
//     (project copy vs newest default), the on-disk hash, and the base body when it is still a known body.
//   - `applyReportReconcile` writes ONE merged copy and its tracking, and only while the copy is still the one the
//     user was shown: still stale-customized, and its on-disk hash still the listed one. Otherwise it writes nothing.
//
// After an apply the copy tracks the CURRENT default version, so the next sync reads it `unchanged`. When the merged
// text is not the default verbatim, `syncedFrom.baseHash` marks it as carrying edits: once the default advances again
// `decideSync` reads it `stale-customized` (offered again), never `refresh` (which would drop the edits).
//
// It does NOT cover the machine-wide store (~/.claude/maestro-report-defaults.sqlite): a row edited in the app's
// /templates is the user's own default and is never merged here.

import fs from "node:fs";
import path from "node:path";
import { readConfig, writeConfig } from "./config.js";
import { sha256 } from "./shared-stamp.js";
import { openCheckedFile } from "./descriptor-check.js";
import { DEFAULT_REPORT_DEFAULTS_DB_PATH, priorReportSeeds, seededReportDefault } from "./report-defaults.js";
import { reportCopyState, writeReportFile, type ReportCopyState } from "./report-sync.js";
import { diffLines, unifiedDiffText, type DiffLine } from "./diff.js";
import type { MaestroReportsSlice } from "./types.js";

/** One copy the reconcile offer can bring up to date. */
export interface ReportReconcileCandidate {
  agent: string;
  reportId: string;
  /** Absolute path of the project copy. */
  path: string;
  defaultVersion: number;
  /** The newest default's text: what the merge starts from. */
  defaultText: string;
  /**
   * The default moved past the version the copy was synced from. False means the copy is edited but already on the
   * newest default: there is nothing new to carry it onto, so the skill makes no offer for it.
   */
  defaultAdvanced: boolean;
  /** sha256 of the copy on disk: `apply`'s `expectHash`. */
  hash: string;
  /**
   * The default text the copy was last synced from, when it is still a known body (the store's current text, the
   * shipped seed or a recorded prior seed); null when it is no longer recorded. With it, `diff(baseBody, copy)` isolates the project's edits.
   */
  baseBody: string | null;
  /** Line diff, project copy -> newest default. */
  diff: DiffLine[];
  diffText: string;
}

function candidateOf(state: ReportCopyState): ReportReconcileCandidate | null {
  if (state.verdict !== "stale-customized" || !state.global || state.onDisk === null || !state.entry?.syncedFrom)
    return null;
  const { syncedFrom } = state.entry;
  const baseHash = syncedFrom.baseHash ?? syncedFrom.hash;
  // The bodies this module can still name: the store's current text, the shipped seed (the store may have moved
  // past it through /templates) and its recorded priors. A store text replaced since is not kept anywhere.
  const seed = seededReportDefault(state.agentName);
  const known = [state.global.content, ...(seed === null ? [] : [seed]), ...priorReportSeeds(state.agentName)];
  const diff = diffLines(state.onDisk, state.global.content);
  return {
    agent: state.agentName,
    reportId: state.reportId,
    path: state.filePath,
    defaultVersion: state.global.version,
    defaultText: state.global.content,
    defaultAdvanced: state.global.version > syncedFrom.version,
    hash: state.localHash!,
    baseBody: known.find((body) => sha256(body) === baseHash) ?? null,
    diff,
    diffText: unifiedDiffText(diff),
  };
}

/** Every stale-customized report copy in the project. Writes nothing; empty when there is no maestro.json. */
export function listReportReconciles(
  projectRoot: string,
  dbPath: string = DEFAULT_REPORT_DEFAULTS_DB_PATH
): ReportReconcileCandidate[] {
  const cfg = readConfig(projectRoot);
  if (!cfg) return [];
  const reports: MaestroReportsSlice = cfg.reports ?? {};
  const out: ReportReconcileCandidate[] = [];
  for (const agent of Object.keys(reports)) {
    const state = reportCopyState(projectRoot, reports, agent, dbPath);
    const candidate = state ? candidateOf(state) : null;
    if (candidate) out.push(candidate);
  }
  return out;
}

export type ReportReconcileResult =
  | { ok: true; agent: string; file: string; syncedFrom: { version: number; hash: string; baseHash?: string } }
  | { ok: false; refused: string };

/** True when `file`, or a folder between the project root and it, is a symbolic link. */
function linkOnPath(projectRoot: string, file: string): string | null {
  let cur = path.resolve(projectRoot);
  for (const part of path.relative(cur, file).split(path.sep)) {
    cur = path.join(cur, part);
    try {
      if (fs.lstatSync(cur).isSymbolicLink()) return cur;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * `344`: the reconcile's apply runs outside the sandbox (the `report-reconcile` exclusion) and writes the report
 * copy and `.claude/maestro.json` by path, both in folders a session can write. A link on the way to either file,
 * a target that is not a regular file, or one with a second hard link refuses before anything is written, as
 * `maestro-agent-forks.cjs`'s `unsafeUpdateTarget` does (`289`). A check by path: a swap after it is the accepted
 * `310` race.
 */
function unsafeWriteTarget(projectRoot: string, file: string): string | null {
  const link = linkOnPath(projectRoot, file);
  if (link) return `${link} is a link`;
  let st: fs.Stats;
  try {
    st = fs.lstatSync(file);
  } catch {
    return `${file} cannot be read`;
  }
  if (!st.isFile()) return `${file} is not a regular file`;
  if (st.nlink > 1) return `${file} has a second hard link`;
  return null;
}

/**
 * Writes `merged` as `agent`'s report copy and records it as synced from the CURRENT default version. Refuses,
 * writing nothing, when the copy is not stale-customized any more, its on-disk hash is not `expectHash`, the merged
 * text is empty, or the copy or `.claude/maestro.json` goes through a link, is not a regular file or has a second hard
 * link (`unsafeWriteTarget`).
 */
export function applyReportReconcile(
  projectRoot: string,
  agent: string,
  merged: string,
  expectHash: string,
  dbPath: string = DEFAULT_REPORT_DEFAULTS_DB_PATH
): ReportReconcileResult {
  const cfg = readConfig(projectRoot);
  if (!cfg) return { ok: false, refused: "no .claude/maestro.json in this project" };
  const reports: MaestroReportsSlice = { ...(cfg.reports ?? {}) };
  if (!reports[agent]) return { ok: false, refused: `no reports entry for "${agent}"` };
  const state = reportCopyState(projectRoot, reports, agent, dbPath);
  if (!state) return { ok: false, refused: `"${agent}" or its report id is not a plain name` };
  const candidate = candidateOf(state);
  if (!candidate)
    return { ok: false, refused: `${agent}'s report copy is not stale-customized (it is ${state.verdict})` };
  if (candidate.hash !== expectHash)
    return { ok: false, refused: `${candidate.path} changed since it was listed: run list again` };
  if (merged.trim() === "") return { ok: false, refused: "the merged text is empty" };
  for (const target of [candidate.path, path.join(projectRoot, ".claude", "maestro.json")]) {
    const unsafe = unsafeWriteTarget(projectRoot, target);
    if (unsafe) return { ok: false, refused: unsafe };
  }

  const defaultHash = sha256(state.global!.content);
  const mergedHash = sha256(merged);
  // Merged text equal to the default is a plain tracked copy again: no edits to carry, refreshed like any other.
  const syncedFrom =
    mergedHash === defaultHash
      ? { version: state.global!.version, hash: mergedHash }
      : { version: state.global!.version, hash: mergedHash, baseHash: defaultHash };
  writeReportFile(projectRoot, state.reportId, merged);
  reports[agent] = { id: state.reportId, syncedFrom };
  writeConfig(projectRoot, { ...cfg, reports });
  return { ok: true, agent, file: candidate.path, syncedFrom };
}

/**
 * `344`: the small per-copy form `list` prints. Three edited copies with every text came to about 48 KB, so the
 * texts (`defaultText`, `baseBody`, `diffText`) stay behind `show <agent>` (`reportReconcileDetail`).
 */
export interface ReportReconcileSummary {
  agent: string;
  reportId: string;
  path: string;
  defaultVersion: number;
  defaultAdvanced: boolean;
  hash: string;
  /** The default the copy was synced from is still recorded (`baseBody` is not null). */
  baseKnown: boolean;
  /** Lines the newest default adds to, and removes from, the project copy. */
  linesAdded: number;
  linesRemoved: number;
}

export function summarizeReportReconcile(c: ReportReconcileCandidate): ReportReconcileSummary {
  return {
    agent: c.agent,
    reportId: c.reportId,
    path: c.path,
    defaultVersion: c.defaultVersion,
    defaultAdvanced: c.defaultAdvanced,
    hash: c.hash,
    baseKnown: c.baseBody !== null,
    linesAdded: c.diff.filter((l) => l.kind === "add").length,
    linesRemoved: c.diff.filter((l) => l.kind === "del").length,
  };
}

/** One copy's full texts, as `show <agent>` prints them: the candidate without its `diff` line objects (`diffText` holds them). */
export type ReportReconcileDetail = Omit<ReportReconcileCandidate, "diff">;

export function reportReconcileDetail(c: ReportReconcileCandidate): ReportReconcileDetail {
  const { diff: _diff, ...rest } = c;
  return rest;
}

/** The largest merged text or manifest `readProjectTextFile` reads. */
export const RECONCILE_FILE_MAX_BYTES = 1024 * 1024;

/**
 * `344`: reads a text file the session wrote for `apply` (the manifest, a merged copy). `apply` can run outside the
 * sandbox (the `report-reconcile` exclusion), so it reads only inside the checkout: `file` (relative paths are taken
 * from `projectRoot`, never the cwd) must lie under `projectRoot`, outside `.git`, with no link on its path, and be a
 * regular file with one link and at most `RECONCILE_FILE_MAX_BYTES`. Anything else refuses, so the run never copies a
 * file the sandbox hides into a report. A check by path: a swap after it is the accepted `310` race.
 */
export function readProjectTextFile(
  projectRoot: string,
  file: string
): { ok: true; path: string; text: string } | { ok: false; refused: string } {
  const roots = [path.resolve(projectRoot)];
  try {
    const real = fs.realpathSync(projectRoot);
    if (!roots.includes(real)) roots.push(real);
  } catch {
    // the project folder itself is missing: the lookups below refuse
  }
  const abs = path.resolve(roots[0]!, file);
  const root = roots.find((r) => {
    const rel = path.relative(r, abs);
    return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
  });
  if (!root) return { ok: false, refused: `${abs} is not inside the project folder ${roots[0]}` };
  if (path.relative(root, abs).split(path.sep).includes(".git")) return { ok: false, refused: `${abs} is inside .git` };
  const link = linkOnPath(root, abs);
  if (link) return { ok: false, refused: `${link} is a link` };
  // The shared descriptor check (`descriptor-check.ts`, `364`): no-follow open, regular file, one link.
  const opened = openCheckedFile(abs);
  if (!opened.ok) {
    if (opened.refused === "open") {
      const err = opened.error;
      return { ok: false, refused: `cannot read ${abs}: ${err instanceof Error ? err.message : String(err)}` };
    }
    return {
      ok: false,
      refused: opened.refused === "not-regular" ? `${abs} is not a regular file` : `${abs} has more than one link`,
    };
  }
  const { fd, stat: st } = opened;
  try {
    if (st.size > RECONCILE_FILE_MAX_BYTES)
      return { ok: false, refused: `${abs} is larger than ${RECONCILE_FILE_MAX_BYTES} bytes` };
    return { ok: true, path: abs, text: fs.readFileSync(fd, "utf8") };
  } finally {
    fs.closeSync(fd);
  }
}

/** One approved merge: the agent, its merged text and the hash `list` printed for the copy. */
export interface ReportReconcileMerge {
  agent: string;
  merged: string;
  expectHash: string;
}

/**
 * `344`: reads `apply --manifest`'s file, `{"merges": [{"agent", "file", "hash"}]}` (a bare array is accepted too),
 * and every merged file it names, through `readProjectTextFile`. Refuses as a whole, reading on no further, on the
 * first problem: no merge, a field that is not a non-empty string, an agent named twice, or a file that refuses.
 */
export function readReconcileManifest(
  projectRoot: string,
  manifestFile: string
): { ok: true; merges: ReportReconcileMerge[] } | { ok: false; refused: string } {
  const read = readProjectTextFile(projectRoot, manifestFile);
  if (!read.ok) return read;
  let parsed: unknown;
  try {
    parsed = JSON.parse(read.text);
  } catch (err) {
    return { ok: false, refused: `${read.path} is not JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
  const list = Array.isArray(parsed) ? parsed : (parsed as { merges?: unknown } | null)?.merges;
  if (!Array.isArray(list) || list.length === 0)
    return { ok: false, refused: `${read.path} names no merge: write {"merges": [{"agent", "file", "hash"}]}` };
  const merges: ReportReconcileMerge[] = [];
  const seen = new Set<string>();
  for (const [i, item] of list.entries()) {
    const { agent, file, hash } = (item ?? {}) as Record<string, unknown>;
    if (typeof agent !== "string" || !agent || typeof file !== "string" || !file || typeof hash !== "string" || !hash)
      return { ok: false, refused: `merge ${i + 1} in ${read.path} needs non-empty "agent", "file" and "hash"` };
    if (seen.has(agent)) return { ok: false, refused: `${read.path} names "${agent}" twice` };
    seen.add(agent);
    const merged = readProjectTextFile(projectRoot, file);
    if (!merged.ok) return merged;
    merges.push({ agent, merged: merged.text, expectHash: hash });
  }
  return { ok: true, merges };
}

/**
 * `344`: applies every approved merge in one run, each through `applyReportReconcile` and in order. Each copy stands
 * alone: one that refuses (changed since `list`, no longer stale-customized) writes nothing for that copy and leaves
 * the others applied. `ok` is true when every copy was applied.
 */
export function applyReportReconciles(
  projectRoot: string,
  merges: readonly ReportReconcileMerge[],
  dbPath: string = DEFAULT_REPORT_DEFAULTS_DB_PATH
): { ok: boolean; results: (ReportReconcileResult & { agent: string })[] } {
  const results = merges.map((m) => {
    const r = applyReportReconcile(projectRoot, m.agent, m.merged, m.expectHash, dbPath);
    return r.ok ? r : { ...r, agent: m.agent };
  });
  return { ok: results.every((r) => r.ok), results };
}
