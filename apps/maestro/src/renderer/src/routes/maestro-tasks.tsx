import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  CheckCircleIcon,
  CheckIcon,
  ChecksIcon,
  CircleDashedIcon,
  CopyIcon,
  ListChecksIcon,
  LockIcon,
  RecordIcon,
  TerminalWindowIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import CopyableText from "@repo/ui/copyable-text";
import { toast } from "@repo/ui/toast";
import ClaudeRunDialog from "../components/claude-run-dialog";
import EpicBadge from "../components/epic-badge";
import TopNav from "../components/top-nav";
import { callMain } from "../utils/call-main";
import {
  getMaestroTasks,
  closeMaestroTask,
  deleteMaestroTask,
  type MaestroTask,
  type TaskStatus,
} from "../utils/maestro-tasks";
import type { ClaudePreview } from "../../../shared/ipc";

export const Route = createFileRoute("/maestro-tasks")({
  loader: async () => ({ tasks: await getMaestroTasks() }),
  component: MaestroTasksPage,
});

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

type Filter = "open" | "closed";
const isOpen = (t: MaestroTask) => t.status !== "done";

const STATUS_META: Record<TaskStatus, { Icon: typeof CheckCircleIcon; cls: string; label: string }> = {
  done: { Icon: CheckCircleIcon, cls: "text-emerald-500", label: "Done" },
  ready: { Icon: RecordIcon, cls: "text-sky-500", label: "Ready" },
  blocked: { Icon: CircleDashedIcon, cls: "text-maestro-muted", label: "Blocked" },
};

function StatusBadge({ status }: { status: TaskStatus }) {
  const { Icon, cls, label } = STATUS_META[status];
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-medium ${cls}`} title={label}>
      <Icon size={12} /> {label}
    </span>
  );
}

/** Relative time since an ISO timestamp, e.g. "5m ago". Mirrors `session-resume.tsx`'s `ago`. */
function ago(iso: string): string {
  const ms = new Date(iso).getTime();
  if (!ms) return "unknown";
  const secs = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (secs < 60) return "just now";
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

/**
 * A claim is an overlay on `ready`/`blocked`/`done`, never a status of its own (066) — so this is a
 * second badge beside `StatusBadge`, not a branch inside it. `live` and dead render distinctly: a
 * dead claim is real transient state (the one read before `readClaims` reaps it), not an error, so
 * it stays visible rather than disappearing — just dimmed and named as expiring.
 */
function ClaimBadge({ claim }: { claim: NonNullable<MaestroTask["claim"]> }) {
  const who = `${claim.sessionId.slice(0, 8)} · ${ago(claim.claimedAt)}`;
  if (claim.live) {
    return (
      <span
        className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-500"
        title={`Claimed by session ${claim.sessionId}, ${ago(claim.claimedAt)}`}
      >
        <LockIcon size={12} /> Claimed by {who}
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 text-[10px] font-medium text-maestro-muted opacity-60"
      title={`Claim by session ${claim.sessionId} is expiring, claimed ${ago(claim.claimedAt)} — about to be released`}
    >
      <LockIcon size={12} /> Claim expiring · {who}
    </span>
  );
}

function MaestroTasksPage() {
  const loaderData = Route.useLoaderData();
  const [tasks, setTasks] = useState<MaestroTask[]>(loaderData.tasks);
  const [filter, setFilter] = useState<Filter>("open");
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  /**
   * The previewed invocation the confirmation dialog is showing, or null.
   *
   * Non-null means a prompt has been BUILT, not that anything is running: `claude:preview` cannot
   * spawn. The dialog is the only thing that can turn this into a process, and only on Run.
   */
  const [preview, setPreview] = useState<{ preview: ClaudePreview; title: string } | null>(null);
  const [previewing, setPreviewing] = useState(false);

  /**
   * Live updates over the on-disk task queue, mirroring how `SessionLogProvider` consumes
   * `window.maestro.log.subscribe`. Unlike the session log this is subscribed here rather than
   * from a root-level provider — `/maestro-tasks` is the only screen that needs it, so a single
   * subscribe-on-mount / unsubscribe-on-unmount pair is enough to satisfy "no polling loop keeps
   * running when unmounted" without paying for an app-wide subscription no other route reads.
   *
   * `loaderData.tasks` seeds the first paint; `onInit` (fired right after subscribing, main is
   * per-project so a project switch's retarget pushes a fresh `onInit` for the new project) and
   * `onUpdate` (fired on every detected change) become the source of truth from then on — same
   * relationship the session log has between its loader-less empty state and the provider's init
   * push. Because main retargets the poller on project switch and re-emits `init`, there is
   * nothing project-specific to reset here: the next `onInit` simply replaces `tasks` outright.
   */
  useEffect(() => {
    const unsubscribe = window.maestro.tasks.subscribe({
      onInit: (next) => setTasks(next),
      onUpdate: (next) => setTasks(next),
    });
    return unsubscribe;
  }, []);

  const openCount = useMemo(() => tasks.filter(isOpen).length, [tasks]);
  const closedCount = tasks.length - openCount;

  const visible = useMemo(() => tasks.filter((t) => (filter === "open" ? isOpen(t) : !isOpen(t))), [tasks, filter]);

  // Keep a valid selection within the current filter; default to the first row.
  const active = visible.find((t) => t.filename === activeFile) ?? visible[0];

  const handleClose = async (task: MaestroTask) => {
    setClosing(true);
    try {
      // closeTask writes status.json — a failure there (permissions, a read-only checkout) has to
      // reach the user rather than vanish into an unhandled rejection.
      const res = await callMain(() => closeMaestroTask({ data: { filename: task.filename } }));
      if (!res.ok) {
        toast(
          <>
            Could not close {task.title}: {res.error}
          </>,
          { variant: "error" }
        );
        return;
      }
      setTasks(res.value);
      setActiveFile(null);
      toast(`Closed ${task.title}`);
    } finally {
      setClosing(false);
    }
  };

  /**
   * Permanently remove a task file — irreversible, so it's gated on a confirm. `deleteTask`
   * extracts any `## Post-Mortem` section into `.claude/postmortems.log` before removing the file,
   * so the toast says whether one was recorded.
   */
  const handleDelete = async (task: MaestroTask) => {
    const hasPostMortem = /^##\s+Post-Mortem\s*$/m.test(task.content);
    if (
      !window.confirm(
        `Delete ${task.title}? This cannot be undone.${
          hasPostMortem ? " Its Post-Mortem section will be saved to .claude/postmortems.log first." : ""
        }`
      )
    ) {
      return;
    }
    setDeleting(true);
    try {
      const res = await callMain(() => deleteMaestroTask({ data: { filename: task.filename } }));
      if (!res.ok) {
        toast(
          <>
            Could not delete {task.title}: {res.error}
          </>,
          { variant: "error" }
        );
        return;
      }
      setTasks(res.value);
      setActiveFile(null);
      toast(hasPostMortem ? `Deleted ${task.title} — post-mortem saved` : `Deleted ${task.title}`);
    } finally {
      setDeleting(false);
    }
  };

  /**
   * Build the invocation and open the confirmation. Nothing is spawned by this — the preview
   * channel has no access to a process — so a user who opens this and changes their mind has run
   * nothing at all.
   */
  const openRun = async (task: MaestroTask) => {
    setPreviewing(true);
    try {
      const res = await callMain(() =>
        window.maestro.claude.preview({ kind: "maestro-task", filename: task.filename })
      );
      if (!res.ok) {
        toast(<>Could not prepare the run: {res.error}</>, { variant: "error" });
        return;
      }
      setPreview({ preview: res.value, title: task.title });
    } finally {
      setPreviewing(false);
    }
  };

  const isEmpty = tasks.length === 0;

  return (
    <div className="w-full h-screen bg-maestro font-sans text-maestro overflow-hidden flex flex-col">
      <TopNav />

      {isEmpty ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center px-6">
          <div className="w-12 h-12 rounded-full bg-maestro-elevated border border-maestro flex items-center justify-center">
            <ListChecksIcon size={20} className="text-maestro-muted" />
          </div>
          <div>
            <p className="text-[13px] font-medium text-maestro mb-1">No Maestro tasks found</p>
            <p className="text-[12px] text-maestro-muted max-w-xs">
              Run <span className="font-mono">/to-maestro-tasks</span> to break a plan into task files under{" "}
              <span className="font-mono">.claude/maestro-tasks/</span>.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex-1 grid overflow-hidden" style={{ gridTemplateColumns: "320px 1fr" }}>
          {/* Left — task list */}
          <aside className="border-r border-maestro overflow-y-auto p-3 flex flex-col gap-1.5">
            {/* Open / Closed filter */}
            <div className="flex gap-1 p-0.5 mb-1 rounded-lg bg-maestro-elevated border border-maestro">
              {(["open", "closed"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`flex-1 rounded-md px-2 py-1 text-[11px] font-medium capitalize cursor-pointer transition-colors ${
                    filter === f ? "bg-maestro-primary-subtle text-maestro" : "text-maestro-muted hover:text-maestro"
                  }`}
                >
                  {f} ({f === "open" ? openCount : closedCount})
                </button>
              ))}
            </div>

            {visible.length === 0 ? (
              <div className="text-[12px] text-maestro-muted px-1 py-4 text-center">No {filter} tasks.</div>
            ) : (
              visible.map((task) => (
                <button
                  key={task.filename}
                  type="button"
                  onClick={() => setActiveFile(task.filename)}
                  className={`text-left rounded-lg border px-3 py-2 cursor-pointer focus:outline-none transition-colors ${
                    active?.filename === task.filename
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
              ))
            )}
          </aside>

          {/* Right — selected task */}
          <main className="overflow-y-auto">
            {active && (
              <div className="max-w-3xl mx-auto px-6 py-6">
                {/* Copy-prompt header */}
                <div className="flex items-center justify-between gap-3 mb-5 pb-4 border-b border-maestro">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="font-mono text-[11px] text-maestro-muted truncate">{active.relativePath}</div>
                      <StatusBadge status={active.status} />
                      <EpicBadge epic={active.epic} />
                      {active.claim && <ClaimBadge claim={active.claim} />}
                    </div>
                    <h2 className="text-[16px] font-semibold text-maestro mt-0.5 truncate">{active.title}</h2>
                  </div>
                  <div className="shrink-0 flex items-center gap-2">
                    {/*
                      Run the task through the bridge instead of pasting the prompt into a terminal.
                      Copy prompt stays beside it and always works — with no CLI installed it is the
                      only thing that does, which is why it is not replaced by this.
                    */}
                    {active.status !== "done" && (
                      <button
                        type="button"
                        data-testid="run-with-claude"
                        onClick={() => void openRun(active)}
                        disabled={previewing || preview !== null}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-maestro px-3 py-1.5 text-[12px] font-medium text-maestro-muted transition-colors hover:border-maestro-primary-strong hover:text-maestro disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <TerminalWindowIcon size={13} /> Run with Claude
                      </button>
                    )}
                    {active.status !== "done" && (
                      <button
                        type="button"
                        onClick={() => handleClose(active)}
                        disabled={closing}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-maestro px-3 py-1.5 text-[12px] font-medium text-maestro-muted transition-colors hover:border-maestro-success-strong hover:text-maestro-success disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <ChecksIcon size={13} /> Close task
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDelete(active)}
                      disabled={deleting}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-maestro px-3 py-1.5 text-[12px] font-medium text-maestro-muted transition-colors hover:border-red-500 hover:text-red-500 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <TrashIcon size={13} /> Delete task
                    </button>
                    <CopyableText
                      text={promptFor(active)}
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
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{active.content}</ReactMarkdown>
                </div>
              </div>
            )}
          </main>
        </div>
      )}

      {preview && <ClaudeRunDialog preview={preview.preview} title={preview.title} onClose={() => setPreview(null)} />}
    </div>
  );
}
