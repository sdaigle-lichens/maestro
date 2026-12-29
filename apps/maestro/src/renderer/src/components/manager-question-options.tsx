// `362`: the pinned open question's numbered options as a pick list, the way a Claude Code menu is answered.
// `434`: the route shows it alone above the reply box (no heading, no question text while the conversation shows the
// question), in the info style `QUESTION_INFO_CLASSES`, never amber.
// Up/Down move the highlight and Enter picks, but only while the list itself has focus: the key handler sits on the
// listbox element, never on the window, so arrow keys typed in the reply box below never move it. A click picks.
// `414`: a pick goes through `managers.pick(key, questionId, number)`, never the reply path, and has its own rule
// (`page.canPickOption`): only while the manager waits, so a click never answers an outdated question. Main judges it
// again at send time and types the option's `reply` (`<number>. <text>`) only while the manager still waits and the
// question is still the open one; otherwise nothing is typed and its sentence shows. While the page already says a
// pick can't be taken, the list is disabled with `pickHint`. `436`: a refused pick's sentence (a menu is open, herdr
// names no waiting status, the question was not in the fresh read: try again) goes to the route (`onRefused`), which
// shows it below the list and keeps it when the reload replaces or removes this keyed list.
//
// The route keys this component by the pinned question's id, so a new question starts at its first option.

import { useState, type KeyboardEvent } from "react";
import { callMain } from "../utils/call-main";
import {
  QUESTION_OPTION_SELECTED_CLASS,
  canPickOption,
  highlightedOption,
  moveOptionHighlight,
  pickHint,
  pickOutcome,
  type SentText,
} from "../utils/manager-page";
import type { ManagerPage, ManagerPinnedQuestion, ManagerQuestionOption } from "../../../shared/ipc";

export default function ManagerQuestionOptions({
  page,
  question,
  onSent,
  onRefused,
}: {
  page: ManagerPage;
  question: ManagerPinnedQuestion;
  /** After a pick: the reply main typed (the route adds its waiting row), or null after a refusal (reload only). */
  onSent: (sent: SentText | null) => void;
  /** `436`: a refused pick's sentence, or null when a new pick starts (the route shows it). */
  onRefused: (message: string | null) => void;
}) {
  const options = question.options;
  const [highlight, setHighlight] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const current = highlightedOption(options, highlight);
  const enabled = canPickOption(page, sending);
  const listId = "manager-question-options";

  const pick = async (option: ManagerQuestionOption): Promise<void> => {
    if (!canPickOption(page, sending)) return;
    setHighlight(option.number);
    setSending(true);
    onRefused(null);
    const res = await callMain(() => window.maestro.managers.pick(page.key, question.id, option.number));
    const outcome = pickOutcome(res.ok ? res.value : res);
    setSending(false);
    if (outcome.sent) {
      onSent({ text: outcome.reply, state: "waiting", sentAt: outcome.sentAt });
    } else {
      onRefused(outcome.message);
      onSent(null);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>): void => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight(moveOptionHighlight(options, highlight, e.key));
      return;
    }
    if (e.key === "Enter" && current) {
      e.preventDefault();
      void pick(current);
    }
  };

  return (
    <ul
      id={listId}
      role="listbox"
      tabIndex={0}
      data-testid="manager-question-options"
      aria-label="Answer options: Up and Down to move, Enter to pick"
      aria-disabled={!enabled}
      aria-activedescendant={current ? `${listId}-${current.number}` : undefined}
      title={enabled ? undefined : (pickHint(page) ?? undefined)}
      onKeyDown={onKeyDown}
      className="m-0 flex list-none flex-col gap-0.5 rounded-md p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-maestro-primary"
    >
      {options.map((option) => {
        const selected = option.number === current?.number;
        return (
          <li
            key={option.number}
            id={`${listId}-${option.number}`}
            role="option"
            aria-selected={selected}
            aria-disabled={!enabled}
            data-number={option.number}
            onClick={() => void pick(option)}
            onMouseEnter={() => setHighlight(option.number)}
            className={`flex items-baseline gap-2 rounded-md px-2 py-1 text-[13px] leading-relaxed text-maestro ${
              enabled ? "cursor-pointer" : "cursor-not-allowed opacity-60"
            } ${selected ? QUESTION_OPTION_SELECTED_CLASS : ""}`}
          >
            <span className="shrink-0 font-mono text-[12px] text-maestro-primary">{option.number}.</span>
            <span className="min-w-0 whitespace-pre-wrap break-words">{option.text}</span>
          </li>
        );
      })}
    </ul>
  );
}
