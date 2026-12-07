// `263`: the real prune's container side, with a fake docker runner (no daemon). The existing
// worker-prune-real-263 suite leaves `docker ps` empty; these cases give it containers and check the
// rules: a stopped worker container of this project goes, a running one keeps its image, another
// project's stopped container and a non-worker stopped container stay, and the build cache still runs.

import { describe, it, expect } from "vitest";

import { runPrune, type DockerRun } from "../../src/core/worker-prune.js";
import { WORKER_IMAGE_PREFIX, PROJECT_LABEL } from "../../src/core/worker-runtime.js";

const LABEL = "proj1";
const CURRENT = `${WORKER_IMAGE_PREFIX}abc:current`;
const OLD = `${WORKER_IMAGE_PREFIX}abc:old`;
const OLD_BUSY = `${WORKER_IMAGE_PREFIX}abc:busy`;
const OTHER = `${WORKER_IMAGE_PREFIX}zzz:old`;

const ok = (stdout = ""): ReturnType<DockerRun> => ({ status: 0, stdout, stderr: "" });

/** A docker fake whose `ps` answers the given container lines; images carry this project's label, OTHER does not. */
function dockerWith(ps: string[], calls: string[][]): DockerRun {
  return (args) => {
    calls.push(args);
    const key = args.slice(0, 2).join(" ");
    if (key === "--version") return ok("Docker version 27");
    if (key === "image ls") return ok([CURRENT, OLD, OLD_BUSY, OTHER].join("\n"));
    if (args[0] === "image" && args[1] === "inspect") {
      const ref = args[args.length - 1]!;
      const labels = ref === OTHER ? {} : { [PROJECT_LABEL]: LABEL };
      return ok(`id-${ref}|1000|${JSON.stringify({ Labels: labels })}`);
    }
    if (args[0] === "ps") return ok(ps.join("\n"));
    if (args[0] === "image" && args[1] === "rm") return ok("");
    if (args[0] === "rm") return ok("");
    if (key === "builder prune") return ok("Total:\t2GB\n");
    if (key === "system df") return ok("");
    return ok();
  };
}

const req = (extra: object = {}) => ({
  dryRun: false,
  projectLabel: LABEL,
  currentTag: () => CURRENT,
  hostFree: () => null,
  ...extra,
});

describe("real prune containers (263)", () => {
  const PS = [
    `${WORKER_IMAGE_PREFIX}stopped-mine|${OLD}|exited`,
    `${WORKER_IMAGE_PREFIX}running-mine|${OLD_BUSY}|running`,
    `${WORKER_IMAGE_PREFIX}stopped-other|${OTHER}|exited`,
    `plain-stopped|${OLD}|exited`,
  ];

  it("removes only the stopped worker container of this project; a running container keeps its image", () => {
    const calls: string[][] = [];
    const out = runPrune(dockerWith(PS, calls), req({ buildCache: true }));
    expect(out.report.removedContainers).toEqual([`${WORKER_IMAGE_PREFIX}stopped-mine`]);
    expect(calls).toContainEqual(["rm", `${WORKER_IMAGE_PREFIX}stopped-mine`]);
    expect(calls.some((c) => c[0] === "rm" && c[1] === `${WORKER_IMAGE_PREFIX}running-mine`)).toBe(false);
    expect(calls.some((c) => c[0] === "rm" && c[1] === "plain-stopped")).toBe(false);
    expect(calls.some((c) => c[0] === "rm" && c[1] === `${WORKER_IMAGE_PREFIX}stopped-other`)).toBe(false);
    // OLD_BUSY is used by a running container, OTHER belongs to another project: neither is removed.
    const removedRefs = out.report.removedImages.map((i) => i.ref);
    expect(removedRefs).toContain(OLD);
    expect(removedRefs).not.toContain(OLD_BUSY);
    expect(removedRefs).not.toContain(OTHER);
    expect(removedRefs).not.toContain(CURRENT);
  });

  it("the stopped container is removed before its image, and the build cache still runs after", () => {
    const calls: string[][] = [];
    runPrune(dockerWith(PS, calls), req({ buildCache: true }));
    const rmContainer = calls.findIndex((c) => c[0] === "rm" && c[1] === `${WORKER_IMAGE_PREFIX}stopped-mine`);
    const rmImage = calls.findIndex((c) => c[0] === "image" && c[1] === "rm" && c[2] === OLD);
    const cache = calls.findIndex((c) => c[0] === "builder" && c[1] === "prune");
    expect(rmContainer).toBeGreaterThanOrEqual(0);
    expect(rmContainer).toBeLessThan(rmImage);
    expect(cache).toBeGreaterThan(rmImage);
  });

  it("dry run lists the stopped container and touches nothing", () => {
    const calls: string[][] = [];
    const out = runPrune(dockerWith(PS, calls), req({ dryRun: true }));
    expect(out.report.removedContainers).toEqual([`${WORKER_IMAGE_PREFIX}stopped-mine`]);
    expect(calls.some((c) => c[0] === "rm" || (c[0] === "image" && c[1] === "rm"))).toBe(false);
  });

  it("only running containers: no container removed, no image of theirs removed", () => {
    const calls: string[][] = [];
    const out = runPrune(dockerWith([`${WORKER_IMAGE_PREFIX}running-mine|${OLD_BUSY}|running`], calls), req());
    expect(out.report.removedContainers).toEqual([]);
    expect(out.report.removedImages.map((i) => i.ref)).not.toContain(OLD_BUSY);
    expect(calls.some((c) => c[0] === "rm")).toBe(false);
  });
});
