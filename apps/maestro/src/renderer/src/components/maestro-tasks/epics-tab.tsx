import { useState } from "react";
import { CheckIcon, CopyIcon, StackIcon, TrayIcon, WarningIcon } from "@phosphor-icons/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import CopyableText from "@repo/ui/copyable-text";
import { countByStatus, managerCommandFor, tasksOfEpic, type EpicOverview } from "../../utils/epics";
import type { MaestroTask } from "../../utils/maestro-tasks";
import TabEmptyState from "./tab-empty-state";
import TaskRow from "./task-row";

interface EpicsTabProps {
  /** null until the first read answers. */
  epics: EpicOverview[] | null;
  error: string | null;
  tasks: MaestroTask[];
  onOpenTask: (task: MaestroTask) => void;
}

function EpicCounts({ tasks }: { tasks: MaestroTask[] }) {
  const { done, ready, blocked } = countByStatus(tasks);
  return (
    <span className="inline-flex items-center gap-2 text-[10px] font-medium">
      <span className="text-emerald-500">{`${done} done`}</span>
      <span className="text-sky-500">{`${ready} ready`}</span>
      <span className="text-maestro-muted">{`${blocked} blocked`}</span>
    </span>
  );
}

function Unacknowledged({ count }: { count: number }) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] font-medium ${count > 0 ? "text-amber-500" : "text-maestro-muted"}`}
      title={`${count} inbox ${count === 1 ? "item" : "items"} waiting for the manager`}
    >
      <TrayIcon size={12} /> {`${count} unacknowledged`}
    </span>
  );
}

export default function EpicsTab({ epics, error, tasks, onOpenTask }: EpicsTabProps) {
  const [activeSlug, setActiveSlug] = useState<string | null>(null);

  if (error) {
    return (
      <TabEmptyState icon={<WarningIcon size={20} className="text-maestro-muted" />} title="Could not read the epics">
        {error}
      </TabEmptyState>
    );
  }
  if (!epics) return <div className="flex-1" />;
  if (epics.length === 0) {
    return (
      <TabEmptyState icon={<StackIcon size={20} className="text-maestro-muted" />} title="No epics yet">
        An epic groups tasks under one manager session. <span className="font-mono">/to-maestro-tasks</span> or{" "}
        <span className="font-mono">/maestro-manager</span> creates one.
      </TabEmptyState>
    );
  }

  const active = epics.find((e) => e.slug === activeSlug) ?? epics[0];
  const activeTasks = tasksOfEpic(tasks, active.slug);
  const command = managerCommandFor(active);

  return (
    <div className="flex-1 grid overflow-hidden" style={{ gridTemplateColumns: "320px 1fr" }}>
      <aside className="border-r border-maestro overflow-y-auto p-3 flex flex-col gap-1.5">
        {epics.map((epic) => (
          <button
            key={epic.slug}
            type="button"
            data-testid="epic-row"
            onClick={() => setActiveSlug(epic.slug)}
            className={`text-left rounded-lg border px-3 py-2 cursor-pointer focus:outline-none transition-colors ${
              active.slug === epic.slug
                ? "border-maestro-primary-strong bg-maestro-primary-subtle"
                : "border-maestro bg-maestro-elevated hover:border-maestro-primary-strong"
            }`}
          >
            <div className="text-[13px] font-medium text-maestro truncate">{epic.slug}</div>
            <div className="text-[12px] text-maestro-muted leading-snug mt-0.5 line-clamp-2">
              {epic.goal ?? "No goal written"}
            </div>
            <div className="font-mono text-[10px] text-maestro-muted mt-1.5 truncate">
              {epic.manager ? `Manager: ${epic.manager}` : "No manager recorded"}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mt-1">
              <EpicCounts tasks={tasksOfEpic(tasks, epic.slug)} />
              <Unacknowledged count={epic.unacknowledged} />
            </div>
          </button>
        ))}
      </aside>

      <main className="overflow-y-auto">
        <div className="max-w-3xl mx-auto px-6 py-6">
          <div className="flex items-center justify-between gap-3 mb-5 pb-4 border-b border-maestro">
            <div className="min-w-0">
              <h2 className="text-[16px] font-semibold text-maestro truncate">{active.slug}</h2>
              <div className="flex flex-wrap items-center gap-3 mt-1">
                <span className="font-mono text-[11px] text-maestro-muted">
                  {active.manager ? `Manager: ${active.manager}` : "No manager recorded"}
                </span>
                <EpicCounts tasks={activeTasks} />
                <Unacknowledged count={active.unacknowledged} />
              </div>
            </div>
            <CopyableText
              key={command}
              text={command}
              copiedText="Command copied!"
              previewText={
                active.channelCommand
                  ? "Run in a terminal, in the project folder, to start this epic's manager"
                  : "Paste into a Claude Code session to start this epic's manager"
              }
              className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-maestro-primary-strong bg-maestro-primary-subtle px-3 py-1.5 font-mono text-[12px] font-medium text-maestro transition-colors hover:brightness-110 data-[copied]:border-maestro-success-strong data-[copied]:bg-maestro-success-subtle data-[copied]:text-maestro-success"
            >
              {(copied) => (
                <>
                  {copied ? <CheckIcon size={13} /> : <CopyIcon size={13} />}{" "}
                  {active.channelCommand ? "Copy start command" : command}
                </>
              )}
            </CopyableText>
          </div>

          {active.channelCommand && (
            <div className="mb-5 text-[12px] text-maestro-muted">
              Run in a terminal, in the project folder. Claude Code asks you to confirm the channel flag at every start.
              <code className="block mt-1 font-mono text-maestro select-all break-all">{active.channelCommand}</code>
            </div>
          )}
          {active.channelWarning && (
            <div role="alert" className="mb-5 text-[12px] text-maestro-danger">
              {active.channelWarning}
            </div>
          )}

          <div className="prose prose-neutral max-w-none mb-6">
            {active.goal ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{active.goal}</ReactMarkdown>
            ) : (
              <p className="text-maestro-muted">No goal is written in this epic&apos;s EPIC.md.</p>
            )}
          </div>

          <h3 className="text-[13px] font-semibold text-maestro mb-2">Tasks ({activeTasks.length})</h3>
          {activeTasks.length === 0 ? (
            <p className="text-[12px] text-maestro-muted">No task belongs to this epic yet.</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {activeTasks.map((task) => (
                <TaskRow key={task.filename} task={task} onSelect={() => onOpenTask(task)} />
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
