// `180`: the docker side of `maestro-worker-runtime.cjs prune`, with the docker runner injected. The
// launcher passes a spawnSync-backed runner; the tests pass a fake, so every prune decision (which
// image is removed, skipped, kept, or named as a failed query) runs in-process. The pure planning and
// the report text stay in worker-runtime.ts (`planPrune`, `formatPrune`).

import { WORKER_IMAGE_PREFIX, PROJECT_LABEL, planPrune, formatPrune } from "./worker-runtime.js";

/** One `docker <args>` call: `status` null when it did not run, `error` the spawn error message. */
export interface DockerResult {
  status: number | null;
  stdout: string;
  stderr: string;
  error?: string;
}

/** Runs `docker` with the given argv (no leading `docker`). Injected so prune is testable without a daemon. */
export type DockerRun = (args: string[]) => DockerResult;

export interface PruneRequest {
  dryRun: boolean;
  /** The label value this project's images carry (`projectLabelFor` of the main checkout). */
  projectLabel: string;
  /** The current image tag, or null when it cannot be computed. Called only once docker is available. */
  currentTag: () => string | null;
}

export interface PruneOutcome {
  /** The report prune prints. */
  stdout: string;
  /** 0 unless a docker query or a removal failed. */
  exitCode: 0 | 1;
}

// One mechanism for every docker query: { lines } on success, { lines: null, reason } on failure,
// so a failed query is never mistaken for an empty result.
function queryOf(docker: DockerRun, args: string[]): { lines: string[] | null; reason?: string } {
  const r = docker(args);
  if (r.error || r.status !== 0) {
    const reason = String(r.error || r.stderr || `exit ${r.status}`)
      .trim()
      .split("\n")[0];
    return { lines: null, reason };
  }
  return {
    lines: String(r.stdout)
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean),
  };
}

/** The `{{...}}` template every inspect uses: Config as json, Labels taken in code (see the comment at the call). */
export const PRUNE_INSPECT_FORMAT = "{{.Id}}|{{.Size}}|{{json .Config}}";

/**
 * Remove this project's superseded worker images and stopped worker containers (`180`). Never an
 * image a running container uses, another project's worker image, or a non-worker image. Exit 0 when
 * there is nothing to do (no docker, host workers only); exit 1 when a docker query or removal failed.
 */
export function runPrune(docker: DockerRun, req: PruneRequest): PruneOutcome {
  if (!queryAvailable(docker)) {
    return { stdout: "maestro worker prune: nothing needed removing (docker is not available)\n", exitCode: 0 };
  }
  const listed = queryOf(docker, ["image", "ls", "--format", "{{.Repository}}:{{.Tag}}"]).lines;
  if (listed === null) {
    // The daemon did not answer: nothing was checked, so never claim nothing needed removing. Exit 0.
    return {
      stdout: "maestro worker prune: nothing was checked or removed (docker could not be reached)\n",
      exitCode: 0,
    };
  }
  const refs = listed.filter((r) => r.startsWith(WORKER_IMAGE_PREFIX) && !r.endsWith(":<none>"));
  const images: Array<{ ref: string; id: string; bytes: number; label: string | null }> = [];
  const queryFailures: string[] = [];
  const currentTag = req.currentTag();
  let currentUninspected = false;
  for (const ref of refs) {
    const q = queryOf(docker, ["image", "inspect", "--format", PRUNE_INSPECT_FORMAT, ref]);
    const line = q.lines && q.lines[0];
    // Never dropped silently: a failed or unreadable inspect is named, the image is never removed, exit 1.
    const unreadable = (why: string) => {
      queryFailures.push(`could not inspect image ${ref}: ${why}`);
      if (ref === currentTag) currentUninspected = true;
    };
    if (!line) {
      unreadable(q.reason || "no output");
      continue;
    }
    const first = line.indexOf("|");
    const second = first < 0 ? -1 : line.indexOf("|", first + 1);
    let config: unknown = null;
    if (second > 0) {
      try {
        config = JSON.parse(line.slice(second + 1));
      } catch {
        config = null;
      }
    }
    const id = second > 0 ? line.slice(0, first) : "";
    if (!id || !config || typeof config !== "object" || Array.isArray(config)) {
      unreadable("unreadable inspect output");
      continue;
    }
    const size = line.slice(first + 1, second);
    // A valid Config with no Labels key is an unlabelled image, not an error.
    const labels = (config as { Labels?: unknown }).Labels;
    const labelMap = labels && typeof labels === "object" ? (labels as Record<string, unknown>) : null;
    const label = labelMap && typeof labelMap[PROJECT_LABEL] === "string" ? (labelMap[PROJECT_LABEL] as string) : "";
    images.push({ ref, id, bytes: Number(size) || 0, label: label || null });
  }
  const ps = queryOf(docker, ["ps", "-a", "--format", "{{.Names}}|{{.Image}}|{{.State}}"]);
  const containers = (ps.lines || []).map((l) => {
    const [name, image, state] = l.split("|");
    return { name: name ?? "", image: image ?? "", running: state === "running" };
  });
  // Without the container list, or without the current image's id (aliases of it could look removable),
  // nothing can be proven safe: plan over no images, so nothing is removed.
  const blind = ps.lines === null || currentUninspected;
  if (ps.lines === null)
    queryFailures.push(`docker ps failed: ${ps.reason}; could not list containers, so no image removed`);
  if (currentUninspected) queryFailures.push("the current image could not be inspected; no image removed");
  const plan = planPrune({
    currentTag,
    projectLabel: req.projectLabel,
    images: blind ? [] : images,
    containers: blind ? [] : containers,
  });
  plan.queryFailures = queryFailures;
  let exitCode: 0 | 1 = queryFailures.length ? 1 : 0;
  const note =
    currentTag === null && images.length
      ? "no image removed: this project's current image tag could not be computed"
      : undefined;
  if (!req.dryRun) {
    const failed: Array<{ kind: "image" | "container"; name: string; reason: string }> = [];
    const tryRemove = (kind: "image" | "container", name: string, args: string[]): boolean => {
      const r = docker(args);
      if (!r.error && r.status === 0) return true;
      const reason = String(r.error || r.stderr || "")
        .trim()
        .split("\n")[0];
      failed.push({ kind, name, reason: reason ?? "" });
      return false;
    };
    const goneContainers = plan.removeContainers.filter((c) => tryRemove("container", c.name, ["rm", c.name]));
    const goneImages = plan.removeImages.filter((i) => tryRemove("image", i.ref, ["image", "rm", i.ref]));
    const byId = new Map(goneImages.map((i) => [i.id, i.bytes]));
    plan.removeContainers = goneContainers;
    plan.removeImages = goneImages;
    plan.bytes = [...byId.values()].reduce((n, b) => n + b, 0);
    plan.failed = failed;
    // A removal docker refused is a partial failure: exit 1. No docker and nothing to remove stay 0.
    if (failed.length) exitCode = 1;
  }
  return { stdout: formatPrune(plan, req.dryRun, note), exitCode };
}

/** `docker --version` answers: the same availability check the launcher always made. */
function queryAvailable(docker: DockerRun): boolean {
  const r = docker(["--version"]);
  return !r.error && r.status === 0;
}
