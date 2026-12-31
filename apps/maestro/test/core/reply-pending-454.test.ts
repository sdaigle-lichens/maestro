// `454`: the waiting-row grammar a sent text is matched by (core/reply-pending.ts) and the renderer's pending matching
// over it (renderer utils/manager-page.ts: pendingFor, unmatchedPendingReplies, customSlashNames). Pure functions over
// the recorded forms: a custom command's `<command-name>` record, arguments containing `<`, a built-in `/clear` with
// no row. Unit only.

import { describe, it, expect } from "vitest";

import { recordedCommandOf, pendingMatchFor, rowMatchesPending, slashCommandOf } from "../../src/core/reply-pending.js";
import { opensAsManagerMessage } from "../../src/core/worker-conversation.js";
import {
  customSlashNames,
  pendingFor,
  unmatchedPendingReplies,
  MANAGER_TEXT_ROW_KINDS,
  SESSION_TEXT_ROW_KINDS,
} from "../../src/renderer/src/utils/manager-page.js";

const SENT = "2026-12-31T10:00:00.000Z";
const AFTER = "2026-12-31T10:00:05.000Z";
const BEFORE = "2026-12-31T09:59:00.000Z";
const recorded = (name: string, args?: string) =>
  `<command-message>${name} is running…</command-message>\n<command-name>/${name}</command-name>` +
  (args === undefined ? "" : `<command-args>${args}</command-args>`);

describe("slash text (454): what a waiting row waits for", () => {
  it("parses a slash command's name and arguments, trimmed; other text is not a command", () => {
    expect(slashCommandOf("/review  fix <x>  ")).toEqual({ name: "review", args: "fix <x>" });
    expect(slashCommandOf("/clear")).toEqual({ name: "clear", args: "" });
    expect(slashCommandOf("//double")).toBeNull();
    expect(slashCommandOf("/")).toBeNull();
    expect(slashCommandOf("say /clear")).toBeNull();
  });

  it("a built-in such as /clear gets no waiting row; a custom command waits for its recorded form", () => {
    expect(pendingMatchFor("/clear", ["review"])).toBeNull();
    expect(pendingMatchFor("/review fix <x>", ["review"])).toEqual({
      kind: "command",
      name: "review",
      args: "fix <x>",
    });
    expect(pendingMatchFor("/review", ["review"])).toEqual({ kind: "command", name: "review", args: "" });
  });

  it("the completions not loaded (null) name no custom command, so every slash text gets no row", () => {
    expect(customSlashNames(null)).toEqual([]);
    expect(customSlashNames(undefined)).toEqual([]);
    expect(pendingFor({ text: "/review fix", sentAt: SENT, id: "x" } as never, [])).toBeNull();
    expect(customSlashNames({ slash: [{ name: "review" }] })).toEqual(["review"]);
  });

  it("plain text waits for itself, folded blanks at both ends trimmed", () => {
    expect(pendingMatchFor("  hello there  ", [])).toEqual({ kind: "text", text: "hello there" });
    expect(pendingFor({ id: "p1", text: "  hi ", sentAt: SENT } as never, [])?.match).toEqual({
      kind: "text",
      text: "hi",
    });
  });
});

describe("the recorded form (454): a custom command's row, arguments with < included", () => {
  it("reads the name without its slash and the arguments, which may hold <", () => {
    expect(recordedCommandOf(recorded("review", "fix a<b and <c>"))).toEqual({
      name: "review",
      args: "fix a<b and <c>",
    });
    expect(recordedCommandOf(recorded("skill-x"))).toEqual({ name: "skill-x", args: "" });
  });

  it("a row whose arguments hold < matches its command; other arguments or another name do not", () => {
    const pending = pendingMatchFor("/review fix a<b", ["review"]);
    expect(pending).not.toBeNull();
    if (!pending) return;
    expect(rowMatchesPending(recorded("review", "fix a<b"), pending)).toBe(true);
    expect(rowMatchesPending(recorded("review", "fix other"), pending)).toBe(false);
    expect(rowMatchesPending(recorded("ship", "fix a<b"), pending)).toBe(false);
    expect(rowMatchesPending("/review fix a<b", pending)).toBe(false);
  });

  it("the manager-message marker opens a line only at its start, in any case", () => {
    expect(opensAsManagerMessage("  [Manager Message] x")).toBe(true);
    expect(opensAsManagerMessage("note [manager message] x")).toBe(false);
  });
});

describe("unmatchedPendingReplies (454): which row clears which waiting row", () => {
  const cmdPending = (args: string) => ({
    id: "c1",
    text: `/review ${args}`,
    sentAt: SENT,
    match: { kind: "command" as const, name: "review", args },
  });
  const textPending = { id: "t1", text: "hello", sentAt: SENT, match: { kind: "text" as const, text: "hello" } };

  it("a recorded command row at or after the send clears the command's waiting row, arguments with < included", () => {
    const rows = [{ kind: "user", text: recorded("review", "fix a<b"), at: AFTER }];
    expect(unmatchedPendingReplies(rows, [cmdPending("fix a<b")], MANAGER_TEXT_ROW_KINDS)).toEqual([]);
  });

  it("a recorded command row from before the send does not clear it; nor does a row with no time", () => {
    const early = [{ kind: "user", text: recorded("review", "fix"), at: BEFORE }];
    const untimed = [{ kind: "user", text: recorded("review", "fix") }];
    expect(unmatchedPendingReplies(early, [cmdPending("fix")], MANAGER_TEXT_ROW_KINDS)).toHaveLength(1);
    expect(unmatchedPendingReplies(untimed, [cmdPending("fix")], MANAGER_TEXT_ROW_KINDS)).toHaveLength(1);
  });

  it("a built-in /clear leaves no waiting row: there is nothing to clear and no row is added", () => {
    expect(pendingFor({ id: "k", text: "/clear", sentAt: SENT } as never, ["review"])).toBeNull();
  });

  it("a manager's input row with the same text does not clear a manager text row (user rows only)", () => {
    const rows = [{ kind: "input", text: "hello", at: AFTER }];
    expect(unmatchedPendingReplies(rows, [textPending], MANAGER_TEXT_ROW_KINDS)).toHaveLength(1);
  });

  it("a worker's or other session's mid-turn unattributed or input row clears a text row; a manager's does not", () => {
    const rows = [{ kind: "unattributed", text: "hello", at: AFTER }];
    expect(unmatchedPendingReplies(rows, [textPending], SESSION_TEXT_ROW_KINDS)).toEqual([]);
    const input = [{ kind: "input", text: "hello", at: AFTER }];
    expect(unmatchedPendingReplies(input, [textPending], SESSION_TEXT_ROW_KINDS)).toEqual([]);
  });

  it("two identical sends need two rows: one row clears only one waiting row", () => {
    const two = [textPending, { ...textPending, id: "t2", sentAt: SENT }];
    const one = [{ kind: "user", text: "hello", at: AFTER }];
    expect(unmatchedPendingReplies(one, two, MANAGER_TEXT_ROW_KINDS)).toHaveLength(1);
  });
});
