// `267`: the app's one herdr client. Every herdr call the manager-sidebar epic needs lives here: list the
// panes, read one pane's screen, prompt its agent, send it keys, focus it, and (`454`) read the program in front
// of a pane and type a line into a Docker worker's pane (`herdr pane run`). worker-delivery.ts keeps its own
// `herdr pane run` / `herdr pane close` for the plugin side; this module is app-only and never bundled.
//
// The epic's client rules (EPIC.md "The app is a full herdr client"):
// - Every call names an EXPLICIT pane id (`w<id>:p<id>`). Never `--current` or a focused-pane default:
//   the app is not inside a pane, so "the current pane" would be whichever one the user last touched.
// - herdr's JSON has no stability promise for outside clients, so parsing is tolerant: unknown fields are
//   ignored, a missing field is a null, and anything unreadable is "unavailable", never a throw.
// - `herdr` is found on the GUI PATH the way the `claude` CLI is (`resolveOnPath`): a desktop launch does
//   not inherit the login shell's PATH.
// - `execFile` with an argv, never a shell, so a prompt's text cannot become syntax.
//
// Built against herdr 0.9.5 (`herdr pane list` verified there; the `agent` subcommands are the ones the
// epic's later tasks name).

import { execFile } from "node:child_process";

import { claudeChildPath, resolveOnPath, type ResolveOptions } from "./claude-cli.js";
import { isValidSessionId } from "./session-paths.js";

/** The herdr version this client was written against. */
export const HERDR_BUILT_AGAINST = "0.9.5";

/** One herdr pane, as the app reads it. */
export interface HerdrPane {
  /** `w<id>:p<id>`. */
  paneId: string;
  /** The pane's working directory, or "" when herdr gave none. */
  cwd: string;
  /** herdr's `agent_status` (`working`, `idle`, `done`, `blocked`, ...), or null for a pane with no agent. */
  agentStatus: string | null;
  /** `terminal_title_stripped`, trimmed; "" when none. */
  title: string;
  /** `agent_session.value`: the Claude session id of a Claude pane, else null. */
  sessionId: string | null;
}

/** The outcome of a call that acts on a pane. `error` is herdr's own words when it gave any. */
export type HerdrAction = { ok: true } | { ok: false; error: string };

/** Every herdr call the app makes. Injected: `nodeHerdr()` in the app, a fake in tests. */
export interface HerdrPort {
  /** Every pane in every workspace, or null when herdr is not installed, not running or unreadable. */
  listPanes(): Promise<HerdrPane[] | null>;
  /** One agent pane's current screen text, or null when it cannot be read. */
  readPane(paneId: string): Promise<string | null>;
  /** Types `text` into the agent's prompt (`herdr agent prompt`, which refuses a blocked agent). */
  promptAgent(paneId: string, text: string): Promise<HerdrAction>;
  /** Presses keys in the agent's pane (`herdr agent send-keys`), one argv word per key. */
  sendKeys(paneId: string, keys: string[]): Promise<HerdrAction>;
  /** Brings herdr to that pane (`herdr agent focus`). */
  focusPane(paneId: string): Promise<HerdrAction>;
  /**
   * `454`: the program in front of the pane (`herdr pane process-info --pane <pane>`), reduced to what the Docker
   * reply check needs, or null when it cannot be read with certainty. The raw answer (the whole launch command) is
   * never returned. Optional: a port without it can never send to a Docker worker.
   */
  paneProcess?(paneId: string): Promise<HerdrPaneProcess | null>;
  /**
   * `454`: types one line into the pane (`herdr pane run <pane> <text>`), the way the manager's own messages reach a
   * Docker worker. herdr makes none of its agent checks here: the caller makes them all. A text holding a line break
   * is refused. Optional: a port without it can never send to a Docker worker.
   */
  runInPane?(paneId: string, text: string): Promise<HerdrAction>;
  /**
   * `459`: presses keys in the pane itself (`herdr pane send-keys <pane> <keys...>`), one argv word per key: how a
   * Docker worker's permission prompt is answered (herdr's agent commands refuse that pane). Host check passed
   * 2026-12-31 on a Docker container's pane (`1` and `esc`), gated by `DOCKER_PANE_KEYS_CHECKED`. herdr makes none
   * of its agent checks here: the caller makes them all. Optional: a port without it never presses keys there.
   */
  paneSendKeys?(paneId: string, keys: string[]): Promise<HerdrAction>;
}

/** `454`: the pane's front program as the Docker reply check reads it: its name and its `docker run --name`. */
export interface HerdrPaneProcess {
  /** The program's base name (`docker`, `zsh`, ...). */
  program: string;
  /** The `--name` of a `docker run` (or `docker container run`) in front, else null. */
  containerName: string | null;
}

/**
 * The one pane form this client passes to herdr: `w<id>:p<id>`, letters and digits only, as herdr prints
 * them (`w9:p47`, `wR:p3M`). A word herdr might resolve to another pane (`focused`, `current`, `1`) fails.
 */
export const HERDR_PANE_ID = /^w[A-Za-z0-9]{1,32}:p[A-Za-z0-9]{1,32}$/;

export function isHerdrPaneId(value: unknown): value is string {
  return typeof value === "string" && HERDR_PANE_ID.test(value);
}

const HERDR_TIMEOUT_MS = 5000;
const MAX_OUTPUT = 8 * 1024 * 1024;

function str(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** The pane array inside whatever wrapper herdr printed: a bare array, `{panes}`, `{result: {panes}}` or `{result: [...]}`. */
function paneArray(doc: unknown): unknown[] | null {
  if (Array.isArray(doc)) return doc;
  if (!doc || typeof doc !== "object") return null;
  const o = doc as Record<string, unknown>;
  if (Array.isArray(o.panes)) return o.panes;
  if (Array.isArray(o.result)) return o.result;
  if (o.result && typeof o.result === "object" && Array.isArray((o.result as Record<string, unknown>).panes))
    return (o.result as Record<string, unknown>).panes as unknown[];
  return null;
}

function parseJson(text: string): unknown {
  const t = text.trim();
  if (!t) return undefined;
  try {
    return JSON.parse(t);
  } catch {
    // herdr may print a notice line before the document: parse from the first bracket.
    const start = t.search(/[[{]/);
    if (start <= 0) return undefined;
    try {
      return JSON.parse(t.slice(start));
    } catch {
      return undefined;
    }
  }
}

/**
 * `herdr pane list`'s output as panes, or null when it is not a pane list (herdr's error JSON, a usage
 * message, nothing). A pane without a valid explicit id is dropped; every other field is optional.
 */
export function parsePaneList(stdout: string): HerdrPane[] | null {
  const list = paneArray(parseJson(stdout));
  if (!list) return null;
  const panes: HerdrPane[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const p = raw as Record<string, unknown>;
    const paneId = str(p.pane_id) ?? str(p.id);
    if (!isHerdrPaneId(paneId)) continue;
    const session = p.agent_session;
    const sessionValue =
      session && typeof session === "object" ? (session as Record<string, unknown>).value : str(session);
    panes.push({
      paneId,
      cwd: str(p.cwd) ?? "",
      agentStatus: str(p.agent_status),
      title: (str(p.terminal_title_stripped) ?? str(p.title) ?? "").trim(),
      sessionId: isValidSessionId(sessionValue) ? sessionValue : null,
    });
  }
  return panes;
}

function obj(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function baseName(value: string): string {
  return value.split(/[\\/]/).pop() ?? value;
}

/**
 * The front process of herdr 0.9.5's answer, `{result: {process_info: {foreground_processes: [...]}}}`: the list's
 * first entry (a Docker worker's pane lists `docker`, then the launcher's `node`). Any other shape is null.
 */
function frontProcess(doc: unknown): Record<string, unknown> | null {
  const info = obj(obj(obj(doc)?.result)?.process_info);
  const list = info?.foreground_processes;
  if (!Array.isArray(list) || list.length === 0) return null;
  return obj(list[0]);
}

/** A process record's `argv`: a non-empty array of strings, else null. */
function argvOf(p: Record<string, unknown>): string[] | null {
  const v = p.argv;
  if (!Array.isArray(v) || v.length === 0 || !v.every((w) => typeof w === "string")) return null;
  return v as string[];
}

/** `docker run` options that take no value, as a worker launch may spell them. */
const DOCKER_RUN_FLAGS = new Set([
  "-i",
  "-t",
  "-it",
  "-ti",
  "-d",
  "--interactive",
  "--tty",
  "--detach",
  "--rm",
  "--init",
  "--privileged",
  "--read-only",
]);
/** `docker run` options that take the next word as their value (when not written `--opt=value`). */
const DOCKER_RUN_VALUE_OPTIONS = new Set([
  "--name",
  "-e",
  "--env",
  "--env-file",
  "-v",
  "--volume",
  "--mount",
  "-w",
  "--workdir",
  "--network",
  "--net",
  "--network-alias",
  "-l",
  "--label",
  "--label-file",
  "-u",
  "--user",
  "--entrypoint",
  "-p",
  "--publish",
  "--add-host",
  "--cap-add",
  "--cap-drop",
  "-h",
  "--hostname",
  "--platform",
  "--pull",
  "-m",
  "--memory",
  "--cpus",
  "--security-opt",
  "--tmpfs",
  "--device",
  "--group-add",
  "--ulimit",
  "--shm-size",
  "--restart",
  "--ipc",
  "--pid",
  "--userns",
  "--gpus",
  "--runtime",
  "--dns",
  "--expose",
  "--log-driver",
  "--log-opt",
  "--stop-signal",
  "--stop-timeout",
]);

/**
 * The `--name` of a `docker run` argv, read only among docker run's own options, which end at the image (the first
 * word that is not an option or an option's value). A `--name` after the image is the container command's. Null
 * (refused by the caller) when there is none before the image, there are two, an option is one this list does not
 * know (its value could not be told from the image), or a `--` comes first.
 */
function dockerRunName(argv: string[]): string | null {
  const rest = argv[1] === "run" ? argv.slice(2) : argv[1] === "container" && argv[2] === "run" ? argv.slice(3) : null;
  if (!rest) return null;
  let name: string | null = null;
  let names = 0;
  for (let i = 0; i < rest.length; i++) {
    const word = rest[i] as string;
    if (!word.startsWith("-")) return names === 1 ? name : null; // the image: docker's own options end here
    if (word === "--") return null;
    if (DOCKER_RUN_FLAGS.has(word)) continue;
    const eq = word.indexOf("=");
    const option = word.startsWith("--") && eq > 0 ? word.slice(0, eq) : word;
    if (!DOCKER_RUN_VALUE_OPTIONS.has(option)) return null;
    let value: string | undefined;
    if (option !== word) value = word.slice(eq + 1);
    else value = rest[++i];
    if (value === undefined) return null;
    if (option === "--name") {
      name = value;
      names++;
    }
  }
  return null; // no image: not a run this check can read
}

/**
 * `454`: `herdr pane process-info`'s answer reduced to the front program and its `docker run --name`, or null when
 * it cannot be read with certainty: not herdr 0.9.5's shape, no front process, no `argv`, or a `name` or `argv0` that
 * disagrees with `argv[0]`'s base name. Exported for tests; nothing else of the answer leaves this function.
 */
export function parsePaneProcess(stdout: string): HerdrPaneProcess | null {
  if (herdrErrorText(stdout)) return null;
  const front = frontProcess(parseJson(stdout));
  if (!front) return null;
  const argv = argvOf(front);
  if (!argv || !argv[0]) return null;
  const program = baseName(argv[0]);
  const name = str(front.name);
  if (!program || name === null || baseName(name.trim()) !== program) return null;
  const argv0 = str(front.argv0);
  if (argv0 !== null && baseName(argv0.trim()) !== program) return null;
  return { program, containerName: program === "docker" ? dockerRunName(argv) : null };
}

/** Runs one herdr argv. Never throws: a missing binary, a timeout or a non-zero exit is `ok: false`. */
export type HerdrExec = (args: string[]) => Promise<{ ok: boolean; stdout: string; stderr: string }>;

/** herdr prints a server error as JSON with an `error` object (or string); anything else is not its answer. */
function herdrErrorText(output: string): string | null {
  const doc = parseJson(output);
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return null;
  const err = (doc as Record<string, unknown>).error;
  if (typeof err === "string") return err;
  if (err && typeof err === "object") return str((err as Record<string, unknown>).message) ?? JSON.stringify(err);
  return null;
}

/** The port over any `HerdrExec`: the argv and parsing rules, without the process. Exported for tests. */
export function herdrOver(exec: HerdrExec): HerdrPort {
  const act = async (args: string[], paneId: string): Promise<HerdrAction> => {
    if (!isHerdrPaneId(paneId)) return { ok: false, error: `"${paneId}" is not an explicit herdr pane id` };
    try {
      const r = await exec(args);
      const refused = herdrErrorText(r.stdout) ?? herdrErrorText(r.stderr);
      if (r.ok && !refused) return { ok: true };
      return { ok: false, error: refused ?? (r.stderr.trim() || r.stdout.trim() || "herdr could not be reached") };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };
  return {
    async listPanes() {
      try {
        const r = await exec(["pane", "list"]);
        return r.ok ? parsePaneList(r.stdout) : null;
      } catch {
        return null;
      }
    },
    async readPane(paneId) {
      if (!isHerdrPaneId(paneId)) return null;
      try {
        const r = await exec(["agent", "read", paneId]);
        return r.ok && !herdrErrorText(r.stdout) ? r.stdout : null;
      } catch {
        return null;
      }
    },
    promptAgent: (paneId, text) => act(["agent", "prompt", paneId, text], paneId),
    sendKeys: (paneId, keys) =>
      keys.length === 0
        ? Promise.resolve({ ok: false, error: "no keys to send" })
        : act(["agent", "send-keys", paneId, ...keys], paneId),
    focusPane: (paneId) => act(["agent", "focus", paneId], paneId),
    async paneProcess(paneId) {
      if (!isHerdrPaneId(paneId)) return null;
      try {
        const r = await exec(["pane", "process-info", "--pane", paneId]);
        return r.ok ? parsePaneProcess(r.stdout) : null;
      } catch {
        return null;
      }
    },
    runInPane(paneId, text) {
      if (/[\r\n]/.test(text)) return Promise.resolve({ ok: false, error: "the text holds a line break" });
      if (text.trim() === "") return Promise.resolve({ ok: false, error: "no text to send" });
      // One argv word, never with a `--` before it: herdr 0.9.5 takes a dash-leading text as the text (`-x`, even
      // `--help`), and an added `--` might be typed into the pane literally.
      return act(["pane", "run", paneId, text], paneId);
    },
    paneSendKeys: (paneId, keys) =>
      keys.length === 0
        ? Promise.resolve({ ok: false, error: "no keys to send" })
        : act(["pane", "send-keys", paneId, ...keys], paneId),
  };
}

/** Windows resolves a shim; everywhere else the binary is just `herdr`. */
function herdrNames(platform: NodeJS.Platform): string[] {
  return platform === "win32" ? ["herdr.exe", "herdr.cmd", "herdr"] : ["herdr"];
}

/**
 * The `herdr` this machine has, resolved with `fs` against the list the `claude` CLI is searched in. Not
 * found is not an error: every call then answers unavailable. Resolved per call, so a herdr installed while
 * the app runs is picked up at the next poll.
 */
export function nodeHerdr(opts: ResolveOptions & { timeoutMs?: number } = {}): HerdrPort {
  const platform = opts.platform ?? process.platform;
  const exec: HerdrExec = (args) =>
    new Promise((resolve) => {
      const found = resolveOnPath(herdrNames(platform), opts);
      if (!found.bin) {
        resolve({ ok: false, stdout: "", stderr: "herdr is not installed" });
        return;
      }
      const env = { ...(opts.env ?? process.env), PATH: claudeChildPath(opts) };
      execFile(
        found.bin,
        args,
        {
          encoding: "utf8",
          env,
          timeout: opts.timeoutMs ?? HERDR_TIMEOUT_MS,
          maxBuffer: MAX_OUTPUT,
          windowsHide: true,
        },
        (err, stdout, stderr) => resolve({ ok: !err, stdout: String(stdout ?? ""), stderr: String(stderr ?? "") })
      );
    });
  return herdrOver(exec);
}
