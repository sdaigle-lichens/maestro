// Environment pinning for tests that spawn the real scripts.
//
// An ambient variable that changes where a spawned process reads or writes must be set or deleted
// by the test, never inherited: HOME decides which ~/.claude sqlite stores a script opens, and
// CLAUDE_CODE_SESSION_ID decides which per-session directory a hook writes into.
//
// 220: the same holds for what a caller's session or Docker worker exports (MAESTRO_WORKER_*,
// CLAUDE_CODE_CHILD_SESSION, CLAUDE_PROJECT_DIR, which the printed merge command also sets), and for
// the git identity: HOME points at a temporary folder, so the user's identity is not read, and
// Turborepo's strict env mode drops GIT_AUTHOR_* / GIT_COMMITTER_*. A test that wants one of these
// passes it in extra; otherwise it is scrubbed (identity: fixed to a test identity).

/** The fixed identity spawned git commits as when a test does not choose one. */
export const TEST_GIT_IDENTITY: Record<string, string> = {
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@t",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@t",
};

/** Variables a caller's session exports that no spawned script may inherit by accident. */
// 306: SANDBOX_RUNTIME=1 (set in every sandboxed Bash command) makes a missing ~/.claude/settings.json
// count as hidden, so a test run inside the sandbox must not differ from one run outside it.
const SCRUBBED = ["CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_CHILD_SESSION", "CLAUDE_PROJECT_DIR", "SANDBOX_RUNTIME"];

export function pinnedEnv(home: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, ...extra };
  for (const key of SCRUBBED) if (!(key in extra)) delete env[key];
  // 179: a containerized worker runs with MAESTRO_WORKER_RUNTIME=docker, plus _BASE, _BRANCH and the
  // rest of the family; a test must not inherit any of them.
  for (const key of Object.keys(env)) if (key.startsWith("MAESTRO_WORKER_") && !(key in extra)) delete env[key];
  // 311: the session's GUARDRAILS_PNPM_STORE switches on the sandboxed-install notice; a test that wants
  // the notice passes it in extra, every other spawned script gets today's text.
  if (!("GUARDRAILS_PNPM_STORE" in extra)) delete env.GUARDRAILS_PNPM_STORE;
  // 329: a Docker worker whose host has an approvals folder runs with MAESTRO_APPROVALS_DIR (`177`) pointing at
  // the read-only mount, so an inherited one moved every spawned guard's approvals folder away from the test's
  // HOME and the guard-once-321 approval denials never happened in such a container.
  if (!("MAESTRO_APPROVALS_DIR" in extra)) delete env.MAESTRO_APPROVALS_DIR;
  for (const [key, value] of Object.entries(TEST_GIT_IDENTITY)) if (!(key in extra)) env[key] = value;
  return env;
}
