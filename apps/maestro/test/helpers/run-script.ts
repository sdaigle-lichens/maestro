// Run a plugin script without starting a Node process: `runScript([file, ...args], opts)` takes the
// arguments of `spawnSync("node", [file, ...args], opts)` and returns the same `status`, `stdout` and
// `stderr`.
//
// Why: a script start costs 80-100 ms on an idle machine, 25 of them for Node and the rest to compile
// the script and its `lib/` bundles. The suite makes thousands of those starts. Here each distinct
// source is compiled once per test file, and every run still evaluates the script and its libs
// afresh, so no module state survives from one run to the next.
//
// The script is the real one; the only edit is that its `catch` clauses pass a `process.exit` on. During
// a run the worker's own `process` is made to look like the child's: argv, the whole environment, the
// working directory, stdin, stdout, stderr and the exit code. All of it is put back afterwards. That is
// only sound for a script that finishes synchronously, so `IN_PROCESS` lists the scripts known to; any
// other script, and the calls `needsProcess` names, is spawned as before. What in-process cannot
// reproduce throws instead of passing quietly: a timer, an asynchronous stdin read, and a
// `process.exit` the script still managed to swallow. One difference stays: a `finally` around a
// `process.exit` runs here and not in a real process.
//
// `test/core/run-script.test.ts` compares both ways of running for every listed script. Setting
// MAESTRO_TEST_SPAWN=1 makes every call spawn, to check a whole run against real processes.
//
// Still use a real `spawn` when the process itself is under test: signals, several callers racing,
// a different Node binary or Node flags, or a script that outlives the call.

import { spawnSync } from "node:child_process";
import { Console } from "node:console";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { Writable } from "node:stream";
import vm from "node:vm";

export interface RunOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  input?: string;
  /** Accepted so a `spawnSync` call converts as is; output is always text. */
  encoding?: "utf8";
}

export interface RunResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

/** Scripts that run to completion synchronously. Add one here together with its case in run-script.test.ts. */
export const IN_PROCESS: ReadonlySet<string> = new Set([
  "maestro-task-status.cjs",
  "maestro-epic.cjs",
  "maestro-install.js",
  "maestro-uninstall.js",
  "maestro-post-mortem.js",
  "maestro-set-session-workflow.cjs",
  "maestro-render-orchestrator.cjs",
  "maestro-resume-target.cjs",
  "maestro-team-meeting.cjs",
  "maestro-step1-gates.cjs",
  "maestro-stale-refs.cjs",
  "maestro-end-skills.cjs",
  "maestro-write-tasks.cjs",
  "maestro-workflow-drift.cjs",
  "maestro-sandbox-allow.cjs",
  "maestro-check-runtime.cjs",
  "maestro-step4-gate.cjs",
  "maestro-workflow-spec.cjs",
  "maestro-resolve-skill-path.cjs",
  "maestro-advance-branch.cjs",
  "maestro-report-reconcile.cjs",
]);

/** The asynchronous commands of a listed script. */
const needsProcess = (script: string, args: string[]) => script === "maestro-epic.cjs" && args[0] === "watch";

type Wrapper = (...args: unknown[]) => void;
const compiled = new Map<string, Wrapper>();

const PARAMS =
  "exports, require, module, __filename, __dirname, console, setTimeout, setInterval, setImmediate, $rethrow";

/** A `catch` clause. Each one is made to pass a `process.exit` on, since a real exit cannot be caught. */
const CATCH = /\bcatch\s*(?:\(\s*(\w+)\s*\)\s*)?\{/g;

function compile(file: string): Wrapper {
  const source = fs.readFileSync(file, "utf8");
  let fn = compiled.get(source);
  if (!fn) {
    const body = source.replace(/^#!.*/, "").replace(CATCH, (_, name = "$e") => `catch (${name}) { $rethrow(${name});`);
    fn = new vm.Script(`(function (${PARAMS}) {${body}\n})`, { filename: file }).runInThisContext() as Wrapper;
    compiled.set(source, fn);
  }
  return fn;
}

/** Make `process.env` equal to `target`. The object itself stays, so `os.homedir()` and children follow. */
function setEnv(target: NodeJS.ProcessEnv): void {
  for (const key of Object.keys(process.env)) if (target[key] === undefined) delete process.env[key];
  for (const [key, value] of Object.entries(target))
    if (value !== undefined && process.env[key] !== value) process.env[key] = value;
}

class Exit extends Error {}
const rethrowExit = (e: unknown) => {
  if (e instanceof Exit) throw e;
};

export function runScript([script, ...args]: [string, ...string[]], opts: RunOptions = {}): RunResult {
  const name = path.basename(script);
  if (process.env.MAESTRO_TEST_SPAWN === "1" || !IN_PROCESS.has(name) || needsProcess(name, args)) {
    // By full path: a test may hide node from the PATH it passes.
    const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], { ...opts, encoding: "utf8" });
    return { status, stdout: stdout ?? "", stderr: stderr ?? "" };
  }
  return runInProcess(script, args, opts);
}

/** The `execFileSync` twin: returns stdout, and throws an error carrying the result when the script fails. */
export function runScriptOrThrow(argv: [string, ...string[]], opts: RunOptions = {}): string {
  const r = runScript(argv, opts);
  if (r.status !== 0) throw Object.assign(new Error(`Command failed: node ${argv.join(" ")}\n${r.stderr}`), r);
  return r.stdout;
}

function runInProcess(script: string, args: string[], opts: RunOptions): RunResult {
  const before = {
    argv: process.argv,
    env: { ...process.env },
    cwd: process.cwd(),
    exit: process.exit,
    exitCode: process.exitCode,
    out: process.stdout.write,
    err: process.stderr.write,
    stdin: Object.getOwnPropertyDescriptor(process, "stdin")!,
    readFileSync: fs.readFileSync,
    listeners: new Map(process.eventNames().map((e) => [e, new Set(process.rawListeners(e))])),
  };
  let stdout = "";
  let stderr = "";
  let exited = false;
  let exitCode: number | undefined;
  // What a real process would have done differently: reported after the run, whatever the script caught.
  let violation: string | undefined;
  const forbid = (what: string) => () => {
    violation ??= `${what} needs a real process`;
    throw new Error(violation);
  };
  const swallowed = () => {
    if (exited) violation ??= "process.exit() was caught by the script, which then went on running";
  };
  const text = (chunk: unknown) => (typeof chunk === "string" ? chunk : Buffer.from(chunk as Uint8Array).toString());
  const sink = (add: (s: string) => void) =>
    new Writable({ decodeStrings: false, write: (chunk, _enc, done) => (add(text(chunk)), done()) });
  const out = (s: string) => (swallowed(), (stdout += s));
  const err = (s: string) => (swallowed(), (stderr += s));

  // Node resolves the main script's symlinks for __filename, not for argv.
  const main = fs.realpathSync(path.resolve(opts.cwd ?? before.cwd, script));
  const modules = new Map<string, { exports: unknown; filename: string }>();
  const load = (file: string, mainModule?: object): unknown => {
    const cached = modules.get(file);
    if (cached) return cached.exports;
    const module = { exports: {} as unknown, filename: file };
    modules.set(file, module);
    const native = createRequire(file);
    const require = Object.assign(
      (id: string) => {
        if (!/^\.{0,2}\//.test(id)) return native(id);
        const target = native.resolve(id);
        return target.endsWith(".json")
          ? JSON.parse(fs.readFileSync(target, "utf8"))
          : load(target, mainModule ?? module);
      },
      { resolve: native.resolve, main: mainModule ?? module }
    );
    const log = new Console(sink(out), sink(err));
    const timer = [forbid("setTimeout"), forbid("setInterval"), forbid("setImmediate")];
    compile(file).call(
      module.exports,
      module.exports,
      require,
      module,
      file,
      path.dirname(file),
      log,
      ...timer,
      rethrowExit
    );
    return module.exports;
  };

  try {
    process.argv = [process.execPath, path.resolve(opts.cwd ?? before.cwd, script), ...args];
    process.exitCode = undefined;
    if (opts.cwd) process.chdir(opts.cwd);
    setEnv(opts.env ?? before.env);
    process.stdout.write = ((chunk: unknown) => (out(text(chunk)), true)) as typeof process.stdout.write;
    process.stderr.write = ((chunk: unknown) => (err(text(chunk)), true)) as typeof process.stderr.write;
    Object.defineProperty(process, "stdin", { configurable: true, get: forbid("process.stdin") });
    fs.readFileSync = ((file: unknown, ...rest: unknown[]) => {
      if (file !== 0) return (before.readFileSync as (...a: unknown[]) => unknown)(file, ...rest);
      return rest[0] ? (opts.input ?? "") : Buffer.from(opts.input ?? "");
    }) as typeof fs.readFileSync;
    process.exit = ((code?: number) => {
      swallowed();
      exited = true;
      exitCode ??= Number(code ?? process.exitCode ?? 0);
      throw new Exit("process.exit");
    }) as typeof process.exit;

    try {
      load(main);
      swallowed();
    } catch (e) {
      if (!(e instanceof Exit) && !violation) {
        exitCode = 1;
        stderr += `${e instanceof Error ? e.stack : String(e)}\n`;
      }
    }
    exitCode ??= Number(process.exitCode ?? 0);
    exited = false; // an exit handler may write
    const old = before.listeners.get("exit");
    for (const fn of process.rawListeners("exit")) if (!old?.has(fn)) fn.call(process, exitCode);
  } finally {
    for (const event of process.eventNames())
      for (const fn of process.rawListeners(event))
        if (!before.listeners.get(event)?.has(fn)) process.removeListener(event, fn as () => void);
    process.exit = before.exit;
    fs.readFileSync = before.readFileSync;
    Object.defineProperty(process, "stdin", before.stdin);
    process.stdout.write = before.out;
    process.stderr.write = before.err;
    setEnv(before.env);
    process.chdir(before.cwd);
    process.exitCode = before.exitCode;
    process.argv = before.argv;
  }
  if (violation) throw new Error(`runScript: ${violation} (${path.basename(script)} ${args.join(" ")})`);
  return { status: exitCode, stdout, stderr };
}
