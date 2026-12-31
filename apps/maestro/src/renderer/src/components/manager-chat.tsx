// `442`: the chat display shared by the manager page's tabs (routes/manager.$key.tsx): the manager's own chat and each
// worker's chat (`454`: with its own reply box) render through these same pieces, never a copy; so does an other
// session's page (`443`). The scroll rules are `440`'s
// (`utils/manager-page-view.ts`). Text renders exactly as on the manager's chat: agent text through ManagerMarkdown
// (no raw HTML, safe links), everything else as plain React text.

import { useCallback, useEffect, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { ArrowDownIcon } from "@phosphor-icons/react";
import Button from "@repo/ui/button";
import ManagerMarkdown from "./manager-markdown";
import { pendingReplyLabel, toolActivitySummary, type PendingReply } from "../utils/manager-page";
import {
  WORKING_ROW_TEXT,
  isAtBottom,
  rowChangeCause,
  scrollAfterChange,
  type ConversationRowIds,
  type ScrollCause,
  rowTime,
} from "../utils/manager-page-view";
import { LAUNCH_PROMPT_LABEL, MANAGER_MESSAGE_LABEL, UNATTRIBUTED_MESSAGE_LABEL } from "../utils/manager-worker-tabs";
import type { ManagerToolCall } from "../../../shared/ipc";

/** `440`: the page's one column: a wide cap (72rem) with small side padding, shared by every section. */
export const PAGE_COLUMN = "mx-auto w-full max-w-6xl px-3";

/**
 * The scrolling conversation: open and own send go to the bottom, a new row follows only a reader there, otherwise a
 * "New messages" button goes there (`scrollAfterChange`). `rows` are the ids shown; `ownSend`, when given, is set
 * by the owner just before its own send so that row goes to the bottom.
 */
export function ChatConversation({
  rows,
  working,
  ownSend,
  testId,
  children,
}: {
  rows: ConversationRowIds;
  working: boolean;
  ownSend?: MutableRefObject<boolean>;
  testId: string;
  children: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  // `440`: the rows shown, as one dependency string; the effect below compares the ids themselves.
  const rowKey = JSON.stringify([rows.entries, rows.pending]);
  const shownRows = useRef<ConversationRowIds | null>(null);
  // Whether the user was at (or near) the bottom before the latest change, kept up to date by the scroll handler
  // and by every move to the bottom.
  const atBottom = useRef(true);
  const opened = useRef(false);
  const [newMessages, setNewMessages] = useState(false);

  const toBottom = useCallback((): void => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
    atBottom.current = true;
    setNewMessages(false);
  }, []);

  const afterChange = useCallback(
    (cause: ScrollCause): void => {
      const next = scrollAfterChange(cause, atBottom.current);
      if (next === "bottom") toBottom();
      else if (next === "keep-and-flag") setNewMessages(true);
    },
    [toBottom]
  );

  // The working row appearing or disappearing keeps the bottom in view for a reader there, and never raises the
  // button. Declared before the new-row effect so the first render counts as `open` there.
  useEffect(() => {
    if (opened.current) afterChange("working-row");
  }, [working, afterChange]);

  // The rows changed (not every refresh): a waiting row replaced by its transcript row is not new (`rowChangeCause`).
  useEffect(() => {
    const [entries, pendingIds] = JSON.parse(rowKey) as [string[], string[]];
    const next = { entries, pending: pendingIds };
    const cause = rowChangeCause(shownRows.current, next, ownSend?.current ?? false);
    shownRows.current = next;
    opened.current = true;
    if (ownSend) ownSend.current = false;
    afterChange(cause);
  }, [rowKey, afterChange, ownSend]);

  const onScroll = (): void => {
    const el = scroller.current;
    if (!el) return;
    atBottom.current = isAtBottom(el);
    if (atBottom.current) setNewMessages(false);
  };

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scroller}
        data-testid={testId}
        tabIndex={-1}
        onScroll={onScroll}
        className="h-full overflow-y-auto overflow-x-hidden outline-none"
      >
        <div className={`${PAGE_COLUMN} flex flex-col gap-3 py-3`}>{children}</div>
      </div>
      {newMessages ? (
        <div
          data-testid="manager-new-messages"
          className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center"
        >
          <Button
            variant="secondary"
            className="pointer-events-auto h-7! px-2.5! text-[12px]! shadow-md"
            icon={<ArrowDownIcon size={14} aria-hidden />}
            onClick={() => {
              toBottom();
              // The button goes away: keep keyboard focus in the conversation, not lost to the page.
              scroller.current?.focus({ preventScroll: true });
            }}
          >
            New messages
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * `449`: when the row was said (`rowTime`): the time for today, the date and time otherwise, the full date on hover.
 * Nothing when the row carries no time.
 */
export function RowTimeStamp({ at, className = "" }: { at?: string; className?: string }) {
  const time = rowTime(at);
  if (!time) return null;
  return (
    <time
      data-testid="chat-row-time"
      dateTime={time.iso}
      title={time.full}
      className={`text-[10px] font-normal text-maestro-muted tabular-nums ${className}`}
    >
      {time.label}
    </time>
  );
}

/** Older rows cut out of the newest entries. */
export function OmittedNote({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <p className="m-0 text-center text-xs text-maestro-muted">
      {count} older {count === 1 ? "message" : "messages"} not shown
    </p>
  );
}

/** The agent's own text (the manager's, or a worker's on its tab), as markdown in a card on its side. */
export function AgentTextRow({
  testId,
  kind,
  text,
  highlightClasses,
  data,
  at,
}: {
  testId: string;
  kind: string;
  text: string;
  /** `449`: when it was said; absent shows no time. */
  at?: string;
  /** Replaces the card's border and background (`434`: the pinned question's info style). */
  highlightClasses?: string | null;
  data?: Record<`data-${string}`, string | boolean>;
}) {
  return (
    <div
      data-testid={testId}
      data-kind={kind}
      {...data}
      className={`min-w-0 overflow-x-auto rounded-lg border px-3 py-2 ${
        highlightClasses ?? "border-maestro bg-maestro-elevated"
      }`}
    >
      <ManagerMarkdown text={text} />
      {at ? (
        <div className="mt-1 flex justify-end">
          <RowTimeStamp at={at} />
        </div>
      ) : null}
    </div>
  );
}

/** The person's own typed text, on the right in the primary colour. Only ever for the person. */
export function UserRow({ testId, text, at }: { testId: string; text: string; at?: string }) {
  return (
    <div data-testid={testId} data-kind="user" className="flex flex-col items-end gap-0.5">
      <p className="m-0 max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-maestro-primary px-3 py-2 text-[13px] leading-relaxed text-white">
        {text}
      </p>
      <RowTimeStamp at={at} />
    </div>
  );
}

/** Other text in the user's turn (a channel event, a slash command, a system notice): dashed, monospace. */
export function InputRow({ testId, text, at }: { testId: string; text: string; at?: string }) {
  return (
    <div data-testid={testId} data-kind="input" className="flex flex-col items-end gap-0.5">
      <p className="m-0 max-w-[85%] whitespace-pre-wrap break-words rounded-lg border border-dashed border-maestro px-3 py-1.5 font-mono text-[11px] leading-snug text-maestro-muted">
        {text}
      </p>
      <RowTimeStamp at={at} />
    </div>
  );
}

/**
 * `442`: a line the manager typed into a worker's pane. Labelled as the manager's and never in the person's style
 * (`UserRow`): a neutral card on the left, plain text.
 */
export function ManagerMessageRow({ testId, text, at }: { testId: string; text: string; at?: string }) {
  return (
    <div data-testid={testId} data-kind="manager-message" className="flex flex-col items-start gap-0.5">
      <span className="flex items-baseline gap-1.5">
        <span data-testid="manager-message-label" className="text-[11px] font-semibold text-maestro-muted">
          {MANAGER_MESSAGE_LABEL}
        </span>
        <RowTimeStamp at={at} />
      </span>
      <p className="m-0 max-w-[85%] whitespace-pre-wrap break-words rounded-lg border border-maestro-strong bg-maestro-elevated px-3 py-2 text-[13px] leading-relaxed text-maestro">
        {text}
      </p>
    </div>
  );
}

/**
 * `442`: a message a worker read mid-turn whose author is not proven (another session's, an unknown origin). Labelled
 * as such, on the left like the manager's, and never in the person's style (`UserRow`).
 */
export function UnattributedRow({ testId, text, at }: { testId: string; text: string; at?: string }) {
  return (
    <div data-testid={testId} data-kind="unattributed" className="flex flex-col items-start gap-0.5">
      <span className="flex items-baseline gap-1.5">
        <span data-testid="unattributed-label" className="text-[11px] font-semibold text-maestro-muted">
          {UNATTRIBUTED_MESSAGE_LABEL}
        </span>
        <RowTimeStamp at={at} />
      </span>
      <p className="m-0 max-w-[85%] whitespace-pre-wrap break-words rounded-lg border border-dashed border-maestro-strong px-3 py-2 text-[13px] leading-relaxed text-maestro">
        {text}
      </p>
    </div>
  );
}

/**
 * `442` (q006): the prompt the launcher started a worker with. Labelled as such, on the left, monospace like other
 * harness input, never in the person's style (`UserRow`).
 */
export function LaunchPromptRow({ testId, text, at }: { testId: string; text: string; at?: string }) {
  return (
    <div data-testid={testId} data-kind="launch-prompt" className="flex flex-col items-start gap-0.5">
      <span className="flex items-baseline gap-1.5">
        <span data-testid="launch-prompt-label" className="text-[11px] font-semibold text-maestro-muted">
          {LAUNCH_PROMPT_LABEL}
        </span>
        <RowTimeStamp at={at} />
      </span>
      <p className="m-0 max-w-[85%] whitespace-pre-wrap break-words rounded-lg border border-maestro px-3 py-1.5 font-mono text-[11px] leading-snug text-maestro-muted">
        {text}
      </p>
    </div>
  );
}

/** Consecutive tool calls, collapsed. */
export function ToolsRow({ testId, calls, at }: { testId: string; calls: ManagerToolCall[]; at?: string }) {
  return (
    <details data-testid={testId} data-kind="tools" className="text-xs text-maestro-muted">
      <summary className="cursor-pointer select-none">
        {toolActivitySummary(calls)}
        <RowTimeStamp at={at} className="ml-2" />
      </summary>
      <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 pl-4">
        {calls.map((call, i) => (
          <li key={i} className="truncate font-mono text-[11px]">
            <span className="font-semibold text-maestro">{call.name}</span>
            {call.detail ? ` ${call.detail}` : ""}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** `440`: the agent works: a row on its side after the conversation. Not a conversation entry, and it names no
 * tool. The dots only decorate (still under reduced motion); the word carries the meaning. Hidden from assistive
 * technology, which hears the owner's live region instead. */
export function WorkingRow({ testId = "manager-working" }: { testId?: string }) {
  return (
    <div
      data-testid={testId}
      aria-hidden
      className="flex items-center gap-2 self-start rounded-lg border border-maestro bg-maestro-elevated px-3 py-1.5 text-[12px] text-maestro-muted"
    >
      <span className="flex items-center gap-0.5">
        <span className="size-1.5 rounded-full bg-current motion-safe:animate-bounce" />
        <span className="size-1.5 rounded-full bg-current motion-safe:animate-bounce motion-safe:[animation-delay:150ms]" />
        <span className="size-1.5 rounded-full bg-current motion-safe:animate-bounce motion-safe:[animation-delay:300ms]" />
      </span>
      <span>{WORKING_ROW_TEXT}</span>
    </div>
  );
}

/**
 * `414`: a message a reply box sent, shown at once until the transcript holds it (`unmatchedPendingReplies`). `454`:
 * shared by the manager's chat, a worker's tab and an other session's page; `testId` is that chat's row id. `455`: a
 * pick main has not answered yet (`reply.sending`) is labelled "Sending…" (`pendingReplyLabel`).
 */
export function PendingRow({ reply, testId = "manager-entry" }: { reply: PendingReply; testId?: string }) {
  return (
    <div
      data-testid={testId}
      data-kind="pending"
      data-state={reply.state}
      data-sending={!!reply.sending}
      className="flex flex-col items-end gap-0.5"
    >
      <p className="m-0 max-w-[85%] whitespace-pre-wrap break-words rounded-lg border border-dashed border-maestro-primary px-3 py-2 text-[13px] leading-relaxed text-maestro">
        {reply.text}
      </p>
      <span data-testid="manager-pending-label" className="text-[11px] text-maestro-muted">
        {pendingReplyLabel(reply)}
      </span>
    </div>
  );
}
