// `362`: the pinned open question's numbered options as a pick list, the way a Claude Code menu is answered.
// `434`: the route shows it alone above the reply box (no heading, no question text while the conversation shows the
// question), in the info style `QUESTION_INFO_CLASSES`, never amber.
// Up/Down move the highlight and Enter picks, but only while the list itself has focus: the key handler sits on the
// listbox element, never on the window, so arrow keys typed in the reply box below never move it. A click picks.
// `440`: Tab and Shift+Tab move like Down and Up; Tab on the last option and Shift+Tab on the first leave the list by
// the browser's own focus order (never trapped); entering by Tab starts on the first option, by Shift+Tab on the
// last. Escape hands focus back to the reply box (`onEscape`). The reply box reaches the list through `handle`
// (Up or Down from an empty box). The list never takes focus by itself. The key rules are `optionListKey` and
// `optionOnEntry` (`utils/manager-page-view.ts`); the one-step Up/Down move inside them is `moveOptionHighlight`'s
// (`utils/manager-page.ts`).
// `414`: a pick goes through `managers.pick(key, questionId, number)`, never the reply path, and has its own rule
// (`page.canPickOption`): only while the manager waits, so a click never answers an outdated question. Main judges it
// again at send time and types the option's `reply` (`<number>. <text>`) only while the manager still waits and the
// question is still the open one; otherwise nothing is typed and its sentence shows. While the page already says a
// pick can't be taken, the list is disabled with `pickHint`.
// `455`: this list only names the picked option (`onPick`); the page sends it. The page hides the list at once on the
// click or Enter, refuses a second pick of the same question synchronously, keeps that hidden state per question id
// (so a reload that still reports the question as open, or a worker's tab and back, never brings it back), and shows
// it again only after a refusal or a failed call. `436`: the page also shows a refused pick's sentence below the list.
//
// The route keys this component by the pinned question's id, so a new question starts at its first option.

import { useImperativeHandle, useRef, useState, type FocusEvent, type KeyboardEvent, type Ref } from "react";
import { QUESTION_OPTION_SELECTED_CLASS, canPickOption, highlightedOption, pickHint } from "../utils/manager-page";
import { OPTION_KEYS_HINT, optionListKey, optionOnEntry, type OptionEntry } from "../utils/manager-page-view";
import type { ManagerPage, ManagerPinnedQuestion, ManagerQuestionOption } from "../../../shared/ipc";

export default function ManagerQuestionOptions({
  page,
  question,
  onPick,
  onEscape,
  handle,
}: {
  page: ManagerPage;
  question: ManagerPinnedQuestion;
  /**
   * `455`: a pick: the page hides the list, sends it and shows its row. `hadFocus`: focus was in the list, so the
   * page moves it to the reply box before the list goes.
   */
  onPick: (option: ManagerQuestionOption, hadFocus: boolean) => void;
  /** `440`: Escape in the list: the route moves focus back to the reply box. */
  onEscape?: () => void;
  /** `440`: lets the route move focus here (Up or Down from an empty reply box), on the given end. */
  handle?: Ref<OptionListHandle>;
}) {
  const options = question.options;
  const [highlight, setHighlight] = useState<number | null>(null);
  const current = highlightedOption(options, highlight);
  // `455`: no sending flag here: a pick hides this list (the page's per-question state), so it is never shown mid-send.
  const enabled = canPickOption(page, false);
  const listId = "manager-question-options";
  const list = useRef<HTMLUListElement>(null);
  const [focused, setFocused] = useState(false);
  // The end a programmatic focus asked for, read by the focus handler (a focus event carries no direction).
  const entryRequest = useRef<OptionEntry | null>(null);

  useImperativeHandle(
    handle,
    () => ({
      focus: (entry: OptionEntry) => {
        entryRequest.current = entry;
        list.current?.focus();
      },
    }),
    []
  );

  const onFocus = (e: FocusEvent<HTMLUListElement>): void => {
    setFocused(true);
    let entry = entryRequest.current;
    entryRequest.current = null;
    // By Tab: focus came from an element before the list (forward), or after it (Shift+Tab, backward).
    if (entry === null && e.relatedTarget instanceof Node && !list.current?.contains(e.relatedTarget)) {
      const pos = e.relatedTarget.compareDocumentPosition(e.currentTarget);
      entry = pos & Node.DOCUMENT_POSITION_FOLLOWING ? "first" : pos & Node.DOCUMENT_POSITION_PRECEDING ? "last" : null;
    }
    setHighlight(optionOnEntry(options, highlight, entry));
  };

  const pick = (option: ManagerQuestionOption): void => {
    if (!enabled) return;
    setHighlight(option.number);
    const active = typeof document === "undefined" ? null : document.activeElement;
    onPick(option, !!active && !!list.current?.contains(active));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>): void => {
    if (e.nativeEvent.isComposing) return;
    const action = optionListKey(options, highlight, e);
    switch (action.kind) {
      case "move":
        e.preventDefault();
        setHighlight(action.to);
        return;
      case "pick":
        e.preventDefault();
        // The pick path checks `canPickOption`: a disabled list (manager working) sends nothing.
        if (current) pick(current);
        return;
      case "escape":
        e.preventDefault();
        onEscape?.();
        return;
      // "leave": no preventDefault, so Tab or Shift+Tab moves focus on by the browser's order.
    }
  };

  return (
    <>
      <ul
        ref={list}
        id={listId}
        role="listbox"
        tabIndex={0}
        data-testid="manager-question-options"
        data-focused={focused}
        aria-label="Answer options"
        aria-describedby={`${listId}-keys`}
        aria-disabled={!enabled}
        aria-activedescendant={current ? `${listId}-${current.number}` : undefined}
        title={enabled ? undefined : (pickHint(page) ?? undefined)}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onBlur={() => setFocused(false)}
        className="m-0 flex list-none flex-col gap-0.5 rounded-md p-0.5 outline-none focus:ring-2 focus:ring-maestro-primary"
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
              onClick={() => pick(option)}
              onMouseEnter={() => setHighlight(option.number)}
              className={`flex items-baseline gap-2 rounded-md px-2 py-1 text-[13px] leading-relaxed text-maestro ${
                enabled ? "cursor-pointer" : "cursor-not-allowed opacity-60"
              } ${selected ? QUESTION_OPTION_SELECTED_CLASS : ""} ${
                selected && focused ? "ring-1 ring-inset ring-maestro-primary" : ""
              }`}
            >
              {/* `440`: the focused list's highlighted option is marked by shape too, not by colour alone. */}
              <span aria-hidden className="w-2 shrink-0 font-mono text-[12px] text-maestro-primary">
                {selected && focused ? "›" : ""}
              </span>
              <span className="shrink-0 font-mono text-[12px] text-maestro-primary">{option.number}.</span>
              <span className="min-w-0 whitespace-pre-wrap break-words">{option.text}</span>
            </li>
          );
        })}
      </ul>
      <p
        id={`${listId}-keys`}
        data-testid="manager-question-options-keys"
        className="m-0 text-[11px] text-maestro-muted"
      >
        {OPTION_KEYS_HINT}
      </p>
    </>
  );
}

/** `440`: what the route can do with the option list: move focus to it, on the given end. */
export interface OptionListHandle {
  focus: (entry: OptionEntry) => void;
}
