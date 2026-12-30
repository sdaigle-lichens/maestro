// `449`: the row times in the core. A transcript timestamp reaches the page's rows through the SDK's own reader
// (readMessagesFromEntries, the path a worker's kept transcript takes) and through conversationEntries, a row with
// none carries no `at` key, and workerConversationEntries keeps each source row's `at` on every output kind.
// Plain functions over recorded transcript shapes, node unit project.

import { describe, it, expect } from "vitest";

import { readMessagesFromEntries } from "../../src/core/agent-sdk";
import { conversationEntries, type ManagerMessage } from "../../src/core/manager-page";
import { workerConversationEntries } from "../../src/core/worker-conversation";
import type { ManagerConversationEntry } from "../../src/core/contracts";

const SID = "3f9c2a1e-6b7d-4e8f-9a0b-1c2d3e4f5a6b";
const T1 = "2026-12-30T09:00:00.000Z";
const T2 = "2026-12-30T09:01:00.000Z";
const T3 = "2026-12-30T09:02:00.000Z";
const T4 = "2026-12-30T09:03:00.000Z";
const T5 = "2026-12-30T09:04:00.000Z";

type Entry = { type: string; [k: string]: unknown };
const base = (uuid: string, parent: string | null, timestamp?: string): Entry => ({
  isSidechain: false,
  sessionId: SID,
  userType: "external",
  parentUuid: parent,
  uuid,
  ...(timestamp === undefined ? {} : { timestamp }),
});

/** A transcript: the person's typed prompt, the manager's text, two tool calls in two messages, a tool result. */
function transcript(stamps: {
  user?: string;
  text?: string;
  tool1?: string;
  tool2?: string;
  result?: string;
}): Entry[] {
  return [
    { ...base("u1", null, stamps.user), type: "user", message: { role: "user", content: "Please check the build." } },
    {
      ...base("a1", "u1", stamps.text),
      type: "assistant",
      message: { id: "msg_a1", role: "assistant", content: [{ type: "text", text: "On it, checking." }] },
    },
    {
      ...base("a2", "a1", stamps.tool1),
      type: "assistant",
      message: {
        id: "msg_a2",
        role: "assistant",
        content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "pnpm build" } }],
      },
    },
    {
      ...base("r1", "a2", stamps.result),
      type: "user",
      message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "ok" }] },
    },
    {
      ...base("a3", "r1", stamps.tool2),
      type: "assistant",
      message: {
        id: "msg_a3",
        role: "assistant",
        content: [{ type: "tool_use", id: "t2", name: "Read", input: { file_path: "/r/a.ts" } }],
      },
    },
  ];
}

async function rowsFrom(entries: Entry[]): Promise<ManagerConversationEntry[]> {
  const messages = await readMessagesFromEntries(SID, entries);
  return conversationEntries(messages as unknown as ManagerMessage[]);
}

describe("449: the real SDK reader passes the transcript time to the rows", () => {
  it("a manager text row and a tools row get their recorded times; the tools row takes its first call's", async () => {
    const rows = await rowsFrom(transcript({ user: T1, text: T2, tool1: T3, result: T4, tool2: T5 }));
    const manager = rows.find((r) => r.kind === "manager");
    const tools = rows.find((r) => r.kind === "tools");
    expect(manager).toBeDefined();
    expect(tools).toBeDefined();
    expect(manager && "at" in manager ? manager.at : undefined).toBe(T2);
    // the merged run of two calls in two messages keeps the first call's time (T3), not the second's (T5)
    expect(tools && "at" in tools ? tools.at : undefined).toBe(T3);
  });

  it("the person's typed row gets its time too", async () => {
    const rows = await rowsFrom(transcript({ user: T1, text: T2, tool1: T3, result: T4, tool2: T5 }));
    const user = rows.find((r) => r.kind === "user");
    expect(user && "at" in user ? user.at : undefined).toBe(T1);
  });

  it("a transcript with no timestamps gives rows with no at key", async () => {
    const rows = await rowsFrom(transcript({}));
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row).not.toHaveProperty("at");
  });
});

describe("449: conversationEntries carries only a parseable recorded time", () => {
  const one = (timestamp: unknown): ManagerConversationEntry[] =>
    conversationEntries([
      {
        type: "assistant",
        uuid: "a1",
        timestamp,
        message: { id: "m1", role: "assistant", content: [{ type: "text", text: "Done." }] },
      } as unknown as ManagerMessage,
    ]);

  it("an empty or unparseable timestamp gives no at, on a manager row", () => {
    expect(one("")[0]).not.toHaveProperty("at");
    expect(one("not a date")[0]).not.toHaveProperty("at");
    expect(one(42)[0]).not.toHaveProperty("at");
  });

  it("a parseable timestamp passes through unchanged", () => {
    expect(one(T2)[0]).toMatchObject({ kind: "manager", at: T2 });
  });

  it("an absorbed row carries its at when present and none when null", () => {
    const rows = conversationEntries(
      [
        {
          type: "assistant",
          uuid: "a1",
          message: { id: "m1", role: "assistant", content: [{ type: "text", text: "x" }] },
        } as unknown as ManagerMessage,
      ],
      [
        { afterIndex: 0, id: "q1", text: "Also this.", at: T3 },
        { afterIndex: 0, id: "q2", text: "Unclear.", at: null, unclear: true },
        { afterIndex: 0, id: "q3", text: "No time.", at: null },
      ]
    );
    expect(rows.find((r) => r.id === "q1")).toMatchObject({ kind: "user", at: T3 });
    expect(rows.find((r) => r.id === "q2")).toMatchObject({ kind: "input", unattributed: true });
    expect(rows.find((r) => r.id === "q2")).not.toHaveProperty("at");
    expect(rows.find((r) => r.id === "q3")).not.toHaveProperty("at");
  });
});

describe("449: workerConversationEntries keeps each source row's time on every kind", () => {
  it("every output kind carries its source's at; a row with none carries no at", () => {
    const withAt = (kind: string, id: string, text: string) => ({ kind, id, text, at: T4 }) as never;
    const out = workerConversationEntries(
      [
        withAt("manager", "a", "Done."),
        withAt("user", "b", "[manager message] Stop."),
        withAt("user", "c", "Typed."),
        withAt("input", "d", "Other."),
        { kind: "input", id: "e", text: "Unclear.", unattributed: true } as never,
        { kind: "manager", id: "f", text: "No time." } as never,
        { kind: "tools", id: "g", calls: [{ name: "Bash", detail: "pnpm build" }], at: T5 } as never,
      ],
      undefined
    );
    expect(out.map((r) => [r.kind, "at" in r ? r.at : "none"])).toEqual([
      ["worker", T4],
      ["manager-message", T4],
      ["user", T4],
      ["input", T4],
      ["unattributed", "none"],
      ["worker", "none"],
      ["tools", T5],
    ]);
  });

  it("the launch prompt and the unattributed launch row keep their time", () => {
    const task = "449-x.md";
    const launchText = "/maestro .claude/maestro-tasks/449-x.md";
    const out = workerConversationEntries(
      [
        { kind: "input", id: "l1", text: launchText, at: T1 } as never,
        { kind: "input", id: "l2", text: launchText, at: T2 } as never,
      ],
      { task, firstIsLaunch: true }
    );
    expect(out[0]).toMatchObject({ kind: "launch-prompt", at: T1 });
    expect(out[1]).toMatchObject({ kind: "unattributed", at: T2 });
  });
});
