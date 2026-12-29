// 441: the waiting row and the real row for one send. An absorbed message is a user row with its queue time (the
// entry timestamp, else the attachment one), taken after the send; the same one-to-one match as 414 replaces the
// waiting row. Pure helpers, node project (the core side is test/core/manager-absorbed-441.test.ts).

import { describe, it, expect } from "vitest";

import type { ManagerConversationEntry } from "../../src/shared/ipc";
import { unmatchedPendingReplies, type PendingReply } from "../../src/renderer/src/utils/manager-page";

const SENT = "2026-12-29T18:31:40.000Z";
const QUEUED = "2026-12-29T18:31:45.102Z";
const pending = (id: string, text: string, sentAt = SENT): PendingReply => ({ id, text, sentAt, state: "working" });
const userRow = (id: string, text: string, at?: string): ManagerConversationEntry =>
  at === undefined ? { kind: "user", id, text } : { kind: "user", id, text, at };
const ids = (left: PendingReply[]) => left.map((p) => p.id);

describe("waiting row and absorbed row (441)", () => {
  it("an absorbed row after the send replaces the waiting row: one row, not two", () => {
    const rows = [userRow("att1", "Also check the lint.", QUEUED)];
    expect(ids(unmatchedPendingReplies(rows, [pending("p1", "Also check the lint.")]))).toEqual([]);
  });

  it("with no matching row the waiting row stays", () => {
    const rows = [userRow("att1", "Something else.", QUEUED)];
    expect(ids(unmatchedPendingReplies(rows, [pending("p1", "Also check the lint.")]))).toEqual(["p1"]);
  });

  it("two identical sends with one absorbed row: the later send keeps its waiting row", () => {
    const left = unmatchedPendingReplies(
      [userRow("att1", "ok", "2026-12-29T18:31:45.000Z")],
      [pending("p1", "ok", "2026-12-29T18:31:40.000Z"), pending("p2", "ok", "2026-12-29T18:33:00.000Z")]
    );
    expect(ids(left)).toEqual(["p2"]);
  });

  it("two identical sends with two absorbed rows: none stays", () => {
    const left = unmatchedPendingReplies(
      [userRow("att1", "ok", "2026-12-29T18:31:45.000Z"), userRow("att2", "ok", "2026-12-29T18:33:05.000Z")],
      [pending("p1", "ok", "2026-12-29T18:31:40.000Z"), pending("p2", "ok", "2026-12-29T18:33:00.000Z")]
    );
    expect(left).toEqual([]);
  });

  it("an absorbed row earlier than the send (an older identical message) does not match", () => {
    const rows = [userRow("att1", "ok", "2026-12-29T18:30:00.000Z")];
    expect(ids(unmatchedPendingReplies(rows, [pending("p1", "ok")]))).toEqual(["p1"]);
  });

  it("an absorbed row with no time matches nothing: the waiting row stays", () => {
    const rows = [userRow("att1", "Also check the lint.")];
    expect(ids(unmatchedPendingReplies(rows, [pending("p1", "Also check the lint.")]))).toEqual(["p1"]);
  });

  it("a message queued at the turn end and sent as an ordinary prompt: its one row replaces the waiting row", () => {
    const ordinary = userRow("ord1", "Also check the lint.", "2026-12-29T18:40:00.000Z");
    const left = unmatchedPendingReplies(
      [ordinary],
      [pending("p1", "Also check the lint.", "2026-12-29T18:39:50.000Z")]
    );
    expect(left).toEqual([]);
  });

  it("one row never answers two sends, even when its text matches both", () => {
    const left = unmatchedPendingReplies([userRow("att1", "ok", QUEUED)], [pending("p1", "ok"), pending("p2", "ok")]);
    expect(ids(left)).toEqual(["p2"]);
  });
});
