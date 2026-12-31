// `459`: the one prompt card the three chat pages share. `PromptCard` draws it (heading, the prompt's text, a line
// under it, its buttons); the manager's menu card (`manager-menu-card.tsx`) and `SessionPromptCard` below fill it.
// `SessionPromptCard` is a blocked worker's or other session's card: the prompt read from its pane's screen (main's
// `prompt`), Allow once and Deny only when main recognised it, the text and "answer in herdr" otherwise, a line when
// the screen was unreadable. A press sends the reply's typed ref, the button and the screen the card was drawn from
// (never a pane id); the buttons then stay locked until a fresh read brings another screen. While a refused or failed
// press keeps them locked, the card shows the reason and a line saying to answer in herdr.

import { useState, type ReactNode } from "react";
import { CheckIcon, ShieldCheckIcon, WarningIcon, XIcon } from "@phosphor-icons/react";
import Button from "@repo/ui/button";
import { callMain } from "../utils/call-main";
import {
  LOCKED_ANSWER_IN_HERDR,
  SESSION_PROMPT_LABELS,
  sessionAnswerOutcome,
  sessionPromptButtons,
  sessionPromptHeading,
  sessionPromptLocked,
  sessionPromptNote,
  sessionPromptText,
  showLockedHerdrLine,
} from "../utils/session-prompt";
import type { SessionPrompt, SessionPromptButton, SessionReplyRef } from "../../../shared/ipc";

export interface PromptCardButton<B extends string> {
  id: B;
  label: string;
  positive: boolean;
}

/** The shared card. `text` as on the screen (monospace, kept lines) when `screenText`, else as prose. */
export function PromptCard<B extends string>({
  testId,
  kind,
  heading,
  recognised = true,
  text = null,
  screenText = false,
  textLabel,
  note = null,
  buttons,
  sending,
  disabled,
  onPress,
  children,
}: {
  testId: string;
  kind: string;
  heading: string;
  /** Recognised: the shield and the primary border; else the warning and a plain border. */
  recognised?: boolean;
  text?: string | null;
  screenText?: boolean;
  textLabel?: string;
  note?: string | null;
  buttons: PromptCardButton<B>[];
  sending: B | null;
  disabled: boolean;
  onPress: (button: B) => void;
  children?: ReactNode;
}) {
  return (
    <section
      data-testid={testId}
      data-kind={kind}
      className={`flex flex-col gap-2 rounded-lg border ${recognised ? "border-maestro-primary" : "border-maestro"} bg-maestro-elevated px-3 py-2`}
    >
      <span className="flex items-center gap-1.5 text-[13px] font-semibold text-maestro">
        {recognised ? (
          <ShieldCheckIcon size={14} aria-hidden />
        ) : (
          <WarningIcon size={14} aria-hidden className="text-red-500" />
        )}
        {heading}
      </span>
      {text ? (
        screenText ? (
          <pre
            data-testid={`${testId}-text`}
            aria-label={textLabel}
            className="m-0 max-h-60 overflow-auto rounded border border-maestro bg-maestro p-2 font-mono text-[12px] leading-snug text-maestro whitespace-pre"
          >
            {text}
          </pre>
        ) : (
          <p
            data-testid={`${testId}-text`}
            className="m-0 max-h-32 overflow-y-auto whitespace-pre-wrap text-[13px] leading-relaxed text-maestro"
          >
            {text}
          </p>
        )
      ) : null}
      {children}
      {note ? (
        <p data-testid={`${testId}-note`} className="m-0 text-xs text-maestro-muted">
          {note}
        </p>
      ) : null}
      {buttons.length > 0 ? (
        <div className="flex items-center gap-2">
          {buttons.map((button) => (
            <Button
              key={button.id}
              variant={button.positive ? "primary" : "secondary"}
              icon={button.positive ? <CheckIcon size={14} aria-hidden /> : <XIcon size={14} aria-hidden />}
              loading={sending === button.id}
              disabled={disabled}
              onClick={() => onPress(button.id)}
            >
              {button.label}
            </Button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/**
 * A blocked worker's or other session's prompt card, or its last press's line once the prompt is gone. `prompt` is
 * the conversation's (null: herdr does not say it is blocked, no card). `onAnswered` runs after every press, pressed or
 * refused: the chat reads its conversation again. Key it by the chat so a tab switch starts unlocked.
 */
export function SessionPromptCard({
  replyRef,
  prompt,
  testId,
  onAnswered,
}: {
  replyRef: SessionReplyRef;
  prompt: SessionPrompt | null;
  testId: string;
  onAnswered: () => void;
}) {
  const [sending, setSending] = useState<SessionPromptButton | null>(null);
  const [pressedScreen, setPressedScreen] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ pressed: boolean; message: string; screen: string } | null>(null);

  const locked = !!prompt && sessionPromptLocked(prompt, sending !== null, pressedScreen);
  const press = async (button: SessionPromptButton): Promise<void> => {
    if (!prompt || locked) return;
    const screen = prompt.screen;
    setSending(button);
    setPressedScreen(screen);
    const res = await callMain(() => window.maestro.sessions.answer(replyRef, button, screen));
    setSending(null);
    setNotice({ ...sessionAnswerOutcome(res.ok ? res.value : res), screen });
    onAnswered();
  };

  // A notice belongs to the screen it was pressed on: a new prompt drops it.
  const shownNotice = notice && (!prompt || prompt.screen === notice.screen) ? notice : null;
  const buttons = prompt ? sessionPromptButtons(prompt) : [];

  return (
    <>
      {prompt ? (
        <PromptCard
          testId={testId}
          kind={prompt.status}
          heading={sessionPromptHeading(prompt)}
          recognised={prompt.status === "recognised" && buttons.length > 0}
          text={sessionPromptText(prompt)}
          screenText
          textLabel="The prompt, as read from its screen"
          note={sessionPromptNote(prompt)}
          buttons={buttons.map((id) => ({ id, label: SESSION_PROMPT_LABELS[id], positive: id === "allow" }))}
          sending={sending}
          disabled={locked}
          onPress={(button) => void press(button)}
        />
      ) : null}
      {shownNotice ? (
        <p
          data-testid={`${testId}-notice`}
          data-pressed={shownNotice.pressed}
          role="status"
          className={`m-0 text-xs ${shownNotice.pressed ? "text-maestro-muted" : "text-maestro-danger"}`}
        >
          {shownNotice.message}
        </p>
      ) : null}
      {showLockedHerdrLine(shownNotice?.pressed ?? null, locked) ? (
        <p data-testid={`${testId}-locked`} role="status" className="m-0 text-xs text-maestro-muted">
          {LOCKED_ANSWER_IN_HERDR}
        </p>
      ) : null}
    </>
  );
}
