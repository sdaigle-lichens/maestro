import { CheckIcon, ChecksIcon, CopyIcon, TerminalWindowIcon, TrashIcon } from "@phosphor-icons/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import CopyableText from "@repo/ui/copyable-text";
import EpicBadge from "../epic-badge";
import type { MaestroTask } from "../../utils/maestro-tasks";
import { ClaimBadge, StatusBadge } from "./task-badges";

/**
 * The paste-into-your-own-session prompt.
 *
 * The bridge builds the same sentence in `src/core/claude-preview.ts` for the
 * executable path, deliberately not shared from here: the renderer must not be the source of a
 * prompt the main process will run. Copying it and running it must produce the same session, so
 * the two stay in step — change one, change the other.
 */
function promptFor(task: MaestroTask): string {
  return `/maestro Complete the task described in file ${task.relativePath}`;
}

interface TaskDetailProps {
  task: MaestroTask;
  runDisabled: boolean;
  closing: boolean;
  deleting: boolean;
  onRun: (task: MaestroTask) => void;
  onClose: (task: MaestroTask) => void;
  onDelete: (task: MaestroTask) => void;
}

export default function TaskDetail({
  task,
  runDisabled,
  closing,
  deleting,
  onRun,
  onClose,
  onDelete,
}: TaskDetailProps) {
  return (
    <div className="max-w-3xl mx-auto px-6 py-6">
      {/* Copy-prompt header */}
      <div className="flex items-center justify-between gap-3 mb-5 pb-4 border-b border-maestro">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <div className="font-mono text-[11px] text-maestro-muted truncate">{task.relativePath}</div>
            <StatusBadge status={task.status} />
            <EpicBadge epic={task.epic} />
            {task.claim && <ClaimBadge claim={task.claim} />}
          </div>
          <h2 className="text-[16px] font-semibold text-maestro mt-0.5 truncate">{task.title}</h2>
        </div>
        <div className="shrink-0 flex items-center gap-2">
          {/*
                      Run the task through the bridge instead of pasting the prompt into a terminal.
                      Copy prompt stays beside it and always works — with no CLI installed it is the
                      only thing that does, which is why it is not replaced by this.
                    */}
          {task.status !== "done" && (
            <button
              type="button"
              data-testid="run-with-claude"
              onClick={() => onRun(task)}
              disabled={runDisabled}
              className="inline-flex items-center gap-1.5 rounded-lg border border-maestro px-3 py-1.5 text-[12px] font-medium text-maestro-muted transition-colors hover:border-maestro-primary-strong hover:text-maestro disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <TerminalWindowIcon size={13} /> Run with Claude
            </button>
          )}
          {task.status !== "done" && (
            <button
              type="button"
              onClick={() => onClose(task)}
              disabled={closing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-maestro px-3 py-1.5 text-[12px] font-medium text-maestro-muted transition-colors hover:border-maestro-success-strong hover:text-maestro-success disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChecksIcon size={13} /> Close task
            </button>
          )}
          <button
            type="button"
            onClick={() => onDelete(task)}
            disabled={deleting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-maestro px-3 py-1.5 text-[12px] font-medium text-maestro-muted transition-colors hover:border-red-500 hover:text-red-500 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <TrashIcon size={13} /> Delete task
          </button>
          <CopyableText
            text={promptFor(task)}
            copiedText="Prompt copied!"
            previewText="Copy prompt for Claude Code"
            className="inline-flex items-center gap-1.5 rounded-lg border border-maestro-primary-strong bg-maestro-primary-subtle px-3 py-1.5 text-[12px] font-medium text-maestro transition-colors hover:brightness-110 data-[copied]:border-maestro-success-strong data-[copied]:bg-maestro-success-subtle data-[copied]:text-maestro-success"
          >
            {(copied) =>
              copied ? (
                <>
                  <CheckIcon size={13} /> Copied!
                </>
              ) : (
                <>
                  <CopyIcon size={13} /> Copy prompt
                </>
              )
            }
          </CopyableText>
        </div>
      </div>

      <div className="prose prose-neutral max-w-none">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{task.content}</ReactMarkdown>
      </div>
    </div>
  );
}
