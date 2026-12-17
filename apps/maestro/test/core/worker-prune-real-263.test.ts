// `263`: the real prune's plan and output parsing, with a fake docker runner (no daemon): no docker,
// nothing to remove, and old images plus the build cache.

import { describe, it, expect } from "vitest";

import {
  runPrune,
  parseDockerSize,
  parseBuilderPruneTotal,
  parseSystemDf,
  parsePruneReport,
  pruneReportText,
  dockerDataDirCandidates,
  PRUNE_REPORT_MARKER,
  PRUNE_LAG_NOTE,
  PRUNE_INSPECT_FORMAT,
  type DockerRun,
} from "../../src/core/worker-prune.js";
import { WORKER_IMAGE_PREFIX, PROJECT_LABEL } from "../../src/core/worker-runtime.js";

const CURRENT = `${WORKER_IMAGE_PREFIX}abc:current`;
const OLD = `${WORKER_IMAGE_PREFIX}abc:old`;
const LABEL = "proj1";

const ok = (stdout = ""): ReturnType<DockerRun> => ({ status: 0, stdout, stderr: "" });
const DF = [
  '{"Type":"Images","Size":"2.5GB"}',
  '{"Type":"Containers","Size":"10MB"}',
  '{"Type":"Build Cache","Size":"0B"}',
].join("\n");

function fakeDocker(opts: { images?: string[]; cacheFails?: boolean; calls?: string[][] }): DockerRun {
  return (args) => {
    opts.calls?.push(args);
    const key = args.slice(0, 2).join(" ");
    if (key === "--version") return ok("Docker version 27");
    if (key === "image ls") return ok((opts.images ?? []).join("\n"));
    if (args[0] === "image" && args[1] === "inspect") {
      const ref = args[args.length - 1]!;
      const config = JSON.stringify({ Labels: { [PROJECT_LABEL]: LABEL } });
      return ok(`id-${ref}|${ref === OLD ? 1000000 : 5}|${config}`);
    }
    if (args[0] === "ps") return ok("");
    if (args[0] === "image" && args[1] === "rm") return ok("");
    if (key === "builder prune")
      return opts.cacheFails
        ? {
            status: 1,
            stdout: "",
            stderr:
              "WARN[0000] version is obsolete\nError response from daemon: cannot connect\nSee 'docker builder prune --help'.\n",
          }
        : ok("ID  RECLAIMABLE\nabc 1GB\nTotal:\t1.5GB\n");
    if (key === "system df") return ok(DF);
    return ok();
  };
}

const req = (extra: object = {}) => ({
  dryRun: false,
  projectLabel: LABEL,
  currentTag: () => CURRENT,
  hostFree: () => ({ path: "/data", bytes: 50_000_000_000 }),
  ...extra,
});

describe("real prune report (263)", () => {
  it("no docker: reports it, changes nothing", () => {
    const calls: string[][] = [];
    const out = runPrune(
      (a) => {
        calls.push(a);
        return { status: null, stdout: "", stderr: "", error: "spawn docker ENOENT" };
      },
      req({ buildCache: true })
    );
    expect(out.report.docker).toBe("missing");
    expect(out.report.removedImages).toEqual([]);
    expect(out.report.buildCache.ran).toBe(false);
    expect(out.exitCode).toBe(0);
    expect(calls).toEqual([["--version"]]);
  });

  it("docker installed but not running: reports not-running, runs no removal", () => {
    const calls: string[][] = [];
    const out = runPrune(
      (a) => {
        calls.push(a);
        return a[0] === "--version"
          ? ok("v")
          : { status: 1, stdout: "", stderr: "Cannot connect to the Docker daemon" };
      },
      req({ buildCache: true })
    );
    expect(out.report.docker).toBe("not-running");
    expect(calls.some((c) => c[0] === "builder")).toBe(false);
    expect(out.stdout).toContain("could not be reached");
  });

  it("nothing to remove: an empty list, the cache still cleared, usage and host space reported", () => {
    const out = runPrune(fakeDocker({ images: [CURRENT] }), req({ buildCache: true }));
    expect(out.report.docker).toBe("ready");
    expect(out.report.removedImages).toEqual([]);
    expect(out.report.imageBytes).toBe(0);
    expect(out.report.freedBytes).toBe(1_500_000_000);
    expect(out.report.dockerUsage).toEqual({ images: "2.5GB", containers: "10MB", buildCache: "0B" });
    expect(out.report.hostFree).toEqual({ path: "/data", bytes: 50_000_000_000 });
    expect(out.stdout).toContain("nothing needed removing");
    expect(out.stdout).toContain("host disk free space");
    expect(out.stdout).toContain("as reported by Docker");
    expect(out.report.note).toBe(PRUNE_LAG_NOTE);
  });

  it("old images plus the build cache: both freed, totalled", () => {
    const calls: string[][] = [];
    const out = runPrune(fakeDocker({ images: [CURRENT, OLD], calls }), req({ buildCache: true }));
    expect(out.report.removedImages).toEqual([{ ref: OLD, bytes: 1_000_000 }]);
    expect(out.report.imageBytes).toBe(1_000_000);
    expect(out.report.buildCache).toMatchObject({ requested: true, ran: true, reclaimedBytes: 1_500_000_000 });
    expect(out.report.freedBytes).toBe(1_501_000_000);
    expect(calls).toContainEqual(["image", "rm", OLD]);
    expect(calls).toContainEqual(["builder", "prune", "-f"]);
    expect(calls.find((c) => c[0] === "image" && c[1] === "inspect")).toContain(PRUNE_INSPECT_FORMAT);
    expect(out.exitCode).toBe(0);
  });

  it("without the option the build cache is not touched", () => {
    const calls: string[][] = [];
    const out = runPrune(fakeDocker({ images: [CURRENT, OLD], calls }), req());
    expect(calls.some((c) => c[0] === "builder")).toBe(false);
    expect(out.report.buildCache.requested).toBe(false);
  });

  it("a dry run with the option removes nothing and does not touch the cache", () => {
    const calls: string[][] = [];
    const out = runPrune(fakeDocker({ images: [CURRENT, OLD], calls }), req({ dryRun: true, buildCache: true }));
    expect(calls.some((c) => c[0] === "builder" || (c[0] === "image" && c[1] === "rm"))).toBe(false);
    expect(out.stdout).toContain("shared by every project");
  });

  it("a failed cache prune is a problem, exit 1, and the freed total stays the images'", () => {
    const out = runPrune(fakeDocker({ images: [CURRENT, OLD], cacheFails: true }), req({ buildCache: true }));
    expect(out.exitCode).toBe(1);
    // 331: the line that names the error, not the first line and not the usage hint after it.
    expect(out.report.buildCache.error).toBe("Error response from daemon: cannot connect");
    expect(out.report.freedBytes).toBe(1_000_000);
    expect(out.report.problems.join("\n")).toContain("build cache");
  });

  it("an unreadable host disk and usage say unknown", () => {
    const out = runPrune(fakeDocker({ images: [CURRENT] }), req({ buildCache: true, hostFree: () => null }));
    expect(out.report.hostFree).toBeNull();
    expect(out.stdout).toContain("host disk free space: unknown");
  });
});

describe("prune output parsing (263)", () => {
  it("parses docker sizes", () => {
    expect(parseDockerSize("1.5GB")).toBe(1_500_000_000);
    expect(parseDockerSize("0B")).toBe(0);
    expect(parseDockerSize("512 MB")).toBe(512_000_000);
    expect(parseDockerSize("2GiB")).toBe(2 * 1024 ** 3);
    expect(parseDockerSize("lots")).toBeNull();
  });

  it("reads the builder prune total, null when absent", () => {
    expect(parseBuilderPruneTotal("a 1GB\nTotal:\t3.2GB\n")).toBe(3_200_000_000);
    expect(parseBuilderPruneTotal("Total:  0B")).toBe(0);
    expect(parseBuilderPruneTotal("nothing here")).toBeNull();
  });

  it("reads system df rows and ignores junk", () => {
    expect(parseSystemDf(DF)).toEqual({ images: "2.5GB", containers: "10MB", buildCache: "0B" });
    expect(parseSystemDf("not json\n{}")).toEqual({ images: null, containers: null, buildCache: null });
  });

  it("round-trips the report line and strips it from the text", () => {
    const { report } = runPrune(fakeDocker({ images: [CURRENT, OLD] }), req({ buildCache: true }));
    const output = `waiting for a build\nfreed\n${PRUNE_REPORT_MARKER}${JSON.stringify(report)}\n`;
    expect(parsePruneReport(output)).toEqual(report);
    expect(pruneReportText(output)).toBe("waiting for a build\nfreed");
    expect(parsePruneReport("no marker")).toBeNull();
    expect(parsePruneReport(`${PRUNE_REPORT_MARKER}{bad`)).toBeNull();
  });

  it("picks the host folders that sit on Docker's volume", () => {
    expect(dockerDataDirCandidates("darwin", "/Users/a", null)).toEqual([
      "/Users/a/Library/Containers/com.docker.docker/Data",
      "/Users/a",
    ]);
    expect(dockerDataDirCandidates("linux", "/home/a", "/var/lib/docker")).toEqual([
      "/home/a/.docker/desktop",
      "/var/lib/docker",
      "/home/a",
    ]);
  });
});
