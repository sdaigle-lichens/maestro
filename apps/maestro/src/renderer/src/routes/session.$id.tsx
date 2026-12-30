// /session/$id — `443`: one of the sidebar's "Other sessions", read only: its chat and its log behind a Chat / Log
// switch. `id` is main's id from `sessions.other()`; main resolves everything from it (never a path). Nothing can be
// sent from here: no reply box, no menu, no focus. Answer the session where it runs.
//
// The page follows the provider's list (`useManagers().others`): once the session is no longer listed (it ended), the
// page says so and shows nothing of it; it comes back when a later list has it again (e.g. after the computer slept).
// The chat is read on open and every `OTHER_CHAT_POLL_MS` while shown; the log is tailed only while Log is shown.

import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import TopNav from "../components/top-nav";
import ChatLogSwitch from "../components/chat-log-switch";
import SessionLogPanel from "../components/session-log-panel";
import { WorkerRow } from "../components/worker-chat";
import { ChatConversation, OmittedNote, PAGE_COLUMN } from "../components/manager-chat";
import { callMain } from "../utils/call-main";
import { useManagers } from "../utils/managers-context";
import { OTHER_CHAT_POLL_MS, otherSessionStateLabel, otherSessionStatus } from "../utils/other-sessions";
import type { ChatView } from "../utils/chat-log-view";
import type { OtherSession, OtherSessionConversation } from "../../../shared/ipc";

export const Route = createFileRoute("/session/$id")({
  component: OtherSessionRoute,
});

function OtherSessionRoute() {
  const { id } = Route.useParams();
  return <OtherSessionView key={id} id={id} />;
}

function OtherSessionView({ id }: { id: string }) {
  const { others } = useManagers();
  const found = otherSessionStatus(others, id);
  const [view, setView] = useState<ChatView>("chat");
  // The last listed details, for the header once the session has gone.
  const last = useRef<OtherSession | null>(null);
  if (found.status === "live") last.current = found.session;
  const session = found.status === "live" ? found.session : last.current;

  return (
    <div className="w-full h-screen bg-maestro font-sans text-maestro overflow-hidden flex flex-col">
      <TopNav />
      <div data-testid="other-session-page" data-id={id} className="flex min-h-0 flex-1 flex-col">
        <header className={`${PAGE_COLUMN} flex items-center justify-between gap-3 py-1.5`}>
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            <span className="section-label shrink-0">Session</span>
            <h1
              data-testid="other-session-title"
              title={session?.name ?? id}
              className="m-0 min-w-0 truncate text-[15px] font-semibold text-maestro"
            >
              {session?.name ?? id}
            </h1>
            {session ? (
              <p className="m-0 min-w-0 truncate text-[12px] text-maestro-muted">
                {session.projectName}
                {session.worktree ? ` · ${session.worktree}` : ""}
                {found.status === "live" ? (
                  <>
                    {" · "}
                    <span data-testid="other-session-state" data-state={found.session.state}>
                      {otherSessionStateLabel(found.session.state)}
                    </span>
                  </>
                ) : null}
              </p>
            ) : null}
          </div>
          {found.status === "live" ? <ChatLogSwitch view={view} onChange={setView} label={found.session.name} /> : null}
        </header>

        {found.status === "loading" ? (
          <p className={`${PAGE_COLUMN} m-0 py-3 text-[13px] text-maestro-muted`}>Loading the session…</p>
        ) : found.status === "gone" ? (
          <p
            data-testid="other-session-gone"
            role="status"
            className={`${PAGE_COLUMN} m-0 py-3 text-[13px] text-maestro-muted`}
          >
            This session is not running any more, so it is not shown. It appears again if it comes back.
          </p>
        ) : view === "log" ? (
          <div role="tabpanel" aria-label={`${found.session.name}: log`} className="flex min-h-0 flex-1 flex-col">
            <SessionLogPanel logRef={{ kind: "other", id }} cwd={found.session.worktree ?? found.session.projectRoot} />
          </div>
        ) : (
          <div role="tabpanel" aria-label={found.session.name} className="flex min-h-0 flex-1 flex-col">
            <OtherSessionChat id={id} />
          </div>
        )}
      </div>
    </div>
  );
}

type ChatLoad =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; conversation: OtherSessionConversation };

/** The session's chat, read only, through the shared chat pieces. */
function OtherSessionChat({ id }: { id: string }) {
  const [load, setLoad] = useState<ChatLoad>({ status: "loading" });
  const request = useRef(0);

  const read = useCallback(async (): Promise<void> => {
    const n = ++request.current;
    const res = await callMain(() => window.maestro.sessions.otherConversation(id));
    if (n !== request.current) return;
    if (!res.ok) {
      // A failed call keeps a conversation already on screen.
      setLoad((prev) => (prev.status === "ready" ? prev : { status: "error", message: res.error }));
      return;
    }
    if (res.value.ok) setLoad({ status: "ready", conversation: res.value.conversation });
    else {
      const message = res.value.message;
      setLoad((prev) => (prev.status === "ready" ? prev : { status: "error", message }));
    }
  }, [id]);

  useEffect(() => {
    void read();
    const timer = setInterval(() => void read(), OTHER_CHAT_POLL_MS);
    return () => clearInterval(timer);
  }, [read]);

  const conversation = load.status === "ready" ? load.conversation : null;
  const entries = conversation?.readable ? conversation.entries : [];

  return (
    <div data-testid="other-session-chat" className="flex min-h-0 flex-1 flex-col">
      {load.status === "loading" ? (
        <p className={`${PAGE_COLUMN} m-0 py-3 text-[13px] text-maestro-muted`}>Loading the conversation…</p>
      ) : load.status === "error" ? (
        <p data-testid="other-session-chat-error" className={`${PAGE_COLUMN} m-0 py-3 text-[13px] text-maestro-danger`}>
          {load.message}
        </p>
      ) : !load.conversation.readable ? (
        <p role="status" className={`${PAGE_COLUMN} m-0 flex-1 py-3 text-[13px] text-maestro-muted`}>
          {load.conversation.unreadableReason ?? "No readable conversation for this session."}
        </p>
      ) : (
        <ChatConversation
          rows={{ entries: entries.map((e) => e.id), pending: [] }}
          working={false}
          testId="other-session-conversation"
        >
          <OmittedNote count={load.conversation.omittedEntries} />
          {entries.length === 0 ? (
            <p className="m-0 text-[13px] text-maestro-muted">No conversation recorded for this session yet.</p>
          ) : (
            entries.map((entry) => <WorkerRow key={entry.id} entry={entry} testId="other-session-entry" />)
          )}
        </ChatConversation>
      )}
      <div className="border-t border-maestro bg-maestro">
        <p className={`${PAGE_COLUMN} m-0 py-2 text-xs text-maestro-muted`}>
          Read only: answer this session where it runs.
        </p>
      </div>
    </div>
  );
}
