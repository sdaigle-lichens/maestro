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
 * Writes `merged` as `agent`'s report copy and records it as synced from the CURRENT default version. Refuses,
 * writing nothing, when the copy is not stale-customized any more, its on-disk hash is not `expectHash`, the merged
 * text is empty, or the copy's path goes through a link.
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
  const link = linkOnPath(projectRoot, candidate.path);
  if (link) return { ok: false, refused: `${link} is a link` };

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
