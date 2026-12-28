// What every full test run cost (299): how long it took, its peak RAM and average cores, written as one
// line per run to `<main checkout>/.claude/logs/verify-runs.jsonl`, beside the queue folder of
// `with-verify-slot.mjs` and never inside it. Dev-only; never shipped (it lives outside plugins/).
//
//   node scripts/verify-runs.mjs summary   typical and highest figures of the valid runs (`just verify-stats`)
//
// How a run is measured (Linux only, which includes a Docker worker on a Mac; a macOS host records the
// duration and marks RAM and cores "unknown", never 0):
// - Peak RAM: every SAMPLE_MS the run's process tree is walked from the command's pid through
//   /proc/<pid>/task/<tid>/children (a full /proc scan where the kernel has no such file) and the
//   resident memory (VmRSS) of its processes is summed. The highest sum is the peak. RSS counts a shared
//   page once per process, so the figure is an upper bound; PSS (smaps_rollup) would be closer but makes
//   the kernel walk every mapping of every process at each sample. A peak shorter than SAMPLE_MS can be
//   missed. The same method runs on a host and in a container.
// - Average cores: the CPU time of every process the run started and waited for, short-lived ones
//   included, is what the kernel adds to this process's cutime and cstime when the command is reaped
//   (/proc/self/stat), divided by the duration. USER_HZ is 100 on every Linux this runs on.
// - The machine at the start: total and available RAM, cores and load average. In a container these
//   describe the Docker machine, not the host.
// - Whether Turborepo really ran the maestro package's `test` task: its local cache gets a new
//   `<hash>-meta.json` only when a task executes and is saved, and that hash's manifest lists
//   `apps/maestro/.turbo/turbo-test.log`. A replay writes no meta. But an executed task leaves none either
//   when the cache cannot be written: in a worker container turbo uses the main checkout's cache, which is
//   mounted read-only, and only prints a warning (423). So the test log itself, in the run's own checkout,
//   is watched too: an executed task empties it when it starts and writes it when it ends, while a replay
//   leaves it alone or puts it back in one go. Nothing is added to the command, so its output and git
//   status stay as they were (TURBO_RUN_SUMMARY and TURBO_LOG_FILE each print a line).
//
// Workers write this log too, so nothing read from it is trusted: a symbolic link is refused, reads are
// bounded, every field is checked and every printed text is one bounded line.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const SAMPLE_MS = 500;
export const LOG_NAME = "verify-runs.jsonl";
export const LOG_LIMIT = 1024 * 1024; // past this the log moves to `<name>.old`, replacing the previous one
const LINE_LIMIT = 4000;
const USER_HZ = 100;
const UNKNOWN = "unknown";
const TEST_LOG = "apps/maestro/.turbo/turbo-test.log";
const MB = 1024 * 1024;
// Two writes of the test log at least this far apart are an executed task: a replay restores it in
// milliseconds. A shorter task into a cache that cannot be written stays "cache unknown".
const LOG_SPAN_MS = 2000;
// Written on every line since 423. Without it, a Docker line's "cached" says nothing: see `judge`.
const CACHE_RULE = 2;
const OLD_DOCKER_MARK = "marked cached by the old Docker rule";

/** Text from a shared file or an error, as one bounded line with no control or direction characters. */
export function oneLine(text, max = 160) {
  const clean = String(text).replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, "?");
  return clean.length > max ? `...${clean.slice(3 - max)}` : clean;
}

/** True for a real folder, false when nothing is there; a symbolic link or anything else throws. */
export function isPlainDir(dir) {
  const st = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!st) return false;
  if (st.isSymbolicLink()) throw new Error(`${dir} is a symbolic link`);
  if (!st.isDirectory()) throw new Error(`${dir} is not a folder`);
  return true;
}

/** The main checkout: a linked worktree's `.git` is a file reading `gitdir: <main>/.git/worktrees/<name>`. */
export function mainCheckout(checkout) {
  const entry = path.join(checkout, ".git");
  if (fs.statSync(entry).isDirectory()) return checkout;
  const gitdir = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(entry, "utf8"))?.[1];
  const worktrees = gitdir && path.dirname(path.resolve(checkout, gitdir));
  if (!worktrees || path.basename(worktrees) !== "worktrees" || path.basename(path.dirname(worktrees)) !== ".git")
    throw new Error(`no main checkout found from ${entry}`);
  return path.dirname(path.dirname(worktrees));
}

const round = (n, digits = 0) => Math.round(n * 10 ** digits) / 10 ** digits;
const known = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0;

function readSmall(file, max = 64 * 1024) {
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  const fd = fs.openSync(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    if (!fs.fstatSync(fd).isFile()) throw new Error(`${file} is not a file`);
    const buf = Buffer.alloc(max);
    return buf.toString("utf8", 0, fs.readSync(fd, buf, 0, max, 0));
  } finally {
    fs.closeSync(fd);
  }
}

const isLinux = process.platform === "linux";

/** CPU time (ms) of this process's reaped children, or null where it cannot be read. */
function childrenCpuMs() {
  if (!isLinux) return null;
  try {
    const stat = fs.readFileSync("/proc/self/stat", "utf8");
    const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
    // After the name: state is field 3, so cutime (16) and cstime (17) are at 13 and 14.
    const ticks = Number(fields[13]) + Number(fields[14]);
    return Number.isFinite(ticks) ? (ticks * 1000) / USER_HZ : null;
  } catch {
    return null;
  }
}

/** The machine at the start of a run. Available RAM is Linux's MemAvailable: macOS has no such figure. */
export function machineNow() {
  let availableRamMb = UNKNOWN;
  if (isLinux) {
    try {
      const kb = /^MemAvailable:\s+(\d+) kB/m.exec(fs.readFileSync("/proc/meminfo", "utf8"))?.[1];
      if (kb) availableRamMb = Math.round(Number(kb) / 1024);
    } catch {
      /* unknown */
    }
  }
  const load = os.loadavg();
  return {
    totalRamMb: Math.round(os.totalmem() / MB),
    availableRamMb,
    cores: os.availableParallelism?.() ?? os.cpus().length,
    loadAverage: process.platform === "win32" ? UNKNOWN : load.map((n) => round(n, 2)),
  };
}

/** The container-wide cgroup v2 peak: also counts the Claude session and file cache, since it started. */
function cgroupMemoryPeakMb() {
  if (!isLinux) return UNKNOWN;
  let rel = "/";
  try {
    rel = /^0::(\/.*)$/m.exec(fs.readFileSync("/proc/self/cgroup", "utf8"))?.[1] ?? "/";
  } catch {
    /* the root one, then */
  }
  for (const dir of new Set([path.join("/sys/fs/cgroup", rel), "/sys/fs/cgroup"])) {
    try {
      const text = fs.readFileSync(path.join(dir, "memory.peak"), "utf8");
      if (/^\d+\s*$/.test(text)) return Math.round(Number(text) / MB);
    } catch {
      /* no cgroup v2 memory controller here */
    }
  }
  return UNKNOWN;
}

function rssKb(pid) {
  try {
    const kb = /^VmRSS:\s+(\d+) kB/m.exec(fs.readFileSync(`/proc/${pid}/status`, "utf8"))?.[1];
    return kb ? Number(kb) : 0; // a zombie or kernel thread has no VmRSS
  } catch {
    return null; // gone meanwhile
  }
}

let childrenFiles; // whether this kernel has /proc/<pid>/task/<tid>/children

function childPids(pid) {
  const out = [];
  for (const tid of fs.readdirSync(`/proc/${pid}/task`)) {
    const text = fs.readFileSync(`/proc/${pid}/task/${tid}/children`, "utf8");
    for (const c of text.split(" ")) if (/^\d+$/.test(c)) out.push(Number(c));
  }
  return out;
}

/** Every pid with its parent, from a full /proc scan. */
function parentMap() {
  const kids = new Map();
  for (const name of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(name)) continue;
    try {
      const stat = fs.readFileSync(`/proc/${name}/stat`, "utf8");
      const ppid = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]);
      if (!kids.has(ppid)) kids.set(ppid, []);
      kids.get(ppid).push(Number(name));
    } catch {
      /* gone meanwhile */
    }
  }
  return kids;
}

/** Sum of VmRSS (kB) over the tree under `root`, or null when the root is already gone. */
export function treeRssKb(root) {
  childrenFiles ??= fs.existsSync(`/proc/self/task/${process.pid}/children`);
  const kids = childrenFiles ? null : parentMap();
  const seen = new Set();
  const todo = [root];
  let total = 0;
  let found = false;
  while (todo.length) {
    const pid = todo.pop();
    if (seen.has(pid)) continue;
    seen.add(pid);
    const kb = rssKb(pid);
    if (kb === null) continue;
    found = true;
    total += kb;
    try {
      todo.push(...(kids ? (kids.get(pid) ?? []) : childPids(pid)));
    } catch {
      /* it ended while we read it */
    }
  }
  return found ? total : null;
}

/**
 * `<hash>-meta.json` name -> mtime, in every folder Turborepo may cache in, or null when none can be
 * read. Never throws. Before a run (`missingIsEmpty`) a folder that does not exist yet is an empty one:
 * turbo creates it on the first run. After the run a missing folder shows nothing, so it is not read.
 */
function cacheMetas(dirs, { missingIsEmpty = false } = {}) {
  const metas = new Map();
  let readable = false;
  for (const dir of dirs) {
    let names;
    try {
      names = fs.readdirSync(dir);
      readable = true;
    } catch (err) {
      if (missingIsEmpty && err.code === "ENOENT") readable = true;
      continue;
    }
    for (const name of names) {
      if (!/^[0-9a-f]{8,64}-meta\.json$/.test(name)) continue;
      const st = fs.lstatSync(path.join(dir, name), { throwIfNoEntry: false });
      if (st?.isFile()) metas.set(path.join(dir, name), st.mtimeMs);
    }
  }
  return readable ? metas : null;
}

/** The test log's date and size, or null when there is no such plain file. Never throws. */
function logStamp(file) {
  try {
    const st = fs.lstatSync(file);
    return st.isFile() ? { mtimeMs: st.mtimeMs, size: st.size } : null;
  } catch {
    return null;
  }
}

/**
 * Watch the test log from now on. `end()` gives its last `size`, whether it is `untouched`, and
 * `writtenForMs`: the time between the first and the last write seen, from the file's own dates only, so
 * two clocks (a container's and the host's) are never compared.
 */
function watchLog(file) {
  const same = (a, b) => a?.mtimeMs === b?.mtimeMs && a?.size === b?.size;
  const before = logStamp(file);
  let first = null;
  const look = () => {
    const now = logStamp(file);
    if (now && !first && !same(now, before)) first = now;
    if (first) clearInterval(timer);
    return now;
  };
  const timer = setInterval(look, SAMPLE_MS);
  timer.unref();
  return function end() {
    const after = look();
    clearInterval(timer);
    return {
      size: after?.size ?? null,
      untouched: after !== null && same(after, before),
      writtenForMs: after && first ? after.mtimeMs - first.mtimeMs : 0,
    };
  };
}

/** Whether turbo could save a result in `dir`. It creates a missing one, or fails the run. */
function canSaveIn(dir) {
  try {
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch (err) {
    return err.code === "ENOENT";
  }
}

/** Whether `cmd args` runs Turborepo. */
const usesTurbo = (command) => command.some((word) => path.basename(word) === "turbo");

/**
 * Start measuring a command that was just spawned as `pid`. Returns `finish({ code, signal })`, which
 * gives the record's measured fields. Nothing here throws: what cannot be measured is "unknown".
 * `checkout` is the one the command runs in, where turbo writes the test log.
 */
export function measure(pid, { command, cacheDirs, checkout }) {
  const startedAt = new Date();
  const t0 = performance.now();
  const cpu0 = process.cpuUsage();
  const children0 = childrenCpuMs();
  const overhead = { samples: 0, samplingMs: 0, cacheScanMs: 0, wrapperCpuMs: UNKNOWN };
  let machine;
  try {
    machine = machineNow();
  } catch {
    machine = { totalRamMb: UNKNOWN, availableRamMb: UNKNOWN, cores: UNKNOWN, loadAverage: UNKNOWN };
  }

  let peakKb = null;
  let sampler = null;
  const sample = () => {
    const s = performance.now();
    try {
      const kb = treeRssKb(pid);
      if (kb !== null) peakKb = Math.max(peakKb ?? 0, kb);
    } catch {
      /* this sample is lost, not the run */
    }
    overhead.samples++;
    overhead.samplingMs += performance.now() - s;
  };
  if (isLinux && pid) {
    sample();
    sampler = setInterval(sample, SAMPLE_MS);
    sampler.unref();
  }

  const turbo = usesTurbo(command);
  let before = null;
  let endLog = null;
  if (turbo) {
    if (checkout) endLog = watchLog(path.join(checkout, TEST_LOG));
    const s = performance.now();
    before = cacheMetas(cacheDirs, { missingIsEmpty: true });
    overhead.cacheScanMs += performance.now() - s;
  }

  return function finish({ code, signal }) {
    const durationMs = performance.now() - t0;
    if (sampler) clearInterval(sampler);
    const children1 = childrenCpuMs();
    let cache = "not cached";
    if (turbo) {
      const s = performance.now();
      cache = cacheResult({
        before,
        after: cacheMetas(cacheDirs),
        cacheDirs,
        log: endLog?.() ?? null,
        succeeded: code === 0 && !signal,
      });
      overhead.cacheScanMs += performance.now() - s;
    }
    const cpu = process.cpuUsage(cpu0);
    overhead.wrapperCpuMs = round((cpu.user + cpu.system) / 1000, 1);
    overhead.samplingMs = round(overhead.samplingMs, 1);
    overhead.cacheScanMs = round(overhead.cacheScanMs, 1);
    const cpuMs = children0 !== null && children1 !== null ? children1 - children0 : null;
    return {
      start: startedAt.toISOString(),
      durationMs: Math.round(durationMs),
      exitCode: code ?? UNKNOWN,
      signal: signal ?? null,
      peakRamMb: peakKb === null ? UNKNOWN : Math.round(peakKb / 1024),
      averageCores: cpuMs === null || durationMs <= 0 ? UNKNOWN : round(cpuMs / durationMs, 2),
      cache,
      cacheRule: CACHE_RULE,
      atStart: machine,
      cgroupMemoryPeakMb: cgroupMemoryPeakMb(),
      sampleIntervalMs: isLinux ? SAMPLE_MS : UNKNOWN,
      overhead,
    };
  };
}

/** What the cache entry of `meta` says about the test log it holds, or null when it holds none. */
function savedLog(meta) {
  try {
    const files = JSON.parse(readSmall(meta.replace(/-meta\.json$/, "-manifest.json"), 256 * 1024))?.files;
    return files && Object.hasOwn(files, TEST_LOG) ? (files[TEST_LOG] ?? {}) : null;
  } catch {
    return null; // unreadable
  }
}

/**
 * "ran", "cached" or "cache unknown", from the cache's meta files before and after a turbo run and from
 * what happened to the test log (`watchLog`, null when it was not watched).
 */
function cacheResult({ before, after, cacheDirs, log, succeeded }) {
  if (before && after)
    for (const [meta, mtime] of after) if (before.get(meta) !== mtime && savedLog(meta)) return "ran";
  if (!succeeded) return "cache unknown"; // it may have stopped anywhere
  if (log?.writtenForMs >= LOG_SPAN_MS) return "ran";
  if (!before || !after) return "cache unknown";
  // An executed `test` would have been saved, so this one was replayed (or there was none to run).
  if (cacheDirs.every(canSaveIn)) return "cached";
  // Nothing could be saved, so a missing entry proves nothing. An executed task always rewrites the log.
  if (log?.untouched) return "cached";
  // Rewritten in one go: a replay, if an entry holds a log of that very size.
  if (log?.size && [...after.keys()].some((meta) => savedLog(meta)?.size === log.size)) return "cached";
  return "cache unknown";
}

/** Whether a run counts in the summary, and why not. Computed again on reading: the mark is not trusted. */
export function judge(run) {
  if (run.signal) return { counted: false, reason: "interrupted" };
  if (run.exitCode !== 0) return { counted: false, reason: "failed" };
  if (run.queuedAlone !== true) return { counted: false, reason: "possibly overlapping" };
  // Before 423 every successful run in a container was marked cached, executed or not. Nothing else on such
  // a line tells the two apart for certain, so it is named, not counted.
  if (run.cache === "cached" && run.environment === "docker" && run.cacheRule !== CACHE_RULE)
    return { counted: false, reason: OLD_DOCKER_MARK };
  if (run.cache === "cached") return { counted: false, reason: "cached" };
  if (run.cache !== "ran" && run.cache !== "not cached") return { counted: false, reason: "cache unknown" };
  return { counted: true, reason: null };
}

/** Append one run to the log. Throws on any problem; the caller reports it and carries on. */
export function appendRun(logsDir, run) {
  if (!isPlainDir(logsDir)) fs.mkdirSync(logsDir, { recursive: true });
  isPlainDir(logsDir);
  const file = path.join(logsDir, LOG_NAME);
  const line = `${JSON.stringify({ ...run, ...judge(run) })}\n`;
  const bytes = Buffer.byteLength(line);
  if (bytes > LINE_LIMIT) throw new Error("the line is too long");
  const { O_WRONLY, O_APPEND, O_CREAT, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  const open = () => {
    const fd = fs.openSync(file, O_WRONLY | O_APPEND | O_CREAT | O_NOFOLLOW | O_NONBLOCK, 0o666);
    if (!fs.fstatSync(fd).isFile()) {
      fs.closeSync(fd);
      throw new Error(`${file} is not a file`);
    }
    return fd;
  };
  let fd = open();
  try {
    const st = fs.fstatSync(fd);
    if (st.size + bytes > LOG_LIMIT) {
      // Only the run still holding the file at that name moves it, so two runs never both do.
      if (fs.lstatSync(file, { throwIfNoEntry: false })?.ino === st.ino) fs.renameSync(file, `${file}.old`);
      fs.closeSync(fd);
      fd = open();
    }
    fs.writeSync(fd, line); // one write of one short line with O_APPEND: two runs do not interleave
  } finally {
    fs.closeSync(fd);
  }
}

// ---- reading the log back --------------------------------------------------------------------------

const ENVS = new Set(["host", "docker"]);
const num = (v) => (known(v) ? v : null);

/** A line made safe: null when it is not a run this script wrote, whatever it holds. */
export function parseRun(text) {
  if (text.length > LINE_LIMIT) return null;
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (!ENVS.has(raw.environment) || typeof raw.command !== "string") return null;
  const run = {
    environment: raw.environment,
    command: oneLine(raw.command, 120),
    dir: typeof raw.dir === "string" ? oneLine(raw.dir, 60) : "",
    durationMs: num(raw.durationMs),
    peakRamMb: num(raw.peakRamMb),
    averageCores: num(raw.averageCores),
    exitCode: Number.isInteger(raw.exitCode) ? raw.exitCode : UNKNOWN,
    signal: typeof raw.signal === "string" ? oneLine(raw.signal, 20) : null,
    queuedAlone: raw.queuedAlone === true,
    cache: typeof raw.cache === "string" ? raw.cache : UNKNOWN,
    cacheRule: raw.cacheRule === CACHE_RULE ? CACHE_RULE : null,
  };
  return { ...run, ...judge(run) };
}

function readLog(file) {
  try {
    return readSmall(file, 2 * LOG_LIMIT).split("\n");
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const duration = (ms) => {
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s` : `${s}s`;
};

function figure(values, format) {
  const xs = values.filter((v) => v !== null);
  if (!xs.length) return "unknown";
  return `${format(median(xs))} / ${format(Math.max(...xs))}`;
}

/** The summary text of the log in `logsDir`: one row per environment and command. */
export function summarise(logsDir) {
  const file = path.join(logsDir, LOG_NAME);
  if (fs.existsSync(logsDir)) isPlainDir(logsDir);
  const lines = [...readLog(`${file}.old`), ...readLog(file)].filter((l) => l.trim());
  const groups = new Map();
  const leftOut = new Map();
  let unreadable = 0;
  for (const text of lines) {
    const run = parseRun(text);
    if (!run) {
      unreadable++;
      continue;
    }
    const key = JSON.stringify([run.environment, run.dir, run.command]);
    if (!groups.has(key)) groups.set(key, { run, valid: [] });
    if (run.counted) groups.get(key).valid.push(run);
    else leftOut.set(run.reason, (leftOut.get(run.reason) ?? 0) + 1);
  }
  const out = [`Full test runs recorded in ${oneLine(file, 200)}`];
  if (!groups.size) {
    out.push("No runs recorded yet.");
  } else {
    const rows = [["environment", "command", "valid runs", "duration", "peak RAM", "average cores"]];
    for (const { run, valid } of groups.values()) {
      rows.push([
        run.environment,
        run.dir ? `${run.command} (in ${run.dir})` : run.command,
        String(valid.length),
        figure(
          valid.map((r) => r.durationMs),
          duration
        ),
        figure(
          valid.map((r) => r.peakRamMb),
          (n) => `${Math.round(n)} MB`
        ),
        figure(
          valid.map((r) => r.averageCores),
          (n) => n.toFixed(1)
        ),
      ]);
    }
    const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
    for (const row of rows)
      out.push(
        row
          .map((cell, i) => cell.padEnd(widths[i]))
          .join("  ")
          .trimEnd()
      );
    out.push("Figures are typical (median) / highest, over the valid runs only.");
  }
  const reasons = [...leftOut].map(([reason, n]) => `${n} ${reason}`);
  if (unreadable) reasons.push(`${unreadable} unreadable line${unreadable > 1 ? "s" : ""}`);
  if (reasons.length) out.push(`Left out: ${reasons.join(", ")}.`);
  if (leftOut.has(OLD_DOCKER_MARK))
    out.push("The old Docker rule is unreliable: it also marked runs cached that really ran the tests.");
  return out.join("\n");
}

const self = fileURLToPath(import.meta.url);
const ranAs = (() => {
  try {
    return process.argv[1] && fs.realpathSync(process.argv[1]);
  } catch {
    return null;
  }
})();
if (ranAs && pathToFileURL(ranAs).href === pathToFileURL(fs.realpathSync(self)).href) {
  if (process.argv[2] !== "summary") {
    process.stderr.write("usage: verify-runs.mjs summary\n");
    process.exit(2);
  }
  try {
    const logs = path.join(mainCheckout(path.dirname(path.dirname(self))), ".claude", "logs");
    process.stdout.write(`${summarise(logs)}\n`);
  } catch (err) {
    process.stderr.write(`verify-stats: ${oneLine(err.message, 300)}\n`);
    process.exit(1);
  }
}
