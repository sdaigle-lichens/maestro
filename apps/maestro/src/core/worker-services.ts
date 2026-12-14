// `287`: the docker side of a Docker worker's compose services (`worker_services` in maestro.json), with the
// docker runner injected like `worker-prune.ts`: the launcher passes a spawnSync-backed runner, the tests a
// fake. The pure parts (the setting's shape, the check against `docker compose config`, the project name,
// the override and the argument lists) are in worker-runtime.ts.
//
// Lifecycle, one compose project per worker (`servicesProjectName`):
//   start   (launch and resume) compose version, config, check, override, `up --wait`; any failure stops
//           what was started and names the cause.
//   stop    (the worker's container exited) stops the project's containers; volumes and containers stay,
//           so a resume finds its data.
//   remove  (`finish-worker`, `prune`) removes the project's containers, volumes and networks.
// Stop and remove use plain `docker` filtered by compose's project label, so they need neither the compose
// file nor the generated override (which lives only for one launch).

import {
  COMPOSE_PROJECT_LABEL,
  SERVICES_PROJECT_LABEL,
  SERVICES_WAIT_SECONDS,
  WORKER_SERVICES_KEY,
  checkWorkerServices,
  composeConfigArgs,
  composeFilesIn,
  composeUpArgs,
  composeVersionProblem,
  servicesNetworkName,
  servicesOriginNote,
  servicesOverrideYaml,
  servicesProjectName,
  servicesProjectPrefix,
} from "./worker-runtime.js";
import type { DockerRun } from "./worker-prune.js";

export interface StartServicesRequest {
  /** The main checkout: the compose file is always read from here (never from the worker's branch). */
  mainRoot: string;
  workerName: string;
  /** The parsed `worker_services` (non-empty). */
  services: readonly string[];
  /** `projectLabelFor(mainRoot)`: labels every started service container. */
  projectLabel: string;
  /** Writes the generated override and returns its path. */
  writeOverride: (yaml: string) => string;
  exists?: (p: string) => boolean;
  waitSeconds?: number;
}

export type StartServicesOutcome =
  | {
      ok: true;
      project: string;
      network: string;
      services: string[];
      files: string[];
      overrideFile: string;
      /** The line the launcher prints: the services use the main checkout's compose file. */
      note: string;
    }
  | {
      ok: false;
      /** Why the launch is refused, without the `maestro worker:` prefix. */
      message: string;
      /** True when something had been started and was stopped again. */
      stopped: boolean;
    };

/** The first line of a failed call's error, for a message. */
function firstLine(r: { error?: string; stderr: string; status: number | null }): string {
  return (
    String(r.error || r.stderr || `exit ${r.status}`)
      .trim()
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .pop() ?? `exit ${r.status}`
  );
}

function linesOf(stdout: string): string[] {
  return String(stdout)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

/** Which started services are not running and healthy, from `docker ps` (best effort; [] when unreadable). */
function unhealthyServices(docker: DockerRun, project: string): string[] {
  const r = docker([
    "ps",
    "-a",
    "--filter",
    `label=${COMPOSE_PROJECT_LABEL}=${project}`,
    "--format",
    '{{.Label "com.docker.compose.service"}}|{{.State}}|{{.Status}}',
  ]);
  if (r.error || r.status !== 0) return [];
  return linesOf(r.stdout)
    .map((l) => l.split("|"))
    .filter(([, state, status]) => state !== "running" || /unhealthy|starting/.test(status ?? ""))
    .map(([svc, , status]) => `${svc} (${status})`);
}

/**
 * Starts the worker's services and waits for them to be healthy (or running, for a service without a
 * health check). On launch and on resume: `up` starts the stopped containers again with their volumes.
 */
export function startWorkerServices(docker: DockerRun, req: StartServicesRequest): StartServicesOutcome {
  const project = servicesProjectName(req.mainRoot, req.workerName);
  const network = servicesNetworkName(project);
  const version = docker(["compose", "version", "--short"]);
  const versionProblem = composeVersionProblem(version.error ? null : version.status, version.stdout);
  if (versionProblem)
    return { ok: false, message: `${WORKER_SERVICES_KEY} is set but ${versionProblem}`, stopped: false };
  const files = composeFilesIn(req.mainRoot, req.exists);
  if (!files.length)
    return {
      ok: false,
      message: `${WORKER_SERVICES_KEY} is set but the main checkout ${req.mainRoot} has no compose file (compose.yaml, compose.yml, docker-compose.yaml or docker-compose.yml)`,
      stopped: false,
    };
  const config = docker(composeConfigArgs(req.mainRoot, project, files));
  if (config.error || config.status !== 0)
    return {
      ok: false,
      message: `${WORKER_SERVICES_KEY}: docker compose could not read ${files[0]}: ${firstLine(config)}`,
      stopped: false,
    };
  const check = checkWorkerServices(req.services, config.stdout, project, files[0]);
  if (!check.ok) return { ok: false, message: check.message, stopped: false };
  const overrideFile = req.writeOverride(
    servicesOverrideYaml(check.plan, { project, projectLabel: req.projectLabel, workerName: req.workerName })
  );
  const waitSeconds = req.waitSeconds ?? SERVICES_WAIT_SECONDS;
  const up = docker(composeUpArgs(req.mainRoot, project, files, overrideFile, check.plan.services, waitSeconds));
  if (up.error || up.status !== 0) {
    const bad = unhealthyServices(docker, project);
    const stop = stopWorkerServices(docker, project);
    const what = bad.length
      ? `${bad.length > 1 ? "services" : "service"} ${bad.join(", ")} never became healthy within ${waitSeconds}s`
      : `the services ${check.plan.services.join(", ")} did not start: ${firstLine(up)}`;
    return {
      ok: false,
      message: `${WORKER_SERVICES_KEY}: ${what}; ${stop.ok ? "stopped what was started (their data is kept)" : `could not stop them: ${stop.reason}`}`,
      stopped: stop.ok,
    };
  }
  return {
    ok: true,
    project,
    network,
    services: check.plan.services,
    files,
    overrideFile,
    note: servicesOriginNote(check.plan.services, files),
  };
}

/** One launcher step between the services' start and `docker run`, with the words a refusal names it by. */
export type ServicesHeldStep = readonly [label: string, run: () => void];

/**
 * Runs the launcher's steps between the services' start and `docker run` (the run-args build, the
 * add-worker record, the mount point), launch and resume alike. When one throws while services run, they
 * are stopped (their data kept) and the refusal says which step failed and that they were stopped; the
 * later steps do not run. Without services (`project` null) a throw goes on to the caller unchanged, so a
 * launch without `worker_services` fails exactly as before.
 */
export function runStepsHoldingServices(
  docker: DockerRun,
  project: string | null,
  steps: readonly ServicesHeldStep[]
): { ok: true } | { ok: false; message: string } {
  for (const [label, run] of steps) {
    try {
      run();
    } catch (err) {
      if (project === null) throw err;
      const why = String((err as Error)?.message ?? err).split("\n")[0];
      const stop = stopWorkerServices(docker, project);
      return {
        ok: false,
        message:
          `the worker was not started: ${label} failed (${why}); ` +
          (stop.ok
            ? `stopped the services of ${project} (their data is kept)`
            : `could not stop the services of ${project}: ${stop.reason}`),
      };
    }
  }
  return { ok: true };
}

/** The ids of the project's containers (`running` only, or all), or null with why when docker failed. */
function projectContainers(
  docker: DockerRun,
  project: string,
  all: boolean
): { ids: string[] } | { ids: null; reason: string } {
  const r = docker(["ps", ...(all ? ["-a"] : []), "-q", "--filter", `label=${COMPOSE_PROJECT_LABEL}=${project}`]);
  if (r.error || r.status !== 0) return { ids: null, reason: firstLine(r) };
  return { ids: linesOf(r.stdout) };
}

/** Stops the project's running containers, keeping containers and volumes (a normal worker exit). */
export function stopWorkerServices(
  docker: DockerRun,
  project: string
): { ok: true; stopped: number } | { ok: false; reason: string } {
  const running = projectContainers(docker, project, false);
  if (running.ids === null) return { ok: false, reason: running.reason };
  if (!running.ids.length) return { ok: true, stopped: 0 };
  const r = docker(["stop", ...running.ids]);
  if (r.error || r.status !== 0) return { ok: false, reason: firstLine(r) };
  return { ok: true, stopped: running.ids.length };
}

export interface RemoveServicesOutcome {
  /** False when docker could not be asked (nothing is known about the project). */
  ok: boolean;
  /** What was found and removed. */
  containers: number;
  volumes: number;
  networks: number;
  /** The first failure, when one happened. */
  reason?: string;
}

/** Removes the project's containers (stopping them), volumes and networks: the worker's data is gone. */
export function removeWorkerServices(docker: DockerRun, project: string): RemoveServicesOutcome {
  const out: RemoveServicesOutcome = { ok: true, containers: 0, volumes: 0, networks: 0 };
  const filter = ["--filter", `label=${COMPOSE_PROJECT_LABEL}=${project}`];
  const fail = (reason: string) => {
    out.ok = false;
    out.reason ??= reason;
  };
  const containers = projectContainers(docker, project, true);
  if (containers.ids === null) {
    fail(containers.reason);
    return out;
  }
  if (containers.ids.length) {
    const r = docker(["rm", "-f", "-v", ...containers.ids]);
    if (r.error || r.status !== 0) fail(firstLine(r));
    else out.containers = containers.ids.length;
  }
  for (const kind of ["volume", "network"] as const) {
    const ls = docker([kind, "ls", "-q", ...filter]);
    if (ls.error || ls.status !== 0) {
      fail(firstLine(ls));
      continue;
    }
    const ids = linesOf(ls.stdout);
    if (!ids.length) continue;
    const rm = docker([kind, "rm", ...ids]);
    if (rm.error || rm.status !== 0) fail(firstLine(rm));
    else if (kind === "volume") out.volumes = ids.length;
    else out.networks = ids.length;
  }
  return out;
}

/** One line for a removal, or "" when nothing was there. */
export function formatServicesRemoval(project: string, r: RemoveServicesOutcome): string {
  const parts = [
    r.containers ? `${r.containers} container${r.containers > 1 ? "s" : ""}` : "",
    r.volumes ? `${r.volumes} volume${r.volumes > 1 ? "s" : ""}` : "",
    r.networks ? `${r.networks} network${r.networks > 1 ? "s" : ""}` : "",
  ].filter(Boolean);
  const done = parts.length ? `removed the services of ${project} (${parts.join(", ")})` : "";
  if (r.ok) return done ? `${done}\n` : "";
  return `${done ? `${done}; ` : ""}could not remove the services of ${project}: ${r.reason}\n`;
}

export interface PruneServicesRequest {
  /** The main checkout: only this project's service projects (`servicesProjectPrefix`) are looked at. */
  mainRoot: string;
  /** The workers still on record (unfinished, in any epic): their projects are kept. */
  recordedWorkers: readonly string[];
  dryRun: boolean;
  /**
   * Whether a failed docker query is reported (exit 1). The launcher passes true only when `worker_services`
   * is set, so a project that never used services prunes, and prints, exactly as before.
   */
  reportUnreadable: boolean;
}

export interface PruneServicesOutcome {
  /** Empty when no service project of this project exists, so prune prints exactly what it did before. */
  stdout: string;
  exitCode: 0 | 1;
}

/** Every compose project name docker knows that starts with `prefix`, from containers, volumes and networks. */
function serviceProjects(docker: DockerRun, prefix: string): { names: string[] } | { names: null; reason: string } {
  const names = new Set<string>();
  const queries: string[][] = [
    ["ps", "-a", "--filter", `label=${COMPOSE_PROJECT_LABEL}`, "--format", `{{.Label "${COMPOSE_PROJECT_LABEL}"}}`],
    ["volume", "ls", "--filter", `label=${COMPOSE_PROJECT_LABEL}`, "--format", `{{.Label "${COMPOSE_PROJECT_LABEL}"}}`],
    [
      "network",
      "ls",
      "--filter",
      `label=${COMPOSE_PROJECT_LABEL}`,
      "--format",
      `{{.Label "${COMPOSE_PROJECT_LABEL}"}}`,
    ],
  ];
  for (const q of queries) {
    const r = docker(q);
    if (r.error || r.status !== 0) return { names: null, reason: firstLine(r) };
    for (const n of linesOf(r.stdout)) if (n.startsWith(prefix)) names.add(n);
  }
  return { names: [...names].sort() };
}

/**
 * `prune`: removes the service projects whose worker is no longer recorded (stopping them if they still
 * run). A project whose worker container still runs is kept even without a record. Prints nothing when
 * this project has no service project at all.
 */
export function pruneWorkerServices(docker: DockerRun, req: PruneServicesRequest): PruneServicesOutcome {
  const prefix = servicesProjectPrefix(req.mainRoot);
  const found = serviceProjects(docker, prefix);
  if (found.names === null)
    return req.reportUnreadable
      ? { stdout: `could not list worker service projects: ${found.reason}\n`, exitCode: 1 }
      : { stdout: "", exitCode: 0 };
  if (!found.names.length) return { stdout: "", exitCode: 0 };
  const kept = new Set(req.recordedWorkers.map((w) => servicesProjectName(req.mainRoot, w)));
  let stdout = "";
  let exitCode: 0 | 1 = 0;
  for (const project of found.names) {
    if (kept.has(project)) {
      stdout += `kept the services of ${project} (its worker is recorded)\n`;
      continue;
    }
    const worker = docker(["ps", "-q", "--filter", `label=${SERVICES_PROJECT_LABEL}=${project}`]);
    if (worker.error || worker.status !== 0) {
      stdout += `kept the services of ${project}: could not tell whether its worker runs (${firstLine(worker)})\n`;
      exitCode = 1;
      continue;
    }
    if (linesOf(worker.stdout).length) {
      stdout += `kept the services of ${project} (its worker container still runs)\n`;
      continue;
    }
    if (req.dryRun) {
      stdout += `would remove the services of ${project} (no recorded worker)\n`;
      continue;
    }
    const r = removeWorkerServices(docker, project);
    stdout += formatServicesRemoval(project, r) || `removed the services of ${project}\n`;
    if (!r.ok) exitCode = 1;
  }
  return { stdout, exitCode };
}
