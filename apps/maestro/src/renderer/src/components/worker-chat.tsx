// `442`: one worker's tab on the manager page: its conversation, read only, through the shared chat pieces
// (`manager-chat.tsx`). No reply box, no answer options, no menu, approval or permission buttons: only "Open in
// herdr". Main reads the conversation (`managers.workerConversation`, the manager key and the worker's name, never a
// pane id or a path), and only for the open tab: this view mounts for the open tab alone and reads on mount and when
// `reloadSignal` changes (a worker activity push naming this worker).

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import Button from "@repo/ui/button";
import { callMain } from "../utils/call-main";
import { workerTabTitle } from "../utils/manager-worker-tabs";
import {
  AgentTextRow,
  ChatConversation,
  InputRow,
  LaunchPromptRow,
  ManagerMessageRow,
  OmittedNote,
  UnattributedRow,
  PAGE_COLUMN,
  ToolsRow,
  UserRow,
  WorkingRow,
} from "./manager-chat";
import type { ManagerWorkerTab, WorkerConversation, WorkerConversationEntry } from "../../../shared/ipc";

type WorkerLoad =
  { status: "loading" } | { status: "error"; message: string } | { status: "ready"; conversation: WorkerConversation };

export default function WorkerChat({
  managerKey,
  worker,
  reloadSignal,
  onFinished,
}: {
  managerKey: string;
  /** The tab's latest row from `managers.workers` (state for the working row). */
  worker: ManagerWorkerTab;
  reloadSignal: number;
  /** Main says the worker finished: the page closes this tab and shows `message` on the manager's tab. */
  onFinished: (message: string) => void;
}) {
  const [load, setLoad] = useState<WorkerLoad>({ status: "loading" });
  const [focusError, setFocusError] = useState<string | null>(null);
  const request = useRef(0);
  const name = worker.name;

  const read = useCallback(async (): Promise<void> => {
    const id = ++request.current;
    const res = await callMain(() => window.maestro.managers.workerConversation(managerKey, name));
    if (id !== request.current) return; // a newer read answered or will answer
    if (!res.ok) {
      // A failed call keeps a conversation already on screen.
      setLoad((prev) => (prev.status === "ready" ? prev : { status: "error", message: res.error }));
      return;
    }
    const result = res.value;
    if (result.ok) setLoad({ status: "ready", conversation: result.conversation });
    else if (result.reason === "finished") onFinished(result.message);
    else setLoad({ status: "error", message: result.message });
  }, [managerKey, name, onFinished]);

  useEffect(() => {
    void read();
  }, [read, reloadSignal]);

  const conversation = load.status === "ready" ? load.conversation : null;
  const canOpen = !!conversation && conversation.readable && conversation.canFocus;
  const blockedReason = conversation
    ? !conversation.readable
      ? conversation.unreadableReason
      : conversation.canFocus
        ? null
        : conversation.focusBlockedReason
    : null;

  const openInHerdr = async (): Promise<void> => {
    setFocusError(null);
    const res = await callMain(() => window.maestro.managers.focusWorker(managerKey, name));
    if (!res.ok) setFocusError(`Could not open it in herdr: ${res.error}`);
    else if (!res.value.ok) setFocusError(res.value.message);
  };

  const working = worker.state === "working" && !!conversation?.readable;
  const entries = conversation?.readable ? conversation.entries : [];

  return (
    <div data-testid="worker-chat" data-worker={name} className="flex min-h-0 flex-1 flex-col">
      {load.status === "loading" ? (
        <p className={`${PAGE_COLUMN} m-0 py-3 text-[13px] text-maestro-muted`}>Loading the worker's conversation…</p>
      ) : load.status === "error" ? (
        <p data-testid="worker-chat-error" className={`${PAGE_COLUMN} m-0 py-3 text-[13px] text-maestro-danger`}>
          {load.message}
        </p>
      ) : !load.conversation.readable ? (
        <p
          data-testid="worker-chat-unreadable"
          role="status"
          className={`${PAGE_COLUMN} m-0 flex-1 py-3 text-[13px] text-maestro-muted`}
        >
          {load.conversation.unreadableReason ?? "No readable conversation for this worker."}
        </p>
      ) : (
        <ChatConversation
          rows={{ entries: entries.map((e) => e.id), pending: [] }}
          working={working}
          testId="worker-conversation"
        >
          {load.conversation.truncated ? (
            <p data-testid="worker-chat-truncated" className="m-0 text-center text-xs text-maestro-muted">
              The transcript is very large: only its newest part was read.
            </p>
          ) : null}
          <OmittedNote count={load.conversation.omittedEntries} />
          {entries.length === 0 ? (
            <p data-testid="worker-conversation-empty" className="m-0 text-[13px] text-maestro-muted">
              No conversation recorded for this worker yet.
            </p>
          ) : (
            entries.map((entry) => <WorkerRow key={entry.id} entry={entry} />)
          )}
          {working ? <WorkingRow testId="worker-working" /> : null}
        </ChatConversation>
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {working ? "The worker is working." : ""}
      </p>

      <div className="border-t border-maestro bg-maestro">
        <div className={`${PAGE_COLUMN} flex flex-wrap items-center justify-between gap-2 py-2`}>
          <p className="m-0 min-w-0 flex-1 text-xs text-maestro-muted">
            Read only: {workerTabTitle(worker)} is the manager's worker. Answer it in herdr.
          </p>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span data-testid="worker-open-in-herdr" data-disabled={!canOpen} title={blockedReason ?? undefined}>
              <Button
                variant="secondary"
                className="h-7! px-2.5! text-[12px]!"
                icon={<ArrowSquareOutIcon size={14} aria-hidden />}
                disabled={!canOpen}
                onClick={() => void openInHerdr()}
              >
                Open in herdr
              </Button>
            </span>
            {blockedReason && conversation?.readable ? (
              <p data-testid="worker-focus-blocked" className="m-0 max-w-[320px] text-right text-xs text-maestro-muted">
                {blockedReason}
              </p>
            ) : null}
            {focusError ? (
              <p
                data-testid="worker-focus-error"
                role="status"
                className="m-0 max-w-[320px] text-right text-xs text-maestro-danger"
              >
                {focusError}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/** One worker row, each author kept: the worker's text in the agent's card, the person's in the user style, a line
 * the manager typed labelled as the manager's, a mid-turn message of unproven author labelled as such, the launcher's prompt
 * labelled "Launch prompt" (none in the person's style). */
export function WorkerRow({ entry, testId = "worker-entry" }: { entry: WorkerConversationEntry; testId?: string }) {
  switch (entry.kind) {
    case "worker":
      return <AgentTextRow testId={testId} kind="worker" text={entry.text} at={entry.at} />;
    case "user":
      return <UserRow testId={testId} text={entry.text} at={entry.at} />;
    case "manager-message":
      return <ManagerMessageRow testId={testId} text={entry.text} at={entry.at} />;
    case "unattributed":
      return <UnattributedRow testId={testId} text={entry.text} at={entry.at} />;
    case "launch-prompt":
      return <LaunchPromptRow testId={testId} text={entry.text} at={entry.at} />;
    case "input":
      return <InputRow testId={testId} text={entry.text} at={entry.at} />;
    case "tools":
      return <ToolsRow testId={testId} calls={entry.calls} at={entry.at} />;
  }
}
