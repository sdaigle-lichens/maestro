import type { ReactNode } from "react";
import { ListChecksIcon } from "@phosphor-icons/react";
import Select from "@repo/ui/select";
import { ALL_EPICS, NO_EPIC, type EpicFilter, type StatusFilter } from "../../utils/epics";
import type { MaestroTask } from "../../utils/maestro-tasks";
import TabEmptyState from "./tab-empty-state";
import TaskRow from "./task-row";

interface TasksTabProps {
  /** The project has no task at all, as opposed to none matching the filters. */
  isEmpty: boolean;
  visible: MaestroTask[];
  active: MaestroTask | undefined;
  onSelect: (filename: string) => void;
  status: StatusFilter;
  onStatusChange: (status: StatusFilter) => void;
  /** Open and closed counts within the chosen epic. */
  counts: Record<StatusFilter, number>;
  epic: EpicFilter;
  epicSlugs: string[];
  onEpicChange: (epic: EpicFilter) => void;
  /** The selected task's detail pane. */
  children: ReactNode;
}

export default function TasksTab({
  isEmpty,
  visible,
  active,
  onSelect,
  status,
  onStatusChange,
  counts,
  epic,
  epicSlugs,
  onEpicChange,
  children,
}: TasksTabProps) {
  if (isEmpty) {
    return (
      <TabEmptyState icon={<ListChecksIcon size={20} className="text-maestro-muted" />} title="No Maestro tasks found">
        Run <span className="font-mono">/to-maestro-tasks</span> to break a plan into task files under{" "}
        <span className="font-mono">.claude/maestro-tasks/</span>.
      </TabEmptyState>
    );
  }

  return (
    <div className="flex-1 grid overflow-hidden" style={{ gridTemplateColumns: "320px 1fr" }}>
      <aside className="border-r border-maestro overflow-y-auto p-3 flex flex-col gap-1.5">
        {/* Open / Closed filter */}
        <div className="flex gap-1 p-0.5 rounded-lg bg-maestro-elevated border border-maestro">
          {(["open", "closed"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => onStatusChange(f)}
              className={`flex-1 rounded-md px-2 py-1 text-[11px] font-medium capitalize cursor-pointer transition-colors ${
                status === f ? "bg-maestro-primary-subtle text-maestro" : "text-maestro-muted hover:text-maestro"
              }`}
            >
              {f} ({counts[f]})
            </button>
          ))}
        </div>

        <div className="mb-1">
          <label htmlFor="epic-filter" className="sr-only">
            Filter by epic
          </label>
          <Select
            id="epic-filter"
            value={epic}
            onChange={onEpicChange}
            options={[
              { id: ALL_EPICS, name: "All epics" },
              { id: NO_EPIC, name: "No epic" },
              ...epicSlugs.map((slug) => ({ id: slug, name: slug })),
            ]}
          />
        </div>

        {visible.length === 0 ? (
          <div className="text-[12px] text-maestro-muted px-1 py-4 text-center">No {status} tasks.</div>
        ) : (
          visible.map((task) => (
            <TaskRow
              key={task.filename}
              task={task}
              active={active?.filename === task.filename}
              onSelect={() => onSelect(task.filename)}
            />
          ))
        )}
      </aside>

      <main className="overflow-y-auto">{children}</main>
    </div>
  );
}
