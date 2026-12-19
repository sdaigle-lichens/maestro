// `287`, `368`: the pure half of a Docker worker's compose services (`worker_services` in maestro.json): the
// setting's shape, the services project name, the compose argument lists and version check, the check against
// `docker compose config`, the generated override and the origin note. No process is started here; the
// docker side (start, stop, remove, prune, with an injected runner) is worker-services.ts. The two names a
// worker container's `docker run` carries (`WORKER_SERVICES_ENV`, `SERVICES_PROJECT_LABEL`) stay in
// worker-runtime.ts beside `workerRunArgs`, so this module imports worker-runtime.ts and never the reverse.
// `fs`/`path`/`crypto` only, so the bundle runs under bare node.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PROJECT_LABEL, isJsonObject, workerProjectSegment } from "./worker-runtime.js";

/** `287`: the `maestro.json` key, as every refusal names it. */
export const WORKER_SERVICES_KEY = "worker_services";
/** `287`: the label on each started service container naming the worker it serves. */
export const SERVICES_WORKER_LABEL = "maestro.worker.name";
/** `287`: the compose label docker compose puts on every container, volume and network of a project. */
export const COMPOSE_PROJECT_LABEL = "com.docker.compose.project";
/** `287`: the key of the maestro-owned network in the generated override. */
export const SERVICES_NETWORK_KEY = "maestro_worker_net";
/** `287`: how long `up --wait` waits for the services to be healthy. */
export const SERVICES_WAIT_SECONDS = 180;
/**
 * `287`: the oldest compose that understands the override: the `!reset` YAML tag (removing the published
 * ports and a fixed network or volume name) arrived in docker compose 2.24.0.
 */
export const COMPOSE_MIN_VERSION: readonly [number, number] = [2, 24];
/** `287`: the compose files compose itself looks for in a project folder, in its order. */
export const COMPOSE_FILE_NAMES = ["compose.yaml", "compose.yml", "docker-compose.yaml", "docker-compose.yml"] as const;
export const COMPOSE_OVERRIDE_NAMES = [
  "compose.override.yaml",
  "compose.override.yml",
  "docker-compose.override.yaml",
  "docker-compose.override.yml",
] as const;

/** A compose service name: letters, digits, `_ . -`, starting with a letter or digit. */
const SERVICE_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

export type WorkerServicesParse = { ok: true; services: string[] } | { ok: false; message: string };

/**
 * `287`: the shape of `worker_services`: a list of compose service names. Absent (undefined or null) and an
 * empty list are "no services". Names are kept in order, de-duplicated. Every refusal names the setting and,
 * where there is one, the entry. Whether each name is a service of the compose file is `checkWorkerServices`.
 */
export function parseWorkerServices(value: unknown): WorkerServicesParse {
  if (value === undefined || value === null) return { ok: true, services: [] };
  const fix = `Fix ${WORKER_SERVICES_KEY} in .claude/maestro.json, for example ["postgres"].`;
  if (!Array.isArray(value))
    return {
      ok: false,
      message: `${WORKER_SERVICES_KEY} must be a list of service names from the compose file. ${fix}`,
    };
  const out: string[] = [];
  for (const n of value as unknown[]) {
    if (typeof n !== "string" || !SERVICE_NAME.test(n))
      return {
        ok: false,
        message: `${WORKER_SERVICES_KEY} entry ${JSON.stringify(n)} is not a compose service name (letters, digits and _ . -, starting with a letter or digit). ${fix}`,
      };
    if (!out.includes(n)) out.push(n);
  }
  return { ok: true, services: out };
}

/** `287`: lowercase letters, digits, `-` and `_` only (compose's project-name characters). */
function composeSafe(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
}

/**
 * `287`: the start of every services project name of this project: `maestro-svc-<project segment>-`, the
 * segment (`workerProjectSegment`, the folder name plus 8 hex of its path's hash) in compose's characters.
 * `prune` finds this project's service projects by it.
 */
export function servicesProjectPrefix(projectRoot: string): string {
  return `maestro-svc-${composeSafe(workerProjectSegment(projectRoot))}-`;
}

/**
 * `287`: the compose project name of ONE worker's services, the same at start, stop, resume, finish and
 * prune: the prefix, the worker name in compose's characters (at most 40), and 6 hex of the name's hash, so
 * two names that only differ by case or punctuation (`A.b`, `a-b`) never share a project.
 */
export function servicesProjectName(projectRoot: string, workerName: string): string {
  const hash = crypto.createHash("sha256").update(workerName).digest("hex").slice(0, 6);
  return `${servicesProjectPrefix(projectRoot)}${composeSafe(workerName).slice(0, 40)}-${hash}`;
}

/** `287`: the maestro-owned network a worker and its services share. */
export function servicesNetworkName(project: string): string {
  return `${project}-net`;
}

/**
 * `287`: the main checkout's compose file and its standard override, as compose itself would pick them
 * (the first of `COMPOSE_FILE_NAMES`, then the first of `COMPOSE_OVERRIDE_NAMES`), or [] for none. Always
 * the main checkout: a worker can edit files on its branch, and the host runs this file.
 */
export function composeFilesIn(mainRoot: string, exists: (p: string) => boolean = fs.existsSync): string[] {
  const base = COMPOSE_FILE_NAMES.map((n) => path.join(mainRoot, n)).find(exists);
  if (!base) return [];
  const over = COMPOSE_OVERRIDE_NAMES.map((n) => path.join(mainRoot, n)).find(exists);
  return over ? [base, over] : [base];
}

/** `287`: the `docker compose` arguments every project command starts with (without the leading `docker`). */
export function composeBaseArgs(mainRoot: string, project: string, files: readonly string[]): string[] {
  const args = ["compose", "--project-directory", mainRoot, "-p", project];
  for (const f of files) args.push("-f", f);
  return args;
}

/** `287`: reads the compose file as compose resolves it, with no daemon. */
export function composeConfigArgs(mainRoot: string, project: string, files: readonly string[]): string[] {
  return [...composeBaseArgs(mainRoot, project, files), "config", "--format", "json"];
}

/** `287`: starts (or starts again) the listed services and waits until they are healthy (or running). */
export function composeUpArgs(
  mainRoot: string,
  project: string,
  files: readonly string[],
  overrideFile: string,
  services: readonly string[],
  waitSeconds: number = SERVICES_WAIT_SECONDS
): string[] {
  return [
    ...composeBaseArgs(mainRoot, project, [...files, overrideFile]),
    "up",
    "--detach",
    "--wait",
    "--wait-timeout",
    String(waitSeconds),
    ...services,
  ];
}

/**
 * `287`: `docker compose version --short` -> null when it is 2.24 or later, else why not (compose v2 missing,
 * or too old for the override's `!reset`).
 */
export function composeVersionProblem(status: number | null, stdout: string): string | null {
  const text = String(stdout).trim();
  if (status !== 0 || !text)
    return "docker compose v2 is missing (`docker compose version` did not answer): install the Docker Compose plugin";
  const m = /^v?(\d+)\.(\d+)/.exec(text);
  if (!m)
    return `docker compose answered "${text.split("\n")[0]}", not a version: install the Docker Compose v2 plugin`;
  const [major, minor] = [Number(m[1]), Number(m[2])];
  const [needMajor, needMinor] = COMPOSE_MIN_VERSION;
  if (major < needMajor || (major === needMajor && minor < needMinor))
    return `docker compose ${text} is too old: ${WORKER_SERVICES_KEY} needs ${needMajor}.${needMinor} or later (the override removes published ports with !reset)`;
  return null;
}

/** `287`: what the launcher starts for one worker, read off the compose file's resolved config. */
export interface WorkerServicesPlan {
  /** The listed services, in order. */
  services: string[];
  /** The listed services plus everything they depend on: what `up` starts. */
  started: string[];
  /** For each listed service, the networks it already has (keys of the compose file's `networks`). */
  serviceNetworks: Record<string, string[]>;
  /** Every service of the compose file (each gets its published ports removed). */
  allServices: string[];
  /** Networks and volumes with a fixed `name:` that the override makes per project again. */
  fixedNetworks: string[];
  fixedVolumes: string[];
}

export type WorkerServicesCheck = { ok: true; plan: WorkerServicesPlan } | { ok: false; message: string };

/**
 * `287`: checks `worker_services` against the compose file's resolved config (the JSON of
 * `docker compose config --format json`, read with `-p <project>`). Refused, naming the setting and the
 * service: a name that is not a service of the file, a started service (listed, or one a listed service
 * depends on) with `container_name` (it cannot run under two projects at once), a listed service with
 * `network_mode` (it cannot join the worker's network).
 */
export function checkWorkerServices(
  services: readonly string[],
  configJson: string,
  project: string,
  composeFile: string
): WorkerServicesCheck {
  let config: unknown;
  try {
    config = JSON.parse(configJson);
  } catch {
    return { ok: false, message: `${WORKER_SERVICES_KEY}: docker compose config of ${composeFile} is not JSON` };
  }
  const svcRaw = isJsonObject(config) && isJsonObject(config.services) ? config.services : {};
  const all = Object.keys(svcRaw);
  const unknown = services.filter((s) => !all.includes(s));
  if (unknown.length)
    return {
      ok: false,
      message: `${WORKER_SERVICES_KEY}: ${unknown.map((s) => `"${s}"`).join(", ")} ${unknown.length > 1 ? "are not services" : "is not a service"} of ${composeFile} (its services: ${all.join(", ") || "none"})`,
    };
  const svc = (name: string): Record<string, unknown> => {
    const s = svcRaw[name];
    return isJsonObject(s) ? s : {};
  };
  const depsOf = (name: string): string[] => {
    const d = svc(name).depends_on;
    if (Array.isArray(d)) return d.filter((x): x is string => typeof x === "string");
    return isJsonObject(d) ? Object.keys(d) : [];
  };
  const started: string[] = [];
  const neededBy = new Map<string, string>();
  const visit = (name: string, by: string | null) => {
    if (started.includes(name)) return;
    started.push(name);
    if (by) neededBy.set(name, by);
    for (const dep of depsOf(name)) visit(dep, by ?? name);
  };
  for (const s of services) visit(s, null);
  for (const s of started) {
    if (typeof svc(s).container_name === "string") {
      const by = neededBy.get(s);
      return {
        ok: false,
        message: `${WORKER_SERVICES_KEY}: service "${s}"${by ? ` (started because "${by}" depends on it)` : ""} sets container_name "${String(svc(s).container_name)}" in ${composeFile}, so it cannot run once per worker: remove container_name from it`,
      };
    }
  }
  for (const s of services) {
    if (typeof svc(s).network_mode === "string")
      return {
        ok: false,
        message: `${WORKER_SERVICES_KEY}: service "${s}" sets network_mode "${String(svc(s).network_mode)}" in ${composeFile}, so the worker's network cannot reach it`,
      };
  }
  const serviceNetworks: Record<string, string[]> = {};
  for (const s of services) {
    const n = svc(s).networks;
    serviceNetworks[s] = Array.isArray(n)
      ? n.filter((x): x is string => typeof x === "string")
      : isJsonObject(n)
        ? Object.keys(n)
        : ["default"];
  }
  const fixedOf = (key: "networks" | "volumes"): string[] => {
    const top = isJsonObject(config) && isJsonObject(config[key]) ? (config[key] as Record<string, unknown>) : {};
    return Object.entries(top)
      .filter(([k, v]) => {
        if (!isJsonObject(v) || v.external === true) return false;
        return typeof v.name === "string" && v.name !== `${project}_${k}`;
      })
      .map(([k]) => k)
      .filter((k) => k !== SERVICES_NETWORK_KEY);
  };
  return {
    ok: true,
    plan: {
      services: [...services],
      started,
      serviceNetworks,
      allServices: all,
      fixedNetworks: fixedOf("networks"),
      fixedVolumes: fixedOf("volumes"),
    },
  };
}

/** A YAML scalar: JSON's double-quoted strings are valid YAML. */
const yq = (s: string) => JSON.stringify(s);

/**
 * `287`: the override file maestro adds to the main checkout's compose file. It removes every service's
 * published ports (`ports: !reset []`, so two workers never clash on a host port), makes a network or volume
 * with a fixed `name:` per project again (`name: !reset null`; an `external` one is left shared), declares the
 * maestro-owned network, and attaches each listed service to it with its own name as alias (keeping the
 * networks it already has, `default` included). Every started service is labelled with the project's label
 * and the worker's name. Needs compose 2.24+ (`COMPOSE_MIN_VERSION`).
 */
export function servicesOverrideYaml(
  plan: WorkerServicesPlan,
  o: { project: string; projectLabel: string; workerName: string }
): string {
  const lines: string[] = [
    "# Generated by maestro (`287`) for one worker's services; never edited by hand.",
    "services:",
  ];
  for (const s of plan.allServices) {
    lines.push(`  ${yq(s)}:`, "    ports: !reset []");
    if (plan.services.includes(s)) {
      lines.push("    networks:");
      for (const n of plan.serviceNetworks[s] ?? []) lines.push(`      ${yq(n)}: {}`);
      lines.push(`      ${yq(SERVICES_NETWORK_KEY)}:`, `        aliases: [${yq(s)}]`);
    }
    if (plan.started.includes(s)) {
      lines.push("    labels:");
      lines.push(`      ${yq(PROJECT_LABEL)}: ${yq(o.projectLabel)}`);
      lines.push(`      ${yq(SERVICES_WORKER_LABEL)}: ${yq(o.workerName)}`);
    }
  }
  lines.push("networks:");
  for (const n of plan.fixedNetworks) lines.push(`  ${yq(n)}:`, "    name: !reset null");
  lines.push(`  ${yq(SERVICES_NETWORK_KEY)}:`, `    name: ${yq(servicesNetworkName(o.project))}`);
  if (plan.fixedVolumes.length) {
    lines.push("volumes:");
    for (const v of plan.fixedVolumes) lines.push(`  ${yq(v)}:`, "    name: !reset null");
  }
  return `${lines.join("\n")}\n`;
}

/** `287`: the launcher's line saying where the services come from (printed at every start). */
export function servicesOriginNote(services: readonly string[], files: readonly string[]): string {
  return (
    `maestro worker: services ${services.join(", ")} use the main checkout's compose file (${files.join(", ")}) and the files it mounts, ` +
    "so a branch that changes service setup is tested against the main checkout's version until it lands (or test it on the host)"
  );
}
