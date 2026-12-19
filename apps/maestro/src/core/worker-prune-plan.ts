// `180`, `368`: the pure planning of `maestro-worker-runtime.cjs prune`: which worker images and containers go,
// and the report text. No docker call and no file access here; the docker side, with its injected runner, is
// worker-prune.ts. The image naming (`WORKER_IMAGE_PREFIX`, `PROJECT_LABEL`, `projectLabelFor`) stays in
// worker-runtime.ts beside `imageTag`.

import { WORKER_IMAGE_PREFIX } from "./worker-runtime.js";

export interface PruneImage {
  /** `repository:tag`. */
  ref: string;
  /** Full image id (`sha256:...`), when known. */
  id: string;
  bytes: number;
  /** The PROJECT_LABEL value, or null for an image built before labels. */
  label: string | null;
}

export interface PruneContainer {
  name: string;
  /** The image the container was created from: a ref or an id (docker reports either). */
  image: string;
  running: boolean;
}

export interface PruneInput {
  /** The current tag from `imageTag`, or null when it could not be computed (then no image is removed). */
  currentTag: string | null;
  projectLabel: string;
  images: PruneImage[];
  containers: PruneContainer[];
}

export interface PrunePlan {
  removeContainers: PruneContainer[];
  removeImages: PruneImage[];
  /** Bytes freed by removing `removeImages` (an image id shared by two refs counts once). */
  bytes: number;
  /** Why an image of this project's worker repository was left: in use, the current tag, or tag unknown. */
  kept: Array<{ ref: string; reason: string }>;
  /** Unlabelled images of this repository: not provably this project's, never removed; the user may run `command`. */
  skipped: Array<{ ref: string; bytes: number; command: string }>;
  /** Removals docker refused, filled in by the launcher after it ran them; never counted as freed. */
  failed?: Array<{ kind: "image" | "container"; name: string; reason: string }>;
  /** Docker queries that failed (ps, inspect), each a full sentence: a failed query is never an empty result. */
  queryFailures?: string[];
}

function repositoryOf(ref: string): string {
  const slash = ref.lastIndexOf("/");
  const colon = ref.lastIndexOf(":");
  return colon > slash ? ref.slice(0, colon) : ref;
}

function sameImage(ref: string, img: PruneImage): boolean {
  if (ref === img.ref) return true;
  const bare = (s: string) => s.replace(/^sha256:/, "");
  const a = bare(ref);
  const b = bare(img.id);
  return a.length >= 6 && /^[0-9a-f]+$/.test(a) && b.startsWith(a);
}

/**
 * Which worker images and containers prune removes. With no current tag nothing is "this project's",
 * so nothing is removed. Only an image of THIS project's worker
 * repository (`maestro-worker-<slug>`, the current tag's repository) that carries this project's
 * label is a candidate; an unlabelled one is reported as skipped, never removed; other projects' worker images and any other image are never touched. An
 * image used by a running container (any container) and the current tag are kept. A worker
 * container is one named `maestro-worker-*`; only a stopped one whose image is this project's goes.
 */
export function planPrune(input: PruneInput): PrunePlan {
  const kept: PrunePlan["kept"] = [];
  const skipped: PrunePlan["skipped"] = [];
  const repo = input.currentTag ? repositoryOf(input.currentTag) : null;
  const sameRepo = (i: PruneImage) => repo !== null && repositoryOf(i.ref) === repo;
  // `180` (m005): only an image PROVEN to be this project's (its label matches) is ever removed. An
  // unlabelled image of the same repository predates the label: it is listed as skipped instead.
  const projectImages = input.images.filter((i) => sameRepo(i) && i.label === input.projectLabel);
  const current = input.currentTag ? input.images.find((i) => i.ref === input.currentTag) : undefined;
  const running = input.containers.filter((c) => c.running);
  for (const img of input.images) {
    if (!sameRepo(img) || img.label !== null) continue;
    if (img.ref === input.currentTag || (current && img.id && img.id === current.id)) continue;
    if (running.some((c) => sameImage(c.image, img))) continue;
    skipped.push({ ref: img.ref, bytes: img.bytes, command: `docker rmi ${img.ref}` });
  }

  const removeContainers = input.containers.filter(
    (c) => !c.running && c.name.startsWith(WORKER_IMAGE_PREFIX) && projectImages.some((i) => sameImage(c.image, i))
  );
  const removeImages: PruneImage[] = [];
  const doomedIds = new Set<string>();
  for (const img of projectImages) {
    if (img.ref === input.currentTag || (current && img.id && img.id === current.id)) {
      kept.push({ ref: img.ref, reason: "current tag" });
    } else if (running.some((c) => sameImage(c.image, img))) {
      kept.push({ ref: img.ref, reason: "in use by a running container" });
    } else {
      removeImages.push(img);
      doomedIds.add(img.id || img.ref);
    }
  }
  const sizeById = new Map<string, number>();
  for (const img of removeImages) sizeById.set(img.id || img.ref, img.bytes);
  let bytes = 0;
  for (const id of doomedIds) bytes += sizeById.get(id) ?? 0;
  return { removeContainers, removeImages, bytes, kept, skipped };
}

/** `1.5 GB` style size. */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(1)} ${units[i]}`;
}

/** The report prune prints. `dryRun` words it as "would remove" and removes nothing. */
export function formatPrune(plan: PrunePlan, dryRun: boolean, note?: string): string {
  const lines: string[] = [];
  if (note) lines.push(note);
  const removed = plan.removeContainers.length + plan.removeImages.length;
  if (!removed) {
    // Only when nothing was attempted: a refused removal is reported below, never as "nothing needed".
    // "Needed" claims prune looked and found nothing; with a skipped image or a note it did not mean that.
    if (!plan.failed?.length && !plan.queryFailures?.length)
      lines.push(
        plan.skipped.length || note
          ? "maestro worker prune: nothing was removed"
          : "maestro worker prune: nothing needed removing"
      );
  } else {
    const verb = dryRun ? "would remove" : "removed";
    for (const c of plan.removeContainers) lines.push(`${verb} stopped container ${c.name}`);
    for (const i of plan.removeImages) lines.push(`${verb} image ${i.ref} (${formatBytes(i.bytes)})`);
    lines.push(
      `${dryRun ? "would free" : "freed"} ${formatBytes(plan.bytes)}${dryRun ? " (dry run: nothing was removed)" : ""}`
    );
  }
  for (const f of plan.failed ?? [])
    lines.push(
      `could not remove ${f.kind === "image" ? "image" : "stopped container"} ${f.name}${f.reason ? `: ${f.reason}` : ""}`
    );
  for (const q of plan.queryFailures ?? []) lines.push(q);
  for (const k of plan.kept) lines.push(`kept ${k.ref} (${k.reason})`);
  for (const s of plan.skipped)
    lines.push(
      `skipped ${s.ref} (${formatBytes(s.bytes)}): not labelled for this project, so not proven to be its image; to remove it yourself run: ${s.command}`
    );
  return `${lines.join("\n")}\n`;
}
