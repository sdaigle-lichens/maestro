// 459: the shared prompt card's pure helpers (renderer/src/utils/session-prompt.ts). What the card shows for each prompt
// status, which buttons it may show, when they stay locked and what it says after a press. No React, no IPC.

import { describe, it, expect } from "vitest";
import {
  LOCKED_ANSWER_IN_HERDR,
  SESSION_PROMPT_LABELS,
  UNREADABLE_PROMPT_NOTE,
  UNRECOGNISED_PROMPT_NOTE,
  sessionAnswerOutcome,
  sessionPromptButtons,
  sessionPromptHeading,
  sessionPromptLocked,
  sessionPromptNote,
  sessionPromptText,
  showLockedHerdrLine,
} from "../../src/renderer/src/utils/session-prompt";
import type { SessionPrompt } from "../../src/shared/ipc";

const recognised: SessionPrompt = {
  status: "recognised",
  tool: "Bash",
  text: "curl -sI https://example.com",
  note: null,
  buttons: ["allow", "deny"],
  screen: "SCREEN-A",
} as unknown as SessionPrompt;
const unrecognised: SessionPrompt = {
  status: "unrecognised",
  tool: null,
  text: "Pick one",
  note: null,
  buttons: [],
  screen: "SCREEN-B",
} as unknown as SessionPrompt;
const unreadable: SessionPrompt = {
  status: "unreadable",
  tool: null,
  text: "",
  note: null,
  buttons: [],
  screen: null,
} as unknown as SessionPrompt;

describe("459 prompt card: what it shows per status", () => {
  it("recognised: heading names the tool, text is the prompt, Allow once and Deny only", () => {
    expect(sessionPromptHeading(recognised)).toBe("Permission asked to use Bash");
    expect(sessionPromptText(recognised)).toBe("curl -sI https://example.com");
    expect(sessionPromptButtons(recognised)).toEqual(["allow", "deny"]);
    expect(SESSION_PROMPT_LABELS.allow).toBe("Allow once");
    expect(SESSION_PROMPT_LABELS.deny).toBe("Deny");
  });
  it("recognised with an unknown or always-allow button from main: only allow and deny shown", () => {
    const p = { ...recognised, buttons: ["allow", "always", "deny", "approve"] } as unknown as SessionPrompt;
    expect(sessionPromptButtons(p)).toEqual(["allow", "deny"]);
  });
  it("recognised with buttons []: no buttons, the note shows (warning case)", () => {
    const p = { ...recognised, buttons: [], note: "a note from main" } as unknown as SessionPrompt;
    expect(sessionPromptButtons(p)).toEqual([]);
    expect(sessionPromptNote(p)).toBe("a note from main");
  });
  it("unrecognised: the screen heading, its text, and the page's own line when main sent none", () => {
    expect(sessionPromptHeading(unrecognised)).toBe("herdr says it is blocked. Its screen ends with:");
    expect(sessionPromptText(unrecognised)).toBe("Pick one");
    expect(sessionPromptButtons(unrecognised)).toEqual([]);
    expect(sessionPromptNote(unrecognised)).toBe(UNRECOGNISED_PROMPT_NOTE);
  });
  it("unrecognised with empty text: no text shown", () => {
    const p = { ...unrecognised, text: "   " } as unknown as SessionPrompt;
    expect(sessionPromptText(p)).toBeNull();
  });
  it("unrecognised with main's note: that note wins", () => {
    const p = { ...unrecognised, note: "Docker: answer it in herdr" } as unknown as SessionPrompt;
    expect(sessionPromptNote(p)).toBe("Docker: answer it in herdr");
  });
  it("unreadable: no text, the unreadable heading and its note; main's note wins when sent", () => {
    expect(sessionPromptHeading(unreadable)).toBe("herdr says it is blocked");
    expect(sessionPromptText(unreadable)).toBeNull();
    expect(sessionPromptNote(unreadable)).toBe(UNREADABLE_PROMPT_NOTE);
    expect(sessionPromptNote({ ...unreadable, note: "x" } as unknown as SessionPrompt)).toBe("x");
  });
  it("recognised with buttons: the note is main's (none shown beside buttons when null)", () => {
    expect(sessionPromptNote(recognised)).toBeNull();
  });
});

describe("459 prompt card: locks and the press outcome", () => {
  it("locked while a press is in flight", () => {
    expect(sessionPromptLocked(recognised, true, null)).toBe(true);
  });
  it("locked after a press until a read brings another screen; same screen keeps the lock", () => {
    expect(sessionPromptLocked(recognised, false, "SCREEN-A")).toBe(true);
    expect(sessionPromptLocked(recognised, false, "SCREEN-OLD")).toBe(false);
    expect(sessionPromptLocked(recognised, false, null)).toBe(false);
  });
  it("a refused press, same screen re-read: the herdr line shows (stricter unlock)", () => {
    expect(showLockedHerdrLine(false, sessionPromptLocked(recognised, false, "SCREEN-A"))).toBe(true);
    expect(LOCKED_ANSWER_IN_HERDR).toMatch(/answer this prompt in herdr/);
  });
  it("a failed IPC call (pressed false) on a locked card: the herdr line shows", () => {
    expect(showLockedHerdrLine(false, true)).toBe(true);
  });
  it("a successful press: no herdr line, pressed true", () => {
    expect(showLockedHerdrLine(true, true)).toBe(false);
    expect(sessionAnswerOutcome({ ok: true, button: "allow" })).toEqual({
      pressed: true,
      message: "Allow once was pressed in herdr.",
    });
  });
  it("a refused press shows main's sentence; a failed call shows Nothing was pressed", () => {
    expect(sessionAnswerOutcome({ ok: false, reason: "not-blocked", message: "nothing here" } as never)).toEqual({
      pressed: false,
      message: "nothing here",
    });
    expect(sessionAnswerOutcome({ ok: false, error: "ipc down" })).toEqual({
      pressed: false,
      message: "Nothing was pressed: ipc down",
    });
  });
  it("an unlocked card with no press shows no herdr line", () => {
    expect(showLockedHerdrLine(null, false)).toBe(false);
  });
});
