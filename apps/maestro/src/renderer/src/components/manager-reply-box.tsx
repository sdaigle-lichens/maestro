// `268`: the manager page's reply box. The text goes to the manager's herdr pane verbatim, only while the
// manager waits; while it is working, blocked or not live the box is disabled with main's reason, and a send
// main refuses (the state changed since the page loaded) keeps the draft and shows why. Nothing is typed then.
//
// `270`: `/` lists the manager's project's skills and commands, `@` its agents and git-tracked files (the lists come
// from `managers.completions(key)`, read once per page open by the route); click, Enter or Tab picks, arrows move,
// Escape closes. A dropped file becomes `@path` (relative to the manager's project when inside it). Enter sends,
// Shift+Enter adds a line. A preview line under the box colours the `/skill`, `@agent` and `@file` tokens. The
// unsent draft is kept per manager key while the app is open (`reply-box.ts`), cleared on send.

import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { PaperPlaneRightIcon } from "@phosphor-icons/react";
import Button from "@repo/ui/button";
import { Textarea } from "@repo/ui/field";
import { callMain } from "../utils/call-main";
import { canSendReply, replyOutcome } from "../utils/manager-page";
import { clearDraft, completionOptions, readDraft, saveDraft, type CompletionOption } from "../utils/reply-box";
import {
  activeTrigger,
  applyCompletion,
  dropToken,
  insertToken,
  segmentReply,
  type ReplySegmentKind,
} from "../utils/reply-tokens";
import type { ManagerCompletions, ManagerPage } from "../../../shared/ipc";

/** What the route read from `managers.completions(key)`: null while loading or when it failed. */
export interface ReplyCompletions {
  projectRoot: string;
  completions: ManagerCompletions;
}

const SEGMENT_CLASS: Record<ReplySegmentKind, string> = {
  text: "text-maestro-muted",
  skill: "font-semibold text-maestro-primary",
  agent: "font-semibold text-violet-500",
  file: "font-semibold text-emerald-600",
};

/** The disabled box's hint while the page shows buttons for the manager's menu (main's reason says "herdr"). */
export const MENU_BLOCKED_REASON = "The manager is blocked on a menu: use the buttons above.";

const OPTION_KIND_LABEL: Record<CompletionOption["kind"], string> = {
  skill: "skill",
  command: "command",
  agent: "agent",
  file: "file",
};

export default function ManagerReplyBox({
  page,
  completions,
  menuShown = false,
  onSent,
}: {
  page: ManagerPage;
  completions: ReplyCompletions | null;
  /** `269`: the page shows buttons for the menu the manager is blocked on, so the hint points at them, not herdr. */
  menuShown?: boolean;
  onSent: () => void;
}) {
  const [text, setTextState] = useState(() => readDraft(page.key));
  const [cursor, setCursor] = useState(() => readDraft(page.key).length);
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  // The trigger position Escape closed the list at; the list stays closed until the user moves to another word.
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  // Where to put the caret after a programmatic edit (a pick or a drop), applied once React rendered the text.
  const pendingCaret = useRef<number | null>(null);

  const setText = (next: string): void => {
    setTextState(next);
    saveDraft(page.key, next);
    if (refusal) setRefusal(null);
  };

  useEffect(() => {
    const el = textarea.current;
    if (el && pendingCaret.current !== null) {
      el.focus();
      el.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
  }, [text]);

  const trigger = useMemo(() => activeTrigger(text, cursor), [text, cursor]);
  const options = useMemo(
    () =>
      trigger && trigger.start !== dismissedAt ? completionOptions(trigger, completions?.completions ?? null) : [],
    [trigger, dismissedAt, completions]
  );
  const listOpen = options.length > 0;
  const activeIndex = Math.min(active, Math.max(0, options.length - 1));

  // A new word or a new query starts the highlight at the top.
  useEffect(() => {
    setActive(0);
  }, [trigger?.kind, trigger?.start, trigger?.query]);

  const known = useMemo(
    () => ({
      slash: new Set(completions?.completions.slash.map((e) => e.name) ?? []),
      agents: new Set(completions?.completions.agents.map((e) => e.name) ?? []),
    }),
    [completions]
  );
  const segments = useMemo(() => segmentReply(text, known), [text, known]);

  const applyEdit = (edit: { text: string; cursor: number }): void => {
    pendingCaret.current = edit.cursor;
    setCursor(edit.cursor);
    setText(edit.text);
  };

  const pick = (option: CompletionOption): void => {
    if (!trigger) return;
    applyEdit(applyCompletion(text, cursor, trigger, option.token));
  };

  const send = async (): Promise<void> => {
    if (!canSendReply(page, text, sending)) return;
    setSending(true);
    setRefusal(null);
    const res = await callMain(() => window.maestro.managers.reply(page.key, text));
    const outcome = replyOutcome(res.ok ? res.value : res);
    setSending(false);
    if (outcome.sent) {
      clearDraft(page.key);
      setTextState("");
      setCursor(0);
      onSent();
    } else {
      setRefusal(outcome.message);
    }
  };

  const syncCursor = (): void => {
    const el = textarea.current;
    if (el) setCursor(el.selectionStart);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.nativeEvent.isComposing) return;
    if (listOpen) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        setActive((activeIndex + step + options.length) % options.length);
        return;
      }
      if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
        e.preventDefault();
        pick(options[activeIndex]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setDismissedAt(trigger?.start ?? null);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  };

  const onDrop = (e: DragEvent<HTMLTextAreaElement>): void => {
    const files = [...e.dataTransfer.files];
    if (files.length === 0) return;
    e.preventDefault();
    const root = completions?.projectRoot ?? "";
    let edit = { text, cursor: textarea.current?.selectionStart ?? cursor };
    for (const f of files) {
      const abs = window.maestro.shell.pathForFile(f);
      if (abs) edit = insertToken(edit.text, edit.cursor, dropToken(abs, root));
    }
    if (edit.text !== text) applyEdit(edit);
  };

  const blockedReason = menuShown && page.state === "blocked" ? MENU_BLOCKED_REASON : page.replyBlockedReason;
  const reason = refusal ?? (page.canReply ? null : blockedReason);
  const listId = "manager-reply-completions";
  const truncatedFiles = trigger?.kind === "@" && completions?.completions.filesTruncated;

  return (
    <form
      data-testid="manager-reply"
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <div className="relative">
        <Textarea
          ref={textarea}
          data-testid="manager-reply-text"
          aria-label={`Reply to the manager of ${page.slug}`}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={listOpen}
          aria-controls={listOpen ? listId : undefined}
          aria-activedescendant={listOpen ? `${listId}-${activeIndex}` : undefined}
          rows={3}
          value={text}
          onChange={(v) => {
            setText(v);
            setDismissedAt(null);
            // The textarea already holds the new text and caret when React calls onChange.
            const el = textarea.current;
            setCursor(el ? el.selectionStart : v.length);
          }}
          onSelect={syncCursor}
          onClick={syncCursor}
          onKeyDown={onKeyDown}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("Files")) e.preventDefault();
          }}
          onDrop={onDrop}
          disabled={!page.canReply || sending}
          placeholder={
            page.canReply
              ? "Reply to the manager: / for skills, @ for agents and files (Enter sends, Shift+Enter adds a line)"
              : "The manager can't take a reply right now"
          }
        />
        {listOpen ? (
          <ul
            id={listId}
            role="listbox"
            data-testid="manager-reply-completions"
            aria-label={trigger?.kind === "/" ? "Skills and commands" : "Agents and files"}
            className="absolute bottom-full left-0 right-0 z-10 m-0 mb-1 max-h-64 list-none overflow-y-auto rounded-lg border border-maestro bg-maestro-elevated p-1 shadow-lg"
          >
            {options.map((option, i) => (
              <li
                key={option.token}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === activeIndex}
                data-kind={option.kind}
                // mousedown, not click: keep the textarea focused and its caret where it is.
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(option);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-baseline gap-2 rounded-md px-2 py-1 text-[12px] ${
                  i === activeIndex ? "bg-maestro-primary-subtle" : ""
                }`}
              >
                <span className="shrink-0 font-mono text-maestro">{option.token}</span>
                {option.description ? (
                  <span className="min-w-0 truncate text-maestro-muted">{option.description}</span>
                ) : null}
                <span className="ml-auto shrink-0 text-[10px] uppercase tracking-wide text-maestro-faint">
                  {OPTION_KIND_LABEL[option.kind]}
                  {option.source && option.source !== "project" ? ` · ${option.source}` : ""}
                </span>
              </li>
            ))}
            {truncatedFiles ? (
              <li role="presentation" className="px-2 py-1 text-[11px] text-maestro-muted">
                The file list is cut: type more of the path to narrow it.
              </li>
            ) : null}
          </ul>
        ) : null}
      </div>
      {text.trim() ? (
        <p
          data-testid="manager-reply-preview"
          aria-label="Preview of the reply"
          className="m-0 max-h-24 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-snug"
        >
          {segments.map((s, i) => (
            <span key={i} data-kind={s.kind} className={SEGMENT_CLASS[s.kind]}>
              {s.text}
            </span>
          ))}
        </p>
      ) : null}
      <div className="flex items-center justify-between gap-3">
        <p
          data-testid="manager-reply-reason"
          role={reason ? "status" : undefined}
          className="m-0 min-h-[1em] text-xs text-maestro-muted"
        >
          {reason}
        </p>
        <Button
          type="submit"
          variant="primary"
          icon={<PaperPlaneRightIcon size={14} aria-hidden />}
          loading={sending}
          disabled={!canSendReply(page, text, sending)}
        >
          Send
        </Button>
      </div>
    </form>
  );
}
