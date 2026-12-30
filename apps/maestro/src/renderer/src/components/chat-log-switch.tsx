// `443`: the Chat / Log switch of a chat view. Two tabs in a small segmented control; Left/Right/Home/End move.

import { useRef } from "react";
import { CHAT_VIEWS, CHAT_VIEW_LABEL, chatViewForKey, type ChatView } from "../utils/chat-log-view";

export default function ChatLogSwitch({
  view,
  onChange,
  label,
}: {
  view: ChatView;
  onChange: (view: ChatView) => void;
  /** Names whose chat and log this switches, for assistive technology. */
  label: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: React.KeyboardEvent): void => {
    const next = chatViewForKey(e.key);
    if (next === undefined) return;
    e.preventDefault();
    onChange(next);
    list.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[CHAT_VIEWS.indexOf(next)]?.focus();
  };
  return (
    <div
      ref={list}
      role="tablist"
      aria-label={`${label}: chat or log`}
      data-testid="chat-log-switch"
      data-view={view}
      onKeyDown={onKeyDown}
      className="flex shrink-0 items-center rounded-md border border-maestro-strong bg-maestro-elevated p-0.5"
    >
      {CHAT_VIEWS.map((v) => {
        const selected = v === view;
        return (
          <button
            key={v}
            type="button"
            role="tab"
            data-testid={`chat-log-switch-${v}`}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(v)}
            className={`cursor-pointer rounded px-2.5 py-0.5 text-[12px] transition-colors ${
              selected ? "bg-maestro-primary-soft font-semibold text-maestro" : "text-maestro-muted hover:text-maestro"
            }`}
          >
            {CHAT_VIEW_LABEL[v]}
          </button>
        );
      })}
    </div>
  );
}
