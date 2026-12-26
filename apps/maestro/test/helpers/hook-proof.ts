// `406`: the proof that Maestro's hooks run in a Docker worker, for tests whose subject is what the start step or
// an approval command answers once that proof is there. The checks themselves run for real: the mark is written by
// the product's own writer and the tool-call line has the session log's shape. Only /proc is faked (proc-shim.cjs).

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { SESSION_LOG_NAME } from "../../src/core/session-paths.js";
import { writeStartMark } from "../../src/core/worker-hook-proof.js";

const SHIM = path.join(__dirname, "proc-shim.cjs");

/** The session the proof belongs to when a test names none. */
export const PROOF_SESSION = "sess406proof";

export interface HookProofOptions {
  /** Write the start mark (default true). */
  mark?: boolean;
  /** Age of the newest tool-call line in ms, or null for no line (default 0). */
  toolCallAge?: number | null;
}

/**
 * Leave the proof under `root` and return the environment a container run needs for it. Call it again for a run
 * more than two minutes later: the tool-call line goes stale on purpose.
 */
export function hookProofEnv(
  root: string,
  sid: string = PROOF_SESSION,
  { mark = true, toolCallAge = 0 }: HookProofOptions = {}
): Record<string, string> {
  const { CLAUDE } = createRequire(__filename)(SHIM) as { CLAUDE: number };
  const dir = path.join(root, ".claude", "maestro_sessions", sid);
  fs.mkdirSync(dir, { recursive: true });
  const now = Date.now();
  if (mark) {
    const env = { MAESTRO_WORKER_RUNTIME: "docker" };
    // Older than any line below it, as in a session that has been working for a while.
    if (!writeStartMark(dir, { env, parentPid: CLAUDE, now: () => now - 3_600_000 }))
      throw new Error("the start mark was not written");
  }
  if (toolCallAge !== null) {
    const line = { ts: new Date(now - toolCallAge).toISOString(), origin: "main", log: "Bash: test" };
    fs.appendFileSync(path.join(dir, SESSION_LOG_NAME), `${JSON.stringify(line)}\n`);
  }
  return { CLAUDE_CODE_SESSION_ID: sid, NODE_OPTIONS: `--require ${JSON.stringify(SHIM)}` };
}
