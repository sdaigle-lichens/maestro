// Runs in every vitest worker before any test module is imported.
//
// `src/core` computes its global-store paths (`~/.claude/maestro-*.sqlite`, the user skills and
// plugin caches) from `os.homedir()` at module load, so a test that does not pass an explicit
// db path reads and writes the developer's real `~/.claude` — and fails with "unable to open
// database file" in a sandbox that forbids it. Pointing HOME at a throwaway directory here, before
// the imports, keeps every such default inside the test run. Spawned scripts inherit it too.
// CLAUDE_CODE_SESSION_ID is deleted so a test never resolves the developer's own session.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll } from "vitest";
import { rememberSandboxMarker } from "./helpers/sandbox-skip.js";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-test-home-"));
process.env.HOME = home;
process.env.USERPROFILE = home;
delete process.env.CLAUDE_CODE_SESSION_ID;
// 420: the sandbox marker (SANDBOX_RUNTIME=1) is read once for the sandbox skip helper, then removed, so no test module
// and no script a test spawns behaves differently inside the sandbox. Only the helper's skips depend on it.
rememberSandboxMarker(process.env);
// 220: nor what a caller's Docker worker or session exports (the merge command printed by `done` starts
// with CLAUDE_PROJECT_DIR=...). Tests that build an environment by hand from process.env inherit nothing
// of it; one that needs a value sets it on purpose. pinnedEnv does the same for its own callers.
delete process.env.CLAUDE_CODE_CHILD_SESSION;
delete process.env.CLAUDE_PROJECT_DIR;
for (const key of Object.keys(process.env)) if (key.startsWith("MAESTRO_WORKER_")) delete process.env[key];
// The SubagentStop hook waits up to 3 s for an agent's hand-back to be flushed to its transcript, and
// a stop with no hand-back (an interim stop) always spends all of it. The tests that write the whole
// transcript up front do not need the wait; the two that exercise it unset this around the hook run.
process.env.MAESTRO_HANDBACK_WAIT_MS = "0";

// Vitest workers are not guaranteed to fire `process.on("exit")`, which used to leave one
// `maestro-test-home-*` directory behind per test file. `afterAll` runs once per test file, which
// is exactly the lifetime of this directory.
afterAll(() => {
  try {
    fs.rmSync(home, { recursive: true, force: true });
  } catch {
    /* best effort */
  }
});
