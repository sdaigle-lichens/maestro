// `268`: the manager page's reply box. The text goes to the manager's herdr pane verbatim. `414`: it sends while
// the manager waits or works (main's `page.canReply`); `440`: no hint while it works (the conversation's "Working…"
// row says so). While it is blocked, not live or (`445`) waiting on an approval menu the box is disabled with a hint
// (`replyHint`), and a send
// main refuses (the state changed since the page loaded) keeps the draft and shows why. Nothing is typed then.
// A sent text goes to the route (`onSent`), which shows it as a waiting row until the transcript holds it.
//
// `270`: `/` lists the manager's project's skills and commands, `@` its agents and git-tracked files (the lists come
// from `managers.completions(key)`, read once per page open by the route); click, Enter or Tab picks, arrows move,
// Escape closes. A dropped file becomes `@path` (relative to the manager's project when inside it). Enter sends,
// Shift+Enter adds a line. The unsent draft is kept per manager key while the app is open (`reply-box.ts`), cleared
// on send.
//
// `454`: the box itself is `ChatReplyBox`, shared with a worker's tab and an other session's page (`worker-chat.tsx`,
// `routes/session.$id.tsx`), which send through `sessions.reply`. Each chat keeps its own draft key. A sent text gets
// a waiting row only when `pendingFor` gives one (a built-in `/` command such as `/clear` gets none): the route
// decides that from the text main typed.
//
// `440`: Up or Down in an empty box, with its `/` and `@` list closed and answer options shown, moves focus to the
// options (`replyBoxArrowTarget`); with any text or the list open, the arrows behave as before. The route moves focus
// back here through `handle` (Escape in the options).

import {
  type ReactNode,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type Ref,
} from "react";
import { PaperPlaneRightIcon } from "@phosphor-icons/react";
import Button from "@repo/ui/button";
import { Textarea } from "@repo/ui/field";
import { callMain } from "../utils/call-main";
import { replyBoxLabel, replyHint, replyOutcome, type SentText } from "../utils/manager-page";
import { replyBoxArrowTarget, type OptionEntry } from "../utils/manager-page-view";
import { clearDraft, completionOptions, readDraft, saveDraft, type CompletionOption } from "../utils/reply-box";
import { activeTrigger, applyCompletion, dropToken, insertToken } from "../utils/reply-tokens";
import type { ManagerCompletions, ManagerPage } from "../../../shared/ipc";

/** What the route read from `managers.completions(key)`: null while loading or when it failed. */
export interface ReplyCompletions {
  projectRoot: string;
  completions: ManagerCompletions;
}

/** The disabled box's hint while the page shows buttons for the manager's menu (`replyHint` says "herdr"). */
export const MENU_BLOCKED_REASON = "The manager is blocked on a menu: use the buttons above.";

const OPTION_KIND_LABEL: Record<CompletionOption["kind"], string> = {
  skill: "skill",
  command: "command",
  agent: "agent",
  file: "file",
};

/** `454`: what a box's send hands back: typed (`sentText`: the text as herdr typed it), or refused with main's sentence. */
export type ReplySendOutcome =
  { sent: true; state: "waiting" | "working"; sentAt: string; sentText: string } | { sent: false; message: string };

/** The manager's reply box: `ChatReplyBox` over `managers.reply(key, text)`, with the manager's hints. */
export default function ManagerReplyBox({
  page,
  completions,
  menuShown = false,
  onSent,
  optionsShown = false,
  onArrowToOptions,
  handle,
}: {
  page: ManagerPage;
  completions: ReplyCompletions | null;
  /** `269`: the page shows buttons for the menu the manager is blocked on, so the hint points at them, not herdr. */
  menuShown?: boolean;
  /** After a send: the text main typed (the route adds its waiting row), or null after a refusal (reload only). */
  onSent: (sent: SentText | null) => void;
  /** `440`: the pinned question's answer options are shown above the box. */
  optionsShown?: boolean;
  /** `440`: Up or Down from the empty box: the route moves focus to the options, on that end. */
  onArrowToOptions?: (entry: OptionEntry) => void;
  /** `440`: lets the route move focus back to the box (Escape in the options). */
  handle?: Ref<ReplyBoxHandle>;
}) {
  const key = page.key;
  const send = useCallback(
    async (text: string): Promise<ReplySendOutcome> => {
      const res = await callMain(() => window.maestro.managers.reply(key, text));
      const outcome = replyOutcome(res.ok ? res.value : res);
      return outcome.sent ? { ...outcome, sentText: text } : outcome;
    },
    [key]
  );
  return (
    <ChatReplyBox
      draftKey={key}
      label={replyBoxLabel(page)}
      canReply={page.canReply}
      hint={menuShown && page.state === "blocked" ? MENU_BLOCKED_REASON : replyHint(page)}
      placeholder="Reply to the manager: / for skills, @ for agents and files (Enter sends, Shift+Enter adds a line)"
      disabledPlaceholder="The manager can't take a reply right now"
      completions={completions}
      send={send}
      onSent={onSent}
      optionsShown={optionsShown}
      onArrowToOptions={onArrowToOptions}
      handle={handle}
    />
  );
}

/**
 * `454`: the reply box of any chat: the manager's, a worker's tab, an other session's page. `send` types the text
 * through main; a refusal keeps the draft (per `draftKey`) and shows main's reason. `hint`: the line shown while the
 * box is idle (why it is disabled, or null); `notes`: extra lines under the box for the current draft.
 */
export function ChatReplyBox({
  draftKey,
  label,
  canReply,
  hint,
  placeholder,
  disabledPlaceholder,
  completions,
  send: sendText,
  onSent,
  notes,
  testId = "manager-reply",
  optionsShown = false,
  onArrowToOptions,
  handle,
}: {
  draftKey: string;
  label: string;
  canReply: boolean;
  hint: string | null;
  placeholder: string;
  disabledPlaceholder: string;
  completions: ReplyCompletions | null;
  send: (text: string) => Promise<ReplySendOutcome>;
  /** After a send: the text main typed, or null after a refusal (reload only). */
  onSent: (sent: SentText | null) => void;
  notes?: (text: string) => ReactNode;
  testId?: string;
  optionsShown?: boolean;
  onArrowToOptions?: (entry: OptionEntry) => void;
  handle?: Ref<ReplyBoxHandle>;
}) {
  const [text, setTextState] = useState(() => readDraft(draftKey));
  const [cursor, setCursor] = useState(() => readDraft(draftKey).length);
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  // The trigger position Escape closed the list at; the list stays closed until the user moves to another word.
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  // Where to put the caret after a programmatic edit (a pick or a drop), applied once React rendered the text.
  const pendingCaret = useRef<number | null>(null);

  useImperativeHandle(handle, () => ({ focus: () => textarea.current?.focus() }), []);

  const setText = (next: string): void => {
    setTextState(next);
    saveDraft(draftKey, next);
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

  const applyEdit = (edit: { text: string; cursor: number }): void => {
    pendingCaret.current = edit.cursor;
    setCursor(edit.cursor);
    setText(edit.text);
  };

  const pick = (option: CompletionOption): void => {
    if (!trigger) return;
    applyEdit(applyCompletion(text, cursor, trigger, option.token));
  };

  const canSend = canReply && !sending && text.trim() !== "";

  const send = async (): Promise<void> => {
    if (!canSend) return;
    setSending(true);
    setRefusal(null);
    const outcome = await sendText(text);
    setSending(false);
    if (outcome.sent) {
      clearDraft(draftKey);
      setTextState("");
      setCursor(0);
      onSent({ text: outcome.sentText, state: outcome.state, sentAt: outcome.sentAt });
    } else {
      // The draft stays; the reload shows the state main judged at send time (e.g. blocked since the page loaded).
      setRefusal(outcome.message);
      onSent(null);
    }
  };

  const syncCursor = (): void => {
    const el = textarea.current;
    if (el) setCursor(el.selectionStart);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.nativeEvent.isComposing) return;
    const toOptions = onArrowToOptions
      ? replyBoxArrowTarget(e, { text, completionListOpen: listOpen, optionsShown })
      : null;
    if (toOptions && onArrowToOptions) {
      e.preventDefault();
      onArrowToOptions(toOptions);
      return;
    }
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

  const reason = refusal ?? hint;
  const listId = `${testId}-completions`;
  const extra = notes ? notes(text) : null;
  const truncatedFiles = trigger?.kind === "@" && completions?.completions.filesTruncated;

  return (
    <form
      data-testid={testId}
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <div className="relative">
        <Textarea
          ref={textarea}
          data-testid={`${testId}-text`}
          aria-label={label}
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
          disabled={!canReply || sending}
          placeholder={canReply ? placeholder : disabledPlaceholder}
        />
        {listOpen ? (
          <ul
            id={listId}
            role="listbox"
            data-testid={listId}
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
      {extra}
      <div className="flex items-center justify-between gap-3">
        <p
          data-testid={`${testId}-reason`}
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
          disabled={!canSend}
        >
          Send
        </Button>
      </div>
    </form>
  );
}

/** `440`: what the route can do with the reply box: move focus to it. */
export interface ReplyBoxHandle {
  focus: () => void;
}
