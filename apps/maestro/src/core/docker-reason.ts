// `331`: the ONE rule for which line of a failed `docker` call becomes the reason a message shows. Used by
// worker-prune.ts and worker-services.ts, so a prune and a compose service never name a docker failure
// differently.
//
// The rule: leave out the docker CLI's usage hint (`See 'docker run --help'.`), then take the LAST line that names an
// error (the word "error", any case), else the last line; when only hint lines are left, the last of them; with no
// text at all, `exit <status>`. Docker and compose print warnings and progress first (`WARN[0000] ... obsolete`,
// `time=... level=warning`, pull progress) and the error they stop on last; the docker CLI then adds a usage
// hint after its error (`docker: Error response from daemon: ...` then `See 'docker run --help'.`), so neither
// the first line nor the plain last line is the one that names what went wrong.
//
// No imports: it rides every bundle that carries a docker caller.

/** One failed docker call, as `DockerRun` returns it: `error` the spawn error, `status` null when it did not run. */
export interface DockerFailure {
  status: number | null;
  stderr: string;
  error?: string;
}

const NAMES_ERROR = /\berror\b/i;
/** The docker CLI's usage hint after its error: `See 'docker --help'.`, `See 'docker run --help'.` */
const USAGE_HINT = /^See '[^']*--help'\.?$/;

/** The line of a failed docker call that names its error (see the rule above), for a message. */
export function dockerFailureReason(r: DockerFailure): string {
  const lines = String(r.error || r.stderr || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const told = lines.filter((l) => !USAGE_HINT.test(l));
  return told.filter((l) => NAMES_ERROR.test(l)).pop() ?? told.pop() ?? lines.pop() ?? `exit ${r.status}`;
}
