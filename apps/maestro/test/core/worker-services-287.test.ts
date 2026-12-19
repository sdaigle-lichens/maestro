// `287`: a Docker worker's compose services (`worker_services`). The reader, the check against
// `docker compose config`, the project name, the override and the argument lists are pure; the lifecycle
// (start, stop, remove, prune) runs against an injected fake docker runner, so no test needs Docker. The
// launcher's refusal of a malformed value and `finish-worker` run as the real plugin scripts with a fake
// `docker` first on PATH.

import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { blankConfig, mergeSlice } from "../../src/core/config.js";
import { addWorker, createEpic, readEpicState } from "../../src/core/epics.js";
import { findUpPluginRoot } from "../../src/core/install.js";
import {
  SERVICES_PROJECT_LABEL,
  WORKER_SERVICES_ENV,
  launcherEnvNames,
  workerRunArgs,
} from "../../src/core/worker-runtime.js";
import {
  COMPOSE_PROJECT_LABEL,
  checkWorkerServices,
  composeFilesIn,
  composeUpArgs,
  composeVersionProblem,
  parseWorkerServices,
  servicesNetworkName,
  servicesOverrideYaml,
  servicesProjectName,
  servicesProjectPrefix,
  type WorkerServicesPlan,
} from "../../src/core/worker-services-config.js";
import {
  pruneWorkerServices,
  removeWorkerServices,
  runStepsHoldingServices,
  startWorkerServices,
  stopWorkerServices,
} from "../../src/core/worker-services.js";
import type { DockerResult } from "../../src/core/worker-prune.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const tmps: string[] = [];
afterEach(() => {
  for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});
function tmpDir(prefix: string): string {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  tmps.push(d);
  return d;
}

const ROOT = "/work/My.Project";
const COMPOSE = path.join(ROOT, "compose.yaml");

/** A resolved compose config as `docker compose config --format json` prints it. */
function config(project: string, extra: { services?: Record<string, unknown>; top?: Record<string, unknown> } = {}) {
  return JSON.stringify({
    name: project,
    services: {
      postgres: {
        image: "postgres:16",
        ports: [{ target: 5432, published: "5432" }],
        depends_on: { redis: { condition: "service_started" } },
        networks: { default: null, appnet: null },
      },
      redis: { image: "redis", ports: [{ target: 6379, published: "6379" }], networks: { appnet: null } },
      web: { image: "nginx", networks: { default: null } },
      ...extra.services,
    },
    networks: {
      default: { name: `${project}_default` },
      appnet: { name: "my-app-net" },
      shared: { name: "shared-net", external: true },
    },
    volumes: { pgdata: { name: "fixed-pgdata" }, cache: { name: `${project}_cache` } },
    ...extra.top,
  });
}

/** A fake docker: answers by the first matching rule, records every call. */
function fakeDocker(rules: Array<[(args: string[]) => boolean, Partial<DockerResult>]>) {
  const calls: string[][] = [];
  const run = (args: string[]): DockerResult => {
    calls.push(args);
    const hit = rules.find(([match]) => match(args));
    return { status: 0, stdout: "", stderr: "", ...(hit ? hit[1] : {}) };
  };
  return { run, calls };
}
const has =
  (...words: string[]) =>
  (args: string[]) =>
    words.every((w) => args.includes(w));

describe("parseWorkerServices (287)", () => {
  it("absent, null and an empty list are no services", () => {
    expect(parseWorkerServices(undefined)).toEqual({ ok: true, services: [] });
    expect(parseWorkerServices(null)).toEqual({ ok: true, services: [] });
    expect(parseWorkerServices([])).toEqual({ ok: true, services: [] });
  });

  it("keeps the names in order, de-duplicated", () => {
    expect(parseWorkerServices(["postgres", "redis", "postgres", "my_svc.v2"])).toEqual({
      ok: true,
      services: ["postgres", "redis", "my_svc.v2"],
    });
  });

  it("a malformed value is refused, naming the setting (and the entry)", () => {
    const notList = parseWorkerServices("postgres");
    expect(notList.ok).toBe(false);
    if (!notList.ok) expect(notList.message).toContain("worker_services");
    for (const bad of [[""], ["has space"], [3], ["-leading"]]) {
      const r = parseWorkerServices(bad);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.message).toContain("worker_services");
        expect(r.message).toContain(JSON.stringify(bad[0]));
      }
    }
  });
});

describe("the per-worker compose project name (287)", () => {
  it("is lowercase letters, digits, - and _ only, for names with capitals and dots", () => {
    const name = servicesProjectName(ROOT, "Task-287.Worker");
    expect(name).toMatch(/^[a-z0-9][a-z0-9_-]*$/);
    expect(name.startsWith(servicesProjectPrefix(ROOT))).toBe(true);
    expect(name).toContain("task-287-worker");
    expect(servicesProjectPrefix(ROOT)).toMatch(/^maestro-svc-my-project-[0-9a-f]{8}-$/);
  });

  it("is the same at every call (start, stop, finish and prune) and differs per worker and project", () => {
    expect(servicesProjectName(ROOT, "w.1")).toBe(servicesProjectName(ROOT, "w.1"));
    // Two names that normalise alike still get two projects.
    expect(servicesProjectName(ROOT, "W.1")).not.toBe(servicesProjectName(ROOT, "w-1"));
    expect(servicesProjectName("/work/other", "w.1")).not.toBe(servicesProjectName(ROOT, "w.1"));
  });
});

describe("composeVersionProblem (287)", () => {
  it("accepts 2.24 and later, compose 5 included", () => {
    expect(composeVersionProblem(0, "2.24.0\n")).toBeNull();
    expect(composeVersionProblem(0, "v2.29.7")).toBeNull();
    expect(composeVersionProblem(0, "5.7.1")).toBeNull();
  });
  it("refuses a missing compose v2 and one older than 2.24", () => {
    expect(composeVersionProblem(1, "")).toContain("docker compose v2 is missing");
    expect(composeVersionProblem(null, "")).toContain("docker compose v2 is missing");
    expect(composeVersionProblem(0, "2.23.3")).toContain("too old");
    expect(composeVersionProblem(0, "1.29.2")).toContain("too old");
  });
});

describe("checkWorkerServices (287)", () => {
  const project = servicesProjectName(ROOT, "w1");

  it("an unknown service is refused naming the setting and the service", () => {
    const r = checkWorkerServices(["mysql"], config(project), project, COMPOSE);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain("worker_services");
      expect(r.message).toContain('"mysql"');
      expect(r.message).toContain(COMPOSE);
    }
  });

  it("a listed service with container_name is refused naming the setting and the service", () => {
    const cfg = config(project, { services: { web: { image: "nginx", container_name: "the-web" } } });
    const r = checkWorkerServices(["web"], cfg, project, COMPOSE);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain("worker_services");
      expect(r.message).toContain('"web"');
      expect(r.message).toContain("container_name");
    }
  });

  it("a dependency with container_name is refused too, naming the listed service that needs it", () => {
    const cfg = config(project, {
      services: { redis: { image: "redis", container_name: "the-redis", networks: { appnet: null } } },
    });
    const r = checkWorkerServices(["postgres"], cfg, project, COMPOSE);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/"redis".*"postgres" depends on it/);
  });

  it("plans the started services (with their dependencies) and the fixed names, keeping external ones shared", () => {
    const r = checkWorkerServices(["postgres"], config(project), project, COMPOSE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.started).toEqual(["postgres", "redis"]);
    expect(r.plan.serviceNetworks.postgres).toEqual(["default", "appnet"]);
    expect(r.plan.fixedNetworks).toEqual(["appnet"]);
    expect(r.plan.fixedVolumes).toEqual(["pgdata"]);
  });
});

describe("the generated override (287)", () => {
  const project = servicesProjectName(ROOT, "Task.W1");
  const check = checkWorkerServices(["postgres", "web"], config(project), project, COMPOSE);
  const plan = (check.ok ? check.plan : null) as WorkerServicesPlan;
  const yaml = servicesOverrideYaml(plan, { project, projectLabel: "abc123", workerName: "Task.W1" });

  it("removes the published ports of every service, dependencies included", () => {
    for (const s of ["postgres", "redis", "web"]) expect(yaml).toContain(`  "${s}":\n    ports: !reset []`);
  });

  it("declares the maestro-owned network and attaches each listed service with its name as alias", () => {
    expect(yaml).toContain(`  "maestro_worker_net":\n    name: "${servicesNetworkName(project)}"`);
    expect(yaml).toContain(`      "maestro_worker_net":\n        aliases: ["postgres"]`);
    expect(yaml).toContain(`      "maestro_worker_net":\n        aliases: ["web"]`);
    // The networks a listed service already has are kept (the compose file's own named network too).
    expect(yaml).toMatch(/"postgres":\n {4}ports: !reset \[\]\n {4}networks:\n {6}"default": \{\}\n {6}"appnet": \{\}/);
  });

  it("makes a network or volume with a fixed name per project again, and leaves an external one alone", () => {
    expect(yaml).toContain(`  "appnet":\n    name: !reset null`);
    expect(yaml).toContain(`volumes:\n  "pgdata":\n    name: !reset null`);
    expect(yaml).not.toContain('"shared"');
    expect(yaml).not.toContain('"cache"');
  });

  it("labels every started service with the project label and the worker's name", () => {
    expect(yaml.match(/"maestro.worker.name": "Task.W1"/g)).toHaveLength(3);
  });
});

describe("the worker's docker run (287)", () => {
  const base = {
    tag: "img",
    name: "w1",
    taskRel: ".claude/maestro-tasks/287-x.md",
    repoRoot: ROOT,
    mounts: [],
    baseCommit: "abc",
  };

  it("joins the services' network, carries the project label and gets MAESTRO_WORKER_SERVICES", () => {
    const args = workerRunArgs({
      ...base,
      services: { project: "p1", network: "p1-net", names: ["postgres", "redis"] },
    });
    expect(args[args.indexOf("--network") + 1]).toBe("p1-net");
    expect(args).toContain(`${SERVICES_PROJECT_LABEL}=p1`);
    expect(args).toContain(`${WORKER_SERVICES_ENV}=postgres,redis`);
    expect(launcherEnvNames()).toContain(WORKER_SERVICES_ENV);
  });

  it("without services the arguments are exactly as before", () => {
    expect(workerRunArgs({ ...base, services: null })).toEqual(workerRunArgs(base));
    expect(workerRunArgs(base)).not.toContain("--network");
  });
});

describe("compose files and argument lists (287)", () => {
  it("picks the main checkout's compose file and its standard override, as compose would", () => {
    const present = new Set([path.join(ROOT, "docker-compose.yml"), path.join(ROOT, "compose.override.yaml")]);
    expect(composeFilesIn(ROOT, (p) => present.has(p))).toEqual([...present]);
    expect(composeFilesIn(ROOT, () => false)).toEqual([]);
  });

  it("up waits for health, on the listed services only", () => {
    expect(composeUpArgs(ROOT, "p1", [COMPOSE], "/tmp/o.yaml", ["postgres"], 30)).toEqual([
      "compose",
      "--project-directory",
      ROOT,
      "-p",
      "p1",
      "-f",
      COMPOSE,
      "-f",
      "/tmp/o.yaml",
      "up",
      "--detach",
      "--wait",
      "--wait-timeout",
      "30",
      "postgres",
    ]);
  });
});

describe("startWorkerServices (287)", () => {
  const exists = (p: string) => p === COMPOSE;
  const project = servicesProjectName(ROOT, "Task.W1");
  let written = "";
  const request = {
    mainRoot: ROOT,
    workerName: "Task.W1",
    services: ["postgres"],
    projectLabel: "abc123",
    exists,
    writeOverride: (yaml: string) => {
      written = yaml;
      return "/tmp/override.yaml";
    },
  };

  it("checks compose, writes the override and runs up --wait, then says the main checkout's file is used", () => {
    const docker = fakeDocker([
      [has("version"), { stdout: "2.24.0\n" }],
      [has("config"), { stdout: config(project) }],
    ]);
    const out = startWorkerServices(docker.run, request);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.project).toBe(project);
    expect(out.network).toBe(servicesNetworkName(project));
    expect(out.note).toContain("main checkout's compose file");
    expect(written).toContain("ports: !reset []");
    expect(docker.calls[0]).toEqual(["compose", "version", "--short"]);
    expect(docker.calls[1]).toEqual([
      "compose",
      "--project-directory",
      ROOT,
      "-p",
      project,
      "-f",
      COMPOSE,
      "config",
      "--format",
      "json",
    ]);
    expect(docker.calls[2]).toEqual(composeUpArgs(ROOT, project, [COMPOSE], "/tmp/override.yaml", ["postgres"]));
    expect(docker.calls).toHaveLength(3);
  });

  it("a resume runs the same commands on the same project (up starts the stopped services again)", () => {
    const rules: Array<[(a: string[]) => boolean, Partial<DockerResult>]> = [
      [has("version"), { stdout: "2.24.0\n" }],
      [has("config"), { stdout: config(project) }],
    ];
    const first = fakeDocker(rules);
    const again = fakeDocker(rules);
    startWorkerServices(first.run, request);
    startWorkerServices(again.run, request);
    expect(again.calls).toEqual(first.calls);
  });

  it("compose v2 missing refuses before anything starts", () => {
    const docker = fakeDocker([[has("version"), { status: 1, stderr: "'compose' is not a docker command" }]]);
    const out = startWorkerServices(docker.run, request);
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.message).toContain("docker compose v2 is missing");
      expect(out.stopped).toBe(false);
    }
    expect(docker.calls).toHaveLength(1);
  });

  it("an unknown service and a container_name service refuse before anything starts", () => {
    for (const [services, cfg, word] of [
      [["mysql"], config(project), '"mysql"'],
      [["web"], config(project, { services: { web: { image: "x", container_name: "fixed" } } }), "container_name"],
    ] as const) {
      const docker = fakeDocker([
        [has("version"), { stdout: "2.30.0" }],
        [has("config"), { stdout: cfg }],
      ]);
      const out = startWorkerServices(docker.run, { ...request, services: [...services] });
      expect(out.ok).toBe(false);
      if (!out.ok) expect(out.message).toContain(word);
      expect(docker.calls.some((c) => c.includes("up"))).toBe(false);
    }
  });

  it("a service never healthy refuses naming it, and stops what was started", () => {
    const docker = fakeDocker([
      [has("version"), { stdout: "2.24.0" }],
      [has("config"), { stdout: config(project) }],
      [has("up"), { status: 1, stderr: "container postgres is unhealthy" }],
      [has("ps", "--format"), { stdout: "postgres|running|Up 3 minutes (unhealthy)\nredis|running|Up 3 minutes\n" }],
      [has("ps", "-q"), { stdout: "c1\nc2\n" }],
    ]);
    const out = startWorkerServices(docker.run, request);
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.message).toContain("worker_services");
      expect(out.message).toContain("postgres (Up 3 minutes (unhealthy)) never became healthy");
      expect(out.message).not.toContain("redis (");
      expect(out.stopped).toBe(true);
    }
    expect(docker.calls.at(-1)).toEqual(["stop", "c1", "c2"]);
  });
});

describe("stop, remove and prune (287)", () => {
  const project = servicesProjectName(ROOT, "w1");

  it("stop on a normal exit stops the running containers and keeps them and their volumes", () => {
    const docker = fakeDocker([[has("ps", "-q"), { stdout: "c1\n" }]]);
    expect(stopWorkerServices(docker.run, project)).toEqual({ ok: true, stopped: 1 });
    expect(docker.calls).toEqual([
      ["ps", "-q", "--filter", `label=${COMPOSE_PROJECT_LABEL}=${project}`],
      ["stop", "c1"],
    ]);
    expect(docker.calls.flat()).not.toContain("rm");
  });

  it("remove takes the containers, the volumes and the networks of the project", () => {
    const docker = fakeDocker([
      [has("ps", "-a", "-q"), { stdout: "c1\nc2\n" }],
      [has("volume", "ls"), { stdout: "v1\n" }],
      [has("network", "ls"), { stdout: "n1\n" }],
    ]);
    const r = removeWorkerServices(docker.run, project);
    expect(r).toEqual({ ok: true, containers: 2, volumes: 1, networks: 1 });
    expect(docker.calls).toContainEqual(["rm", "-f", "-v", "c1", "c2"]);
    expect(docker.calls).toContainEqual(["volume", "rm", "v1"]);
    expect(docker.calls).toContainEqual(["network", "rm", "n1"]);
  });

  it("prune removes a project with no recorded worker and keeps a recorded one and one whose worker runs", () => {
    const gone = servicesProjectName(ROOT, "Gone.Worker");
    const kept = servicesProjectName(ROOT, "w1");
    const running = servicesProjectName(ROOT, "still-running");
    const other = servicesProjectName("/work/other", "x");
    const docker = fakeDocker([
      [(a) => a[0] === "ps" && a.includes("--format"), { stdout: `${gone}\n${kept}\n${other}\nunrelated\n` }],
      [(a) => a[0] === "volume" && a[1] === "ls" && a.includes("--format"), { stdout: `${running}\n` }],
      [(a) => a[0] === "network" && a[1] === "ls" && a.includes("--format"), { stdout: "" }],
      [has(`label=${SERVICES_PROJECT_LABEL}=${running}`), { stdout: "worker1\n" }],
      [has(`label=${COMPOSE_PROJECT_LABEL}=${gone}`, "-a"), { stdout: "c9\n" }],
    ]);
    const out = pruneWorkerServices(docker.run, {
      mainRoot: ROOT,
      recordedWorkers: ["w1"],
      dryRun: false,
      reportUnreadable: false,
    });
    expect(out.exitCode).toBe(0);
    expect(out.stdout).toContain(`removed the services of ${gone}`);
    expect(out.stdout).toContain(`kept the services of ${kept} (its worker is recorded)`);
    expect(out.stdout).toContain(`kept the services of ${running} (its worker container still runs)`);
    expect(out.stdout).not.toContain(other);
    expect(docker.calls).toContainEqual(["rm", "-f", "-v", "c9"]);
  });

  it("prune --dry-run only lists", () => {
    const gone = servicesProjectName(ROOT, "gone");
    const docker = fakeDocker([[(a) => a.includes("--format") && a[0] === "ps", { stdout: `${gone}\n` }]]);
    const out = pruneWorkerServices(docker.run, {
      mainRoot: ROOT,
      recordedWorkers: [],
      dryRun: true,
      reportUnreadable: true,
    });
    expect(out.stdout).toBe(`would remove the services of ${gone} (no recorded worker)\n`);
    expect(docker.calls.some((c) => c[0] === "rm")).toBe(false);
  });

  it("without worker_services, prune prints nothing: no project found, or docker unreachable", () => {
    const none = fakeDocker([]);
    expect(
      pruneWorkerServices(none.run, { mainRoot: ROOT, recordedWorkers: [], dryRun: false, reportUnreadable: false })
    ).toEqual({
      stdout: "",
      exitCode: 0,
    });
    const down = fakeDocker([[() => true, { status: 1, stderr: "Cannot connect to the Docker daemon" }]]);
    expect(
      pruneWorkerServices(down.run, { mainRoot: ROOT, recordedWorkers: [], dryRun: false, reportUnreadable: false })
    ).toEqual({
      stdout: "",
      exitCode: 0,
    });
    const reported = pruneWorkerServices(down.run, {
      mainRoot: ROOT,
      recordedWorkers: [],
      dryRun: false,
      reportUnreadable: true,
    });
    expect(reported.exitCode).toBe(1);
    expect(reported.stdout).toContain("Cannot connect to the Docker daemon");
  });
});

describe("a failure between the services' start and docker run stops them (287)", () => {
  const project = servicesProjectName(ROOT, "w1");
  const STEPS = ["the run-args build", "the worker record", "the worktree mount point"];

  for (const failing of STEPS) {
    it(`${failing} failing stops the services, names the step and skips the later steps`, () => {
      const docker = fakeDocker([[has("ps", "-q"), { stdout: "c1\nc2\n" }]]);
      const ran: string[] = [];
      const out = runStepsHoldingServices(
        docker.run,
        project,
        STEPS.map((label) => [
          label,
          () => {
            ran.push(label);
            if (label === failing) throw new Error("boom");
          },
        ])
      );
      expect(out.ok).toBe(false);
      if (!out.ok) {
        expect(out.message).toContain(`the worker was not started: ${failing} failed (boom)`);
        expect(out.message).toContain(`stopped the services of ${project}`);
      }
      expect(ran).toEqual(STEPS.slice(0, STEPS.indexOf(failing) + 1));
      expect(docker.calls.at(-1)).toEqual(["stop", "c1", "c2"]);
    });
  }

  it("a stop that fails is named in the refusal", () => {
    const docker = fakeDocker([[() => true, { status: 1, stderr: "daemon gone" }]]);
    const out = runStepsHoldingServices(docker.run, project, [
      [
        "the worker record",
        () => {
          throw new Error("boom");
        },
      ],
    ]);
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.message).toContain(`could not stop the services of ${project}: daemon gone`);
  });

  it("all steps passing stops nothing", () => {
    const docker = fakeDocker([]);
    expect(runStepsHoldingServices(docker.run, project, [["a", () => {}]])).toEqual({ ok: true });
    expect(docker.calls).toEqual([]);
  });

  it("without services a failure is thrown on unchanged and docker is not called", () => {
    const docker = fakeDocker([]);
    expect(() =>
      runStepsHoldingServices(docker.run, null, [
        [
          "the run-args build",
          () => {
            throw new Error("as before");
          },
        ],
      ])
    ).toThrow("as before");
    expect(docker.calls).toEqual([]);
  });
});

describe("the worker-services config slice (287)", () => {
  it("writes the trimmed, de-duplicated list and leaves every other key untouched", () => {
    const current = { ...blankConfig(), worker_image: { apt: ["jq"] } };
    const next = mergeSlice(current, {
      sliceType: "worker-services",
      slice: { worker_services: [" postgres ", "redis", "postgres", ""] },
    });
    expect(next.worker_services).toEqual(["postgres", "redis"]);
    expect(next.worker_image).toEqual({ apt: ["jq"] });
  });

  it("an empty list clears the setting (absence)", () => {
    const set = mergeSlice(blankConfig(), { sliceType: "worker-services", slice: { worker_services: ["postgres"] } });
    const cleared = mergeSlice(set, { sliceType: "worker-services", slice: { worker_services: [] } });
    expect("worker_services" in cleared).toBe(false);
  });
});

// ------------------------------------------------------------------ the plugin scripts, fake docker on PATH

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(findUpPluginRoot(here)!, "scripts");

/** A fake `docker` logging its argv; `ps -a -q`, `volume ls -q` and `network ls -q` answer with one id each. */
function fakeDockerBin(dir: string): { bin: string; log: string } {
  const bin = path.join(dir, "bin");
  const log = path.join(dir, "docker.log");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(
    path.join(bin, "docker"),
    [
      "#!/bin/sh",
      `echo "$@" >> '${log}'`,
      'case "$*" in',
      '  "ps -a -q --filter"*) echo c1 ;;',
      '  "volume ls -q --filter"*) echo v1 ;;',
      '  "network ls -q --filter"*) echo n1 ;;',
      "esac",
      "exit 0",
      "",
    ].join("\n"),
    { mode: 0o755 }
  );
  return { bin, log };
}

describe("finish-worker removes the worker's services with their volumes (287)", () => {
  function project(runtime: "docker" | "host") {
    const tmp = tmpDir("maestro-287-finish-");
    const root = path.join(tmp, "proj");
    const home = path.join(tmp, "home");
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(
      path.join(root, ".claude", "maestro.json"),
      JSON.stringify({ version: 3, worker_services: ["db"] })
    );
    createEpic(root, "e1");
    addWorker(root, "e1", "Task.W1", undefined, undefined, { runtime, manager_approval: false });
    const docker = fakeDockerBin(tmp);
    const run = () =>
      runScript([path.join(SCRIPTS, "maestro-epic.cjs"), "finish-worker", "e1", "Task.W1"], {
        cwd: root,
        encoding: "utf8",
        env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root, PATH: `${docker.bin}${path.delimiter}${process.env.PATH}` }),
      });
    return { root, docker, run };
  }

  it("a Docker worker's project goes: containers, volumes and networks", () => {
    const { root, docker, run } = project("docker");
    const r = run();
    expect(r.status, r.stderr).toBe(0);
    const projectName = servicesProjectName(root, "Task.W1");
    expect(r.stdout).toContain(`removed the services of ${projectName} (1 container, 1 volume, 1 network)`);
    const calls = fs.readFileSync(docker.log, "utf8");
    expect(calls).toContain("rm -f -v c1");
    expect(calls).toContain("volume rm v1");
    expect(calls).toContain("network rm n1");
    expect(readEpicState(root, "e1")!.workers[0].finished_at).toBeTruthy();
  });

  it("a host worker runs no docker at all", () => {
    const { docker, run } = project("host");
    const r = run();
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).not.toContain("services");
    expect(fs.existsSync(docker.log)).toBe(false);
  });
});

describe("the launcher refuses a malformed worker_services before docker (287)", () => {
  it("names the setting with the `maestro worker:` prefix and touches no docker", () => {
    const tmp = tmpDir("maestro-287-launch-");
    const repo = path.join(tmp, "repo");
    const home = path.join(tmp, "home");
    const task = ".claude/maestro-tasks/287-x.md";
    fs.mkdirSync(path.join(repo, ".claude", "maestro-tasks"), { recursive: true });
    fs.mkdirSync(path.join(home, ".config", "maestro"), { recursive: true });
    fs.writeFileSync(path.join(home, ".config", "maestro", "worker-token"), "not-a-real-token-287\n", { mode: 0o600 });
    fs.writeFileSync(path.join(repo, task), "# task 287\n");
    fs.writeFileSync(path.join(repo, ".claude", "maestro.json"), JSON.stringify({ version: 3, worker_services: "db" }));
    for (const args of [
      ["init", "-q"],
      ["add", "-A"],
      ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"],
    ])
      expect(spawnSync("git", args, { cwd: repo, encoding: "utf8" }).status).toBe(0);
    const docker = fakeDockerBin(tmp);
    const r = runScript([path.join(SCRIPTS, "maestro-worker-runtime.cjs"), "run", "--name", "w1", task], {
      cwd: repo,
      encoding: "utf8",
      env: pinnedEnv(home, {
        MAESTRO_WORKER_RUNTIME: "docker",
        CLAUDE_PROJECT_DIR: repo,
        PATH: `${docker.bin}${path.delimiter}${process.env.PATH}`,
      }),
    });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("maestro worker: worker_services must be a list");
    expect(fs.existsSync(docker.log)).toBe(false);
  });
});
