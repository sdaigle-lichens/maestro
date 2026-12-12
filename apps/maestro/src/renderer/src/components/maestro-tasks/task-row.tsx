import EpicBadge from "../epic-badge";
import type { MaestroTask } from "../../utils/maestro-tasks";
import { ClaimBadge, StatusBadge } from "./task-badges";

interface TaskRowProps {
  task: MaestroTask;
  active?: boolean;
  onSelect: () => void;
}

/** One task in a list: the Tasks tab's, and an epic's on the Epics tab. */
export default function TaskRow({ task, active = false, onSelect }: TaskRowProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`text-left rounded-lg border px-3 py-2 cursor-pointer focus:outline-none transition-colors ${
        active
          ? "border-maestro-primary-strong bg-maestro-primary-subtle"
          : "border-maestro bg-maestro-elevated hover:border-maestro-primary-strong"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="font-mono text-[10px] text-maestro-muted truncate">{task.filename}</div>
        <div className="flex items-center gap-1.5 shrink-0">
          <EpicBadge epic={task.epic} />
          <StatusBadge status={task.status} />
        </div>
      </div>
      <div className="text-[13px] text-maestro leading-snug mt-0.5">{task.title}</div>
      {task.claim && (
        <div className="mt-1.5">
          <ClaimBadge claim={task.claim} />
        </div>
      )}
      {task.blockedBy.length > 0 && task.status !== "done" && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {task.blockedBy.map((b) => {
            const unmerged = task.unmergedBlockers?.includes(b) ?? false;
            return (
              <span
                key={b}
                title={unmerged ? `Done but not merged: ${b}` : `Blocked by ${b}`}
                className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-maestro-soft text-maestro-muted border border-maestro"
              >
                {unmerged ? `⏳ Waiting for merge of ${b}` : `⛔ ${b}`}
              </span>
            );
          })}
        </div>
      )}
    </button>
  );
}
