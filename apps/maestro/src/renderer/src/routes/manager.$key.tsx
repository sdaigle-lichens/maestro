// /manager/$key — one manager's page (`268`). `key` is `<main checkout root>#<slug>`, the key a
// managers-rail avatar links with; `435`: or a non-epic manager's session key (main's form, never parsed here). A
// session key main answers with an epic's key moves here to that key, its draft with it; an `unknown` answer for a
// page already on screen keeps it as not running. The page is NOT tied to the project open in the app: main reads that
// manager's own project, epic, transcript and herdr pane for the key.
//
// It reads `managers.page(key)` on mount, again on every rail push (`useManagers().snapshot` changes only when
// main published a changed snapshot), on every `managers:activity` push naming this key (`363`: main sends it
// after a herdr event's refresh even when the snapshot did not change, e.g. a fast idle -> working -> idle turn)
// and after a reply. It shows the conversation (manager text as markdown, the user's replies,
// other input, tool activity collapsed), the newest unanswered marked question (`362`: its numbered options, when
// parsed, as a pick list above the reply box; `414`: answered through `managers.pick`, only while the manager
// waits), a blocked manager's screen read-only plus "answer this in herdr", "Open in herdr", and the plain-questions
// hint.
//
// `434`: the open question reads as a normal conversation message in the info style (`QUESTION_INFO_CLASSES`, never
// amber), without its option lines while those sit above the reply box (`conversationEntryText`); once answered it
// is no longer pinned and shows its full text again. Above the reply box sits only the pick list: no heading, and the
// question text only when the page cut its message out of the newest entries (`pinnedQuestionTextAboveBox`).
//
// `414`: a text the page sent (a reply, also while the manager works, or a pick) shows at once as a waiting row
// after the conversation. The rows live in this view's state, so they are kept for this manager only while its page
// is open. Each turns into the transcript's own `user` row once one matches it (`unmatchedPendingReplies`), so it
// is never shown twice. `441`: a message the manager absorbed mid-turn gets that row too, once main reads it.
//
// `436`: the pinned question is main's session memory's (shared with the rail badge), so it can be one the latest
// read left out (shown above the box, `pinnedQuestionTextAboveBox`). The options show only for that question
// (`pinnedOptions`), disabled by `page.canPickOption` (working, an unknown herdr status, a menu waiting in the
// transcript; `pickHint` says why). A refused reply or pick shows main's sentence as is.
//
// `440`: a "Working…" row closes the conversation while the page is live and `working` (`showWorkingRow`), with a
// polite announcement once per working period. New rows scroll only when the user was at the bottom; otherwise a
// "New messages" button goes there (`scrollAfterChange`). A refused pick's sentence survives the reload the refusal
// causes and clears on a later question change or a successful send or pick (`pickNoticeAfterLoad`). Up or Down from
// an empty reply box reaches the options; Escape there comes back. Compact one-row header, wide chat column
// (`PAGE_COLUMN`) shared by the header, notices and reply box.

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownIcon, ArrowSquareOutIcon, WarningIcon } from "@phosphor-icons/react";
import Button from "@repo/ui/button";
import TopNav from "../components/top-nav";
import ManagerMarkdown from "../components/manager-markdown";
import ManagerMenuCard from "../components/manager-menu-card";
import ManagerQuestionOptions, { type OptionListHandle } from "../components/manager-question-options";
import ManagerReplyBox, { type ReplyBoxHandle, type ReplyCompletions } from "../components/manager-reply-box";
import { callMain } from "../utils/call-main";
import { useManagers } from "../utils/managers-context";
import { managerTitle } from "../utils/managers";
import { moveDraft } from "../utils/reply-box";
import {
  QUESTION_INFO_CLASSES,
  conversationEntryText,
  isPinnedQuestionEntry,
  managerPageHeading,
  managerStateLabel,
  nextPageLoad,
  pinnedOptions,
  pinnedQuestionTextAboveBox,
  plainQuestionsHint,
  type ManagerPageLoad,
  menuCard,
  pendingReplyLabel,
  toolActivitySummary,
  unmatchedPendingReplies,
  type PendingReply,
  type SentText,
} from "../utils/manager-page";
import {
  WORKING_ROW_TEXT,
  isAtBottom,
  pickNoticeAfterLoad,
  rowChangeCause,
  scrollAfterChange,
  showWorkingRow,
  workingAnnouncement,
  type ConversationRowIds,
  type PickNotice,
  type ScrollCause,
} from "../utils/manager-page-view";
import type { ManagerConversationEntry, ManagerPage, ManagerPinnedQuestion } from "../../../shared/ipc";

/** `440`: the page's one column: a wide cap (72rem) with small side padding, shared by every section. */
const PAGE_COLUMN = "mx-auto w-full max-w-6xl px-3";

export const Route = createFileRoute("/manager/$key")({
  component: ManagerPageRoute,
});

function ManagerPageRoute() {
  const { key } = Route.useParams();
  // Remount per key: a refusal or a focus error never carries over to another manager. The unsent draft is kept
  // per key outside the view (`utils/reply-box.ts`), so it comes back when the user returns to this manager.
  return <ManagerPageView key={key} managerKey={key} />;
}

function fallbackNames(key: string): { slug: string; project: string } {
  const hash = key.lastIndexOf("#");
  return {
    slug: hash >= 0 ? key.slice(hash + 1) : key,
    project: hash >= 0 ? (key.slice(0, hash).split(/[\\/]/).filter(Boolean).pop() ?? "") : "",
  };
}

function ManagerPageView({ managerKey }: { managerKey: string }) {
  const { snapshot } = useManagers();
  const navigate = useNavigate();
  const [load, setLoad] = useState<ManagerPageLoad>({ status: "loading" });
  const [focusError, setFocusError] = useState<string | null>(null);
  // `414`: texts this page sent that the transcript does not show yet. Lost when the page closes (remount per key).
  const [pending, setPending] = useState<PendingReply[]>([]);
  const pendingSeq = useRef(0);
  const request = useRef(0);

  const refresh = useCallback(async (): Promise<void> => {
    const id = ++request.current;
    const res = await callMain(() => window.maestro.managers.page(managerKey));
    if (id !== request.current) return; // a newer read answered or will answer
    // A failed call keeps a page already on screen; `435`: so does `unknown` (an ended session recorded nowhere any
    // more), shown as not running with every send refused.
    const result = res.ok ? res.value : res;
    setLoad((prev) => nextPageLoad(prev, result));
    // `435`: a session key whose session now manages an epic answers with the epic's key: move the unsent draft
    // there, then open the epic's page.
    if (result.ok && result.page.key !== managerKey) {
      moveDraft(managerKey, result.page.key);
      void navigate({ to: "/manager/$key", params: { key: result.page.key }, replace: true });
    }
  }, [managerKey, navigate]);

  // `270`: what the reply box completes, read once per page open (the view remounts per key), never per keystroke.
  // A failure leaves the box usable without completions.
  const [completions, setCompletions] = useState<ReplyCompletions | null>(null);
  useEffect(() => {
    let live = true;
    void callMain(() => window.maestro.managers.completions(managerKey)).then((res) => {
      if (live && res.ok && res.value.ok) {
        setCompletions({ projectRoot: res.value.projectRoot, completions: res.value.completions });
      }
    });
    return () => {
      live = false;
    };
  }, [managerKey]);

  // Mount, then every rail push (the snapshot object changes only when main published a new one).
  useEffect(() => {
    void refresh();
  }, [refresh, snapshot]);

  // `363`: a herdr event for this manager. A fast turn can end in the same state, so no rail push follows; this
  // push does. The request counter above drops the older read when both pushes arrive for one event.
  useEffect(
    () =>
      window.maestro.managers.onActivity((keys) => {
        if (keys.includes(managerKey)) void refresh();
      }),
    [managerKey, refresh]
  );

  const openInHerdr = async (): Promise<void> => {
    setFocusError(null);
    const res = await callMain(() => window.maestro.managers.focus(managerKey));
    if (!res.ok) setFocusError(`Could not open it in herdr: ${res.error}`);
    else if (!res.value.ok) setFocusError(res.value.message);
  };

  const page = load.status === "ready" ? load.page : null;

  // `414`: drop the waiting rows the transcript now shows. Keeping a matched one would show it again once its
  // transcript row falls out of the newest entries, or match it against a later identical message.
  useEffect(() => {
    if (!page) return;
    setPending((prev) => {
      const next = unmatchedPendingReplies(page.entries, prev);
      return next.length === prev.length ? prev : next;
    });
  }, [page]);

  const onSent = useCallback(
    (sent: SentText | null): void => {
      if (sent) setPending((prev) => [...prev, { ...sent, id: `pending-${++pendingSeq.current}` }]);
      void refresh();
    },
    [refresh]
  );

  // Before the first load: the rail's avatar for this key names it, else the key's own parts.
  const names = fallbackNames(managerKey);
  const railAvatar = snapshot?.avatars.find((a) => a.key === managerKey);
  const heading = page
    ? managerPageHeading(page)
    : railAvatar
      ? {
          label: railAvatar.kind === "epic" ? "Epic manager" : "Manager",
          title: managerTitle(railAvatar),
          taskLines: [],
        }
      : { label: "Manager", title: names.slug, taskLines: [] };
  const project = page?.projectName ?? railAvatar?.projectName ?? names.project;
  const plainHint = page ? plainQuestionsHint(page) : null;

  return (
    <div className="w-full h-screen bg-maestro font-sans text-maestro overflow-hidden flex flex-col">
      <TopNav />
      <div data-testid="manager-page" data-key={managerKey} className="flex min-h-0 flex-1 flex-col">
        {/* `440`: one compact row (two with a session manager's tasks); long text is cut, full on hover. */}
        <header className={`${PAGE_COLUMN} flex items-center justify-between gap-3 py-1.5`}>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-baseline gap-2">
              <span data-testid="manager-page-label" className="section-label shrink-0">
                {heading.label}
              </span>
              <h1
                data-testid="manager-page-title"
                title={heading.title}
                className="m-0 min-w-0 truncate text-[15px] font-semibold text-maestro"
              >
                {heading.title}
              </h1>
              <p
                title={page ? `${project}${project ? " · " : ""}${managerStateLabel(page)}` : project}
                className="m-0 min-w-0 truncate text-[12px] text-maestro-muted"
              >
                {project}
                {page ? (
                  <>
                    {project ? " · " : ""}
                    <span data-testid="manager-page-state" data-state={page.state ?? "none"}>
                      {managerStateLabel(page)}
                    </span>
                  </>
                ) : null}
              </p>
            </div>
            {heading.taskLines.length > 0 ? (
              <p
                data-testid="manager-page-task"
                title={heading.taskLines.join("\n")}
                className="m-0 truncate text-[11px] text-maestro"
              >
                {heading.taskLines.join(" · ")}
              </p>
            ) : null}
          </div>
          {page?.live ? (
            <div className="flex shrink-0 flex-col items-end gap-1">
              <Button
                variant="secondary"
                className="h-7! px-2.5! text-[12px]!"
                icon={<ArrowSquareOutIcon size={14} aria-hidden />}
                onClick={() => void openInHerdr()}
              >
                Open in herdr
              </Button>
              {focusError ? (
                <p
                  data-testid="manager-focus-error"
                  role="status"
                  className="m-0 max-w-[260px] text-right text-xs text-maestro-danger"
                >
                  {focusError}
                </p>
              ) : null}
            </div>
          ) : null}
        </header>

        {plainHint ? (
          <p
            data-testid="manager-plain-questions-hint"
            className={`${PAGE_COLUMN} m-0 pb-2 text-xs text-maestro-muted`}
          >
            {plainHint}
          </p>
        ) : null}
        {load.status === "ready" && load.gone ? (
          <p
            data-testid="manager-page-gone"
            role="status"
            className={`${PAGE_COLUMN} m-0 pb-2 text-xs text-maestro-muted`}
          >
            This manager is not running and no task records it any more: its last conversation is shown, and nothing can
            be sent.
          </p>
        ) : null}

        {load.status === "loading" ? (
          <p className={`${PAGE_COLUMN} m-0 text-[13px] text-maestro-muted`}>Loading the conversation…</p>
        ) : load.status === "error" ? (
          <p data-testid="manager-page-error" className={`${PAGE_COLUMN} m-0 text-[13px] text-maestro-danger`}>
            {load.message}
          </p>
        ) : (
          <ManagerPageBody
            page={load.page}
            pending={unmatchedPendingReplies(load.page.entries, pending)}
            completions={completions}
            onSent={onSent}
          />
        )}
      </div>
    </div>
  );
}

function ManagerPageBody({
  page,
  pending,
  completions,
  onSent,
}: {
  page: ManagerPage;
  /** `414`: the waiting rows still unmatched by the transcript, oldest first. */
  pending: PendingReply[];
  completions: ReplyCompletions | null;
  onSent: (sent: SentText | null) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  // `440`: the rows shown, as one dependency string; the effect below compares the ids themselves.
  const rowKey = JSON.stringify([page.entries.map((e) => e.id), pending.map((p) => p.id)]);
  const shownRows = useRef<ConversationRowIds | null>(null);
  // `440`: whether the user was at (or near) the bottom before the latest change, kept up to date by the scroll
  // handler and by every move to the bottom.
  const atBottom = useRef(true);
  const opened = useRef(false);
  // The next new row comes from the user's own send or pick: it always goes to the bottom.
  const ownSend = useRef(false);
  const [newMessages, setNewMessages] = useState(false);
  const working = showWorkingRow(page);
  const replyBox = useRef<ReplyBoxHandle>(null);
  const optionList = useRef<OptionListHandle>(null);
  // `269`: the line after a menu button (pressed, or why it was refused). Kept across the reload it triggers.
  const [menuNotice, setMenuNotice] = useState<{ pressed: boolean; message: string } | null>(null);
  const hasMenu = menuCard(page) !== null;
  // `436`: a refused pick's sentence (answer in herdr, try again). Kept here, not in the keyed pick list, so it stays
  // when the reload after the refusal brings a new question, one with no options, or none.
  // `440`: compared with the question of the first page loaded after the refusal (`pickNoticeAfterLoad`).
  const [pickNotice, setPickNotice] = useState<PickNotice<ManagerPage> | null>(null);
  // The page on screen, read when a refusal arrives (after an await, so the render's `page` may be older).
  const latestPage = useRef(page);
  const pinned = page.pinnedQuestion;
  // `436`: only the pinned question's own options: a newer question with none shows none, never an earlier one's.
  const options = pinnedOptions(page);
  // `434`: the question text above the pick list only when the conversation does not show its message.
  const textAboveBox = pinnedQuestionTextAboveBox(page);

  useEffect(() => {
    latestPage.current = page;
    setPickNotice((prev) => pickNoticeAfterLoad(prev, page));
  }, [page]);

  const onRefused = useCallback((message: string | null): void => {
    setPickNotice(message === null ? null : { message, refusedOn: latestPage.current });
  }, []);

  // A send or pick from this page: its row goes to the bottom, and a refusal shown earlier is cleared.
  const onSentHere = useCallback(
    (sent: SentText | null): void => {
      if (sent) {
        ownSend.current = true;
        setPickNotice(null);
      }
      onSent(sent);
    },
    [onSent]
  );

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

  // `440`: the working row appearing or disappearing keeps the bottom in view for a reader there, and never raises
  // the button. Declared before the new-row effect so the page's first render counts as `open` there.
  useEffect(() => {
    if (opened.current) afterChange("working-row");
  }, [working, afterChange]);

  // The rows changed (not every refresh): open and own send go to the bottom; a new row follows only a reader there;
  // a waiting row replaced by its transcript row is not new (`rowChangeCause`).
  useEffect(() => {
    const [entries, pendingIds] = JSON.parse(rowKey) as [string[], string[]];
    const next = { entries, pending: pendingIds };
    const cause = rowChangeCause(shownRows.current, next, ownSend.current);
    shownRows.current = next;
    opened.current = true;
    ownSend.current = false;
    afterChange(cause);
  }, [rowKey, afterChange]);

  const onScroll = (): void => {
    const el = scroller.current;
    if (!el) return;
    atBottom.current = isAtBottom(el);
    if (atBottom.current) setNewMessages(false);
  };

  return (
    <>
      <div className="relative min-h-0 flex-1">
        <div
          ref={scroller}
          data-testid="manager-conversation"
          tabIndex={-1}
          onScroll={onScroll}
          className="h-full overflow-y-auto overflow-x-hidden outline-none"
        >
          <div className={`${PAGE_COLUMN} flex flex-col gap-3 py-3`}>
            {page.omittedEntries > 0 ? (
              <p className="m-0 text-center text-xs text-maestro-muted">
                {page.omittedEntries} older {page.omittedEntries === 1 ? "message" : "messages"} not shown
              </p>
            ) : null}
            {page.entries.length === 0 && pending.length === 0 ? (
              <p data-testid="manager-conversation-empty" className="m-0 text-[13px] text-maestro-muted">
                No conversation recorded for this manager yet.
              </p>
            ) : (
              page.entries.map((entry) => <ConversationRow key={entry.id} entry={entry} pinned={pinned} />)
            )}
            {pending.map((p) => (
              <PendingRow key={p.id} reply={p} />
            ))}
            {working ? <WorkingRow /> : null}
          </div>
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
      {/* `440`: polite, and its text changes only when a working period starts or ends. */}
      <p data-testid="manager-working-announcement" role="status" aria-live="polite" className="sr-only">
        {workingAnnouncement(page)}
      </p>

      <div className="border-t border-maestro bg-maestro">
        <div className={`${PAGE_COLUMN} flex flex-col gap-3 py-2`}>
          {page.state === "blocked" ? (
            <section data-testid="manager-blocked" className="flex flex-col gap-1.5">
              <p className="m-0 flex items-center gap-1.5 text-[13px] font-semibold text-maestro">
                <WarningIcon size={14} aria-hidden className="text-red-500" />
                {hasMenu
                  ? "The manager is blocked on a menu: answer it below or in herdr."
                  : "The manager is blocked: answer this in herdr."}
              </p>
              {page.screen !== null ? (
                <pre
                  data-testid="manager-screen"
                  aria-label="The manager's current screen, read-only"
                  className="m-0 max-h-60 overflow-auto rounded-lg border border-maestro bg-maestro-elevated p-3 font-mono text-[12px] leading-snug text-maestro whitespace-pre"
                >
                  {page.screen}
                </pre>
              ) : (
                <p className="m-0 text-xs text-maestro-muted">herdr could not read its screen.</p>
              )}
            </section>
          ) : null}

          <ManagerMenuCard
            page={page}
            onAnswered={(notice) => {
              setMenuNotice(notice);
              onSent(null);
            }}
          />
          {menuNotice ? (
            <p
              data-testid="manager-menu-notice"
              data-pressed={menuNotice.pressed}
              role="status"
              className={`m-0 text-xs ${menuNotice.pressed ? "text-maestro-muted" : "text-maestro-danger"}`}
            >
              {menuNotice.message}
            </p>
          ) : null}

          {pinned && (textAboveBox !== null || options.length > 0) ? (
            <section
              data-testid="manager-pinned-question"
              data-id={pinned.id}
              className={`flex max-h-48 flex-col gap-1 overflow-y-auto rounded-lg border px-3 py-2 ${QUESTION_INFO_CLASSES}`}
            >
              {textAboveBox !== null ? <ManagerMarkdown text={textAboveBox} /> : null}
              {options.length > 0 ? (
                <ManagerQuestionOptions
                  key={pinned.id}
                  page={page}
                  question={pinned}
                  onSent={onSentHere}
                  onRefused={onRefused}
                  onEscape={() => replyBox.current?.focus()}
                  handle={optionList}
                />
              ) : null}
            </section>
          ) : null}
          {pickNotice ? (
            <p data-testid="manager-question-options-refusal" role="status" className="m-0 text-xs text-maestro-danger">
              {pickNotice.message}
            </p>
          ) : null}

          <ManagerReplyBox
            page={page}
            completions={completions}
            menuShown={hasMenu}
            onSent={onSentHere}
            optionsShown={!!pinned && options.length > 0}
            onArrowToOptions={(entry) => optionList.current?.focus(entry)}
            handle={replyBox}
          />
        </div>
      </div>
    </>
  );
}

/** `440`: the manager works: a row on its side after the conversation. Not a conversation entry, and it names no
 * tool. The dots only decorate (still under reduced motion); the word carries the meaning. Hidden from assistive
 * technology, which hears the live region instead, once per working period. */
function WorkingRow() {
  return (
    <div
      data-testid="manager-working"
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

/** `414`: a text the page sent that the transcript does not show yet. It never says the manager read it. */
function PendingRow({ reply }: { reply: PendingReply }) {
  return (
    <div
      data-testid="manager-entry"
      data-kind="pending"
      data-state={reply.state}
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

function ConversationRow({ entry, pinned }: { entry: ManagerConversationEntry; pinned: ManagerPinnedQuestion | null }) {
  switch (entry.kind) {
    case "manager":
      return (
        <div
          data-testid="manager-entry"
          data-kind="manager"
          data-question={entry.question}
          data-pinned={isPinnedQuestionEntry(entry, pinned)}
          className={`min-w-0 overflow-x-auto rounded-lg border px-3 py-2 ${
            isPinnedQuestionEntry(entry, pinned) ? QUESTION_INFO_CLASSES : "border-maestro bg-maestro-elevated"
          }`}
        >
          <ManagerMarkdown text={conversationEntryText(entry, pinned)} />
        </div>
      );
    case "user":
      return (
        <div data-testid="manager-entry" data-kind="user" className="flex justify-end">
          <p className="m-0 max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-maestro-primary px-3 py-2 text-[13px] leading-relaxed text-white">
            {entry.text}
          </p>
        </div>
      );
    case "input":
      return (
        <div data-testid="manager-entry" data-kind="input" className="flex justify-end">
          <p className="m-0 max-w-[85%] whitespace-pre-wrap break-words rounded-lg border border-dashed border-maestro px-3 py-1.5 font-mono text-[11px] leading-snug text-maestro-muted">
            {entry.text}
          </p>
        </div>
      );
    case "tools":
      return (
        <details data-testid="manager-entry" data-kind="tools" className="text-xs text-maestro-muted">
          <summary className="cursor-pointer select-none">{toolActivitySummary(entry.calls)}</summary>
          <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 pl-4">
            {entry.calls.map((call, i) => (
              <li key={i} className="truncate font-mono text-[11px]">
                <span className="font-semibold text-maestro">{call.name}</span>
                {call.detail ? ` ${call.detail}` : ""}
              </li>
            ))}
          </ul>
        </details>
      );
  }
}
