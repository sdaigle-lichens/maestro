import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "@repo/ui/toast";
import ClaudeRunDialog from "../components/claude-run-dialog";
import EpicsTab from "../components/maestro-tasks/epics-tab";
import TaskDetail from "../components/maestro-tasks/task-detail";
import TasksTab from "../components/maestro-tasks/tasks-tab";
import TopNav from "../components/top-nav";
import { callMain } from "../utils/call-main";
import {
  ALL_EPICS,
  epicFilterSlugs,
  filterByEpic,
  filterByStatus,
  getEpics,
  isOpen,
  NO_EPIC,
  type EpicFilter,
  type EpicOverview,
  type StatusFilter,
} from "../utils/epics";
import { getMaestroTasks, closeMaestroTask, deleteMaestroTask, type MaestroTask } from "../utils/maestro-tasks";
import type { ClaudePreview } from "../../../shared/ipc";

export const Route = createFileRoute("/maestro-tasks")({
  loader: async () => ({ tasks: await getMaestroTasks() }),
  component: MaestroTasksPage,
});

type Tab = "tasks" | "epics";
const TABS: { id: Tab; label: string }[] = [
  { id: "tasks", label: "Tasks" },
  { id: "epics", label: "Epics" },
];

function MaestroTasksPage() {
  const loaderData = Route.useLoaderData();
  const [tasks, setTasks] = useState<MaestroTask[]>(loaderData.tasks);
  const [epics, setEpics] = useState<EpicOverview[] | null>(null);
  const [epicsError, setEpicsError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("tasks");
  const [filter, setFilter] = useState<StatusFilter>("open");
  const [epicFilter, setEpicFilter] = useState<EpicFilter>(ALL_EPICS);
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
   *
   * The epic list (`236`) has no subscription of its own: it is re-read on every push here. Only the
   * newest read is applied, so a slow answer for the previous project never replaces a later one.
   */
  useEffect(() => {
    let latest = 0;
    const apply = async (next: MaestroTask[]) => {
      setTasks(next);
      const read = ++latest;
      const res = await callMain(getEpics);
      if (read !== latest) return;
      setEpicsError(res.ok ? null : res.error);
      if (res.ok) setEpics(res.value);
    };
    const unsubscribe = window.maestro.tasks.subscribe({
      onInit: (next) => void apply(next),
      onUpdate: (next) => void apply(next),
    });
    return unsubscribe;
  }, []);

  const epicSlugs = useMemo(() => epicFilterSlugs(epics ?? [], tasks), [epics, tasks]);
  // An epic that is gone (a project switch, a removed epic) falls back to every task.
  const epic = epicFilter === NO_EPIC || epicSlugs.includes(epicFilter) ? epicFilter : ALL_EPICS;
  const inEpic = useMemo(() => filterByEpic(tasks, epic), [tasks, epic]);
  const openCount = useMemo(() => inEpic.filter(isOpen).length, [inEpic]);
  const visible = useMemo(() => filterByStatus(inEpic, filter), [inEpic, filter]);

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

  /** Open an epic's task in the Tasks tab, with both filters set so its list contains the task. */
  const openTask = (task: MaestroTask) => {
    setEpicFilter(task.epic ?? NO_EPIC);
    setFilter(isOpen(task) ? "open" : "closed");
    setActiveFile(task.filename);
    setTab("tasks");
  };

  return (
    <div className="w-full h-screen bg-maestro font-sans text-maestro overflow-hidden flex flex-col">
      <TopNav />

      <div role="tablist" className="shrink-0 flex items-center gap-2 border-b border-maestro px-3 py-1.5">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`px-3 py-1.5 text-[12px] rounded-md border cursor-pointer transition-colors ${
              tab === id
                ? "bg-maestro-primary-soft border-maestro-primary-strong text-maestro font-semibold"
                : "bg-maestro-elevated border-maestro-strong text-maestro-muted hover:border-maestro-primary-strong"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "epics" ? (
        <EpicsTab epics={epics} error={epicsError} tasks={tasks} onOpenTask={openTask} />
      ) : (
        <TasksTab
          isEmpty={tasks.length === 0}
          visible={visible}
          active={active}
          onSelect={setActiveFile}
          status={filter}
          onStatusChange={setFilter}
          counts={{ open: openCount, closed: inEpic.length - openCount }}
          epic={epic}
          epicSlugs={epicSlugs}
          onEpicChange={setEpicFilter}
        >
          {active && (
            <TaskDetail
              task={active}
              runDisabled={previewing || preview !== null}
              closing={closing}
              deleting={deleting}
              onRun={(task) => void openRun(task)}
              onClose={(task) => void handleClose(task)}
              onDelete={(task) => void handleDelete(task)}
            />
          )}
        </TasksTab>
      )}

      {preview && <ClaudeRunDialog preview={preview.preview} title={preview.title} onClose={() => setPreview(null)} />}
    </div>
  );
}
