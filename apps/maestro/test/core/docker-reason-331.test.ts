// `331`: the one rule for which line of a failed docker call becomes the reason (docker-reason.ts), checked
// through both callers that use it: the prune (worker-prune.ts) and the compose services (worker-services.ts).
// Fake docker runners only, so no daemon is needed. The rule: drop the docker CLI's usage hint, take the LAST line
// naming an error ("error", any case), else the last line, else `exit <status>`.

import { describe, it, expect } from "vitest";

import { dockerFailureReason } from "../../src/core/docker-reason.js";
import { runPrune, type DockerResult, type DockerRun } from "../../src/core/worker-prune.js";
import { removeWorkerServices, startWorkerServices } from "../../src/core/worker-services.js";
import { WORKER_IMAGE_PREFIX, PROJECT_LABEL } from "../../src/core/worker-runtime.js";

const ERROR_LINE = "Error response from daemon: conflict: unable to delete abc (must be forced)";
// Warnings first, the error it stops on, then the docker CLI's usage hint.
const MULTI = [
  "WARN[0000] /work/compose.yaml: the attribute `version` is obsolete",
  ERROR_LINE,
  "See 'docker image rm --help'.",
].join("\n");

const CURRENT = `${WORKER_IMAGE_PREFIX}abc:current`;
const OLD = `${WORKER_IMAGE_PREFIX}abc:old`;
const LABEL = "proj1";
const ok = (stdout = ""): DockerResult => ({ status: 0, stdout, stderr: "" });

describe("dockerFailureReason (331): which line names the error", () => {
  it.each([
    ["the error line, not the warnings before it or the hint after it", { status: 1, stderr: MULTI }, ERROR_LINE],
    ["the old first-line rule is gone: a later line wins", { status: 1, stderr: "cannot connect\nmore" }, "more"],
    [
      "no error word: the last non-hint line",
      { status: 1, stderr: "docker: 'compose' is not a docker command.\nSee 'docker --help'" },
      "docker: 'compose' is not a docker command.",
    ],
    [
      "the last error line wins over an earlier one",
      { status: 1, stderr: "error one\nworked on it\nerror two" },
      "error two",
    ],
    [
      "errored and errors do not name an error (word boundary)",
      { status: 1, stderr: "error: real\nthe daemon errored out" },
      "error: real",
    ],
    ["only hint lines: the last hint", { status: 1, stderr: "See 'docker run --help'." }, "See 'docker run --help'."],
    ["CRLF lines are split and trimmed", { status: 1, stderr: "Error: a\r\nSee 'docker --help'\r\n" }, "Error: a"],
    ["no text, a status: exit <status>", { status: 125, stderr: "" }, "exit 125"],
    ["no text, no status: exit null", { status: null, stderr: "" }, "exit null"],
    ["a spawn error is the reason", { status: null, stderr: "", error: "spawn docker ENOENT" }, "spawn docker ENOENT"],
    [
      "the spawn error wins over stderr",
      { status: 1, stderr: "Error: from stderr", error: "Error: from error" },
      "Error: from error",
    ],
  ])("%s", (_label, input, expected) => {
    expect(dockerFailureReason(input)).toBe(expected);
  });
});

/** A fake docker for the prune: CURRENT and OLD are this project's worker images; `rules` overrides a call. */
function pruneDocker(rules: { rmOld?: DockerResult; cache?: DockerResult }): DockerRun {
  return (args) => {
    const key = args.slice(0, 2).join(" ");
    if (key === "--version") return ok("Docker version 27");
    if (key === "image ls") return ok(`${CURRENT}\n${OLD}`);
    if (args[0] === "image" && args[1] === "inspect") {
      const ref = args[args.length - 1]!;
      return ok(`id-${ref}|5|${JSON.stringify({ Labels: { [PROJECT_LABEL]: LABEL } })}`);
    }
    if (args[0] === "ps") return ok("");
    if (args[0] === "image" && args[1] === "rm") return rules.rmOld ?? ok("");
    if (key === "builder prune") return rules.cache ?? ok("Total:\t1GB\n");
    return ok("");
  };
}
const pruneReq = (extra: object = {}) => ({
  dryRun: false,
  projectLabel: LABEL,
  currentTag: () => CURRENT,
  ...extra,
});
const failing = (stderr: string): DockerResult => ({ status: 1, stdout: "", stderr });

describe("the prune reports the error line of a failed docker call (331)", () => {
  it("a refused image removal names the error line, not the warnings or the hint", () => {
    const out = runPrune(pruneDocker({ rmOld: failing(MULTI) }), pruneReq());
    expect(out.exitCode).toBe(1);
    expect(out.report.problems).toContain(`could not remove image ${OLD}: ${ERROR_LINE}`);
    expect(out.report.problems.join("\n")).not.toContain("WARN[0000]");
  });

  it("a failed build-cache prune names the error line", () => {
    const out = runPrune(pruneDocker({ cache: failing(MULTI) }), pruneReq({ buildCache: true }));
    expect(out.exitCode).toBe(1);
    expect(out.report.buildCache.error).toBe(ERROR_LINE);
  });
});

describe("the compose services report the error line of a failed docker call (331)", () => {
  const services = (docker: DockerRun) =>
    startWorkerServices(docker, {
      mainRoot: "/work/proj",
      workerName: "w1",
      services: ["postgres"],
      projectLabel: "proj1",
      writeOverride: () => "/tmp/override.yml",
      exists: () => true,
    });

  it("a failed compose config names the error line of its multi-line output", () => {
    const docker: DockerRun = (args) => {
      if (args[0] === "compose" && args[1] === "version") return ok("2.29.0");
      if (args.includes("config")) return failing(MULTI);
      return ok("");
    };
    const out = services(docker);
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.message).toContain(`: ${ERROR_LINE}`);
      expect(out.message).not.toContain("See 'docker image rm");
    }
  });

  it("a failed removal of a project's containers names the error line", () => {
    const docker: DockerRun = (args) => {
      if (args[0] === "ps") return ok("c1\n");
      if (args[0] === "rm") return failing(MULTI);
      return ok("");
    };
    const out = removeWorkerServices(docker, "proj1");
    expect(out.ok).toBe(false);
    expect(out.reason).toBe(ERROR_LINE);
  });
});
