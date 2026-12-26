// `407`: the one reading of the Docker worker marker. The launcher sets `MAESTRO_WORKER_RUNTIME=docker` on the
// container (worker-runtime.ts); every check of whether this session is a Docker worker calls `isContainerWorker`,
// so a value such as `Docker` or ` docker ` never makes a session a worker to some guards and a host to others.
// Trimmed and lower-cased: `docker`, `Docker` and ` docker ` are a worker; unset, empty and `host` are not.
//
// Imports nothing, so every bundle can carry it. A script that is self-contained on purpose keeps its own copy
// with this same reading (the secret guard; the ref guard hook below, which runs without node).

export const WORKER_RUNTIME_ENV = "MAESTRO_WORKER_RUNTIME";

/** True inside a Docker worker. */
export function isContainerWorker(env: Record<string, string | undefined> = process.env): boolean {
  return env[WORKER_RUNTIME_ENV]?.trim().toLowerCase() === "docker";
}

/**
 * The same reading in POSIX sh, for a hook git runs without node (`refGuardScript`): lines that exit 0 (after
 * draining stdin) unless the session is a Docker worker. Leading and trailing white space is dropped and the word
 * is matched without regard to case, as `isContainerWorker` does.
 */
export function shExitUnlessContainerWorker(): string {
  return [
    `maestro_runtime="${"$"}{${WORKER_RUNTIME_ENV}-}"`,
    'while :; do case "$maestro_runtime" in [[:space:]]*) maestro_runtime="${maestro_runtime#?}" ;; *) break ;; esac; done',
    'while :; do case "$maestro_runtime" in *[[:space:]]) maestro_runtime="${maestro_runtime%?}" ;; *) break ;; esac; done',
    'case "$maestro_runtime" in',
    "  [Dd][Oo][Cc][Kk][Ee][Rr]) ;;",
    "  *)",
    "    cat >/dev/null",
    "    exit 0",
    "    ;;",
    "esac",
  ].join("\n");
}
