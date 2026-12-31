// `454`: the Docker reply's container-name check (herdr-client.ts parsePaneProcess / dockerRunName) against the
// launcher's own `docker run` argument list (worker-runtime.ts workerRunArgs, built by the function itself, never
// hand-copied), and the edge forms the check must refuse. A future launcher option that dockerRunName does not know
// makes the launcher case fail here, not every Docker reply refused in silence. Unit only: no docker, no herdr.

import { describe, it, expect } from "vitest";

import { parsePaneProcess } from "../../src/core/herdr-client.js";
import { containerNameFor, workerRunArgs, type RunArgsInput } from "../../src/core/worker-runtime.js";

/** herdr 0.9.5's process-info answer for a pane whose front program is `argv[0]`. */
function answer(argv: string[], over: Record<string, unknown> = {}): string {
  return JSON.stringify({
    result: {
      process_info: {
        foreground_processes: [{ name: "docker", argv0: "docker", argv, cmdline: argv.join(" "), ...over }],
      },
    },
  });
}
const nameOf = (argv: string[]) => parsePaneProcess(answer(argv))?.containerName;

const REPO = "/probe/repo";
const WORKTREE = "/probe/repo-task-1";

/** Every mount the launcher can add, as the worker's own mount list holds them (sources are never read here). */
function allMounts(): RunArgsInput["mounts"] {
  return [
    { source: "/probe/approvals", target: "/maestro/approvals", readonly: true },
    { source: "/probe/kept", target: WORKTREE + "/.maestro/kept", readonly: false },
    { source: "/probe/pnpm", target: "/home/worker/.local/share/pnpm/store", readonly: false },
    { source: "/probe/creds", target: "/home/worker/.maestro-credentials", readonly: true },
  ] as RunArgsInput["mounts"];
}

describe("the launcher's own docker run argv reads its container name (454)", () => {
  it("the full launcher argument list, every optional part on, reads maestro-worker-<name>", () => {
    const args = workerRunArgs({
      tag: "maestro-reserved-probe:tag",
      name: "w-dock",
      taskRel: ".claude/maestro-tasks/11-y.md",
      repoRoot: REPO,
      mounts: allMounts(),
      gitIdentity: { name: "probe", email: "probe@example.test" },
      baseCommit: "0dd784a2c385f558e68fafbc167e09ab1eb37ec7",
      codeMode: true,
      projectHooks: true,
      envFile: "/probe/worker.env",
      credentialsEnv: [["PROBE_CRED", "token.json"]],
      services: { project: "probe", network: "probe-net", names: ["db"] },
    } as RunArgsInput);
    expect(args[0]).toBe("run");
    expect(args).toContain("--name");
    const argv = ["docker", ...args, "claude", "--resume", "some-session"];
    expect(nameOf(argv)).toBe(containerNameFor("w-dock"));
    expect(nameOf(argv)).toBe("maestro-worker-w-dock");
  });

  it("the minimal launcher argument list (no optional part) reads the same name", () => {
    const args = workerRunArgs({
      tag: "maestro-reserved-probe:tag",
      name: "w-dock",
      taskRel: ".claude/maestro-tasks/11-y.md",
      repoRoot: REPO,
      mounts: [],
    } as RunArgsInput);
    expect(nameOf(["docker", ...args, "claude"])).toBe("maestro-worker-w-dock");
  });

  it("a worker name with characters outside the container alphabet reads the name the launcher gives it", () => {
    const name = "w dock/x";
    const args = workerRunArgs({
      tag: "maestro-reserved-probe:tag",
      name,
      taskRel: ".claude/maestro-tasks/11-y.md",
      repoRoot: REPO,
      mounts: [],
    } as RunArgsInput);
    expect(nameOf(["docker", ...args, "claude"])).toBe(containerNameFor(name));
  });

  it("the launcher's argv with its --name moved after the image is refused (no name read)", () => {
    const args = workerRunArgs({
      tag: "maestro-reserved-probe:tag",
      name: "w-dock",
      taskRel: ".claude/maestro-tasks/11-y.md",
      repoRoot: REPO,
      mounts: [],
    } as RunArgsInput);
    const i = args.indexOf("--name");
    const moved = args.filter((_, k) => k !== i && k !== i + 1);
    expect(nameOf(["docker", ...moved, "img", "--name", containerNameFor("w-dock"), "claude"])).toBeNull();
  });
});

describe("dockerRunName's edge forms: a name is read only when it is certain (454)", () => {
  it.each([
    ["two --name before the image", ["docker", "run", "--name", "a", "--name", "b", "img", "claude"]],
    ["--name given twice in = form", ["docker", "run", "--name=a", "--name=b", "img", "claude"]],
    ["an unknown option before the image", ["docker", "run", "--foo", "bar", "--name", "x", "img", "claude"]],
    ["an unknown switch before the image", ["docker", "run", "--frobnicate", "--name", "x", "img", "claude"]],
    ["a value option glued to its value (-eFOO=1)", ["docker", "run", "-eFOO=1", "--name", "x", "img", "claude"]],
    ["a value option eating a --name=x as its value", ["docker", "run", "-e", "--name=x", "img", "claude"]],
    ["a value option at the very end (--name with no value)", ["docker", "run", "-it", "--name"]],
    ["a value option at the end of the argv", ["docker", "run", "--name", "x", "-e"]],
    ["-- before the image", ["docker", "run", "--", "--name", "x", "img", "claude"]],
    ["no image at all", ["docker", "run", "--name", "x"]],
    ["the image is missing (run with options only)", ["docker", "run", "-it", "--rm"]],
    ["--name after the image in container run", ["docker", "container", "run", "img", "--name", "x"]],
  ] as const)("%s: no container name", (_n, argv) => {
    expect(nameOf([...argv])).toBeNull();
  });

  it.each([
    [
      "a --name before the image wins; a --name after the image is the container's own command and is not read",
      ["docker", "run", "--name", "x", "img", "claude", "--name", "y"],
      "x",
    ],
    [
      "a flag listed in the known no-value set, then --name",
      ["docker", "run", "-d", "--rm", "--name", "x", "img"],
      "x",
    ],
    ["docker container run with --name=", ["docker", "container", "run", "--name=x", "img"], "x"],
    ["-it bundled switch then --name", ["docker", "run", "-it", "--name", "x", "img", "claude"], "x"],
  ] as const)("%s", (_n, argv, name) => {
    expect(nameOf([...argv])).toBe(name);
  });

  it("the front program is docker but the name it reads is null: the parser keeps program, drops the name", () => {
    expect(parsePaneProcess(answer(["docker", "run", "--name", "a", "--name", "b", "img"]))).toEqual({
      program: "docker",
      containerName: null,
    });
  });
});
