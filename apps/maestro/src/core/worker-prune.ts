// `180`: the docker side of `maestro-worker-runtime.cjs prune`, with the docker runner injected. The
// launcher passes a spawnSync-backed runner; the tests pass a fake, so every prune decision (which
// image is removed, skipped, kept, or named as a failed query) runs in-process. The pure planning and
// the report text stay in worker-runtime.ts (`planPrune`, `formatPrune`).

import type { HostFree, DockerUsage, PruneReport } from "./types.js";
import { WORKER_IMAGE_PREFIX, PROJECT_LABEL, planPrune, formatPrune, formatBytes } from "./worker-runtime.js";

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
  /** `263`: also run `docker builder prune -f` (the build cache is shared by every project on the machine). */
  buildCache?: boolean;
  /** `263`: free space on the host volume holding Docker's data; null when it cannot be read. Real prune only. */
  hostFree?: () => HostFree | null;
  /** The label value this project's images carry (`projectLabelFor` of the main checkout). */
  projectLabel: string;
  /** The current image tag, or null when it cannot be computed. Called only once docker is available. */
  currentTag: () => string | null;
}

export interface PruneOutcome {
  /** The report prune prints. */
  stdout: string;
  /** `263`: the same outcome as data, for the app's card. */
  report: PruneReport;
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
    return {
      stdout: "maestro worker prune: nothing needed removing (docker is not available)\n",
      exitCode: 0,
      report: emptyReport(req.dryRun, "missing"),
    };
  }
  const listed = queryOf(docker, ["image", "ls", "--format", "{{.Repository}}:{{.Tag}}"]).lines;
  if (listed === null) {
    // The daemon did not answer: nothing was checked, so never claim nothing needed removing. Exit 0.
    return {
      stdout: "maestro worker prune: nothing was checked or removed (docker could not be reached)\n",
      exitCode: 0,
      report: emptyReport(req.dryRun, "not-running"),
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
  const report: PruneReport = {
    ...emptyReport(req.dryRun, "ready"),
    removedContainers: plan.removeContainers.map((c) => c.name),
    removedImages: plan.removeImages.map((i) => ({ ref: i.ref, bytes: i.bytes })),
    imageBytes: plan.bytes,
    freedBytes: plan.bytes,
    problems: [
      ...(plan.failed ?? []).map(
        (f) =>
          `could not remove ${f.kind === "image" ? "image" : "stopped container"} ${f.name}${f.reason ? `: ${f.reason}` : ""}`
      ),
      ...queryFailures,
    ],
  };
  let text = formatPrune(plan, req.dryRun, note);
  if (req.buildCache) {
    report.buildCache.requested = true;
    if (req.dryRun) {
      text += "would also clear the Docker build cache, which is shared by every project on this machine\n";
    } else {
      const r = docker(["builder", "prune", "-f"]);
      if (r.error || r.status !== 0) {
        const reason = String(r.error || r.stderr || `exit ${r.status}`)
          .trim()
          .split("\n")[0] as string;
        report.buildCache.error = reason;
        report.problems.push(`could not clear the Docker build cache: ${reason}`);
        exitCode = 1;
      } else {
        report.buildCache.ran = true;
        report.buildCache.reclaimedBytes = parseBuilderPruneTotal(r.stdout);
        report.freedBytes =
          report.buildCache.reclaimedBytes === null ? null : plan.bytes + report.buildCache.reclaimedBytes;
      }
    }
  }
  if (!req.dryRun) {
    report.dockerUsage = parseSystemDf(
      (() => {
        const r = docker(["system", "df", "--format", "{{json .}}"]);
        return r.error || r.status !== 0 ? "" : r.stdout;
      })()
    );
    report.hostFree = req.hostFree ? req.hostFree() : null;
    text += formatExtras(report);
  }
  return { stdout: text, exitCode, report };
}

/**
 * `263`: the sentence the card shows beside the space numbers. Docker Desktop keeps its data in a
 * virtual disk that does not always shrink on the host straight away, so host free space can lag.
 */
export const PRUNE_LAG_NOTE =
  "Docker Desktop's virtual disk may not shrink on the host straight away after a prune, so the host free space can lag.";

export type { HostFree, DockerUsage, PruneReport };

/** The line the launcher prints (with `--json`) before exit: this marker, then one JSON object. */
export const PRUNE_REPORT_MARKER = "MAESTRO_PRUNE_REPORT ";

const SIZE_UNITS: Record<string, number> = {
  b: 1,
  kb: 1e3,
  mb: 1e6,
  gb: 1e9,
  tb: 1e12,
  pb: 1e15,
  kib: 1024,
  mib: 1024 ** 2,
  gib: 1024 ** 3,
  tib: 1024 ** 4,
};

/** "1.234GB", "512MB", "0B" -> bytes (Docker prints decimal units); null when not a size. */
export function parseDockerSize(text: string): number | null {
  const m = /^\s*([0-9]+(?:\.[0-9]+)?)\s*([a-zA-Z]+)\s*$/.exec(text);
  if (!m) return null;
  const unit = SIZE_UNITS[m[2]!.toLowerCase()];
  return unit === undefined ? null : Math.round(Number(m[1]) * unit);
}

/** The reclaimed space `docker builder prune -f` ends with ("Total:  1.2GB"); null when absent. */
export function parseBuilderPruneTotal(stdout: string): number | null {
  const m = /^\s*Total:\s*(\S+)\s*$/im.exec(stdout);
  return m ? parseDockerSize(m[1]!) : null;
}

/** `docker system df --format '{{json .}}'` (one JSON object per line) -> the three sizes Docker reports. */
export function parseSystemDf(stdout: string): DockerUsage {
  const usage: DockerUsage = { images: null, containers: null, buildCache: null };
  for (const line of String(stdout).split("\n")) {
    let row: unknown;
    try {
      row = JSON.parse(line.trim());
    } catch {
      continue;
    }
    if (!row || typeof row !== "object") continue;
    const { Type, Size } = row as { Type?: unknown; Size?: unknown };
    if (typeof Type !== "string" || typeof Size !== "string" || !Size) continue;
    if (Type === "Images") usage.images = Size;
    else if (Type === "Containers") usage.containers = Size;
    else if (Type === "Build Cache") usage.buildCache = Size;
  }
  return usage;
}

/**
 * Host folders that live on the volume holding Docker's data, best first: Docker Desktop's folder on
 * macOS or Linux, then the daemon's own root dir (native Linux), then the home folder as the last resort
 * (Docker Desktop's disk image is in the user's home on every platform). The caller measures the first
 * one that exists.
 */
export function dockerDataDirCandidates(platform: string, home: string, rootDir: string | null): string[] {
  const out: string[] = [];
  if (platform === "darwin") out.push(`${home}/Library/Containers/com.docker.docker/Data`);
  else if (platform === "linux") out.push(`${home}/.docker/desktop`);
  if (rootDir && platform === "linux") out.push(rootDir);
  out.push(home);
  return out;
}

/** The report a run that never reached a daemon returns: nothing changed. */
function emptyReport(dryRun: boolean, docker: PruneReport["docker"]): PruneReport {
  return {
    docker,
    dryRun,
    removedContainers: [],
    removedImages: [],
    imageBytes: 0,
    buildCache: { requested: false, ran: false, reclaimedBytes: null },
    freedBytes: 0,
    hostFree: null,
    dockerUsage: { images: null, containers: null, buildCache: null },
    problems: [],
    note: PRUNE_LAG_NOTE,
  };
}

/** The report of a launcher run (`--json`): the last marker line of its output, or null when there is none. */
export function parsePruneReport(output: string): PruneReport | null {
  const lines = String(output).split("\n");
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i]!;
    if (!line.startsWith(PRUNE_REPORT_MARKER)) continue;
    try {
      const parsed = JSON.parse(line.slice(PRUNE_REPORT_MARKER.length)) as PruneReport;
      return parsed && typeof parsed === "object" && parsed.note ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** The report's text without the marker line, for the card's "details". */
export function pruneReportText(output: string): string {
  return String(output)
    .split("\n")
    .filter((l) => !l.startsWith(PRUNE_REPORT_MARKER))
    .join("\n")
    .trim();
}

function unknownOr(v: string | null): string {
  return v ?? "unknown";
}

/** The `263` lines printed after a prune that asked for the build cache, or after any real prune's totals. */
function formatExtras(r: PruneReport): string {
  const lines: string[] = [];
  if (r.buildCache.requested) {
    if (r.buildCache.ran)
      lines.push(
        `cleared Docker build cache (reclaimed ${r.buildCache.reclaimedBytes === null ? "unknown" : formatBytes(r.buildCache.reclaimedBytes)})`
      );
    else if (r.buildCache.error) lines.push(`could not clear the Docker build cache: ${r.buildCache.error}`);
  }
  if (r.buildCache.requested && r.buildCache.ran)
    lines.push(`space freed in total: ${r.freedBytes === null ? "unknown" : formatBytes(r.freedBytes)}`);
  lines.push(
    `Docker usage (as reported by Docker): images ${unknownOr(r.dockerUsage.images)}, containers ${unknownOr(r.dockerUsage.containers)}, build cache ${unknownOr(r.dockerUsage.buildCache)}`
  );
  lines.push(
    `host disk free space${r.hostFree ? ` (volume of ${r.hostFree.path})` : ""}: ${r.hostFree ? formatBytes(r.hostFree.bytes) : "unknown"}`
  );
  lines.push(r.note);
  return `${lines.join("\n")}\n`;
}

/** `docker --version` answers: the same availability check the launcher always made. */
function queryAvailable(docker: DockerRun): boolean {
  const r = docker(["--version"]);
  return !r.error && r.status === 0;
}
