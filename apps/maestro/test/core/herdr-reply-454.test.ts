// `454`: herdr's process information and the pane run of a Docker worker's reply, read through herdrOver over a
// fake exec (no herdr runs). Covers parsePaneProcess's accepted and refused answers, and runInPane's argv: one word for
// a dash-led text, never a `--`, a line break or empty text refused and nothing exec'd. Unit only.

import { describe, it, expect } from "vitest";

import { herdrOver, parsePaneProcess, type HerdrExec } from "../../src/core/herdr-client.js";

const PANE = "w1:p3";
const dockerArgv = [
  "docker",
  "run",
  "-it",
  "--rm",
  "--init",
  "--name",
  "maestro-worker-w-dock",
  "maestro-worker-image",
  "claude",
];
const answer = (entries: unknown[]) => JSON.stringify({ result: { process_info: { foreground_processes: entries } } });
const entry = (over: Record<string, unknown> = {}) => ({
  name: "docker",
  argv0: "docker",
  argv: dockerArgv,
  cmdline: "docker run -it --rm --init --name maestro-worker-w-dock maestro-worker-image claude --secret-token abc",
  ...over,
});

describe("parsePaneProcess (454): the front program and its docker run name, nothing else", () => {
  it("reads a docker run of this worker: program docker, container name from --name", () => {
    expect(parsePaneProcess(answer([entry()]))).toEqual({ program: "docker", containerName: "maestro-worker-w-dock" });
  });

  it("takes the first foreground entry as the front program (docker listed before node)", () => {
    const node = { name: "node", argv0: "node", argv: ["node", "launcher.js"], cmdline: "node launcher.js" };
    expect(parsePaneProcess(answer([entry(), node]))).toEqual({
      program: "docker",
      containerName: "maestro-worker-w-dock",
    });
  });

  it("returns another container's name, so the caller refuses it", () => {
    const other = entry({ argv: ["docker", "run", "--name", "maestro-worker-w-other", "img"] });
    expect(parsePaneProcess(answer([other]))).toEqual({ program: "docker", containerName: "maestro-worker-w-other" });
  });

  it("reads --name=<name> and docker container run", () => {
    const eq = entry({ argv: ["docker", "run", "--name=maestro-worker-w-dock", "img"] });
    const cr = entry({ argv: ["docker", "container", "run", "--name", "maestro-worker-w-dock", "img"] });
    expect(parsePaneProcess(answer([eq]))?.containerName).toBe("maestro-worker-w-dock");
    expect(parsePaneProcess(answer([cr]))?.containerName).toBe("maestro-worker-w-dock");
  });

  it("gives no container name to a docker command that is not a run, or whose --name is after --", () => {
    const ps = entry({ argv: ["docker", "ps", "--name", "maestro-worker-w-dock"] });
    const dashes = entry({ argv: ["docker", "run", "--", "--name", "maestro-worker-w-dock"] });
    expect(parsePaneProcess(answer([ps]))?.containerName).toBeNull();
    expect(parsePaneProcess(answer([dashes]))?.containerName).toBeNull();
  });

  it("reads a plain shell in front as its own program with no container", () => {
    const zsh = { name: "zsh", argv0: "zsh", argv: ["zsh"], cmdline: "zsh" };
    expect(parsePaneProcess(answer([zsh]))).toEqual({ program: "zsh", containerName: null });
  });

  it.each([
    ["an empty foreground list", answer([])],
    ["a missing argv", answer([{ name: "docker", argv0: "docker", cmdline: "docker run" }])],
    ["an argv that is not all strings", answer([entry({ argv: ["docker", 3] })])],
    ["a name that disagrees with argv[0]", answer([entry({ name: "zsh" })])],
    ["an argv0 that disagrees with argv[0]", answer([entry({ argv0: "zsh" })])],
    ["a missing name", answer([entry({ name: undefined })])],
    ["herdr error JSON", JSON.stringify({ error: { message: "pane not found" } })],
    ["herdr error string", JSON.stringify({ error: "no such pane" })],
    ["not JSON at all", "docker run --name maestro-worker-w-dock"],
    ["an empty answer", ""],
  ])("refuses %s (null, nothing read)", (_label, text) => {
    expect(parsePaneProcess(text)).toBeNull();
  });
});

describe("herdrOver paneProcess and runInPane (454): the argv herdr gets", () => {
  function recorder(stdout = answer([entry()])) {
    const calls: string[][] = [];
    const exec: HerdrExec = async (args) => {
      calls.push(args);
      return { ok: true, stdout, stderr: "" };
    };
    return { calls, port: herdrOver(exec) };
  }

  it("asks herdr for the pane's process information with an explicit pane id", async () => {
    const r = recorder();
    expect(await r.port.paneProcess?.(PANE)).toEqual({ program: "docker", containerName: "maestro-worker-w-dock" });
    expect(r.calls).toEqual([["pane", "process-info", "--pane", PANE]]);
  });

  it("asks nothing for a pane id that is not explicit (focused, current, a bare number)", async () => {
    const r = recorder();
    expect(await r.port.paneProcess?.("focused")).toBeNull();
    expect(await r.port.paneProcess?.("1")).toBeNull();
    expect(r.calls).toEqual([]);
  });

  it("returns null when the call fails or throws, never the raw answer", async () => {
    const failing = herdrOver(async () => ({ ok: false, stdout: answer([entry()]), stderr: "boom" }));
    const throwing = herdrOver(async () => {
      throw new Error("spawn failed");
    });
    expect(await failing.paneProcess?.(PANE)).toBeNull();
    expect(await throwing.paneProcess?.(PANE)).toBeNull();
  });

  it("types a dash-led text as one argv word, with no -- before it", async () => {
    const r = recorder("");
    const res = await r.port.runInPane?.(PANE, "-x --help");
    expect(res).toEqual({ ok: true });
    expect(r.calls).toEqual([["pane", "run", PANE, "-x --help"]]);
    expect(r.calls[0]).not.toContain("--");
  });

  it("types a text that is only --help as one word, with no added --", async () => {
    const r = recorder("");
    await r.port.runInPane?.(PANE, "--help");
    expect(r.calls).toEqual([["pane", "run", PANE, "--help"]]);
  });

  it("refuses a text with a line break and empty text, and execs nothing", async () => {
    const r = recorder("");
    expect(await r.port.runInPane?.(PANE, "one\ntwo")).toMatchObject({ ok: false });
    expect(await r.port.runInPane?.(PANE, "one\rtwo")).toMatchObject({ ok: false });
    expect(await r.port.runInPane?.(PANE, "   ")).toMatchObject({ ok: false });
    expect(r.calls).toEqual([]);
  });

  it("refuses a pane run to a pane id that is not explicit", async () => {
    const r = recorder("");
    expect(await r.port.runInPane?.("current", "hi")).toMatchObject({ ok: false });
    expect(r.calls).toEqual([]);
  });
});

describe("parsePaneProcess (454): the --name of docker run is docker's own option, not the container's argument", () => {
  it("a --name after the image belongs to the container command, so no container name is read", () => {
    const after = entry({
      argv: ["docker", "run", "-it", "--rm", "maestro-worker-image", "--name", "maestro-worker-w-dock"],
    });
    expect(parsePaneProcess(answer([after]))?.containerName).toBeNull();
  });

  it("a --name=<name> after the image is refused the same way", () => {
    const after = entry({ argv: ["docker", "run", "-it", "other-image", "--name=maestro-worker-w-dock", "claude"] });
    expect(parsePaneProcess(answer([after]))?.containerName).toBeNull();
  });
});
