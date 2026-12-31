// `459`: pure helpers behind the prompt card of a worker's tab (`worker-chat.tsx`) and of an other session's page
// (`routes/session.$id.tsx`): what the card shows, when its buttons are locked and what it says after a press. No
// React, no IPC. The press goes through `sessions.answer(ref, button, prompt.screen)`: the reply's typed session ref,
// never a pane id; main finds the pane again, reads the screen last and judges the press in full, so a card shown with
// buttons can still be refused. Only Allow once and Deny exist here: never an option that allows for longer, never an
// approval (approvals and option picks stay on the manager's page).

import type { SessionAnswerResult, SessionPrompt, SessionPromptButton } from "../../../shared/ipc";

/** The label each prompt button shows (the manager page's labels for the same keys). */
export const SESSION_PROMPT_LABELS: Record<SessionPromptButton, string> = {
  allow: "Allow once",
  deny: "Deny",
};

/** The line under an unrecognised prompt's text when main sent none. */
export const UNRECOGNISED_PROMPT_NOTE = "This page does not recognise this prompt: answer it in herdr.";

/** The line of an unreadable screen when main sent none. */
export const UNREADABLE_PROMPT_NOTE = "herdr could not read this session's screen: answer any open prompt in herdr.";

/**
 * The card's heading. Only a recognised prompt (read from the screen) is named as a prompt; otherwise the heading says
 * what herdr's status says and that the text is the screen's, never that a prompt is open, since the status can stay
 * `blocked` after a prompt has closed.
 */
export function sessionPromptHeading(prompt: SessionPrompt): string {
  if (prompt.status === "recognised")
    return prompt.tool ? `Permission asked to use ${prompt.tool}` : "Permission asked";
  return prompt.status === "unreadable"
    ? "herdr says it is blocked"
    : "herdr says it is blocked. Its screen ends with:";
}

/** The text the card shows: the prompt read from the screen; none when the screen was unreadable. */
export function sessionPromptText(prompt: SessionPrompt): string | null {
  return prompt.status === "unreadable" || prompt.text.trim() === "" ? null : prompt.text;
}

/** The line under the text: none for a recognised prompt with buttons; main's note, else the page's own line. */
export function sessionPromptNote(prompt: SessionPrompt): string | null {
  if (prompt.status === "recognised" && sessionPromptButtons(prompt).length > 0) return prompt.note;
  if (prompt.note) return prompt.note;
  return prompt.status === "unreadable" ? UNREADABLE_PROMPT_NOTE : UNRECOGNISED_PROMPT_NOTE;
}

/** The buttons shown: a recognised prompt's, limited to Allow once and Deny whatever main sent. */
export function sessionPromptButtons(prompt: SessionPrompt): SessionPromptButton[] {
  if (prompt.status !== "recognised") return [];
  return prompt.buttons.filter((b): b is SessionPromptButton => b === "allow" || b === "deny");
}

/**
 * Whether the buttons are locked: while a press is in flight, and after a press until a fresh read brings another
 * screen (`pressedScreen` is the screen the pressed card was drawn from). A read that returns the same screen keeps
 * the lock, so a prompt that has not closed yet is never pressed twice.
 */
export function sessionPromptLocked(prompt: SessionPrompt, sending: boolean, pressedScreen: string | null): boolean {
  return sending || (pressedScreen !== null && pressedScreen === prompt.screen);
}

/**
 * The line under a refused or failed press's reason while the buttons stay locked (only a fresh read that brings another
 * screen unlocks them, so a prompt is never pressed twice).
 */
export const LOCKED_ANSWER_IN_HERDR = "The buttons stay off until the screen changes: answer this prompt in herdr.";

/** Whether the card shows `LOCKED_ANSWER_IN_HERDR`: a press was refused or failed and the buttons are still locked. */
export function showLockedHerdrLine(pressed: boolean | null, locked: boolean): boolean {
  return pressed === false && locked;
}

/** What the card says after a press: the pressed button, or main's sentence (nothing was pressed), or the failed call. */
export function sessionAnswerOutcome(result: SessionAnswerResult | { ok: false; error: string }): {
  pressed: boolean;
  message: string;
} {
  if (result.ok) return { pressed: true, message: `${SESSION_PROMPT_LABELS[result.button]} was pressed in herdr.` };
  if ("error" in result) return { pressed: false, message: `Nothing was pressed: ${result.error}` };
  return { pressed: false, message: result.message };
}
