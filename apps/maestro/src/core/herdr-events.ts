// `363`: herdr's agent-status event subscription, the one long-lived connection the app keeps to herdr:
// `events.subscribe` over herdr's local socket (`node:net`) for explicit pane ids, newline-delimited JSON both
// ways. App-only and never bundled: kept out of herdr-client.ts on purpose, because the plugin's maestro-epic.cjs
// bundles herdr-client.ts and this task changes no plugin file. Nothing under plugin-entries may import it.
//
// The same client rules as herdr-client.ts: explicit pane ids only (`isHerdrPaneId`), `herdr` found on the GUI
// PATH (`resolveOnPath`), `execFile` with an argv for `herdr status server`, and tolerant parsing where anything
// unreadable is "unavailable", never a throw.

import { execFile } from "node:child_process";
import net from "node:net";

import { claudeChildPath, resolveOnPath, type ResolveOptions } from "./claude-cli.js";
import { isHerdrPaneId } from "./herdr-client.js";

/**
 * The herdr version and socket protocol the event subscription was built against (the live check of
 * 2026-12-26: newline-delimited JSON on the unix socket `herdr status server` names, `events.subscribe`
 * answered by `subscription_started`, then `pane.agent_status_changed` events on the same connection).
 */
export const HERDR_EVENTS_BUILT_AGAINST = "0.9.5 / protocol 22";

export type HerdrEventOptions = ResolveOptions & { timeoutMs?: number };

const HERDR_STATUS_TIMEOUT_MS = 5000;
const MAX_STATUS_OUTPUT = 1024 * 1024;

function str(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** Windows resolves a shim; everywhere else the binary is just `herdr` (herdr-client.ts's rule). */
function herdrNames(platform: NodeJS.Platform): string[] {
  return platform === "win32" ? ["herdr.exe", "herdr.cmd", "herdr"] : ["herdr"];
}

/** The socket path from `herdr status server`, or null: herdr missing, not running, timed out or unreadable. */
function herdrStatusSocket(opts: HerdrEventOptions): Promise<string | null> {
  const platform = opts.platform ?? process.platform;
  return new Promise((resolve) => {
    const found = resolveOnPath(herdrNames(platform), opts);
    if (!found.bin) {
      resolve(null);
      return;
    }
    const env = { ...(opts.env ?? process.env), PATH: claudeChildPath(opts) };
    execFile(
      found.bin,
      ["status", "server"],
      {
        encoding: "utf8",
        env,
        timeout: opts.timeoutMs ?? HERDR_STATUS_TIMEOUT_MS,
        maxBuffer: MAX_STATUS_OUTPUT,
        windowsHide: true,
      },
      (err, stdout) => resolve(err ? null : parseSocketPath(String(stdout ?? "")))
    );
  });
}

/** One agent-status change herdr reported for an explicit pane. */
export interface HerdrEvent {
  paneId: string;
  /** herdr's new `agent_status` (`working`, `idle`, ...), or null when the event carried none. */
  agentStatus: string | null;
}

/** `live`: herdr confirmed the subscription. `unavailable`: refused, dropped, unreadable or herdr absent. */
export type HerdrEventState = "live" | "unavailable";

export interface HerdrEventHandlers {
  onEvent(event: HerdrEvent): void;
  onState(state: HerdrEventState): void;
}

/**
 * A subscription to herdr's agent-status events for a set of panes. Injected: `nodeHerdrEvents()` in the
 * app, a fake in tests. Never throws; every failure arrives as `onState("unavailable")`.
 */
export interface HerdrEventSource {
  /**
   * Replaces the watched pane set. A different set opens a new connection for it; the same set while connecting
   * or live changes nothing; the same set after `unavailable` reconnects. An empty set closes the connection
   * and reports nothing. Ids that are not explicit pane ids are dropped.
   */
  watch(paneIds: string[]): void;
  /** Closes the connection; no callback fires after this. */
  close(): void;
}

/** The one subscribable type the app uses (dots, per the schema); it needs a `pane_id` per entry. */
const AGENT_STATUS_EVENT = "pane.agent_status_changed";
/** No reply to the subscribe request within this long is unavailable. */
const HERDR_SUBSCRIBE_TIMEOUT_MS = 5000;
/**
 * An unfinished line (no newline yet, after every complete line was handled) longer than this is not herdr
 * talking: unavailable. Complete lines are not measured.
 */
const MAX_EVENT_LINE = 1024 * 1024;

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * One line of herdr's event stream as an agent-status change, or null for anything else: unreadable JSON, another
 * event, a reply, or a pane id that is not explicit. Accepts the event name with dots or underscores
 * (`pane.agent_status_changed`, `pane_agent_status_changed`) and ignores unknown fields. Never throws.
 */
export function parseHerdrEvent(line: string): HerdrEvent | null {
  let doc: unknown;
  try {
    doc = JSON.parse(line);
  } catch {
    return null;
  }
  const o = record(doc);
  if (!o) return null;
  const name = str(o.event) ?? str(o.type);
  if (!name || name.replace(/\./g, "_") !== "pane_agent_status_changed") return null;
  const data = record(o.data) ?? o;
  const paneId = data.pane_id;
  if (!isHerdrPaneId(paneId)) return null;
  return { paneId, agentStatus: str(data.agent_status) };
}

/** The socket path on the `socket:` line of `herdr status server`, or null. */
export function parseSocketPath(stdout: string): string | null {
  // Line by line, horizontal space only: the value must sit on the `socket:` line itself, never borrowed from the
  // next line. A `socket:` line with no value is skipped, so a later one with a value still counts.
  for (const line of stdout.split(/\r?\n|\r/)) {
    const m = /^[ \t]*socket:[ \t]*(\S(?:.*\S)?)[ \t]*$/.exec(line);
    if (m) return m[1];
  }
  return null;
}

/** The stream side of a connection, as `net.Socket` provides it. Narrow so a test can pass a fake. */
export interface HerdrSocket {
  on(event: "connect", cb: () => void): unknown;
  on(event: "data", cb: (chunk: Buffer | string) => void): unknown;
  on(event: "error", cb: (err: Error) => void): unknown;
  on(event: "close", cb: () => void): unknown;
  write(text: string): unknown;
  destroy(): unknown;
}

export interface HerdrEventDeps {
  /** herdr's socket path for this connection attempt, or null when herdr is not running. */
  socketPath(): Promise<string | null>;
  connect(socketPath: string): HerdrSocket;
}

/**
 * The subscription over any socket: the handshake, the framing, the replace-on-change rule and the
 * unavailable answers, without `node:net`. Exported for tests.
 */
export function herdrEventsOver(deps: HerdrEventDeps, handlers: HerdrEventHandlers): HerdrEventSource {
  let watched = "";
  let status: "idle" | "connecting" | "live" | "down" = "idle";
  let gen = 0;
  let sock: HerdrSocket | null = null;
  let handshake: ReturnType<typeof setTimeout> | null = null;

  const call = (fn: () => void): void => {
    try {
      fn();
    } catch {
      // A handler's failure is the driver's, never the connection's.
    }
  };
  const drop = (): void => {
    if (handshake) clearTimeout(handshake);
    handshake = null;
    const s = sock;
    sock = null;
    if (s) {
      try {
        s.destroy();
      } catch {
        // already gone
      }
    }
  };
  const fail = (g: number): void => {
    if (g !== gen || status === "down" || status === "idle") return;
    drop();
    status = "down";
    call(() => handlers.onState("unavailable"));
  };

  const open = (g: number, paneIds: string[]): void => {
    const requestId = `maestro-${g}`;
    let buffer = "";
    const onLine = (line: string): void => {
      if (!line.trim()) return;
      if (status === "connecting") {
        let reply: Record<string, unknown> | null = null;
        try {
          reply = record(JSON.parse(line));
        } catch {
          reply = null;
        }
        if (!reply || reply.id !== requestId) return; // not our reply (a notice, an early event): ignored
        if (str(record(reply.result)?.type) !== "subscription_started") return fail(g);
        if (handshake) clearTimeout(handshake);
        handshake = null;
        status = "live";
        call(() => handlers.onState("live"));
        return;
      }
      const event = parseHerdrEvent(line);
      if (event) call(() => handlers.onEvent(event));
    };
    void deps
      .socketPath()
      .catch(() => null)
      .then((socketPath) => {
        if (g !== gen) return;
        if (!socketPath) return fail(g);
        let s: HerdrSocket;
        try {
          s = deps.connect(socketPath);
        } catch {
          return fail(g);
        }
        sock = s;
        handshake = setTimeout(() => fail(g), HERDR_SUBSCRIBE_TIMEOUT_MS);
        s.on("connect", () => {
          if (g !== gen) return;
          const request = {
            id: requestId,
            method: "events.subscribe",
            params: { subscriptions: paneIds.map((pane_id) => ({ type: AGENT_STATUS_EVENT, pane_id })) },
          };
          try {
            s.write(JSON.stringify(request) + "\n");
          } catch {
            fail(g);
          }
        });
        s.on("data", (chunk) => {
          if (g !== gen) return;
          buffer += typeof chunk === "string" ? chunk : chunk.toString("utf8");
          let nl = buffer.indexOf("\n");
          while (nl >= 0 && g === gen) {
            const line = buffer.slice(0, nl);
            buffer = buffer.slice(nl + 1);
            onLine(line);
            nl = buffer.indexOf("\n");
          }
          if (buffer.length > MAX_EVENT_LINE) fail(g);
        });
        s.on("error", () => fail(g));
        s.on("close", () => fail(g));
      });
  };

  return {
    watch(paneIds) {
      const ids = [...new Set(paneIds.filter(isHerdrPaneId))].sort();
      const key = ids.join(",");
      if (key === watched && (status === "connecting" || status === "live")) return;
      gen += 1;
      drop();
      watched = key;
      if (ids.length === 0) {
        status = "idle";
        return;
      }
      status = "connecting";
      open(gen, ids);
    },
    close() {
      gen += 1;
      drop();
      watched = "";
      status = "idle";
    },
  };
}

/**
 * The app's subscription: the socket path from `herdr status server` (read at each connection, so a restarted
 * herdr is found), then a unix socket (a named pipe on Windows) through `node:net`.
 */
export function nodeHerdrEvents(opts: HerdrEventOptions, handlers: HerdrEventHandlers): HerdrEventSource {
  return herdrEventsOver(
    {
      socketPath: () => herdrStatusSocket(opts),
      connect: (socketPath) => net.createConnection(socketPath),
    },
    handlers
  );
}
