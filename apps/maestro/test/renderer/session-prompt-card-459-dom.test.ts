// @vitest-environment jsdom
// 459: the shared prompt card on an other session's page (SessionPromptCard over PromptCard), rendered as React draws
// it. window.maestro.sessions.answer is a test double at the IPC boundary. Covers locked after a refused or failed press
// (the reason and the herdr line), unlocking only on a changed screen, and that the press sends the typed ref and the
// screen, never a pane id.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import { SessionPromptCard } from "../../src/renderer/src/components/prompt-card";
import { LOCKED_ANSWER_IN_HERDR } from "../../src/renderer/src/utils/session-prompt";
import type { SessionPrompt, SessionReplyRef } from "../../src/shared/ipc";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const REF: SessionReplyRef = { kind: "other", id: "o-1" } as SessionReplyRef;
const SCREEN_A = "SCREEN-A";
const SCREEN_B = "SCREEN-B";
const recognised = (screen: string): SessionPrompt =>
  ({
    status: "recognised",
    tool: "Bash",
    text: "curl -sI https://example.com",
    note: null,
    buttons: ["allow", "deny"],
    screen,
  }) as unknown as SessionPrompt;

let host: HTMLDivElement;
let root: Root;
let answer: ReturnType<typeof vi.fn>;
let onAnswered: ReturnType<typeof vi.fn>;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  answer = vi.fn();
  onAnswered = vi.fn();
  (window as unknown as { maestro: unknown }).maestro = { sessions: { answer } };
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = (prompt: SessionPrompt | null) =>
  act(() => {
    root.render(
      createElement(SessionPromptCard, { replyRef: REF, prompt, testId: "other-session-prompt", onAnswered })
    );
  });
const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
const byTestId = (id: string) => host.querySelector(`[data-testid="${id}"]`);
const button = (label: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined;
const click = async (label: string) => {
  await act(async () => {
    button(label)?.click();
  });
  await flush();
};

describe("459 shared prompt card, rendered", () => {
  it("recognised: heading, prompt text, Allow once and Deny; nothing shown when prompt is null", () => {
    render(null);
    expect(byTestId("other-session-prompt")).toBeNull();
    render(recognised(SCREEN_A));
    expect(byTestId("other-session-prompt")?.getAttribute("data-kind")).toBe("recognised");
    expect(byTestId("other-session-prompt-text")?.textContent).toBe("curl -sI https://example.com");
    expect(button("Allow once")).toBeDefined();
    expect(button("Deny")).toBeDefined();
    expect(button("Allow once")?.disabled).toBe(false);
  });

  it("a press sends the typed ref, the button and the card's screen (never a pane id)", async () => {
    answer.mockResolvedValue({ ok: true, button: "allow" });
    render(recognised(SCREEN_A));
    await click("Allow once");
    expect(answer).toHaveBeenCalledWith(REF, "allow", SCREEN_A);
    expect(onAnswered).toHaveBeenCalled();
  });

  it("a successful press: the pressed notice, no herdr line", async () => {
    answer.mockResolvedValue({ ok: true, button: "deny" });
    render(recognised(SCREEN_A));
    await click("Deny");
    expect(byTestId("other-session-prompt-notice")?.textContent).toBe("Deny was pressed in herdr.");
    expect(byTestId("other-session-prompt-notice")?.getAttribute("data-pressed")).toBe("true");
    expect(byTestId("other-session-prompt-locked")).toBeNull();
  });

  it("a refused press: shows the reason and the herdr line; buttons locked", async () => {
    answer.mockResolvedValue({
      ok: false,
      reason: "not-blocked",
      message: "herdr no longer says this session is blocked. Nothing was pressed: check the page.",
    });
    render(recognised(SCREEN_A));
    await click("Allow once");
    expect(byTestId("other-session-prompt-notice")?.textContent).toContain("Nothing was pressed");
    expect(byTestId("other-session-prompt-notice")?.getAttribute("data-pressed")).toBe("false");
    expect(byTestId("other-session-prompt-locked")?.textContent).toBe(LOCKED_ANSWER_IN_HERDR);
    expect(button("Allow once")?.disabled).toBe(true);
    expect(button("Deny")?.disabled).toBe(true);
  });

  it("a failed IPC call: Nothing was pressed with the error, herdr line shown, buttons locked", async () => {
    answer.mockRejectedValue(new Error("ipc down"));
    render(recognised(SCREEN_A));
    await click("Deny");
    expect(byTestId("other-session-prompt-notice")?.textContent).toContain("ipc down");
    expect(byTestId("other-session-prompt-locked")).not.toBeNull();
    expect(button("Deny")?.disabled).toBe(true);
  });

  it("a re-read with the same screen keeps the lock and the herdr line", async () => {
    answer.mockResolvedValue({
      ok: false,
      reason: "changed",
      message: "The session's pane or its prompt changed. Nothing was pressed.",
    });
    render(recognised(SCREEN_A));
    await click("Allow once");
    render(recognised(SCREEN_A));
    expect(button("Allow once")?.disabled).toBe(true);
    expect(byTestId("other-session-prompt-locked")).not.toBeNull();
  });

  it("a re-read with another screen unlocks the buttons and drops the notice and the herdr line", async () => {
    answer.mockResolvedValue({ ok: false, reason: "changed", message: "Nothing was pressed." });
    render(recognised(SCREEN_A));
    await click("Allow once");
    render(recognised(SCREEN_B));
    expect(button("Allow once")?.disabled).toBe(false);
    expect(button("Deny")?.disabled).toBe(false);
    expect(byTestId("other-session-prompt-notice")).toBeNull();
    expect(byTestId("other-session-prompt-locked")).toBeNull();
  });

  it("an unrecognised prompt: no buttons, the text and the answer-in-herdr line", () => {
    render({
      status: "unrecognised",
      tool: null,
      text: "Pick one",
      note: null,
      buttons: [],
      screen: SCREEN_A,
    } as unknown as SessionPrompt);
    expect(button("Allow once")).toBeUndefined();
    expect(byTestId("other-session-prompt-note")?.textContent).toMatch(/answer it in herdr|does not recognise/);
    expect(byTestId("other-session-prompt-text")?.textContent).toBe("Pick one");
  });
});
