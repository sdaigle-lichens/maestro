// `363`: herdr's agent-status event subscription in herdr-events.ts: `parseHerdrEvent` tolerance, the socket path
// from `herdr status server`, and `herdrEventsOver`'s handshake, framing and unavailable answers. One test runs the
// adapter over a real unix socket served from a tmp dir (a stand-in server, not herdr). No herdr runs. Unit only.

import { describe, it, expect, afterEach } from "vitest";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

import {
  HERDR_EVENTS_BUILT_AGAINST,
  herdrEventsOver,
  parseHerdrEvent,
  parseSocketPath,
  type HerdrEvent,
  type HerdrEventState,
  type HerdrSocket,
} from "../../src/core/herdr-events.js";
import { skipInSandbox } from "../helpers/sandbox-skip.js";

// 420: skipped only where it breaks, with this reason (.claude/rules/sandbox-skipped-tests.md).
const IN_SANDBOX = skipInSandbox("the sandbox does not let it listen on a unix socket");

/** The live check's event line (2026-12-26, herdr 0.9.5). */
const LIVE_EVENT = JSON.stringify({
  data: { agent: "claude", agent_status: "idle", pane_id: "w1:pQ", workspace_id: "w1" },
  event: "pane.agent_status_changed",
});

describe("parseHerdrEvent (363)", () => {
  it("reads the live check's event", () => {
    expect(parseHerdrEvent(LIVE_EVENT)).toEqual({ paneId: "w1:pQ", agentStatus: "idle" });
  });

  it("accepts the underscore name and ignores unknown fields", () => {
    const line = JSON.stringify({
      event: "pane_agent_status_changed",
      extra: [1],
      data: { pane_id: "w2:p3", agent_status: "working", future: {} },
    });
    expect(parseHerdrEvent(line)).toEqual({ paneId: "w2:p3", agentStatus: "working" });
  });

  it("a missing status is null", () => {
    expect(parseHerdrEvent(JSON.stringify({ event: "pane.agent_status_changed", data: { pane_id: "w1:p1" } }))).toEqual(
      {
        paneId: "w1:p1",
        agentStatus: null,
      }
    );
  });

  it.each([
    ["garbage", "not json"],
    ["empty", ""],
    ["a scalar", "42"],
    ["null", "null"],
    ["an array", "[1,2]"],
    ["the subscribe reply", JSON.stringify({ id: "maestro-1", result: { type: "subscription_started" } })],
    ["another event", JSON.stringify({ event: "pane.output_matched", data: { pane_id: "w1:p1" } })],
    ["no pane id", JSON.stringify({ event: "pane.agent_status_changed", data: { agent_status: "idle" } })],
    ["a focused pane", JSON.stringify({ event: "pane.agent_status_changed", data: { pane_id: "focused" } })],
    ["a numeric pane id", JSON.stringify({ event: "pane.agent_status_changed", data: { pane_id: 1 } })],
    [
      "a non-string status",
      JSON.stringify({ event: "pane.agent_status_changed", data: { pane_id: "w1:p1", agent_status: 3 } }),
    ],
  ])("ignores %s without a throw", (label, line) => {
    const parsed = parseHerdrEvent(line);
    if (label === "a non-string status") expect(parsed).toEqual({ paneId: "w1:p1", agentStatus: null });
    else expect(parsed).toBeNull();
  });

  it("records the version it was built against", () => {
    expect(HERDR_EVENTS_BUILT_AGAINST).toBe("0.9.5 / protocol 22");
  });
});

describe("parseSocketPath (363)", () => {
  it("reads the socket: line", () => {
    expect(parseSocketPath("status: running\nsocket: /run/user/1/herdr.sock\npid: 4\n")).toBe("/run/user/1/herdr.sock");
  });
  it.each(["", "status: stopped", "sockets: /x"])("answers null for %j", (text) => {
    expect(parseSocketPath(text)).toBeNull();
  });
});

/** A fake socket: records writes; the test emits connect, data, error and close. */
class FakeSocket extends EventEmitter implements HerdrSocket {
  written: string[] = [];
  destroyed = false;
  write(text: string) {
    this.written.push(text);
    return true;
  }
  destroy() {
    this.destroyed = true;
    return this;
  }
}

function harness(socketPath: string | null = "/tmp/herdr.sock") {
  const sockets: FakeSocket[] = [];
  const events: HerdrEvent[] = [];
  const states: HerdrEventState[] = [];
  const source = herdrEventsOver(
    {
      socketPath: async () => socketPath,
      connect: () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
    },
    { onEvent: (e) => events.push(e), onState: (s) => states.push(s) }
  );
  return { source, sockets, events, states };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const reply = (s: FakeSocket, type = "subscription_started") => {
  const id = JSON.parse(s.written[0]).id;
  s.emit("data", JSON.stringify({ id, result: { type } }) + "\n");
};

describe("herdrEventsOver (363)", () => {
  it("subscribes with one entry per pane, goes live on subscription_started, then delivers events", async () => {
    const h = harness();
    h.source.watch(["w1:p2", "w1:p1", "focused", "w1:p1"]);
    await tick();
    const s = h.sockets[0];
    s.emit("connect");
    const request = JSON.parse(s.written[0]);
    expect(s.written[0].endsWith("\n")).toBe(true);
    expect(request.method).toBe("events.subscribe");
    expect(request.params.subscriptions).toEqual([
      { type: "pane.agent_status_changed", pane_id: "w1:p1" },
      { type: "pane.agent_status_changed", pane_id: "w1:p2" },
    ]);
    reply(s);
    expect(h.states).toEqual(["live"]);
    // One event split across two chunks, then two events and junk in one chunk.
    s.emit("data", LIVE_EVENT.slice(0, 20));
    s.emit("data", LIVE_EVENT.slice(20) + "\n");
    s.emit(
      "data",
      "junk\n" +
        JSON.stringify({ event: "pane_agent_status_changed", data: { pane_id: "w1:p1", agent_status: "working" } }) +
        "\n"
    );
    expect(h.events).toEqual([
      { paneId: "w1:pQ", agentStatus: "idle" },
      { paneId: "w1:p1", agentStatus: "working" },
    ]);
    h.source.close();
    expect(s.destroyed).toBe(true);
  });

  it.each([
    ["herdr not running (no socket path)", "nopath"],
    ["a refused subscribe", "refused"],
    ["a socket error", "error"],
    ["a dropped connection", "close"],
  ])("%s is unavailable, once", async (_label, how) => {
    const h = harness(how === "nopath" ? null : "/tmp/herdr.sock");
    h.source.watch(["w1:p1"]);
    await tick();
    const s = h.sockets[0];
    if (s) {
      s.emit("connect");
      if (how === "refused")
        s.emit("data", JSON.stringify({ id: JSON.parse(s.written[0]).id, error: { message: "no" } }) + "\n");
      if (how === "error") s.emit("error", new Error("ECONNREFUSED"));
      if (how === "close") {
        reply(s);
        s.emit("close");
      }
      s.emit("close");
    }
    expect(h.states.filter((x) => x === "unavailable")).toEqual(["unavailable"]);
  });

  it("the same set while live does not reconnect; after unavailable it does; a new set replaces the connection", async () => {
    const h = harness();
    h.source.watch(["w1:p1"]);
    await tick();
    h.sockets[0].emit("connect");
    reply(h.sockets[0]);
    h.source.watch(["w1:p1"]);
    await tick();
    expect(h.sockets).toHaveLength(1);
    h.sockets[0].emit("close");
    h.source.watch(["w1:p1"]);
    await tick();
    expect(h.sockets).toHaveLength(2);
    h.source.watch(["w1:p1", "w1:p2"]);
    await tick();
    expect(h.sockets).toHaveLength(3);
    expect(h.sockets[1].destroyed).toBe(true);
    // The replaced connection's late close is not reported.
    h.sockets[1].emit("close");
    expect(h.states).toEqual(["live", "unavailable"]);
    h.source.watch([]);
    expect(h.sockets[2].destroyed).toBe(true);
    h.source.close();
  });

  it("a throwing handler never breaks the connection", async () => {
    const sockets: FakeSocket[] = [];
    const source = herdrEventsOver(
      {
        socketPath: async () => "/x",
        connect: () => {
          const s = new FakeSocket();
          sockets.push(s);
          return s;
        },
      },
      {
        onEvent: () => {
          throw new Error("handler");
        },
        onState: () => {
          throw new Error("handler");
        },
      }
    );
    source.watch(["w1:p1"]);
    await tick();
    sockets[0].emit("connect");
    expect(() => {
      reply(sockets[0]);
      sockets[0].emit("data", LIVE_EVENT + "\n");
    }).not.toThrow();
    source.close();
  });
});

describe("herdrEventsOver over a real unix socket (363)", () => {
  let dir = "";
  let server: net.Server | null = null;
  afterEach(async () => {
    await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
    server = null;
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  (process.platform === "win32" ? it.skip : IN_SANDBOX)("frames newline-delimited JSON both ways", async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-363-"));
    const sock = path.join(dir, "h.sock");
    const received: string[] = [];
    server = net.createServer((c) => {
      let buf = "";
      c.on("data", (d) => {
        buf += d.toString("utf8");
        const nl = buf.indexOf("\n");
        if (nl < 0) return;
        const req = JSON.parse(buf.slice(0, nl));
        received.push(req.method);
        c.write(JSON.stringify({ id: req.id, result: { type: "subscription_started" } }) + "\n" + LIVE_EVENT + "\n");
      });
    });
    await new Promise<void>((r) => server!.listen(sock, () => r()));
    const events: HerdrEvent[] = [];
    const states: HerdrEventState[] = [];
    const source = herdrEventsOver(
      { socketPath: async () => sock, connect: (p) => net.createConnection(p) },
      { onEvent: (e) => events.push(e), onState: (s) => states.push(s) }
    );
    source.watch(["w1:pQ"]);
    for (let i = 0; i < 100 && events.length === 0; i++) await new Promise((r) => setTimeout(r, 10));
    expect(received).toEqual(["events.subscribe"]);
    expect(states).toEqual(["live"]);
    expect(events).toEqual([{ paneId: "w1:pQ", agentStatus: "idle" }]);
    source.close();
  });
});
