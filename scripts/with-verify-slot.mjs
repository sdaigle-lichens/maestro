// `node scripts/with-verify-slot.mjs <command...>` — run a command once a machine-wide "verify slot"
// is free. Dev-only; never shipped (it lives outside plugins/).
//
// Several workers verify at once on one machine, and the test suite is CPU and process-spawn bound
// (it runs thousands of git and node children), so two full runs side by side slow each other past
// vitest's 5 s default timeout. Instead of raising timeouts, full test runs queue for a slot, so
// each one runs at the machine's full speed. Total throughput is the same; failures from contention
// are gone.
//
// A slot is a directory under the OS temp dir (shared by every checkout and worktree). The holder
// touches it every few seconds; a slot nobody has touched for STALE_MS belongs to a killed run and is
// taken over. MAESTRO_VERIFY_SLOTS (default 1) sets how many runs may go at once; MAESTRO_VERIFY_SLOTS=0
// turns the queue off.

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const STALE_MS = 30_000;
const TOUCH_MS = 5_000;
const POLL_MS = 2_000;

const slots = Number(process.env.MAESTRO_VERIFY_SLOTS ?? 1);
const [cmd, ...args] = process.argv.slice(2);
if (!cmd) {
  process.stderr.write("usage: with-verify-slot.mjs <command> [args...]\n");
  process.exit(2);
}

const base = path.join(os.tmpdir(), "maestro-verify-slots");

function tryTake() {
  fs.mkdirSync(base, { recursive: true });
  for (let i = 0; i < slots; i++) {
    const dir = path.join(base, `slot-${i}`);
    try {
      fs.mkdirSync(dir);
      return dir;
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
      try {
        if (Date.now() - fs.statSync(dir).mtimeMs > STALE_MS) {
          fs.rmSync(dir, { recursive: true, force: true });
          fs.mkdirSync(dir);
          return dir;
        }
      } catch {
        /* lost a race for the stale slot: try the next one */
      }
    }
  }
  return null;
}

let dir = null;
if (slots > 0) {
  let announced = false;
  for (;;) {
    try {
      dir = tryTake();
    } catch (err) {
      // A temp dir we cannot write to cannot coordinate anything: run unqueued rather than block.
      process.stderr.write(`verify slot: not queuing (${err.message})\n`);
      break;
    }
    if (dir) break;
    if (!announced) process.stderr.write("verify slot: another full run is using the machine, waiting for it...\n");
    announced = true;
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

const release = () => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
};
const beat = dir
  ? setInterval(() => {
      const now = new Date();
      try {
        fs.utimesSync(dir, now, now);
      } catch {
        /* released */
      }
    }, TOUCH_MS)
  : null;

// 220: inside a Docker worker's container turbo is run with no daemon, no telemetry or update check
// and plain streamed output: a container has no TTY for its terminal UI and no use for a background
// daemon that outlives the run (a daemon holding the output pipe keeps a non-interactive caller
// waiting). The hang itself was not reproduced; these are the inputs a headless container can change.
const inContainer = (process.env.MAESTRO_WORKER_RUNTIME ?? "").trim().toLowerCase() === "docker";
const env = inContainer
  ? {
      TURBO_DAEMON: "false",
      TURBO_TELEMETRY_DISABLED: "1",
      TURBO_NO_UPDATE_NOTIFIER: "1",
      TURBO_UI: "false",
      DO_NOT_TRACK: "1",
      ...process.env,
    }
  : process.env;
const child = spawn(cmd, args, { stdio: "inherit", env });
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => child.kill(sig));
child.on("close", (code, signal) => {
  if (beat) clearInterval(beat);
  release();
  process.exit(code ?? (signal ? 1 : 0));
});
child.on("error", (err) => {
  if (beat) clearInterval(beat);
  release();
  process.stderr.write(`${err.message}\n`);
  process.exit(127);
});
