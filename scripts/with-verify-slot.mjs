// `node scripts/with-verify-slot.mjs <command...>` — run a command once this machine's "verify slot"
// is free. Dev-only; never shipped (it lives outside plugins/).
//
// Several workers verify at once on one machine, and the test suite is CPU and process-spawn bound
// (it runs thousands of git and node children), so two full runs side by side slow each other past
// vitest's 5 s default timeout. Full test runs therefore take turns: the host terminal, sandboxed host
// sessions, linked worktrees and worker containers (`295`).
//
// The queue is `<main checkout>/.claude/logs/verify-slots/`: git-ignored, found from this file's own
// checkout, and mounted writable in every worker container. Never the temp dir: callers do not share one.
//
//   slot-<i>/<token>.json         the turn. One file, named after its owner's random token.
//   checkout-<hash>/<token>.json  one per run going OR waiting from that checkout.
//
// - A turn is taken by renaming a ready-made folder onto `slot-<i>`: the rename fails unless the target
//   is absent or empty, so exactly one caller wins and a turn is never without its owner's file.
// - The owner re-dates its own file every few seconds. A waiter only asks "did it change while I
//   watched?", for one stale window of the waiter's own time: it never compares a date with a clock,
//   and never uses process ids, which mean nothing between a container and the host.
// - Takeover deletes the dead owner's file by name, and release and heartbeat also name their own file,
//   so none of them can touch a newer owner's turn.
//
// Workers can write this folder, so nothing read from it is run or trusted, a symbolic link in its
// place is refused, and a holder's details are printed only as one bounded line.
//
// MAESTRO_VERIFY_SLOTS (default 1) sets how many runs may go at once; 0 turns the queue off.
// MAESTRO_VERIFY_REFUSE_DUPLICATE=1 (set by the `just` recipes only) refuses a second run from a
// checkout that has one going or waiting. Without it the second run waits: `merge` calls `pnpm verify`
// and would report a refusal as failed tests.
// MAESTRO_VERIFY_NOTICE (set by the `just` recipes) names a fifo that also gets the status lines,
// because those recipes send stderr to a log file.
//
// Every run whose command starts is recorded, queued or not, as one line of
// `<main checkout>/.claude/logs/verify-runs.jsonl` (`verify-runs.mjs`, 299): beside the queue folder,
// never in it, so MAESTRO_VERIFY_SLOTS=0 still leaves that folder alone. The line is written after the
// turn is released, and a failure to measure or write it only prints a notice.

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { appendRun, isPlainDir, mainCheckout as mainOf, measure, oneLine } from "./verify-runs.mjs";

// Stale window, heartbeat, poll. The override is for tests only: callers that disagree on these would
// take each other's turns.
const [STALE_MS, TOUCH_MS, POLL_MS] = (process.env.MAESTRO_VERIFY_TEST_TIMINGS ?? "30000,5000,2000")
  .split(",")
  .map(Number);
const REFUSED = 75; // EX_TEMPFAIL
// The file whose presence marks a Docker container. The override is for tests only: a suite that itself runs in
// a container still needs a run recorded as "host".
const dockerMarker = process.env.MAESTRO_VERIFY_TEST_DOCKERENV || "/.dockerenv";

const slots = Number(process.env.MAESTRO_VERIFY_SLOTS ?? 1);
const refuseDuplicate = process.env.MAESTRO_VERIFY_REFUSE_DUPLICATE === "1";
const [cmd, ...args] = process.argv.slice(2);
if (!cmd) {
  process.stderr.write("usage: with-verify-slot.mjs <command> [args...]\n");
  process.exit(2);
}

const began = performance.now();
const checkout = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const turnName = `${crypto.randomBytes(12).toString("hex")}.json`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A status line: to stderr, and to the fifo of the `just` recipe that hides stderr in a log. */
function notice(text) {
  const line = `verify slot: ${text}\n`;
  process.stderr.write(line);
  const fifo = process.env.MAESTRO_VERIFY_NOTICE;
  if (!fifo) return;
  try {
    const fd = fs.openSync(fifo, fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_NONBLOCK);
    try {
      fs.writeSync(fd, line);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    /* nobody is reading it: stderr has the line */
  }
}

// How this run was queued, for its line in the log: "alone" is the only one that cannot have overlapped.
let queueState = slots > 0 ? (slots === 1 ? "alone" : `${slots} slots`) : "off";

const unqueued = (reason) => {
  if (queueState === "alone") queueState = "not queued";
  notice(`this run is NOT queued, it may compete with another full run: ${oneLine(reason, 300)}`);
};

const mainCheckout = () => mainOf(checkout);

function openQueue() {
  const logs = path.join(mainCheckout(), ".claude", "logs");
  if (!isPlainDir(logs)) fs.mkdirSync(logs, { recursive: true });
  const dir = path.join(logs, "verify-slots");
  if (!isPlainDir(dir)) fs.mkdirSync(dir, { recursive: true });
  isPlainDir(dir);
  return dir;
}

/** The files in a slot or checkout folder with their dates, or null when it is absent or empty. */
function look(dir) {
  isPlainDir(queue);
  if (!isPlainDir(dir)) return null;
  const files = new Map();
  try {
    for (const name of fs.readdirSync(dir).sort()) {
      const st = fs.lstatSync(path.join(dir, name), { throwIfNoEntry: false });
      if (st) files.set(name, st.mtimeMs);
    }
  } catch (err) {
    if (err.code !== "ENOENT") throw err; // released meanwhile
  }
  return files.size > 0 ? files : null;
}

const details = () => JSON.stringify({ checkout, since: new Date().toISOString() });

/** Put our file in `dir`, only if `dir` is absent or empty. Returns the file, or null when it is taken. */
function takeEmpty(dir) {
  const fresh = path.join(queue, `new-${crypto.randomBytes(6).toString("hex")}`);
  fs.mkdirSync(fresh, { recursive: true });
  try {
    fs.writeFileSync(path.join(fresh, turnName), details());
    fs.renameSync(fresh, dir);
    return path.join(dir, turnName);
  } catch (err) {
    fs.rmSync(fresh, { recursive: true, force: true });
    if (err.code === "ENOTEMPTY" || err.code === "EEXIST") return null;
    throw err;
  }
}

/** Put our file in `dir` beside any others (a waiting run of the same checkout). */
function join(dir) {
  for (let tries = 0; ; tries++) {
    if (!isPlainDir(dir)) fs.mkdirSync(dir, { recursive: true });
    try {
      const file = path.join(dir, turnName);
      fs.writeFileSync(file, details(), { flag: "wx" });
      return file;
    } catch (err) {
      // Another run of this checkout ended and removed the folder between the two calls.
      if (err.code !== "ENOENT" || tries >= 20) throw err;
    }
  }
}

function unlinkIfThere(file) {
  try {
    fs.unlinkSync(file);
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
}

/** Drop the files of dead runs, by the names that were watched. */
function clear(dir, files) {
  for (const name of files.keys()) unlinkIfThere(path.join(dir, name));
}

/**
 * Counts how long one folder's files have not changed while we watched. Each gap counts for at most two
 * polls, so a watcher that was itself paused (a sleeping laptop, a starved machine) judges nobody dead.
 */
function watcher() {
  let key;
  let still = 0;
  let last = 0;
  return (files) => {
    const now = performance.now();
    const next = JSON.stringify([...files]);
    still = next === key ? still + Math.min(now - last, 2 * POLL_MS) : 0;
    key = next;
    last = now;
    return still;
  };
}

/** Who a folder's files belong to: one bounded line with a path and a time, whatever the file holds. */
function describe(dir, files) {
  const name = [...files.keys()].find((n) => /^[0-9a-f]{24}\.json$/.test(n));
  try {
    const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
    const fd = fs.openSync(path.join(dir, name), O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
    try {
      if (!fs.fstatSync(fd).isFile()) throw new Error("not a file");
      const buf = Buffer.alloc(4096);
      const held = JSON.parse(buf.toString("utf8", 0, fs.readSync(fd, buf, 0, buf.length, 0)));
      if (typeof held.checkout !== "string" || !path.isAbsolute(held.checkout)) throw new Error("no path");
      const since = new Date(held.since);
      const when = since.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZoneName: "short",
      });
      return `${oneLine(held.checkout)}, since ${Number.isNaN(since.getTime()) ? "an unknown time" : when}`;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return "an unknown checkout, since an unknown time";
  }
}

let queue = null;
let turn = null; // our file in slot-<i>
let record = null; // our file in checkout-<hash>
let child = null;
const slotDir = (i) => path.join(queue, `slot-${i}`);
const slotWatchers = slots > 0 ? Array.from({ length: slots }, watcher) : [];

const beat = setInterval(() => {
  const now = new Date();
  for (const file of [record, turn]) {
    if (!file) continue;
    try {
      fs.lutimesSync(file, now, now);
    } catch (err) {
      if (err.code !== "ENOENT" || file !== turn) continue;
      turn = null;
      queueState = "lost its turn";
      unqueued("it lost its turn, because its heartbeat stopped for too long");
    }
  }
}, TOUCH_MS);
beat.unref();

function release() {
  clearInterval(beat);
  for (const file of [turn, record]) {
    if (!file) continue;
    try {
      unlinkIfThere(file);
      fs.rmdirSync(path.dirname(file)); // only ever removes an empty folder
    } catch {
      /* somebody else's file is in it, or the folder is gone */
    }
  }
  turn = record = null;
}

for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.on(sig, () => {
    if (child) return child.kill(sig);
    release();
    process.removeAllListeners(sig);
    process.kill(process.pid, sig);
  });

/** Record this run for its checkout. False when it is refused: another one is going or waiting. */
async function enlist(dir) {
  if (!refuseDuplicate) {
    record = join(dir);
    return true;
  }
  const watch = watcher();
  let first = null;
  for (;;) {
    const files = look(dir);
    if (!files) {
      record = takeEmpty(dir);
      if (record) return true;
      first ??= new Map(); // whoever beat us to it has just started, so it is alive
      continue;
    }
    if (!first) {
      first = files;
      notice("this checkout has a record of another full run, checking that it is still alive...");
    }
    // A date that moved, or a file that appeared, while we watched: a live run.
    const alive = [...files].find(([name, mtime]) => first.get(name) !== mtime);
    if (alive) {
      const who = describe(dir, new Map([alive]));
      process.stderr.write(
        `verify slot: refused, a full run is already going or waiting in this checkout (${who}): wait for the first, do not start another\n`
      );
      return false;
    }
    // A killed run left its turn too: watch both at once, so that they cost one stale window, not two.
    slotWatchers.forEach((watchSlot, i) => {
      const held = look(slotDir(i));
      if (held) watchSlot(held);
    });
    if (watch(files) >= STALE_MS) clear(dir, files);
    else await sleep(POLL_MS);
  }
}

async function takeTurn() {
  let announced = "";
  for (;;) {
    let holder = null;
    for (let i = 0; i < slots; i++) {
      const dir = slotDir(i);
      let files = look(dir);
      if (files && slotWatchers[i](files) >= STALE_MS) {
        clear(dir, files);
        files = null;
      }
      if (!files) {
        turn = takeEmpty(dir);
        if (turn) return;
        files = look(dir);
      }
      if (files) holder ??= { dir, files };
    }
    const who = holder ? [...holder.files.keys()].join() : announced;
    if (who !== announced) {
      announced = who;
      const whose = describe(holder.dir, holder.files);
      notice(`another full run is using the machine, waiting for it (${whose}). Do not start another.`);
    }
    await sleep(POLL_MS);
  }
}

if (slots > 0) {
  try {
    queue = openQueue();
    const hash = crypto.createHash("sha256").update(checkout).digest("hex").slice(0, 16);
    if (!(await enlist(path.join(queue, `checkout-${hash}`)))) process.exit(REFUSED);
    await takeTurn();
  } catch (err) {
    // A folder we cannot use cannot coordinate anything: run unqueued rather than block.
    unqueued(err.message);
  }
}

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
  : { ...process.env };
// Meant for this run only, not for anything its tests start.
delete env.MAESTRO_VERIFY_REFUSE_DUPLICATE;
delete env.MAESTRO_VERIFY_NOTICE;
child = spawn(cmd, args, { stdio: "inherit", env });
const waitMs = Math.round(performance.now() - began);

// Measuring starts now that the command runs. Nothing it does may change the run's result.
let main = null;
try {
  main = mainCheckout();
} catch {
  /* no log then: the line below says so at the end */
}
const cacheDirs = process.env.TURBO_CACHE_DIR
  ? [path.resolve(checkout, process.env.TURBO_CACHE_DIR)]
  : [...new Set([main, checkout].filter(Boolean).map((dir) => path.join(dir, ".turbo", "cache")))];
let finishMeasure = null;
try {
  finishMeasure = measure(child.pid, { command: [cmd, ...args], cacheDirs, checkout });
} catch (err) {
  notice(`this run is not measured: ${oneLine(err.message, 300)}`);
}

/** Where the command ran, relative to the checkout when it is inside it: `apps/maestro`'s `pnpm test` is not the root's. */
function here() {
  let root = checkout;
  try {
    root = fs.realpathSync(checkout); // the working directory is always a real path
  } catch {
    /* compare as it is */
  }
  const rel = path.relative(root, process.cwd());
  return rel === "" ? "." : rel.startsWith("..") || path.isAbsolute(rel) ? process.cwd() : rel;
}

/** Called once the turn is released: one line in the log, or a notice saying why there is none. */
function recordRun(code, signal, queuedAlone) {
  try {
    if (!finishMeasure) return;
    if (!main) throw new Error(`no main checkout found from ${checkout}`);
    appendRun(path.join(main, ".claude", "logs"), {
      checkout: oneLine(checkout, 300),
      dir: oneLine(here(), 120),
      command: oneLine([cmd, ...args].join(" "), 300),
      environment: inContainer || fs.existsSync(dockerMarker) ? "docker" : "host",
      platform: process.platform,
      waitMs,
      queuedAlone,
      queue: queueState,
      ...finishMeasure({ code, signal }),
    });
  } catch (err) {
    notice(`this run is not recorded: ${oneLine(err.message, 300)}`);
  }
}

let ended = false;
/** Release the turn first, then record: the log never holds up the next run. */
function end(code, signal) {
  ended = true;
  const queuedAlone = queueState === "alone" && turn !== null;
  release();
  recordRun(code, signal, queuedAlone);
}
child.on("close", (code, signal) => {
  if (ended) return;
  end(code, signal);
  process.exit(code ?? (signal ? 1 : 0));
});
child.on("error", (err) => {
  if (ended) return;
  end(127, null);
  process.stderr.write(`${err.message}\n`);
  process.exit(127);
});
