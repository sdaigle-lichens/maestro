// `363` gap fill: herdrEventsOver's handshake timeout, socket-path and connect failures, the request-id and reply
// rules, the 1 MiB unterminated-buffer boundary, close, and parseHerdrEvent / parseSocketPath edges (the grammar's
// accepted and rejected forms). A fake socket and fake timers; no herdr runs. Unit only.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { EventEmitter } from "node:events";

import {
  herdrEventsOver,
  parseHerdrEvent,
  parseSocketPath,
  type HerdrEvent,
  type HerdrEventState,
  type HerdrSocket,
} from "../../src/core/herdr-client.js";

class FakeSocket extends EventEmitter implements HerdrSocket {
  written: string[] = [];
  destroyed = false;
  throwOnWrite = false;
  write(text: string) {
    if (this.throwOnWrite) throw new Error("EPIPE");
    this.written.push(text);
    return true;
  }
  destroy() {
    this.destroyed = true;
    return this;
  }
}

const LIVE_EVENT = JSON.stringify({
  data: { agent: "claude", agent_status: "idle", pane_id: "w1:pQ", workspace_id: "w1" },
  event: "pane.agent_status_changed",
});

function harnessWith(deps: {
  socketPath?: () => Promise<string | null>;
  connect?: (p: string) => HerdrSocket;
  throwOnWrite?: boolean;
}) {
  const sockets: FakeSocket[] = [];
  const events: HerdrEvent[] = [];
  const states: HerdrEventState[] = [];
  const source = herdrEventsOver(
    {
      socketPath: deps.socketPath ?? (async () => "/tmp/herdr.sock"),
      connect:
        deps.connect ??
        (() => {
          const s = new FakeSocket();
          s.throwOnWrite = deps.throwOnWrite ?? false;
          sockets.push(s);
          return s;
        }),
    },
    { onEvent: (e) => events.push(e), onState: (s) => states.push(s) }
  );
  return { source, sockets, events, states };
}

const tick = () => vi.advanceTimersByTimeAsync(0);

const requestId = (s: FakeSocket) => JSON.parse(s.written[0]).id as string;
const reply = (s: FakeSocket, type = "subscription_started") =>
  s.emit("data", JSON.stringify({ id: requestId(s), result: { type } }) + "\n");

beforeEach(() => {});

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("herdrEventsOver gaps (363)", () => {
  it("no reply to the subscribe within 5 s is unavailable, once", async () => {
    const h = harnessWith({});
    h.source.watch(["w1:p1"]);
    await tick();
    h.sockets[0].emit("connect");
    await vi.advanceTimersByTimeAsync(4999);
    expect(h.states).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.states).toEqual(["unavailable"]);
    expect(h.sockets[0].destroyed).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(h.states).toEqual(["unavailable"]);
    h.source.close();
  });

  it("the reply clears the handshake timer: no unavailable later", async () => {
    const h = harnessWith({});
    h.source.watch(["w1:p1"]);
    await tick();
    h.sockets[0].emit("connect");
    await vi.advanceTimersByTimeAsync(1000);
    reply(h.sockets[0]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(h.states).toEqual(["live"]);
    h.source.close();
  });

  it("a socket path that rejects is unavailable and opens no socket", async () => {
    const h = harnessWith({ socketPath: () => Promise.reject(new Error("exec failed")) });
    h.source.watch(["w1:p1"]);
    await tick();
    expect(h.sockets).toEqual([]);
    expect(h.states).toEqual(["unavailable"]);
    h.source.close();
  });

  it("a connect that throws is unavailable, not a throw from watch", async () => {
    const h = harnessWith({
      connect: () => {
        throw new Error("ENOENT");
      },
    });
    expect(() => h.source.watch(["w1:p1"])).not.toThrow();
    await tick();
    expect(h.states).toEqual(["unavailable"]);
    h.source.close();
  });

  it("a subscribe write that throws is unavailable", async () => {
    const h = harnessWith({ throwOnWrite: true });
    h.source.watch(["w1:p1"]);
    await tick();
    h.sockets[0].emit("connect");
    expect(h.states).toEqual(["unavailable"]);
    expect(h.sockets[0].destroyed).toBe(true);
    h.source.close();
  });

  it("a reply to another request id is ignored; a non-JSON line before the reply is ignored", async () => {
    const h = harnessWith({});
    h.source.watch(["w1:p1"]);
    await tick();
    const s = h.sockets[0];
    s.emit("connect");
    s.emit(
      "data",
      "a notice from herdr\n[1,2]\n" + JSON.stringify({ id: "other", result: { type: "subscription_started" } }) + "\n"
    );
    expect(h.states).toEqual([]);
    reply(s);
    expect(h.states).toEqual(["live"]);
    h.source.close();
  });

  it("a reply with our id and a result other than subscription_started is unavailable", async () => {
    const h = harnessWith({});
    h.source.watch(["w1:p1"]);
    await tick();
    const s = h.sockets[0];
    s.emit("connect");
    reply(s, "something_else");
    expect(h.states).toEqual(["unavailable"]);
    expect(s.destroyed).toBe(true);
    h.source.close();
  });

  it("an unterminated line of exactly 1 MiB keeps the stream live; one more character is unavailable", async () => {
    const h = harnessWith({});
    h.source.watch(["w1:p1"]);
    await tick();
    const s = h.sockets[0];
    s.emit("connect");
    reply(s);
    s.emit("data", "x".repeat(1024 * 1024));
    expect(h.states).toEqual(["live"]);
    s.emit("data", "x");
    expect(h.states).toEqual(["live", "unavailable"]);
    h.source.close();
  });

  it("after close, data on the old connection delivers nothing", async () => {
    const h = harnessWith({});
    h.source.watch(["w1:p1"]);
    await tick();
    const s = h.sockets[0];
    s.emit("connect");
    reply(s);
    h.source.close();
    s.emit("data", LIVE_EVENT + "\n");
    s.emit("close");
    expect(h.events).toEqual([]);
    expect(h.states).toEqual(["live"]);
  });

  it("watching an empty set after live closes quietly: no state is reported", async () => {
    const h = harnessWith({});
    h.source.watch(["w1:p1"]);
    await tick();
    const s = h.sockets[0];
    s.emit("connect");
    reply(s);
    h.source.watch([]);
    expect(s.destroyed).toBe(true);
    expect(h.states).toEqual(["live"]);
    h.source.close();
  });
});

describe("parseHerdrEvent edges (363)", () => {
  it("takes the event name from type when event is absent", () => {
    expect(parseHerdrEvent(JSON.stringify({ type: "pane.agent_status_changed", data: { pane_id: "w1:p1" } }))).toEqual({
      paneId: "w1:p1",
      agentStatus: null,
    });
  });

  it("reads the pane and status from the top level when data is not an object", () => {
    expect(
      parseHerdrEvent(
        JSON.stringify({ event: "pane.agent_status_changed", data: "x", pane_id: "w1:p1", agent_status: "done" })
      )
    ).toEqual({ paneId: "w1:p1", agentStatus: "done" });
  });

  it("accepts any mix of dots and underscores in the event name", () => {
    for (const name of ["pane_agent_status_changed", "pane.agent_status.changed", "pane_agent.status_changed"]) {
      expect(parseHerdrEvent(JSON.stringify({ event: name, data: { pane_id: "w1:p1" } }))?.paneId).toBe("w1:p1");
    }
  });

  it.each([
    ["wA:pB", true],
    ["w1:p", false],
    ["w:p1", false],
    ["w1:p1 ", false],
    ["W1:p1", false],
    ["w1-x:p1", false],
    ["w" + "a".repeat(32) + ":p1", true],
    ["w" + "a".repeat(33) + ":p1", false],
    ["w1:p" + "b".repeat(32), true],
    ["w1:p" + "b".repeat(33), false],
    ["current", false],
    ["1", false],
  ])("pane id %j accepted: %s", (paneId, ok) => {
    const got = parseHerdrEvent(JSON.stringify({ event: "pane.agent_status_changed", data: { pane_id: paneId } }));
    expect(got === null).toBe(!ok);
  });
});

describe("parseSocketPath edges (363)", () => {
  it("keeps spaces inside the path and trims the ends", () => {
    expect(parseSocketPath("socket:   /tmp/a b/herdr.sock  \n")).toBe("/tmp/a b/herdr.sock");
  });

  it.each([
    ["an empty socket: line before another line", "socket:\npid: 4\n", null],
    ["the same with CRLF line ends", "socket:\r\npid: 4\r\n", null],
    ["a blank line then a path on the next line", "socket:\n\n/tmp/x.sock\n", null],
    ["an empty socket: line before a valid socket: line", "socket:\nsocket: /real.sock\n", "/real.sock"],
    ["a lone CR line end, empty socket: line before another line", "socket:\rpid: 4\r", null],
    ["a lone CR line end, path on the next line", "socket:\r/tmp/x.sock\r", null],
    ["a lone CR, then a valid socket: line", "socket:\rsocket: /real.sock\r", "/real.sock"],
    ["tabs after the colon, then the next line", "socket:\t\npid: 4\n", null],
    ["spaces only after the colon, then the next line", "socket:   \n   status: running\n", null],
    ["a value on the socket: line with a CR-only end is kept", "socket: /tmp/herdr.sock\rpid: 4\r", "/tmp/herdr.sock"],
  ])("does not borrow a value from a following line: %s", (_label, text, want) => {
    expect(parseSocketPath(text)).toBe(want);
  });
});
