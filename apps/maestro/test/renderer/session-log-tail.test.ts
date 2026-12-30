// session-log-tail.ts (`443`): the Log tab's tail state, and the pane layout for the width the tab has.

import { describe, it, expect } from "vitest";

import {
  initialLogTail,
  logGoneMessage,
  logPaneLayout,
  MAX_HELD_PUSHES,
  reduceLogTail,
  sessionLogRefKey,
} from "../../src/renderer/src/utils/session-log-tail";

const entry = (origin: string) => ({ ts: "t", origin, log: "x" }) as never;
const init = (token: number, origins: string[], truncated = false) => ({
  type: "init" as const,
  payload: { token, entries: origins.map(entry), truncated },
});
const append = (token: number, origins: string[]) => ({
  type: "entries" as const,
  payload: { token, entries: origins.map(entry) },
});

describe("reduceLogTail (443)", () => {
  it("holds pushes that arrive before open answers and replays them for the returned token", () => {
    let s = reduceLogTail(initialLogTail(), init(7, ["a"]));
    expect(s.status).toBe("opening");
    expect(s.held).toHaveLength(1);
    s = reduceLogTail(s, { type: "opened", token: 7 });
    expect(s).toMatchObject({ status: "live", token: 7, held: [] });
    expect(s.entries.map((e) => e.origin)).toEqual(["a"]);
  });

  it("drops held pushes that carry another token", () => {
    let s = reduceLogTail(initialLogTail(), init(3, ["old"]));
    s = reduceLogTail(s, { type: "opened", token: 4 });
    expect(s.status).toBe("opening");
    expect(s.entries).toEqual([]);
  });

  it("ignores foreign-token pushes after open, and entries before any init", () => {
    let s = reduceLogTail(initialLogTail(), { type: "opened", token: 1 });
    s = reduceLogTail(s, append(1, ["early"]));
    expect(s.entries).toEqual([]);
    s = reduceLogTail(s, init(1, ["a"]));
    s = reduceLogTail(s, append(2, ["stale"]));
    s = reduceLogTail(s, append(1, ["b"]));
    expect(s.entries.map((e) => e.origin)).toEqual(["a", "b"]);
  });

  it("bounds the held pushes, keeping the newest", () => {
    let s = initialLogTail();
    for (let i = 0; i < MAX_HELD_PUSHES + 10; i++) s = reduceLogTail(s, append(1, [String(i)]));
    expect(s.held).toHaveLength(MAX_HELD_PUSHES);
    expect((s.held[0] as { payload: { entries: { origin: string }[] } }).payload.entries[0]!.origin).toBe("10");
  });

  it("a gone push is not final: a later init brings the log back", () => {
    let s = reduceLogTail(initialLogTail(), { type: "opened", token: 1 });
    s = reduceLogTail(s, { type: "gone", payload: { token: 1, reason: "missing" } } as never);
    expect(s).toMatchObject({ status: "gone", gone: "missing" });
    s = reduceLogTail(s, init(1, ["a"]));
    expect(s.status).toBe("live");
  });

  it("a refusal stops the tail and keeps its sentence", () => {
    const s = reduceLogTail(initialLogTail(), { type: "refused", message: "Nope." });
    expect(s).toMatchObject({ status: "refused", message: "Nope." });
    expect(reduceLogTail(s, init(1, ["a"])).status).toBe("refused");
  });

  it("keeps the truncated flag of an init", () => {
    let s = reduceLogTail(initialLogTail(), { type: "opened", token: 1 });
    s = reduceLogTail(s, init(1, ["a"], true));
    expect(s.truncated).toBe(true);
  });
});

describe("logPaneLayout (443)", () => {
  it("uses three panes from 960 px, two from 600 px, else one (boundaries included)", () => {
    expect(logPaneLayout(960)).toBe("three");
    expect(logPaneLayout(959)).toBe("two");
    expect(logPaneLayout(600)).toBe("two");
    expect(logPaneLayout(599)).toBe("one");
    expect(logPaneLayout(0)).toBe("one");
  });
});

describe("log helpers (443)", () => {
  it("gives a sentence for every gone reason", () => {
    expect(logGoneMessage("no-session")).toMatch(/No session/);
    expect(logGoneMessage("missing")).toMatch(/not written a log/);
    expect(logGoneMessage("refused")).toMatch(/link/);
  });

  it("keys a ref by its content, so a new ref is a new open", () => {
    expect(sessionLogRefKey({ kind: "manager", key: "m" } as never)).not.toBe(
      sessionLogRefKey({ kind: "worker", key: "m", worker: "w" } as never)
    );
  });
});
