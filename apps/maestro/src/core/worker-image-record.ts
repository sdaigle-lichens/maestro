// `355`, `368`: the worker image record: the tag and tag inputs of the last image the plugin built or found
// up to date, written by the image build, read by `image --check` and `ready`, removed by prune. It touches
// only that one file under the user's workers cache folder (`fs`/`path`), starts no process and never asks
// docker; the tag itself is computed in worker-runtime.ts (`imageTag`, `imageTagInputs`), which this module
// imports and which never imports it.

import fs from "node:fs";
import path from "node:path";
import {
  WORKER_TRANSCRIPTS_REL,
  diffTagInputs,
  imageTag,
  imageTagInputs,
  workerProjectSegment,
  type ImageSpec,
} from "./worker-runtime.js";

/**
 * `355`: the file the image build writes in the project's workers cache folder
 * (`~/.cache/maestro/workers/<project>-<hash8>/`, beside `.locks`): the tag and tag inputs of the last image
 * the plugin built or found up to date. The manager's sandbox can read it, where docker is unreachable, so
 * `ready` learns a launch would find no image before it prints the launch lines. A dot name: no worker's
 * transcript folder can carry it (`safeSegment` turns a leading dot into `_`).
 *
 * Known limits: the first `ready` after this landed says the image state is unknown until the next build
 * writes the record; an image removed outside the plugin (`docker rmi`, a Docker Desktop reset, `docker
 * system prune`) leaves the record saying current, and only the launch's own refusal (the `launch-failed`
 * inbox entry) catches it. A sandboxed session can write this folder, so the record is a hint for the
 * manager, never a gate: the launch still asks docker itself.
 */
export const IMAGE_RECORD_FILE = ".image-record.json";

export interface ImageRecord {
  tag: string;
  inputs: Record<string, unknown>;
  at: string;
}

/** `355`: the image record's path for a project. */
export function imageRecordPath(home: string, projectRoot: string): string {
  return path.join(home, WORKER_TRANSCRIPTS_REL, workerProjectSegment(projectRoot), IMAGE_RECORD_FILE);
}

/**
 * `355`: write the record for `spec`'s image. Through a fresh temporary file renamed over the record, so a
 * link planted at the record's path is replaced, never followed (a pinned build runs outside the sandbox).
 */
export function writeImageRecord(
  home: string,
  projectRoot: string,
  spec: ImageSpec,
  at = new Date().toISOString()
): void {
  const file = imageRecordPath(home, projectRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.rmSync(tmp, { force: true });
  const record: ImageRecord = { tag: imageTag(spec), inputs: imageTagInputs(spec), at };
  fs.writeFileSync(tmp, `${JSON.stringify(record)}\n`, { flag: "wx" });
  fs.renameSync(tmp, file);
}

/** `355`: the project's image record, or null when there is none or it cannot be read as one. */
export function readImageRecord(home: string, projectRoot: string): ImageRecord | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(imageRecordPath(home, projectRoot), "utf8"));
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const r = parsed as Record<string, unknown>;
  const inputs = r.inputs;
  if (typeof r.tag !== "string" || !r.tag || inputs === null || typeof inputs !== "object" || Array.isArray(inputs))
    return null;
  return { tag: r.tag, inputs: inputs as Record<string, unknown>, at: typeof r.at === "string" ? r.at : "" };
}

/** `355`: remove the project's image record. True when one was there. */
export function removeImageRecord(home: string, projectRoot: string): boolean {
  const file = imageRecordPath(home, projectRoot);
  if (!fs.existsSync(file) && !isLink(file)) return false;
  fs.rmSync(file, { force: true });
  return true;
}

function isLink(file: string): boolean {
  try {
    return fs.lstatSync(file).isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * `355`: after a prune, the record goes when the image it names was among `removedRefs` (the images the prune
 * really removed). The plugin removes images only through prune (also run after each build), so this is every
 * removal it makes. True when the record was removed.
 */
export function pruneImageRecord(home: string, projectRoot: string, removedRefs: readonly string[]): boolean {
  const record = readImageRecord(home, projectRoot);
  if (!record || !removedRefs.includes(record.tag)) return false;
  return removeImageRecord(home, projectRoot);
}

/** `355`: the image check's answer: the lines `ready` prints before the launch lines (none when current). */
export interface ImageCheckResult {
  state: "current" | "stale" | "unknown";
  tag: string | null;
  lines: string[];
}

/** `355`: the one line `ready` prints when the check cannot tell. Never says the image is current. */
export function unknownImageCheck(why: string): ImageCheckResult {
  return {
    state: "unknown",
    tag: null,
    lines: [
      `worker image: state unknown (${why}); a launch that finds no image refuses and leaves a launch-failed entry in the inbox`,
    ],
  };
}

/**
 * `355`: compare the tag a launch would need (computed exactly as `run` computes it) with the record. No
 * record: unknown, never current. A record naming another tag: stale, with the build step exactly as
 * `maestro-task-status.cjs excluded worker-image` prints it (`buildCommand`) and the inputs that changed,
 * named by `diffTagInputs` like the launcher's missing-image refusal.
 */
export function checkImageRecord(
  current: { tag: string; inputs: Record<string, unknown> },
  record: ImageRecord | null,
  buildCommand: string
): ImageCheckResult {
  if (!record) return unknownImageCheck("no image build is recorded for this project yet; the next build records one");
  if (record.tag === current.tag) return { state: "current", tag: current.tag, lines: [] };
  const diffs = diffTagInputs(record.inputs, current.inputs);
  return {
    state: "stale",
    tag: current.tag,
    lines: [
      `worker image: the launch needs ${current.tag}, but the last image built is ${record.tag}. Build it before launching:`,
      `  ${buildCommand}`,
      ...(diffs.length ? [`  inputs that changed since then: ${diffs.join("; ")}`] : []),
    ],
  };
}
