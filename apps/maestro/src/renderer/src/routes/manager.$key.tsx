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
//
// `442`: the header gains a tab list when the manager has unfinished workers: the manager first, then one tab per
// worker (`managers.workers`, re-read on every rail push and `managers:workerActivity` for this key). Only the open
// tab's conversation is read: a worker's tab (`WorkerChat`, read only, "Open in herdr" only) reads its own, and the
// manager's `managers.page` read waits while a worker's tab is open. The chat display is shared
// (`components/manager-chat.tsx`). When the open worker finishes, the page returns to the manager's tab with one line.
//
// `443`: every tab has a Chat / Log switch (`ChatLogSwitch`, each tab keeps its own choice). Log shows that session's
// log only (`SessionLogPanel`: main resolves the folder from the manager key and the worker's name, and tails only the
// open Log tab). The manager's chat stays mounted, hidden, while its Log or a worker's tab is shown.

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowSquareOutIcon, WarningIcon } from "@phosphor-icons/react";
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
  APPROVAL_SECTION_TEXT,
  approvalWaiting,
  nextPageLoad,
  pinnedOptions,
  pinnedQuestionTextAboveBox,
  plainQuestionsHint,
  type ManagerPageLoad,
  menuCard,
  pendingReplyLabel,
  unmatchedPendingReplies,
  type PendingReply,
  type SentText,
} from "../utils/manager-page";
import {
  pickNoticeAfterLoad,
  screenStartsCollapsed,
  showWorkingRow,
  terminalScreenToggleText,
  workingAnnouncement,
  type PickNotice,
} from "../utils/manager-page-view";
import {
  AgentTextRow,
  ChatConversation,
  InputRow,
  OmittedNote,
  PAGE_COLUMN,
  ToolsRow,
  UserRow,
  WorkingRow,
} from "../components/manager-chat";
import WorkerChat from "../components/worker-chat";
import ChatLogSwitch from "../components/chat-log-switch";
import SessionLogPanel from "../components/session-log-panel";
import { viewForTab, withTabView, type ChatView } from "../utils/chat-log-view";
import {
  MANAGER_TAB,
  activityNamesManager,
  activityNamesOpenTab,
  openTabAfterWorkers,
  tabForKey,
  workerFinishedNotice,
  workerStateLabel,
  workerTabLabel,
  workerTabTitle,
  type OpenTab,
} from "../utils/manager-worker-tabs";
import type {
  ManagerConversationEntry,
  ManagerPage,
  ManagerPinnedQuestion,
  ManagerWorkerTab,
} from "../../../shared/ipc";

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
  // `442`: the worker tabs (main's `managers.workers`), the open tab (`MANAGER_TAB` or a worker's name), the one line
  // after the open worker's tab went, and a counter that re-reads the open worker's conversation.
  const [workers, setWorkers] = useState<ManagerWorkerTab[]>([]);
  const [openTab, setOpenTab] = useState<OpenTab>(MANAGER_TAB);
  const [tabNotice, setTabNotice] = useState<string | null>(null);
  const [workerReload, setWorkerReload] = useState(0);
  // `443`: each tab's Chat / Log choice while the page is open.
  const [views, setViews] = useState<Readonly<Record<string, ChatView>>>({});
  // Read by the push handlers: only the open tab's conversation is read, so the manager's waits while a worker's
  // tab is open and is read again on return.
  const openTabRef = useRef<OpenTab>(MANAGER_TAB);
  openTabRef.current = openTab;
  const workersRef = useRef<ManagerWorkerTab[]>([]);
  workersRef.current = workers;
  const workersRequest = useRef(0);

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

  // Mount, then every rail push (the snapshot object changes only when main published a new one). `442`: not while
  // a worker's tab is open; `openManagerTab` reads it again.
  useEffect(() => {
    if (openTabRef.current === MANAGER_TAB) void refresh();
  }, [refresh, snapshot]);

  // `363`: a herdr event for this manager. A fast turn can end in the same state, so no rail push follows; this
  // push does. The request counter above drops the older read when both pushes arrive for one event.
  useEffect(
    () =>
      window.maestro.managers.onActivity((keys) => {
        if (keys.includes(managerKey) && openTabRef.current === MANAGER_TAB) void refresh();
      }),
    [managerKey, refresh]
  );

  // `442`: back to the manager's tab, with `notice` when a worker's tab went; the manager's page is read again.
  const openManagerTab = useCallback(
    (notice: string | null): void => {
      setTabNotice(notice);
      if (openTabRef.current === MANAGER_TAB) return;
      openTabRef.current = MANAGER_TAB;
      setOpenTab(MANAGER_TAB);
      void refresh();
    },
    [refresh]
  );

  const openTabNamed = (tab: OpenTab): void => {
    if (tab === MANAGER_TAB) return openManagerTab(null);
    setTabNotice(null);
    openTabRef.current = tab;
    setOpenTab(tab);
  };

  // `442`: the worker tabs. Main starts watching this manager's workers on the first call.
  const refreshWorkers = useCallback(async (): Promise<void> => {
    const id = ++workersRequest.current;
    const res = await callMain(() => window.maestro.managers.workers(managerKey));
    if (id !== workersRequest.current || !res.ok) return; // a failed call keeps the tabs on screen
    const next = res.value.ok ? res.value.workers : [];
    const after = openTabAfterWorkers(openTabRef.current, next);
    if (after.finished !== null) {
      const gone = workersRef.current.find((w) => w.name === after.finished) ?? null;
      openManagerTab(workerFinishedNotice(gone, after.finished));
    }
    setWorkers(next);
  }, [managerKey, openManagerTab]);

  // Mount and every rail push; main stops watching this manager's workers when the page goes.
  useEffect(() => {
    void refreshWorkers();
  }, [refreshWorkers, snapshot]);
  useEffect(
    () => () => {
      void callMain(() => window.maestro.managers.unwatchWorkers(managerKey));
    },
    [managerKey]
  );

  // A worker's herdr event or new messages: re-read the tabs, and the open worker's conversation when it is named.
  // It never re-reads the manager's transcript.
  useEffect(
    () =>
      window.maestro.managers.onWorkerActivity((activity) => {
        if (!activityNamesManager(activity, managerKey)) return;
        void refreshWorkers();
        if (activityNamesOpenTab(activity, managerKey, openTabRef.current)) setWorkerReload((n) => n + 1);
      }),
    [managerKey, refreshWorkers]
  );

  // Main said the open worker finished: close its tab now (the next list drops it too).
  const onWorkerFinished = useCallback(
    (message: string): void => {
      const name = openTabRef.current;
      if (name !== MANAGER_TAB) setWorkers((prev) => prev.filter((w) => w.name !== name));
      openManagerTab(message);
    },
    [openManagerTab]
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
  const openWorker = openTab === MANAGER_TAB ? null : (workers.find((w) => w.name === openTab) ?? null);
  const openView = viewForTab(views, openTab);
  const setOpenView = (view: ChatView): void => setViews((prev) => withTabView(prev, openTab, view));
  const managerChatShown = openTab === MANAGER_TAB && openView === "chat";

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
          {page?.live && openTab === MANAGER_TAB ? (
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
        {/* `442`: the manager's tab, then one per unfinished worker; scrolls sideways when the window is narrow. */}
        {/* `442`: the manager's tab, then one per unfinished worker; `443`: the open tab's Chat / Log switch. */}
        <div className={`${PAGE_COLUMN} flex items-center gap-2 pb-1.5`}>
          <div className="min-w-0 flex-1">
            {workers.length > 0 ? (
              <WorkerTabs managerLabel={heading.label} workers={workers} open={openTab} onOpen={openTabNamed} />
            ) : null}
          </div>
          <ChatLogSwitch
            view={openView}
            onChange={setOpenView}
            label={openWorker ? workerTabTitle(openWorker) : heading.label}
          />
        </div>
        {tabNotice && openTab === MANAGER_TAB ? (
          <p
            data-testid="manager-tab-notice"
            role="status"
            className={`${PAGE_COLUMN} m-0 pb-1.5 text-xs text-maestro-muted`}
          >
            {tabNotice}
          </p>
        ) : null}

        {/* The manager's tab stays mounted (its draft, notices and scroll kept) but hidden while a worker's is open. */}
        <div
          role="tabpanel"
          aria-label={heading.label}
          hidden={!managerChatShown}
          className={managerChatShown ? "flex min-h-0 flex-1 flex-col" : "hidden"}
        >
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
              This manager is not running and no task records it any more: its last conversation is shown, and nothing
              can be sent.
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
        {openTab === MANAGER_TAB && openView === "log" ? (
          <div role="tabpanel" aria-label={`${heading.label}: log`} className="flex min-h-0 flex-1 flex-col">
            <SessionLogPanel logRef={{ kind: "manager", key: managerKey }} cwd={page?.projectRoot ?? ""} />
          </div>
        ) : null}
        {openWorker && openView === "log" ? (
          <div
            role="tabpanel"
            aria-label={`${workerTabTitle(openWorker)}: log`}
            className="flex min-h-0 flex-1 flex-col"
          >
            <SessionLogPanel
              logRef={{ kind: "worker", key: managerKey, worker: openWorker.name }}
              onFinished={onWorkerFinished}
            />
          </div>
        ) : null}
        {openWorker && openView === "chat" ? (
          <div role="tabpanel" aria-label={workerTabTitle(openWorker)} className="flex min-h-0 flex-1 flex-col">
            <WorkerChat
              key={openWorker.name}
              managerKey={managerKey}
              worker={openWorker}
              reloadSignal={workerReload}
              onFinished={onWorkerFinished}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

const TAB_BASE =
  "flex min-w-0 max-w-[min(18rem,60vw)] shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-[12px] transition-colors";
const TAB_ON = "border-maestro-primary-strong bg-maestro-primary-soft font-semibold text-maestro";
const TAB_OFF = "border-maestro-strong bg-maestro-elevated text-maestro-muted hover:border-maestro-primary-strong";

/** The dot's colour per worker state: blocked stands out, not running is faint. */
function stateDotClass(state: ManagerWorkerTab["state"]): string {
  switch (state) {
    case "working":
      return "bg-maestro-success";
    case "blocked":
      return "bg-red-500";
    case "waiting":
      return "bg-maestro-primary";
    case "not-running":
      return "bg-maestro-faint";
  }
}

/**
 * `442`: the header's tab list: the manager, then each unfinished worker as task number and title plus its state.
 * One row that scrolls sideways when the tabs do not fit (narrow window, many workers); each label is cut with the
 * full text on hover. Left/Right/Home/End move between tabs (roving tab stop).
 */
function WorkerTabs({
  managerLabel,
  workers,
  open,
  onOpen,
}: {
  managerLabel: string;
  workers: ManagerWorkerTab[];
  open: OpenTab;
  onOpen: (tab: OpenTab) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const tabs: OpenTab[] = [MANAGER_TAB, ...workers.map((w) => w.name)];
  const onKeyDown = (e: React.KeyboardEvent): void => {
    const next = tabForKey(tabs, open, e.key);
    if (next === undefined) return;
    e.preventDefault();
    onOpen(next);
    const i = tabs.indexOf(next);
    list.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[i]?.focus();
  };
  return (
    <div
      ref={list}
      role="tablist"
      aria-label="Manager and workers"
      data-testid="manager-tabs"
      onKeyDown={onKeyDown}
      className="flex items-center gap-1.5 overflow-x-auto"
    >
      <button
        type="button"
        role="tab"
        data-testid="manager-tab"
        aria-selected={open === MANAGER_TAB}
        tabIndex={open === MANAGER_TAB ? 0 : -1}
        onClick={() => onOpen(MANAGER_TAB)}
        className={`${TAB_BASE} ${open === MANAGER_TAB ? TAB_ON : TAB_OFF}`}
      >
        <span className="truncate">{managerLabel}</span>
      </button>
      {workers.map((w) => {
        const selected = open === w.name;
        return (
          <button
            key={w.name}
            type="button"
            role="tab"
            data-testid="worker-tab"
            data-worker={w.name}
            data-state={w.state}
            aria-selected={selected}
            aria-label={workerTabLabel(w)}
            title={workerTabLabel(w)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onOpen(w.name)}
            className={`${TAB_BASE} ${selected ? TAB_ON : TAB_OFF} ${w.state === "not-running" ? "opacity-75" : ""}`}
          >
            <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${stateDotClass(w.state)}`} />
            <span className="min-w-0 truncate">{workerTabTitle(w)}</span>
            <span className="shrink-0 text-[11px] font-normal text-maestro-muted">{workerStateLabel(w.state)}</span>
          </button>
        );
      })}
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
  // `440`: the next new row comes from the user's own send or pick: it always goes to the bottom (`ChatConversation`).
  const ownSend = useRef(false);
  const working = showWorkingRow(page);
  const replyBox = useRef<ReplyBoxHandle>(null);
  const optionList = useRef<OptionListHandle>(null);
  // `269`: the line after a menu button (pressed, or why it was refused). Kept across the reload it triggers.
  const [menuNotice, setMenuNotice] = useState<{ pressed: boolean; message: string } | null>(null);
  const hasMenu = menuCard(page) !== null;
  // `449`: while Approve / Reject are shown the raw screen starts collapsed; an opened one closes again once the
  // approval is gone, so the next approval starts collapsed too.
  const screenCollapsible = screenStartsCollapsed(page);
  const [screenOpened, setScreenOpened] = useState(false);
  useEffect(() => {
    if (!screenCollapsible) setScreenOpened(false);
  }, [screenCollapsible]);
  const screenShown = !screenCollapsible || screenOpened;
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

  return (
    <>
      <ChatConversation
        rows={{ entries: page.entries.map((e) => e.id), pending: pending.map((p) => p.id) }}
        working={working}
        ownSend={ownSend}
        testId="manager-conversation"
      >
        <OmittedNote count={page.omittedEntries} />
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
      </ChatConversation>
      {/* `440`: polite, and its text changes only when a working period starts or ends. */}
      <p data-testid="manager-working-announcement" role="status" aria-live="polite" className="sr-only">
        {workingAnnouncement(page)}
      </p>

      <div className="border-t border-maestro bg-maestro">
        <div className={`${PAGE_COLUMN} flex flex-col gap-3 py-2`}>
          {page.state === "blocked" || (hasMenu && approvalWaiting(page)) ? (
            <section data-testid="manager-blocked" className="flex flex-col gap-1.5">
              <p className="m-0 flex items-center gap-1.5 text-[13px] font-semibold text-maestro">
                <WarningIcon size={14} aria-hidden className="text-red-500" />
                {page.state !== "blocked"
                  ? APPROVAL_SECTION_TEXT
                  : hasMenu
                    ? "The manager is blocked on a menu: answer it below or in herdr."
                    : "The manager is blocked: answer this in herdr."}
              </p>
              {page.screen !== null && screenCollapsible ? (
                <button
                  type="button"
                  data-testid="manager-screen-toggle"
                  aria-expanded={screenShown}
                  aria-controls="manager-screen"
                  onClick={() => setScreenOpened((open) => !open)}
                  className="self-start cursor-pointer rounded border-none bg-transparent p-0 text-xs text-maestro-primary underline-offset-2 hover:underline"
                >
                  {terminalScreenToggleText(screenShown)}
                </button>
              ) : null}
              {page.screen !== null ? (
                // `449`: kept in the page while collapsed (`hidden`), so the toggle's aria-controls always names it.
                <pre
                  id="manager-screen"
                  data-testid="manager-screen"
                  hidden={!screenShown}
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
    case "manager": {
      const isPinned = isPinnedQuestionEntry(entry, pinned);
      return (
        <AgentTextRow
          testId="manager-entry"
          kind="manager"
          at={entry.at}
          text={conversationEntryText(entry, pinned)}
          highlightClasses={isPinned ? QUESTION_INFO_CLASSES : null}
          data={{ "data-question": entry.question, "data-pinned": isPinned }}
        />
      );
    }
    case "user":
      return <UserRow testId="manager-entry" text={entry.text} at={entry.at} />;
    case "input":
      return <InputRow testId="manager-entry" text={entry.text} at={entry.at} />;
    case "tools":
      return <ToolsRow testId="manager-entry" calls={entry.calls} at={entry.at} />;
  }
}
