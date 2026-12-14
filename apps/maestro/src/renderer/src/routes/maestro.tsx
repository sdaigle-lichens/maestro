import { createFileRoute, Link } from "@tanstack/react-router";
import { Fragment, useCallback, useEffect, useState } from "react";
import Button from "@repo/ui/button";
import { toast } from "@repo/ui/toast";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowsClockwiseIcon,
  CheckIcon,
  DownloadSimpleIcon,
  GitBranchIcon,
  ListChecksIcon,
  PlusIcon,
  PowerIcon,
  ShieldCheckIcon,
  SparkleIcon,
  TagIcon,
  TrashIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react";
import TopNav from "../components/top-nav";
import { callMain, type CallResult } from "../utils/call-main";
import { useProject } from "../utils/project-context";
import { useInstall } from "../utils/install-context";
import { useSkillRefs } from "../utils/skill-ref-context";
import InstallReportCard from "../components/install-report-card";
import ChannelLanes from "../components/channel-lanes";
import SkillRefMark, { SkillRefNotice, SkillRefRecheck } from "../components/skill-ref-mark";
import LandingSkillPicker from "../components/landing-skill-picker";
import PrSkillPicker from "../components/pr-skill-picker";
import { PruneConfirmDialog, PruneReportCard } from "../components/worker-prune-card";
import { getToolsData } from "../utils/tools";
import { parseMaxParallelWorkers } from "../utils/manager-spawn";
import { knownSkillIds, offeredSkillIds } from "../utils/skill-list-ids";
import {
  DEFAULT_PR_SKILL,
  bareSkillName,
  endSkillChoices,
  withLandingSkill,
  withPrSkill,
} from "../utils/landing-skill";
import type {
  AgentSyncSummary,
  InstallReport,
  InstallStatus,
  PendingLane,
  ProjectTagsData,
  TaskRoutingData,
  UninstallPlan,
  UninstallReport,
  WorkerLauncherResult,
  WorkerPruneResult,
  WorkerReadinessData,
  WorkerRuntimeData,
  WorkerImageData,
  WorkerSecretsData,
  WorkerServicesData,
  OpenClosedManagersData,
  ManagerSpawnData,
  ManagerChannelsData,
  ManagerPlainQuestionsData,
  DiscoveredDefinition,
  MaestroSkillListsSlice,
} from "../../../shared/ipc";

export const Route = createFileRoute("/maestro")({
  component: InstallPage,
});

type Phase = "idle" | "installing" | "uninstalling" | "purging";

/** The last thing that ran, so the page reports install and removal in the same slot. */
type Outcome = { kind: "install"; report: InstallReport } | { kind: "uninstall"; report: UninstallReport };

function Row({ ok, label, detail }: { ok: boolean; label: string; detail: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 py-2 border-b border-maestro last:border-b-0">
      {ok ? (
        <CheckIcon size={14} className="shrink-0 mt-0.5 text-maestro-success" />
      ) : (
        <XIcon size={14} className="shrink-0 mt-0.5 text-amber-500" />
      )}
      <div className="flex-1 min-w-0">
        <div className="text-[13px] text-maestro">{label}</div>
        <div className="text-[12px] text-maestro-muted">{detail}</div>
      </div>
    </div>
  );
}

function Note({ variant, children }: { variant: "warn" | "error"; children: React.ReactNode }) {
  const tone = variant === "error" ? "bg-red-500/10 text-red-500" : "bg-amber-500/10 text-amber-500";
  return (
    <div className={`flex items-start gap-2 px-3 py-2 rounded-lg text-[12px] ${tone}`}>
      <WarningIcon size={14} className="shrink-0 mt-px" />
      <span className="text-maestro-muted">{children}</span>
    </div>
  );
}

/** What the uninstall took — and, just as importantly, what it left. */
function RemovalCard({ report }: { report: UninstallReport }) {
  return (
    <div className="flex flex-col gap-2 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide">
        {report.purge ? "What was deleted" : "What was removed"}
      </div>
      {report.noop ? (
        <p className="text-[12px] text-maestro-muted m-0">
          Nothing — this project had no Maestro runtime installed. No files were changed.
        </p>
      ) : (
        <ul className="list-none p-0 m-0 flex flex-col gap-1 text-[12px] text-maestro-muted">
          {report.hooksRemoved.length > 0 && (
            <li>
              {report.hooksRemoved.length} hook{report.hooksRemoved.length === 1 ? "" : "s"} unregistered from{" "}
              <span className="font-mono text-maestro">.claude/settings.json</span>:{" "}
              <span className="font-mono text-maestro-muted">{report.hooksRemoved.join(", ")}</span>
            </li>
          )}
          {report.sessionFilesRemoved.length > 0 && (
            <li>
              {report.sessionFilesRemoved.length} ephemeral session file
              {report.sessionFilesRemoved.length === 1 ? "" : "s"} deleted — recreated by the next session.
            </li>
          )}
          {report.legacyAgentSettingRemoved && (
            <li>
              The legacy <span className="font-mono">agent: &quot;maestro&quot;</span> setting was cleared.
            </li>
          )}
          {report.purged.length > 0 && (
            <li>
              {report.purged.length} file{report.purged.length === 1 ? "" : "s"} deleted:{" "}
              <span className="font-mono text-maestro-muted">
                {report.purged.slice(0, 6).join(", ")}
                {report.purged.length > 6 && ` and ${report.purged.length - 6} more`}
              </span>
            </li>
          )}
          {report.maestroTasksDeleted && (
            <li>
              The task queue at <span className="font-mono text-maestro">.claude/maestro-tasks/</span> was deleted too —
              you opted into that separately.
            </li>
          )}
        </ul>
      )}
      {/* The half that makes the two levels legible: say what is still there. */}
      <div className="pt-2 mt-1 border-t border-maestro text-[12px] text-maestro-muted">
        {report.configKept ? (
          <>
            Kept: <span className="font-mono text-maestro-muted">.claude/maestro.json</span> — your workflow and rule
            configuration. Install again to switch the hooks back on.
          </>
        ) : report.purge ? (
          <>Nothing of Maestro&rsquo;s is left in this project. Installing again starts from a fresh config.</>
        ) : (
          <>
            This project had no <span className="font-mono text-maestro-muted">.claude/maestro.json</span> to keep.
          </>
        )}
      </div>
    </div>
  );
}

/**
 * The purge confirmation.
 *
 * It lists the files by name rather than asking "are you sure?", because the list is the whole
 * point: `maestro.json` is on it, it is hand-authored, and nothing else in the app can restore it.
 * A generic confirmation would be consent to something the user hasn't been told.
 */
function PurgeDialog({
  plan,
  busy,
  onCancel,
  onConfirm,
}: {
  plan: UninstallPlan;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (opts: { deleteMaestroTasks: boolean }) => void;
}) {
  // Opt-in, unchecked by default: ticking this box IS the "explicit permission" that
  // .claude/maestro-tasks/ needs on top of purge. Kept out of `plan.purgeFiles` on purpose, so
  // the two consents — purge, and delete-the-task-queue — can't be conflated into one click.
  const [deleteMaestroTasks, setDeleteMaestroTasks] = useState(false);
  const hasTasks = plan.maestroTasks.files.length > 0 || plan.maestroTasks.hasStatusJson;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  return (
    <div
      className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center"
      onClick={() => !busy && onCancel()}
    >
      <div
        className="bg-maestro border border-maestro rounded-xl p-5 shadow-xl w-[520px] max-w-[90vw] flex flex-col gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 text-[13px] font-semibold text-maestro">
          <TrashIcon size={14} className="text-red-500" />
          Delete Maestro from this project
        </div>
        <p className="text-[12px] text-maestro-muted m-0">
          This permanently deletes {plan.purgeFiles.length} file
          {plan.purgeFiles.length === 1 ? "" : "s"} from{" "}
          <span className="font-mono text-maestro">{plan.projectRoot}</span>, plus the registered hooks and the session
          files. It cannot be undone from the app.
        </p>
        {plan.purgeRemovesConfig && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-lg text-[12px] bg-red-500/10 text-red-500">
            <WarningIcon size={14} className="shrink-0 mt-px" />
            <span className="text-maestro-muted">
              <span className="font-mono text-maestro">.claude/maestro.json</span> is included — your workflow graph and
              rule assignments go with it. Plain <b>Uninstall</b> keeps that file.
            </span>
          </div>
        )}
        {hasTasks && (
          <label className="flex items-start gap-2 px-3 py-2 rounded-lg text-[12px] bg-amber-500/10 cursor-pointer">
            <input
              type="checkbox"
              checked={deleteMaestroTasks}
              onChange={(e) => setDeleteMaestroTasks(e.target.checked)}
              disabled={busy}
              className="mt-0.5 shrink-0 cursor-pointer"
            />
            <span className="text-maestro-muted">
              Also delete <span className="font-mono text-maestro">{plan.maestroTasks.dir}/</span> —{" "}
              {plan.maestroTasks.files.length} task file{plan.maestroTasks.files.length === 1 ? "" : "s"} written by{" "}
              <span className="font-mono">/to-maestro-tasks</span>. Unchecked, this purge leaves it alone.
            </span>
          </label>
        )}
        <div className="max-h-60 overflow-y-auto rounded-lg border border-maestro bg-maestro-elevated p-2">
          <ul className="list-none p-0 m-0 flex flex-col">
            {plan.purgeFiles.map((file) => (
              <li
                key={file}
                className={`font-mono text-[11px] leading-5 truncate ${
                  file.endsWith("maestro.json") ? "text-red-500" : "text-maestro-muted"
                }`}
                title={file}
              >
                {file}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex gap-2 justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-3 py-1.5 text-[12px] rounded-lg bg-maestro-elevated border border-maestro text-maestro-muted hover:text-maestro cursor-pointer focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm({ deleteMaestroTasks })}
            className="px-3 py-1.5 text-[12px] rounded-lg bg-red-500 text-white cursor-pointer focus:outline-none hover:bg-red-600 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {busy
              ? "Deleting…"
              : `Delete ${plan.purgeFiles.length + (deleteMaestroTasks ? plan.maestroTasks.files.length : 0)} file${
                  plan.purgeFiles.length + (deleteMaestroTasks ? plan.maestroTasks.files.length : 0) === 1 ? "" : "s"
                }`}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * The post-install Project Tags section — only shown once `status.installed` is true (the
 * grilling answer this page follows: tags are shown/editable here only after install, never
 * before). Mirrors `InstallReportCard`/`RemovalCard`'s styling.
 */
function ProjectTagsCard({ viewedRoot }: { viewedRoot: string }) {
  const [data, setData] = useState<ProjectTagsData | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void callMain(() => window.maestro.data.projectTags()).then((res) => {
      if (!cancelled && res.ok) setData(res.value);
    });
    return () => {
      cancelled = true;
    };
  }, [viewedRoot]);

  if (!data) return null;

  const toggle = async (tag: string) => {
    if (!data) return;
    const next = data.selected.includes(tag) ? data.selected.filter((t) => t !== tag) : [...data.selected, tag];
    setBusy(true);
    try {
      const res = await callMain(() => window.maestro.project.tags.set(next));
      if (!res.ok) {
        toast(<>Could not save project tags: {res.error}</>, { variant: "error" });
        return;
      }
      setData({ ...data, selected: res.value });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">
        <TagIcon size={12} /> Project tags
      </div>
      <p className="text-[12px] text-maestro-muted m-0">
        Which of the catalog&rsquo;s categories this project belongs to. Tags matched from repo detection at install
        time are pre-checked; adding one may add a matching bundled agent (backend/frontend/mobile) to{" "}
        <span className="font-mono">agents_available</span> — unchecking never removes one, that stays a manual edit on
        Workflows. Edited from the same catalog as the <span className="font-mono">/templates</span> page&rsquo;s
        Project Tags tab.
      </p>
      {data.catalog.length === 0 ? (
        <p className="text-[12px] text-maestro-muted m-0">
          The catalog is empty — add tags from <span className="font-mono">/templates</span> first.
        </p>
      ) : (
        <div className="flex items-center gap-1.5 flex-wrap">
          {data.catalog.map((tag) => {
            const checked = data.selected.includes(tag);
            return (
              <label
                key={tag}
                className={`inline-flex items-center gap-1.5 h-7 pl-2 pr-2.5 rounded-full border font-mono text-[12px] cursor-pointer ${
                  checked
                    ? "border-maestro-primary-strong text-maestro bg-maestro-primary-subtle"
                    : "border-maestro text-maestro-muted"
                } ${busy ? "opacity-60 cursor-not-allowed" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={busy}
                  onChange={() => void toggle(tag)}
                  className="cursor-pointer"
                />
                {tag}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * `058`'s consent step: `configSeeded.uncatalogedProjectTags` names categories detection found
 * that the global Project Tags catalog has never held, so the seed dropped them from
 * `project_tags` rather than deciding on the user's behalf. This is the caller WITH a user in
 * front of it — accepting a category calls `acceptUncatalogedProjectTag`, which does both writes
 * (the global catalog, then this project's own `project_tags`) in one round trip.
 *
 * Only shown right after a first install that actually seeded something — never re-derived from
 * the catalog, and never re-offered on a later visit: closing the window or declining leaves
 * `project_tags` exactly as installRuntime seeded it, and that is the whole design (`058`).
 * Pre-checks every category (this is a real UI, unlike the terminal `AskUserQuestion` path, which
 * can't pre-tick) — but what ends up recorded is always read back off the checkboxes at Accept
 * time, never assumed.
 */
function UncatalogedTagsCard({ tags, onDone }: { tags: string[]; onDone: (accepted: string[]) => void }) {
  const [checked, setChecked] = useState<Set<string>>(new Set(tags));
  const [busy, setBusy] = useState(false);

  const toggle = (tag: string) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
  };

  const accept = async () => {
    const selected = tags.filter((t) => checked.has(t));
    if (selected.length === 0) {
      onDone([]);
      return;
    }
    setBusy(true);
    try {
      // Sequential, not Promise.all: each call reads the project's current `project_tags`, unions
      // the one tag, and writes — concurrent calls racing that read/write would lose an update.
      for (const tag of selected) {
        const res = await callMain(() => window.maestro.install.acceptUncatalogedProjectTag(tag));
        if (!res.ok) {
          toast(
            <>
              Could not add &ldquo;{tag}&rdquo; to the catalog: {res.error}
            </>,
            { variant: "error" }
          );
          setBusy(false);
          return;
        }
      }
      toast(
        <>
          Added {selected.length === 1 ? `"${selected[0]}"` : `${selected.length} categories`} to the catalog and tagged
          this project.
        </>
      );
      onDone(selected);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">
        <SparkleIcon size={12} /> New categories detected
      </div>
      <p className="text-[12px] text-maestro-muted m-0">
        Detection found {tags.length === 1 ? "a category" : "categories"} this project&rsquo;s Project Tags catalog has
        never held, so {tags.length === 1 ? "it wasn&rsquo;t" : "they weren&rsquo;t"} recorded. A project can carry more
        than one — check which to add to the catalog and tag this project with. Leaving{" "}
        {tags.length === 1 ? "it" : "them"} unchecked, or closing this without answering, leaves{" "}
        <span className="font-mono">project_tags</span> exactly as the install left it.
      </p>
      <div className="flex flex-col gap-2">
        {tags.map((tag) => (
          <label
            key={tag}
            className={`flex items-start gap-2 text-[12px] text-maestro-muted ${
              busy ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
            }`}
          >
            <input
              type="checkbox"
              checked={checked.has(tag)}
              disabled={busy}
              onChange={() => toggle(tag)}
              className="mt-0.5 accent-maestro-primary cursor-pointer"
            />
            <span>
              Add <span className="font-mono text-maestro">&ldquo;{tag}&rdquo;</span> to the catalog and tag this
              project with it
            </span>
          </label>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <Button variant="primary" loading={busy} disabled={busy || checked.size === 0} onClick={() => void accept()}>
          {checked.size === 0 ? "Add" : `Add ${checked.size === 1 ? "1 category" : `${checked.size} categories`}`}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => onDone([])}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}

type ListKey = "maestroStart" | "toMaestroTasksStart" | "maestroEnd" | "managerStart" | "managerEnd";

const SKILL_LISTS: { key: ListKey; label: string; blurb: React.ReactNode }[] = [
  {
    key: "maestroStart",
    label: "Maestro start",
    blurb: (
      <>
        Run in order at Step 1 of <span className="font-mono">/maestro</span>, before the request is classified. Empty
        skips Step 1.
      </>
    ),
  },
  {
    key: "toMaestroTasksStart",
    label: "To-maestro-tasks start",
    blurb: (
      <>
        Run in order at the start of <span className="font-mono">/to-maestro-tasks</span>, before it sizes the work.
      </>
    ),
  },
  {
    key: "maestroEnd",
    label: "Maestro end",
    blurb: (
      <>
        Run in order once the success path of a <span className="font-mono">/maestro</span> run is complete.
      </>
    ),
  },
  {
    key: "managerStart",
    label: "Maestro-manager epic start",
    blurb: (
      <>
        Run in order once by a <span className="font-mono">maestro-manager</span>, just before an epic's first workers
        are spawned. Each skill gets the path of a file listing the epic's files; its output is saved in the epic's
        folder and shown to you as a backlog to triage.
      </>
    ),
  },
  {
    key: "managerEnd",
    label: "Maestro-manager epic end",
    blurb: (
      <>
        Run in order once by a <span className="font-mono">maestro-manager</span>, when every task in an epic is done
        and merged. Each skill gets the path of a file listing the files the epic changed; its output is saved in the
        epic's folder and shown to you as a backlog to triage.
      </>
    ),
  },
];

function listsOf(lists: MaestroSkillListsSlice): Record<ListKey, string[]> {
  return {
    maestroStart: lists.start_skills.maestro,
    toMaestroTasksStart: lists.start_skills.to_maestro_tasks,
    maestroEnd: lists.end_skills.maestro,
    managerStart: lists.start_skills.maestro_manager,
    managerEnd: lists.end_skills.maestro_manager,
  };
}

function withList(lists: MaestroSkillListsSlice, key: ListKey, ids: string[]): MaestroSkillListsSlice {
  switch (key) {
    case "maestroStart":
      return { ...lists, start_skills: { ...lists.start_skills, maestro: ids } };
    case "toMaestroTasksStart":
      return { ...lists, start_skills: { ...lists.start_skills, to_maestro_tasks: ids } };
    case "maestroEnd":
      return { ...lists, end_skills: { ...lists.end_skills, maestro: ids } };
    case "managerStart":
      return { ...lists, start_skills: { ...lists.start_skills, maestro_manager: ids } };
    case "managerEnd":
      return { ...lists, end_skills: { ...lists.end_skills, maestro_manager: ids } };
  }
}

/** One ordered picker: the chosen skills with reorder/remove, and a select of the rest to add. */
function SkillListPicker({
  testId,
  label,
  blurb,
  ids,
  available,
  known,
  busy,
  onChange,
}: {
  testId: string;
  label: string;
  blurb: React.ReactNode;
  ids: string[];
  available: string[];
  known: Set<string>;
  busy: boolean;
  onChange: (next: string[]) => void;
}) {
  const [pick, setPick] = useState("");
  const { find } = useSkillRefs();
  const chosen = new Set(ids.map(bareSkillName));
  const choices = available.filter((a) => !chosen.has(bareSkillName(a)));
  const move = (i: number, by: -1 | 1) => {
    const next = [...ids];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  const btn =
    "inline-flex items-center justify-center w-6 h-6 rounded border border-maestro text-maestro-muted hover:text-maestro cursor-pointer bg-transparent disabled:opacity-40 disabled:cursor-not-allowed";
  return (
    <div data-testid={testId} className="flex flex-col gap-1.5">
      <div className="text-[12px] font-semibold text-maestro">{label}</div>
      <p className="text-[12px] text-maestro-muted m-0">{blurb}</p>
      {ids.length === 0 ? (
        <p className="text-[12px] text-maestro-muted m-0 italic">No skills — nothing runs here.</p>
      ) : (
        <ol className="list-none p-0 m-0 flex flex-col gap-1">
          {ids.map((id, i) => (
            <li
              key={id}
              data-testid={`${testId}-item`}
              className="flex items-center gap-2 px-2 py-1 rounded-lg border border-maestro bg-maestro"
            >
              <span className="text-[11px] text-maestro-muted w-4">{i + 1}.</span>
              <span className="font-mono text-[12px] text-maestro flex-1 min-w-0 truncate">{id}</span>
              {find(id) ? (
                <SkillRefMark id={id} />
              ) : (
                !known.has(id) && <span className="text-[11px] text-amber-500">not found</span>
              )}
              <button
                type="button"
                aria-label={`Move ${id} up`}
                disabled={busy || i === 0}
                onClick={() => move(i, -1)}
                className={btn}
              >
                <ArrowUpIcon size={12} />
              </button>
              <button
                type="button"
                aria-label={`Move ${id} down`}
                disabled={busy || i === ids.length - 1}
                onClick={() => move(i, 1)}
                className={btn}
              >
                <ArrowDownIcon size={12} />
              </button>
              <button
                type="button"
                aria-label={`Remove ${id}`}
                disabled={busy}
                onClick={() => onChange(ids.filter((x) => x !== id))}
                className={btn}
              >
                <XIcon size={12} />
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="flex items-center gap-2">
        <select
          aria-label={`Add a skill to ${label}`}
          value={pick}
          disabled={busy || choices.length === 0}
          onChange={(e) => setPick(e.target.value)}
          className="flex-1 min-w-0 h-7 px-2 rounded-lg border border-maestro bg-maestro text-[12px] font-mono text-maestro"
        >
          <option value="">{choices.length === 0 ? "No more skills to add" : "Choose a skill…"}</option>
          {choices.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <Button
          variant="secondary"
          icon={<PlusIcon size={12} />}
          disabled={busy || !pick}
          onClick={() => {
            onChange([...ids, pick]);
            setPick("");
          }}
        >
          Add
        </Button>
      </div>
    </div>
  );
}

/**
 * The post-install start/end skills section: one ordered picker per list over the discovered skills,
 * plus the single-choice landing skill (`192`) after the Maestro end list, saved in the same slice.
 * Structurally `ProjectTagsCard` above — it writes `maestro.json` on every change with no Save
 * button.
 *
 * What it writes is read by nothing in this app: `maestro-step1-gates.cjs` and
 * `maestro-end-skills.cjs` read the lists at `/maestro` invocation time (and `/to-maestro-tasks`
 * through the plugin's own copy) and print the one line the skill injects; `maestro-epic.cjs boundary`
 * reads the manager lists when an epic boundary runs. So a change here shows up in the NEXT run, not
 * in anything on screen.
 */
function SkillListsCard({ viewedRoot }: { viewedRoot: string }) {
  const [lists, setLists] = useState<MaestroSkillListsSlice | null>(null);
  const [skills, setSkills] = useState<DiscoveredDefinition[]>([]);
  const [busy, setBusy] = useState(false);
  const { refresh: refreshSkillRefs } = useSkillRefs();

  useEffect(() => {
    let cancelled = false;
    void callMain(() => window.maestro.data.skillLists()).then((res) => {
      if (!cancelled && res.ok) setLists(res.value.skillLists);
    });
    void callMain(() => getToolsData(viewedRoot)).then((res) => {
      if (!cancelled && res.ok) setSkills(res.value.skills);
    });
    return () => {
      cancelled = true;
    };
  }, [viewedRoot]);

  if (!lists) return null;

  const available = offeredSkillIds(skills);
  const known = knownSkillIds(skills);

  const save = async (next: MaestroSkillListsSlice) => {
    setBusy(true);
    try {
      const res = await callMain(() => window.maestro.project.skillLists.set(next));
      if (!res.ok) {
        toast(<>Could not save the skill settings: {res.error}</>, { variant: "error" });
        return;
      }
      setLists(res.value);
      // The report reads the file just written; don't wait for the watcher's poll to clear marks.
      void refreshSkillRefs();
    } finally {
      setBusy(false);
    }
  };

  const current = listsOf(lists);
  const landingSkill = lists.landing_skill ?? null;
  const prSkill = lists.pr_skill ?? DEFAULT_PR_SKILL;
  return (
    <div
      data-testid="maestro-skill-lists"
      data-skills={skills.length}
      className="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated"
    >
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">
        <ShieldCheckIcon size={12} /> Start and end skills
        <span className="ml-auto">
          <SkillRefRecheck />
        </span>
      </div>
      <p className="text-[12px] text-maestro-muted m-0">
        Which skills run at the start and end of an orchestration or an epic, in the order listed. Any project, user or
        plugin skill works; plugin skills are saved as <span className="font-mono">plugin:skill</span>. Saved to{" "}
        <span className="font-mono">.claude/maestro.json</span> on every change and read at the start of the next run.
      </p>
      {SKILL_LISTS.map((row) => (
        <Fragment key={row.key}>
          <SkillListPicker
            testId={`skill-list-${row.key}`}
            label={row.label}
            blurb={row.blurb}
            ids={current[row.key]}
            available={row.key === "maestroEnd" ? endSkillChoices(available, landingSkill) : available}
            known={known}
            busy={busy}
            onChange={(ids) => void save(withList(lists, row.key, ids))}
          />
          {row.key === "maestroEnd" && (
            <LandingSkillPicker
              value={landingSkill}
              available={available}
              known={known}
              busy={busy}
              onChange={(next) => void save(withLandingSkill(lists, next))}
            />
          )}
          {row.key === "maestroEnd" && (
            <PrSkillPicker
              value={prSkill}
              available={available}
              known={known}
              busy={busy}
              onChange={(next) => void save(withPrSkill(lists, next))}
            />
          )}
        </Fragment>
      ))}
    </div>
  );
}

/**
 * The post-install Step 4 task-routing section. Structurally `SkillListsCard` above — a single checkbox
 * that writes `maestro.json` on every click with no Save button — for the same reason: it is the
 * same kind of thing (`046`, `048`).
 *
 * What it writes is read by nothing in this app: `maestro-step4-gate.cjs` reads `use_maestro_tasks`
 * at `/maestro` invocation time and prints the Step 4 directive line the orchestrator injects. So a
 * change here shows up in the NEXT orchestration, not in anything on screen.
 */
function TaskRoutingCard({ viewedRoot }: { viewedRoot: string }) {
  const [data, setData] = useState<TaskRoutingData | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void callMain(() => window.maestro.data.taskRouting()).then((res) => {
      if (!cancelled && res.ok) setData(res.value);
    });
    return () => {
      cancelled = true;
    };
  }, [viewedRoot]);

  if (!data) return null;

  const toggle = async () => {
    setBusy(true);
    try {
      const res = await callMain(() => window.maestro.project.taskRouting.set(!data.useMaestroTasks));
      if (!res.ok) {
        toast(<>Could not save task routing: {res.error}</>, { variant: "error" });
        return;
      }
      setData({ useMaestroTasks: res.value });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">
        <ListChecksIcon size={12} /> Task routing
      </div>
      <p className="text-[12px] text-maestro-muted m-0">
        Whether the <span className="font-mono">/maestro</span> orchestrator's Step 4 suggests running{" "}
        <span className="font-mono">/to-maestro-tasks</span> to queue up follow-up work after a rough session. Off by
        default. Saved to <span className="font-mono">.claude/maestro.json</span> on every click and read at the start
        of the next orchestration.
      </p>
      <label
        className={`flex items-start gap-2 text-[12px] text-maestro-muted ${
          busy ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
        }`}
      >
        <input
          type="checkbox"
          checked={data.useMaestroTasks}
          disabled={busy}
          onChange={() => void toggle()}
          className="mt-0.5 accent-maestro-primary cursor-pointer"
        />
        <span>
          Use maestro tasks
          <span className="block text-maestro-muted">Nudge toward queuing follow-up work with /to-maestro-tasks.</span>
        </span>
      </label>
    </div>
  );
}

/**
 * The post-install worker-model section (`134`): the optional `worker_model` in `maestro.json`, which
 * the epic tooling turns into `--model <value>` on every worker launch command it prints. Free text —
 * an alias (sonnet, opus, haiku) or a full model id — so there is no picker. Unlike the checkbox cards
 * above, a text field cannot save on every keystroke, so it has a Save button (and saves on Enter).
 * A blank value clears the setting, which restores the user's default model.
 */
function WorkerModelCard({ viewedRoot }: { viewedRoot: string }) {
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void callMain(() => window.maestro.data.workerModel()).then((res) => {
      if (cancelled || !res.ok) return;
      setSaved(res.value.workerModel);
      setDraft(res.value.workerModel);
    });
    return () => {
      cancelled = true;
    };
  }, [viewedRoot]);

  if (saved === null) return null;

  const dirty = draft.trim() !== saved;

  const save = async () => {
    if (!dirty || busy) return;
    setBusy(true);
    try {
      const res = await callMain(() => window.maestro.project.workerModel.set(draft));
      if (!res.ok) {
        toast(<>Could not save worker model: {res.error}</>, { variant: "error" });
        return;
      }
      setSaved(res.value);
      setDraft(res.value);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">
        <SparkleIcon size={12} /> Worker model
      </div>
      <p className="text-[12px] text-maestro-muted m-0">
        The model epic worker sessions launch with, added as <span className="font-mono">--model</span> to every worker
        command <span className="font-mono">maestro-manager</span> prints. An alias such as{" "}
        <span className="font-mono">sonnet</span>, <span className="font-mono">opus</span> or{" "}
        <span className="font-mono">haiku</span>, or a full model id. Leave it blank to use your default model. Saved to{" "}
        <span className="font-mono">.claude/maestro.json</span>.
      </p>
      <div className="flex items-center gap-2">
        <input
          type="text"
          aria-label="Worker model"
          value={draft}
          disabled={busy}
          placeholder="Default model"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
          }}
          className="flex-1 px-2 py-1 rounded border border-maestro bg-maestro text-[12px] font-mono"
        />
        <Button variant="primary" loading={busy} disabled={busy || !dirty} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </div>
  );
}

/**
 * Closed managers (`245`): `open_closed_managers` (ask, auto or never) and
 * `open_closed_managers_always` (epic slugs) in `maestro.json`. Saving writes only these two keys
 * through the `open-closed-managers` slice; removing an epic from the list is a save without it.
 */
const CLOSED_MANAGER_MODES: { value: OpenClosedManagersData["mode"]; label: string }[] = [
  { value: "ask", label: "Ask me (default)" },
  { value: "auto", label: "Open without asking" },
  { value: "never", label: "Never open" },
];

function OpenClosedManagersCard({ viewedRoot }: { viewedRoot: string }) {
  const [saved, setSaved] = useState<OpenClosedManagersData | null>(null);
  const [draft, setDraft] = useState<OpenClosedManagersData>({ mode: "ask", always: [] });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void callMain(() => window.maestro.data.openClosedManagers()).then((res) => {
      if (cancelled || !res.ok) return;
      setSaved(res.value);
      setDraft(res.value);
    });
    return () => {
      cancelled = true;
    };
  }, [viewedRoot]);

  if (saved === null) return null;

  const dirty = draft.mode !== saved.mode || draft.always.join("\n") !== saved.always.join("\n");

  const save = async () => {
    if (!dirty || busy) return;
    setBusy(true);
    try {
      const res = await callMain(() => window.maestro.project.openClosedManagers.set(draft));
      if (!res.ok) {
        toast(<>Could not save closed managers: {res.error}</>, { variant: "error" });
        return;
      }
      setSaved(res.value);
      setDraft(res.value);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">
        <PowerIcon size={12} /> Closed managers
      </div>
      <p className="text-[12px] text-maestro-muted m-0">
        When a manager sends another epic a note that needs a reply and that epic&apos;s manager is not open, this
        decides whether to open it. A plain note never opens a manager. Saved to{" "}
        <span className="font-mono">.claude/maestro.json</span>. Your answer only chooses whether to open a session; it
        is not an approval of any commit, merge or push.
      </p>
      <div className="flex items-center gap-2">
        <select
          aria-label="Open closed managers"
          value={draft.mode}
          disabled={busy}
          onChange={(e) => {
            const mode = CLOSED_MANAGER_MODES.find((m) => m.value === e.target.value)?.value ?? "ask";
            setDraft({ ...draft, mode });
          }}
          className="px-2 py-1 rounded border border-maestro bg-maestro text-[12px]"
        >
          {CLOSED_MANAGER_MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
        <Button variant="primary" loading={busy} disabled={busy || !dirty} onClick={() => void save()}>
          Save
        </Button>
      </div>
      <div className="flex flex-col gap-1">
        <div className="text-[12px] font-semibold">Always open</div>
        {draft.always.length === 0 ? (
          <div className="text-[12px] text-maestro-muted">
            No epics. Answering &quot;Yes, always&quot; to the question adds one here.
          </div>
        ) : (
          <ul className="m-0 p-0 list-none flex flex-col gap-1">
            {draft.always.map((slug) => (
              <li key={slug} className="flex items-center gap-2 text-[12px]">
                <span className="font-mono">{slug}</span>
                <button
                  type="button"
                  aria-label={`Remove ${slug} from always open`}
                  disabled={busy}
                  onClick={() => setDraft({ ...draft, always: draft.always.filter((s) => s !== slug) })}
                  className="p-0.5 rounded text-maestro-muted hover:text-maestro-danger cursor-pointer"
                >
                  <XIcon size={12} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="text-[12px] text-maestro-muted">
          In auto mode and for these epics the manager opens without asking; with never, nothing opens. Removing an epic
          takes effect when you save.
        </div>
      </div>
    </div>
  );
}

/**
 * Worker spawning (`251`): `auto_spawn_workers` and `max_parallel_workers` in `maestro.json`. Saved together
 * through the `manager-spawn` slice; main re-validates, so the card re-renders from the returned value.
 */
function ManagerSpawnCard({ viewedRoot }: { viewedRoot: string }) {
  const [saved, setSaved] = useState<ManagerSpawnData | null>(null);
  const [auto, setAuto] = useState(false);
  const [maxText, setMaxText] = useState("5");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void callMain(() => window.maestro.data.managerSpawn()).then((res) => {
      if (cancelled || !res.ok) return;
      setSaved(res.value);
      setAuto(res.value.autoSpawnWorkers);
      setMaxText(String(res.value.maxParallelWorkers));
    });
    return () => {
      cancelled = true;
    };
  }, [viewedRoot]);

  if (saved === null) return null;

  const parsed = parseMaxParallelWorkers(maxText);
  const dirty = auto !== saved.autoSpawnWorkers || (parsed.ok && parsed.value !== saved.maxParallelWorkers);

  const save = async () => {
    if (!parsed.ok || !dirty || busy) return;
    const value: ManagerSpawnData = { autoSpawnWorkers: auto, maxParallelWorkers: parsed.value };
    setBusy(true);
    try {
      const res = await callMain(() => window.maestro.project.managerSpawn.set(value));
      if (!res.ok) {
        toast(<>Could not save worker spawning: {res.error}</>, { variant: "error" });
        return;
      }
      setSaved(res.value);
      setAuto(res.value.autoSpawnWorkers);
      setMaxText(String(res.value.maxParallelWorkers));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">
        <PowerIcon size={12} /> Worker spawning
      </div>
      <p className="text-[12px] text-maestro-muted m-0">
        When on, the manager starts ready tasks on its own, up to the number of parallel workers below, without asking
        each time. Saved to <span className="font-mono">.claude/maestro.json</span>.
      </p>
      <label className="flex items-center gap-2 text-[12px]">
        <input
          type="checkbox"
          aria-label="Start ready tasks automatically"
          checked={auto}
          disabled={busy}
          onChange={(e) => setAuto(e.target.checked)}
        />
        Start ready tasks automatically
      </label>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-[12px]">
          Parallel workers
          <input
            type="number"
            min={1}
            step={1}
            aria-label="Maximum parallel workers"
            aria-invalid={!parsed.ok}
            value={maxText}
            disabled={busy}
            onChange={(e) => setMaxText(e.target.value)}
            className="w-16 px-2 py-1 rounded border border-maestro bg-maestro text-[12px]"
          />
        </label>
        <Button variant="primary" loading={busy} disabled={busy || !dirty || !parsed.ok} onClick={() => void save()}>
          Save
        </Button>
      </div>
      {!parsed.ok && <div className="text-[12px] text-maestro-danger">{parsed.error}</div>}
      <div className="text-[12px] text-maestro-muted">Default is off and 5 workers.</div>
    </div>
  );
}

/**
 * Manager channels (`249`): the `manager_channels` setting in `maestro.json`. Every displayed value (command,
 * warnings, notices) is derived in main and only shown here; saving re-renders from the returned view.
 */
function ManagerChannelsCard({ viewedRoot }: { viewedRoot: string }) {
  const [view, setView] = useState<ManagerChannelsData | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void callMain(() => window.maestro.data.managerChannels()).then((res) => {
      if (cancelled || !res.ok) return;
      setView(res.value);
    });
    return () => {
      cancelled = true;
    };
  }, [viewedRoot]);

  if (view === null) return null;

  const toggle = async (enabled: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await callMain(() => window.maestro.project.managerChannels.set({ enabled }));
      if (!res.ok) {
        toast(<>Could not save manager channels: {res.error}</>, { variant: "error" });
        return;
      }
      setView(res.value);
    } finally {
      setBusy(false);
    }
  };

  const manualCommand = view.manualCommand;

  return (
    <div className="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">
        <PowerIcon size={12} /> Manager channels
      </div>
      <label className="flex items-center gap-2 text-[12px]">
        <input
          type="checkbox"
          aria-label="Improve manager-worker communication with channels"
          checked={view.enabled}
          disabled={busy}
          onChange={(e) => void toggle(e.target.checked)}
        />
        Improve manager-worker communication with channels
      </label>
      <p className="text-[12px] text-maestro-muted m-0">
        Saved to <span className="font-mono">.claude/maestro.json</span>; default is off.
      </p>
      <div className="text-[12px] text-maestro-muted">{view.dialogNotice}</div>
      <div className="text-[12px] text-maestro-muted">{view.policyNotice}</div>
      {view.marketplaceWarning && (
        <div role="alert" className="text-[12px] text-maestro-danger">
          {view.marketplaceWarning}
        </div>
      )}
      {view.blockedWarning && (
        <div role="alert" className="text-[12px] text-maestro-danger">
          {view.blockedWarning}
        </div>
      )}
      {manualCommand && (
        <div className="flex flex-col gap-1">
          <div className="text-[12px] text-maestro-muted">To start a manager by hand with the doorbell:</div>
          <code className="font-mono text-[12px] select-all break-all">{manualCommand}</code>
        </div>
      )}
    </div>
  );
}

/**
 * Manager plain questions (`266`): the `manager_plain_questions` setting in `maestro.json`. When on, the epic
 * manager asks its questions as plain marked text and a hook refuses its question menu. Saving writes only
 * that key through its own slice and re-renders from the returned view.
 */
function ManagerPlainQuestionsCard({ viewedRoot }: { viewedRoot: string }) {
  const [view, setView] = useState<ManagerPlainQuestionsData | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void callMain(() => window.maestro.data.managerPlainQuestions()).then((res) => {
      if (cancelled || !res.ok) return;
      setView(res.value);
    });
    return () => {
      cancelled = true;
    };
  }, [viewedRoot]);

  if (view === null) return null;

  const toggle = async (enabled: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await callMain(() => window.maestro.project.managerPlainQuestions.set({ enabled }));
      if (!res.ok) {
        toast(<>Could not save manager plain questions: {res.error}</>, { variant: "error" });
        return;
      }
      setView(res.value);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">
        <PowerIcon size={12} /> Manager plain questions
      </div>
      <label className="flex items-center gap-2 text-[12px]">
        <input
          type="checkbox"
          aria-label="Epic managers ask questions as plain text"
          checked={view.enabled}
          disabled={busy}
          onChange={(e) => void toggle(e.target.checked)}
        />
        Epic managers ask questions as plain text
      </label>
      <p className="text-[12px] text-maestro-muted m-0">
        When on, the epic manager asks as a marked line with numbered options and a hook refuses its question menu;
        approval questions stay menus. Saved to <span className="font-mono">.claude/maestro.json</span>; default is off.
      </p>
    </div>
  );
}

/**
 * Worker runtime (`181`): `worker_runtime` (host default, or docker), `approvals_in_manager` (`194`, both
 * runtimes) and, with docker, `manager_approval` in `maestro.json`. Saving writes only these fields
 * through the `worker-runtime` slice. Readiness
 * (daemon reachable, token file exists) is computed in main and only displayed here; the token is never
 * read. The image rebuild and the prune dry-run run the project's launcher in main and show its output.
 */
function WorkerRuntimeCard({ viewedRoot }: { viewedRoot: string }) {
  const [saved, setSaved] = useState<WorkerRuntimeData | null>(null);
  const [draft, setDraft] = useState<WorkerRuntimeData>({
    workerRuntime: "host",
    managerApproval: false,
    approvalsInManager: false,
    workerCodeMode: false,
  });
  const [busy, setBusy] = useState(false);
  const [readiness, setReadiness] = useState<WorkerReadinessData | null>(null);
  const [checking, setChecking] = useState(false);
  const [readinessError, setReadinessError] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState<"rebuild" | "prune" | "prune-real" | null>(null);
  const [confirmPrune, setConfirmPrune] = useState(false);
  const [pruneResult, setPruneResult] = useState<WorkerPruneResult | null>(null);
  const [imageResult, setImageResult] = useState<{ label: string; result: WorkerLauncherResult } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void callMain(() => window.maestro.data.workerRuntime()).then((res) => {
      if (cancelled || !res.ok) return;
      setSaved(res.value);
      setDraft(res.value);
    });
    return () => {
      cancelled = true;
    };
  }, [viewedRoot]);

  const refreshReadiness = useCallback(async () => {
    setChecking(true);
    setReadinessError(null);
    try {
      const res = await callMain(() => window.maestro.data.workerReadiness());
      if (res.ok) {
        setReadiness(res.value);
      } else {
        // Drop the previous result so a failed re-check never leaves old lines looking current.
        setReadiness(null);
        setReadinessError(res.error);
      }
    } finally {
      setChecking(false);
    }
  }, []);

  const docker = draft.workerRuntime === "docker";
  useEffect(() => {
    if (docker) void refreshReadiness();
  }, [docker, viewedRoot, refreshReadiness]);

  if (saved === null) return null;

  const dirty =
    draft.workerRuntime !== saved.workerRuntime ||
    draft.managerApproval !== saved.managerApproval ||
    draft.approvalsInManager !== saved.approvalsInManager ||
    (docker && (draft.workerCodeMode ?? false) !== (saved.workerCodeMode ?? false));

  const save = async () => {
    if (!dirty || busy) return;
    setBusy(true);
    try {
      const res = await callMain(() => window.maestro.project.workerRuntime.set(draft));
      if (!res.ok) {
        toast(<>Could not save worker runtime: {res.error}</>, { variant: "error" });
        return;
      }
      setSaved(res.value);
      setDraft(res.value);
    } finally {
      setBusy(false);
    }
  };

  const runRealPrune = async () => {
    if (imageBusy) return;
    setImageBusy("prune-real");
    setImageResult(null);
    setPruneResult(null);
    try {
      const res = await callMain(() => window.maestro.project.workerImage.prune());
      setConfirmPrune(false);
      if (!res.ok) {
        toast(<>Prune failed: {res.error}</>, { variant: "error" });
        return;
      }
      setPruneResult(res.value);
    } finally {
      setImageBusy(null);
    }
  };

  const runImage = async (kind: "rebuild" | "prune") => {
    if (imageBusy) return;
    setImageBusy(kind);
    setImageResult(null);
    setPruneResult(null);
    try {
      const label = kind === "rebuild" ? "Rebuild worker image" : "Prune dry run";
      const res = await callMain(() =>
        kind === "rebuild"
          ? window.maestro.project.workerImage.rebuild()
          : window.maestro.project.workerImage.pruneDryRun()
      );
      if (!res.ok) {
        toast(
          <>
            {label} failed: {res.error}
          </>,
          { variant: "error" }
        );
        return;
      }
      setImageResult({ label, result: res.value });
    } finally {
      setImageBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">
        <ShieldCheckIcon size={12} /> Worker runtime
      </div>
      <p className="text-[12px] text-maestro-muted m-0">
        Where epic workers run: on the host (default) or in a Docker container. Saved to{" "}
        <span className="font-mono">.claude/maestro.json</span>. Changing it affects only workers started afterwards.
      </p>
      <div className="flex items-center gap-2">
        <select
          aria-label="Worker runtime"
          value={draft.workerRuntime}
          disabled={busy}
          onChange={(e) => setDraft({ ...draft, workerRuntime: e.target.value === "docker" ? "docker" : "host" })}
          className="px-2 py-1 rounded border border-maestro bg-maestro text-[12px]"
        >
          <option value="host">Host (default)</option>
          <option value="docker">Docker</option>
        </select>
        <Button variant="primary" loading={busy} disabled={busy || !dirty} onClick={() => void save()}>
          Save
        </Button>
      </div>
      <label className="flex items-start gap-2 text-[12px] cursor-pointer">
        <input
          type="checkbox"
          role="switch"
          aria-label="Approvals in manager"
          aria-describedby="approvals-in-manager-description"
          checked={draft.approvalsInManager ?? false}
          disabled={busy}
          onChange={(e) => setDraft({ ...draft, approvalsInManager: e.target.checked })}
          className="mt-0.5 accent-maestro-primary cursor-pointer"
        />
        <span>
          Approvals in manager
          <span id="approvals-in-manager-description" className="block text-maestro-muted">
            A worker&apos;s human-review, commit and merge approvals are asked to you in its epic&apos;s manager
            session; the manager relays the question and never answers it. A host worker falls back to asking in its own
            session by itself when its manager is not live. A Docker worker cannot detect a dead manager and may wait at
            the stop, with no timeout: to unblock it, have it run{" "}
            <span className="font-mono">approval-request --unreachable</span> in its own pane. Where manager approval
            covers a worker, its rules apply instead and that command is refused. On the host this is permission-level
            protection (a deny rule and a hook), not the isolation a Docker worker has. Off by default; changing this
            affects only workers started afterwards.
          </span>
        </span>
      </label>
      {docker && (
        <>
          <label className="flex items-start gap-2 text-[12px] cursor-pointer">
            <input
              type="checkbox"
              role="switch"
              aria-label="Manager approval"
              checked={draft.managerApproval}
              disabled={busy}
              onChange={(e) => setDraft({ ...draft, managerApproval: e.target.checked })}
              className="mt-0.5 accent-maestro-primary cursor-pointer"
            />
            <span>
              Manager approval
              <span className="block text-maestro-muted">
                The epic manager approves a docker worker&apos;s stops instead of you; the escalation list still reaches
                you. Changing this affects only workers started afterwards.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-[12px] cursor-pointer">
            <input
              type="checkbox"
              role="switch"
              aria-label="Code Mode"
              checked={draft.workerCodeMode ?? false}
              disabled={busy}
              onChange={(e) => setDraft({ ...draft, workerCodeMode: e.target.checked })}
              className="mt-0.5 accent-maestro-primary cursor-pointer"
            />
            <span>
              Code Mode
              <span className="block text-maestro-muted">
                Starts a docker worker with Claude Code&apos;s Code Mode on. Its guardrails and approval gates still
                apply to every command it runs. Code Mode needs a full model id: a model alias in the worker model is
                resolved for you, any other value refuses the launch. Off by default; changing this affects only workers
                started afterwards, and a resumed worker keeps the value it started with.
              </span>
            </span>
          </label>
          <div className="flex flex-col">
            {readiness ? (
              <>
                <Row ok={readiness.docker.reachable} label="Docker daemon" detail={readiness.docker.detail} />
                <Row
                  ok={readiness.token.exists}
                  label="Worker token file"
                  detail={readiness.token.exists ? "Found." : `Not found at ${readiness.token.path}`}
                />
              </>
            ) : readinessError ? (
              <div role="alert" className="text-[12px] text-maestro-danger">
                Could not check readiness: {readinessError}
              </div>
            ) : (
              <div className="text-[12px] text-maestro-muted">Checking readiness…</div>
            )}
            <div>
              <Button
                variant="secondary"
                loading={checking}
                disabled={checking}
                onClick={() => void refreshReadiness()}
              >
                Re-check
              </Button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              loading={imageBusy === "rebuild"}
              disabled={imageBusy !== null}
              onClick={() => void runImage("rebuild")}
            >
              Rebuild worker image
            </Button>
            <Button
              variant="secondary"
              loading={imageBusy === "prune"}
              disabled={imageBusy !== null}
              onClick={() => void runImage("prune")}
            >
              Prune dry run
            </Button>
            <Button
              variant="secondary"
              loading={imageBusy === "prune-real"}
              disabled={imageBusy !== null}
              onClick={() => setConfirmPrune(true)}
            >
              Prune
            </Button>
          </div>
          {confirmPrune && (
            <PruneConfirmDialog
              busy={imageBusy === "prune-real"}
              onCancel={() => setConfirmPrune(false)}
              onConfirm={() => void runRealPrune()}
            />
          )}
          {pruneResult &&
            (pruneResult.report ? (
              <PruneReportCard report={pruneResult.report} />
            ) : (
              <div className="flex flex-col gap-1">
                <div className="text-[12px] text-amber-500">Prune: failed, no report</div>
                <pre className="m-0 p-2 max-h-60 overflow-auto rounded border border-maestro bg-maestro text-[11px] font-mono whitespace-pre-wrap">
                  {pruneResult.output || "(no output)"}
                </pre>
              </div>
            ))}
          {imageResult && (
            <div className="flex flex-col gap-1">
              <div className={`text-[12px] ${imageResult.result.ok ? "text-maestro-success" : "text-amber-500"}`}>
                {imageResult.label}: {imageResult.result.ok ? "succeeded" : "failed"}
              </div>
              <pre className="m-0 p-2 max-h-60 overflow-auto rounded border border-maestro bg-maestro text-[11px] font-mono whitespace-pre-wrap">
                {imageResult.result.output || "(no output)"}
              </pre>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * Worker image tools (`262`): `worker_image` in `maestro.json`, the extra apt packages and the pinned Rust
 * version this project's Docker worker image carries. Main re-validates with `parseWorkerImage` (the same
 * check the launcher uses), rejects with its message, and the card re-renders from the returned value.
 */
function WorkerImageCard({ viewedRoot }: { viewedRoot: string }) {
  const [saved, setSaved] = useState<WorkerImageData | null>(null);
  const [aptText, setAptText] = useState("");
  const [rust, setRust] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void callMain(() => window.maestro.data.workerImage()).then((res) => {
      if (cancelled || !res.ok) return;
      setSaved(res.value);
      setAptText(res.value.apt.join(" "));
      setRust(res.value.rust);
    });
    return () => {
      cancelled = true;
    };
  }, [viewedRoot]);

  if (saved === null) return null;

  const apt = aptText.split(/[\s,]+/).filter(Boolean);
  const dirty = apt.join(" ") !== saved.apt.join(" ") || rust.trim() !== saved.rust;

  const save = async () => {
    if (!dirty || busy) return;
    setBusy(true);
    try {
      const res = await callMain(() => window.maestro.project.workerImageSetting.set({ apt, rust }));
      if (!res.ok) {
        toast(<>Could not save worker image tools: {res.error}</>, { variant: "error" });
        return;
      }
      setSaved(res.value);
      setAptText(res.value.apt.join(" "));
      setRust(res.value.rust);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">
        <ShieldCheckIcon size={12} /> Worker image tools
      </div>
      <p className="text-[12px] text-maestro-muted m-0">
        Extra tools this project&apos;s Docker worker image needs, saved as{" "}
        <span className="font-mono">worker_image</span> in <span className="font-mono">.claude/maestro.json</span>. Apt
        packages are plain Debian package names (lowercase letters, digits and + - . only), separated by spaces or
        commas. Rust is an exact version such as <span className="font-mono">1.80.0</span>. A change needs a worker
        image rebuild to take effect. Extra node versions (a <span className="font-mono">node</span> list such as{" "}
        <span className="font-mono">["20"]</span>) are set in the file and installed at{" "}
        <span className="font-mono">/opt/node/&lt;version&gt;/bin/node</span>; this card keeps them. A Dockerfile
        fragment (<span className="font-mono">dockerfile</span>: a committed file of RUN, ENV, ARG and{" "}
        <span className="font-mono">COPY --from=&lt;image&gt;</span> lines) is also set in the file; this card shows it
        and keeps it.
      </p>
      <div className="text-[12px]">
        Dockerfile fragment:{" "}
        {saved.dockerfile ? (
          <span className="font-mono" aria-label="Worker image Dockerfile fragment">
            {saved.dockerfile}
          </span>
        ) : (
          <span className="text-maestro-muted">none</span>
        )}
      </div>
      {saved.invalid && (
        <div role="alert" className="text-[12px] text-maestro-danger">
          The stored value is invalid and is not shown: {saved.invalid}
        </div>
      )}
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-[12px]">
          Apt packages
          <input
            type="text"
            aria-label="Worker image apt packages"
            placeholder="jq g++"
            value={aptText}
            disabled={busy}
            onChange={(e) => setAptText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
            }}
            className="w-56 px-2 py-1 rounded border border-maestro bg-maestro text-[12px] font-mono"
          />
        </label>
        <label className="flex items-center gap-2 text-[12px]">
          Rust
          <input
            type="text"
            aria-label="Worker image Rust version"
            placeholder="1.80.0"
            value={rust}
            disabled={busy}
            onChange={(e) => setRust(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
            }}
            className="w-24 px-2 py-1 rounded border border-maestro bg-maestro text-[12px] font-mono"
          />
        </label>
        <Button variant="primary" loading={busy} disabled={busy || !dirty} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </div>
  );
}

/** `285`: `NAME=file` lines to the map the IPC takes; blank lines are skipped, a line with no `=` maps to "". */
function parseCredentialsEnv(text: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    const eq = t.indexOf("=");
    env[(eq < 0 ? t : t.slice(0, eq)).trim()] = eq < 0 ? "" : t.slice(eq + 1).trim();
  }
  return env;
}

function credentialsEnvText(env: Record<string, string>): string {
  return Object.entries(env)
    .map(([name, file]) => `${name}=${file}`)
    .join("\n");
}

/**
 * Worker secrets (`285`): `worker_env_file` and `worker_credentials` in `maestro.json`, temporary credentials
 * for a Docker worker. Main re-validates with `parseWorkerSecrets` (shape, reserved names, a path inside the
 * repository or a task worktree), rejects with its message, and the card re-renders from the returned value.
 * Only paths and variable names are shown: no value from either file reaches the app.
 */
function WorkerSecretsCard({ viewedRoot }: { viewedRoot: string }) {
  const [saved, setSaved] = useState<WorkerSecretsData | null>(null);
  const [envFile, setEnvFile] = useState("");
  const [dir, setDir] = useState("");
  const [envText, setEnvText] = useState("");
  const [busy, setBusy] = useState(false);

  const show = (value: WorkerSecretsData) => {
    setSaved(value);
    setEnvFile(value.envFile);
    setDir(value.credentialsDir);
    setEnvText(credentialsEnvText(value.credentialsEnv));
  };

  useEffect(() => {
    let cancelled = false;
    void callMain(() => window.maestro.data.workerSecrets()).then((res) => {
      if (!cancelled && res.ok) show(res.value);
    });
    return () => {
      cancelled = true;
    };
  }, [viewedRoot]);

  if (saved === null) return null;

  const credentialsEnv = parseCredentialsEnv(envText);
  const dirty =
    envFile.trim() !== saved.envFile ||
    dir.trim() !== saved.credentialsDir ||
    credentialsEnvText(credentialsEnv) !== credentialsEnvText(saved.credentialsEnv);

  const save = async () => {
    if (!dirty || busy) return;
    setBusy(true);
    try {
      const res = await callMain(() =>
        window.maestro.project.workerSecrets.set({
          envFile: envFile.trim(),
          credentialsDir: dir.trim(),
          credentialsEnv,
        })
      );
      if (!res.ok) {
        toast(<>Could not save worker secrets: {res.error}</>, { variant: "error" });
        return;
      }
      show(res.value);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">
        <ShieldCheckIcon size={12} /> Worker secrets
      </div>
      <p className="text-[12px] text-maestro-muted m-0">
        Temporary, least-privilege credentials for a Docker worker, saved as{" "}
        <span className="font-mono">worker_env_file</span> and <span className="font-mono">worker_credentials</span> in{" "}
        <span className="font-mono">.claude/maestro.json</span>. Both paths are absolute or start with{" "}
        <span className="font-mono">~/</span> and must be outside the repository and every task worktree. The env file
        holds <span className="font-mono">NAME=value</span> lines (no <span className="font-mono">export</span>, no
        quotes) and is passed with <span className="font-mono">--env-file</span>. The folder is mounted read-only at{" "}
        <span className="font-mono">/run/maestro-credentials</span>; each <span className="font-mono">NAME=file</span>{" "}
        line sets that variable to the file&apos;s path there, so a file refreshed on the host reaches a running worker.
        Both are read at every launch and resume, with no image rebuild. Every subagent in the container can read these
        variables, and they may appear in kept transcripts.
      </p>
      {saved.invalid && (
        <div role="alert" className="text-[12px] text-maestro-danger">
          The stored value is invalid and is not shown: {saved.invalid}
        </div>
      )}
      <label className="flex items-center gap-2 text-[12px]">
        Env file
        <input
          type="text"
          aria-label="Worker env file"
          placeholder="~/.config/maestro/aws-worker.env"
          value={envFile}
          disabled={busy}
          onChange={(e) => setEnvFile(e.target.value)}
          className="w-96 px-2 py-1 rounded border border-maestro bg-maestro text-[12px] font-mono"
        />
      </label>
      <label className="flex items-center gap-2 text-[12px]">
        Credentials folder
        <input
          type="text"
          aria-label="Worker credentials folder"
          placeholder="~/.config/maestro/worker-credentials"
          value={dir}
          disabled={busy}
          onChange={(e) => setDir(e.target.value)}
          className="w-96 px-2 py-1 rounded border border-maestro bg-maestro text-[12px] font-mono"
        />
      </label>
      <label className="flex items-start gap-2 text-[12px]">
        Variables
        <textarea
          aria-label="Worker credentials variables"
          placeholder="AWS_SHARED_CREDENTIALS_FILE=credentials"
          rows={3}
          value={envText}
          disabled={busy}
          onChange={(e) => setEnvText(e.target.value)}
          className="w-96 px-2 py-1 rounded border border-maestro bg-maestro text-[12px] font-mono"
        />
      </label>
      <div>
        <Button variant="primary" loading={busy} disabled={busy || !dirty} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </div>
  );
}

/**
 * Worker services (`287`): `worker_services` in `maestro.json`, the compose services of the main checkout's
 * compose file that maestro starts as per-worker sidecars for a Docker worker. Main re-validates the shape with
 * `parseWorkerServices` and rejects with its message; whether each name is a service of that compose file is the
 * launcher's check, at every launch. The card re-renders from the returned value.
 */
function WorkerServicesCard({ viewedRoot }: { viewedRoot: string }) {
  const [saved, setSaved] = useState<WorkerServicesData | null>(null);
  const [servicesText, setServicesText] = useState("");
  const [busy, setBusy] = useState(false);

  const show = (value: WorkerServicesData) => {
    setSaved(value);
    setServicesText(value.services.join(" "));
  };

  useEffect(() => {
    let cancelled = false;
    void callMain(() => window.maestro.data.workerServices()).then((res) => {
      if (!cancelled && res.ok) show(res.value);
    });
    return () => {
      cancelled = true;
    };
  }, [viewedRoot]);

  if (saved === null) return null;

  const services = servicesText.split(/[\s,]+/).filter(Boolean);
  const dirty = services.join(" ") !== saved.services.join(" ");

  const save = async () => {
    if (!dirty || busy) return;
    setBusy(true);
    try {
      const res = await callMain(() => window.maestro.project.workerServices.set({ services }));
      if (!res.ok) {
        toast(<>Could not save worker services: {res.error}</>, { variant: "error" });
        return;
      }
      show(res.value);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">
        <ShieldCheckIcon size={12} /> Worker services
      </div>
      <p className="text-[12px] text-maestro-muted m-0">
        Compose services a Docker worker needs (a database, a cache), saved as{" "}
        <span className="font-mono">worker_services</span> in <span className="font-mono">.claude/maestro.json</span>.
        Service names are separated by spaces or commas. The services come from the main checkout&apos;s compose file,
        never the task worktree, so a branch that changes service setup is tested against main&apos;s version until it
        lands. Maestro starts them for each worker before it runs, without published ports, and the worker reaches each
        one by its service name; <span className="font-mono">MAESTRO_WORKER_SERVICES</span> lists them. Takes effect at
        the next launch or resume, with no image rebuild.
      </p>
      {saved.invalid && (
        <div role="alert" className="text-[12px] text-maestro-danger">
          The stored value is invalid and is not shown: {saved.invalid}
        </div>
      )}
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-[12px]">
          Services
          <input
            type="text"
            aria-label="Worker compose services"
            placeholder="postgres redis"
            value={servicesText}
            disabled={busy}
            onChange={(e) => setServicesText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
            }}
            className="w-96 px-2 py-1 rounded border border-maestro bg-maestro text-[12px] font-mono"
          />
        </label>
        <Button variant="primary" loading={busy} disabled={busy || !dirty} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </div>
  );
}

/**
 * `037`'s entry point — every `.claude/channels/<scope>/<receiver>/` lane (`144`) still holding a
 * file, right now, plus any pre-`144` unscoped `.claude/channels/<receiver>/` lane, shown as
 * `legacy` (never delivered, aged out by the sweep).
 *
 * READ-ONLY, same discipline as `ForkedAgentsCard` below: nothing here delivers, retires or sweeps
 * a channel file — that is entirely `036`'s hooks' job, inside a live session. This just names what
 * is waiting, and whether the CURRENT run (if one is live) will deliver it or it is queued for an
 * agent nothing has invoked yet — which is a backlog, not an error, and is worded that way rather
 * than as "stranded".
 */
function ChannelsCard({ viewedRoot }: { viewedRoot: string }) {
  const [lanes, setLanes] = useState<PendingLane[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void callMain(() => window.maestro.channels.pending()).then((res) => {
      if (!cancelled && res.ok) setLanes(res.value);
    });
    return () => {
      cancelled = true;
    };
  }, [viewedRoot]);

  if (!lanes || lanes.length === 0) return null;

  return <ChannelLanes lanes={lanes} />;
}

/**
 * `031`'s entry point, and deliberately only that: a COUNT and a link, not a modal.
 *
 * The summary behind it is computed on project selection (see `InstallProvider`) and writes
 * nothing — those `.claude/agents/*.md` may be committed, and a diff nobody asked for is hard to
 * explain. The per-agent review, the diff and the update / keep / detach actions all live on
 * `/agents`, where the agent itself is already on screen.
 *
 * Renders nothing when no fork has diverged, which is the normal state.
 */
function ForkedAgentsCard({ summary }: { summary: AgentSyncSummary }) {
  const count = summary.diverged.length;
  if (count === 0) return null;
  return (
    <div
      data-testid="maestro-diverged-forks"
      data-count={count}
      className="flex flex-col gap-2 p-4 rounded-lg border border-maestro bg-maestro-elevated"
    >
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">
        <GitBranchIcon size={12} /> Forked agents
      </div>
      <p className="text-[12px] text-maestro-muted m-0">
        <b>
          {count} forked agent{count === 1 ? "" : "s"} differ{count === 1 ? "s" : ""} from{" "}
          {count === 1 ? "its" : "their"} template
        </b>{" "}
        — <span className="font-mono text-maestro-muted">{summary.diverged.join(", ")}</span>. Nothing has been
        rewritten: reviewing each one is how you take the new body, keep the fork as it is, or detach it.
      </p>
      <div>
        <Link
          to="/agents"
          className="inline-flex items-center gap-1.5 text-[12px] text-maestro-primary underline cursor-pointer"
        >
          Review them on /agents
        </Link>
      </div>
    </div>
  );
}

function StatusCard({ status }: { status: InstallStatus }) {
  const scriptTrouble = status.scriptsMissing.length + status.scriptsOutOfDate.length;
  return (
    <div className="p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <Row
        ok={status.orchestratorSkill && !status.orchestratorSkillOutOfDate}
        label="Orchestrator skill"
        detail={
          !status.orchestratorSkill
            ? "Not installed — .claude/skills/maestro/SKILL.md is absent."
            : status.orchestratorSkillOutOfDate
              ? "Older than the template the app ships. Updating re-syncs it and keeps your handoff table."
              : "Current."
        }
      />
      <Row
        ok={scriptTrouble === 0}
        label="Runtime scripts"
        detail={
          scriptTrouble === 0
            ? "Every hook script in .claude/scripts/ matches what the app ships."
            : [
                status.scriptsMissing.length > 0 && `${status.scriptsMissing.length} missing`,
                status.scriptsOutOfDate.length > 0 && `${status.scriptsOutOfDate.length} out of date`,
              ]
                .filter(Boolean)
                .join(", ")
        }
      />
      <Row
        ok={status.hooksMissing.length === 0}
        label="Session hooks"
        detail={
          status.hooksMissing.length === 0
            ? `All ${status.hooksRegistered.length} registered in this project's .claude/settings.json.`
            : `${status.hooksMissing.length} not registered: ${status.hooksMissing.join(", ")}`
        }
      />
      <Row
        ok={status.configFile}
        label="Workflow config"
        detail={
          status.configFile
            ? ".claude/maestro.json exists."
            : "No .claude/maestro.json yet — it is written the first time you save on Workflows."
        }
      />
      <div className="pt-3 mt-1 border-t border-maestro text-[11px] text-maestro-muted font-mono">
        runtime {status.installedRuntimeId} · ships {status.shippedRuntimeId}
      </div>
    </div>
  );
}

/**
 * Install / update Maestro's runtime in a project.
 *
 * The whole page exists because the runtime used to be installed by `/maestro-install` inside a
 * Claude session — a model acting as transport for a file copy. Everything here is one IPC call.
 *
 * This is the project's own landing page now — opening a project from `/` comes straight here —
 * so it shows the runtime for the app's CURRENT project, same as Workflows or Rules, with no
 * separate "which project am I viewing" picker of its own. Every `window.maestro.install.*` call
 * still takes an optional `projectRoot`, which is simply `current.root` here; main falls back to
 * the open project when it is omitted, which only matters for callers that don't have one handy.
 */
function InstallPage() {
  const { current } = useProject();
  const { agentSync } = useInstall();
  const viewedRoot = current?.root ?? null;
  const [status, setStatus] = useState<InstallStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  /** Non-null while the purge confirmation is open — and it is the only way to reach a purge. */
  const [purgePlan, setPurgePlan] = useState<UninstallPlan | null>(null);
  /**
   * `058`: the categories offered right after a first install that seeded some but didn't record
   * others, because the catalog had never held them. Set once from `configSeeded.uncatalogedProjectTags`
   * and cleared on accept/dismiss — never re-derived, never re-shown on a later status check.
   */
  const [tagOffer, setTagOffer] = useState<string[] | null>(null);
  /** Bumped after `UncatalogedTagsCard` writes, so `ProjectTagsCard` remounts and re-fetches. */
  const [tagsRefreshKey, setTagsRefreshKey] = useState(0);

  const refreshStatus = useCallback(async () => {
    if (!viewedRoot) {
      setStatus(null);
      setStatusError(null);
      return;
    }
    const res = await callMain(() => window.maestro.install.status(viewedRoot));
    if (res.ok) {
      setStatus(res.value);
      setStatusError(null);
    } else {
      setStatus(null);
      setStatusError(res.error);
    }
  }, [viewedRoot]);

  useEffect(() => {
    setOutcome(null);
    setTagOffer(null);
    void refreshStatus();
  }, [refreshStatus]);

  const run = async () => {
    setPhase("installing");
    setOutcome(null);
    setTagOffer(null);
    // try/finally, not a bare reset after the await: a rejected install must still return the
    // button to its resting state rather than spinning forever.
    try {
      const res = await callMain(() => window.maestro.install.run(viewedRoot ?? undefined));
      if (!res.ok) {
        toast(<>Could not install the runtime: {res.error}</>, { variant: "error" });
        return;
      }
      setStatus(res.value.status);
      setOutcome({ kind: "install", report: res.value });
      // A refused install wrote nothing; the card explains why, so skip the tags offer and the
      // "installed and up to date" toast below.
      if (res.value.configRefusal) return;
      // `058`: only on a first install that actually seeded a config, and only the categories the
      // catalog never held — `configSeeded` is null on every re-install, so this never re-offers.
      const uncataloged = res.value.configSeeded?.uncatalogedProjectTags ?? [];
      if (uncataloged.length > 0) setTagOffer(uncataloged);
      // A warning here rides on a SUCCESSFUL install (res.ok is true) — it's a caveat, not a
      // failure, so it gets the amber "warning" toast rather than the red "error" one the `!res.ok`
      // branch above uses. Styling it as an error is what made a completed install read as though
      // it had failed.
      for (const warning of res.value.warnings) toast(<>{warning}</>, { variant: "warning" });
      if (!res.value.unchanged && res.value.warnings.length === 0) {
        toast(<>Maestro&rsquo;s runtime is installed and up to date in this project.</>);
      }
    } finally {
      setPhase("idle");
    }
  };

  const runUninstall = async (purge: boolean, deleteMaestroTasks = false) => {
    setPhase(purge ? "purging" : "uninstalling");
    setOutcome(null);
    setTagOffer(null);
    try {
      const res: CallResult<UninstallReport> = await callMain(() =>
        window.maestro.install.uninstall({ purge, deleteMaestroTasks }, viewedRoot ?? undefined)
      );
      if (!res.ok) {
        toast(<>Could not uninstall: {res.error}</>, { variant: "error" });
        return;
      }
      setStatus(res.value.status);
      setPurgePlan(null);
      setOutcome({ kind: "uninstall", report: res.value });
      // Same reasoning as the install path above: a warning on a successful call is a caveat, not
      // a failure.
      for (const warning of res.value.warnings) toast(<>{warning}</>, { variant: "warning" });
      if (res.value.noop) {
        toast(<>Nothing to remove — this project has no Maestro runtime installed.</>);
      } else if (res.value.warnings.length === 0) {
        toast(
          purge ? (
            <>Maestro was deleted from this project.</>
          ) : (
            <>Maestro&rsquo;s hooks are off. Your maestro.json was kept.</>
          )
        );
      }
    } finally {
      setPhase("idle");
    }
  };

  /** Fetch the plan, then open the confirmation — the dialog never renders an unnamed file list. */
  const openPurge = async () => {
    const res = await callMain(() => window.maestro.install.uninstallPlan(viewedRoot ?? undefined));
    if (!res.ok) {
      toast(<>Could not work out what to delete: {res.error}</>, { variant: "error" });
      return;
    }
    // The dialog is also how the maestro-tasks opt-in is offered, so it still has to open when
    // purgeFiles is empty but the task queue isn't — otherwise that queue has no route to deletion.
    const hasTasks = res.value.maestroTasks.files.length > 0 || res.value.maestroTasks.hasStatusJson;
    if (res.value.purgeFiles.length === 0 && !hasTasks) {
      toast(<>No Maestro files to delete — this project has none left.</>);
      return;
    }
    setPurgePlan(res.value);
  };

  const action = !status || !status.installed ? "install" : status.stale ? "update" : "reinstall";
  const busy = phase !== "idle";
  const error = statusError;

  return (
    <div className="w-full h-screen bg-maestro font-sans text-maestro overflow-hidden flex flex-col">
      <TopNav />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto p-8 flex flex-col gap-4">
          <div>
            <h1 className="text-[15px] font-semibold m-0">Maestro runtime</h1>
            <p className="text-[12px] text-maestro-muted m-0 mt-1">
              The hook scripts that run inside a Claude Code session, installed into{" "}
              <span className="font-mono">
                {viewedRoot ? `${viewedRoot.replace(/\/+$/, "")}/.claude/` : "the open project"}
              </span>
              . Registered in that project&rsquo;s own settings — your global Claude configuration is never touched.
            </p>
          </div>

          {!viewedRoot && <Note variant="warn">No project is open. Choose one from the top bar first.</Note>}

          {error && <Note variant="error">Could not read the install status: {error}</Note>}

          {status?.settingsUnreadable && (
            <Note variant="error">
              <span className="font-mono">.claude/settings.json</span> is not valid JSON. Installing would overwrite it,
              so nothing will be written until you fix or move that file — then press the button again.
            </Note>
          )}

          {status?.appBehind && (
            <Note variant="warn">
              This project&rsquo;s runtime (<span className="font-mono">{status.appBehind.projectVersion}</span>) is
              newer than the one this app ships (<span className="font-mono">{status.appBehind.shippedVersion}</span>),
              so the app is the one out of date. Update the Maestro app; reinstalling from here would replace the
              project&rsquo;s runtime with the older one.
            </Note>
          )}

          {status && <StatusCard status={status} />}

          {agentSync && <ForkedAgentsCard summary={agentSync} />}

          {status?.installed && viewedRoot && <ChannelsCard key={viewedRoot} viewedRoot={viewedRoot} />}

          {tagOffer && tagOffer.length > 0 && (
            <UncatalogedTagsCard
              tags={tagOffer}
              onDone={(accepted) => {
                setTagOffer(null);
                if (accepted.length > 0) setTagsRefreshKey((k) => k + 1);
              }}
            />
          )}

          {status?.installed && viewedRoot && (
            <ProjectTagsCard key={`${viewedRoot}-${tagsRefreshKey}`} viewedRoot={viewedRoot} />
          )}

          {status?.installed && viewedRoot && (
            <div className="rounded-lg overflow-hidden">
              <SkillRefNotice key={viewedRoot} />
            </div>
          )}

          {status?.installed && viewedRoot && <SkillListsCard key={viewedRoot} viewedRoot={viewedRoot} />}

          {status?.installed && viewedRoot && <TaskRoutingCard key={viewedRoot} viewedRoot={viewedRoot} />}
          {status?.installed && viewedRoot && <WorkerModelCard key={viewedRoot} viewedRoot={viewedRoot} />}
          {status?.installed && viewedRoot && <WorkerRuntimeCard key={viewedRoot} viewedRoot={viewedRoot} />}
          {status?.installed && viewedRoot && <WorkerImageCard key={viewedRoot} viewedRoot={viewedRoot} />}
          {status?.installed && viewedRoot && <WorkerSecretsCard key={viewedRoot} viewedRoot={viewedRoot} />}
          {status?.installed && viewedRoot && <WorkerServicesCard key={viewedRoot} viewedRoot={viewedRoot} />}
          {status?.installed && viewedRoot && <OpenClosedManagersCard key={viewedRoot} viewedRoot={viewedRoot} />}
          {status?.installed && viewedRoot && <ManagerSpawnCard key={viewedRoot} viewedRoot={viewedRoot} />}
          {status?.installed && viewedRoot && <ManagerChannelsCard key={viewedRoot} viewedRoot={viewedRoot} />}
          {status?.installed && viewedRoot && <ManagerPlainQuestionsCard key={viewedRoot} viewedRoot={viewedRoot} />}

          <div className="flex items-center gap-2">
            <Button
              variant={action === "reinstall" ? "secondary" : "primary"}
              icon={action === "update" ? <ArrowsClockwiseIcon size={14} /> : <DownloadSimpleIcon size={14} />}
              loading={phase === "installing"}
              disabled={!viewedRoot || busy || !!status?.appBehind}
              onClick={() => void run()}
            >
              {phase === "installing"
                ? "Installing…"
                : action === "install"
                  ? "Install Maestro runtime"
                  : action === "update"
                    ? "Update runtime"
                    : "Reinstall"}
            </Button>
            <Button variant="ghost" icon={<ArrowsClockwiseIcon size={13} />} onClick={() => void refreshStatus()}>
              Re-check
            </Button>
            {status && !status.stale && !status.appBehind && status.installed && (
              <span className="text-[12px] text-maestro-muted">Up to date — nothing to do.</span>
            )}
          </div>

          {outcome?.kind === "install" && <InstallReportCard report={outcome.report} />}
          {outcome?.kind === "uninstall" && <RemovalCard report={outcome.report} />}

          {/*
            Two removal levels, kept visibly apart. The default is the one a user reaching for
            "turn this off" means; the purge is a differently-shaped, differently-coloured control
            behind a confirmation that names its files. Collapsing them into one button — or giving
            the destructive one the same weight — is how "stop the hooks firing" becomes data loss.
          */}
          <div className="mt-2 p-4 rounded-lg border border-maestro bg-maestro-elevated flex flex-col gap-4">
            <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide">Remove</div>

            <div className="flex flex-col gap-1.5">
              <div>
                <Button
                  variant="secondary"
                  icon={<PowerIcon size={14} />}
                  loading={phase === "uninstalling"}
                  disabled={!viewedRoot || busy}
                  onClick={() => void runUninstall(false)}
                >
                  Uninstall
                </Button>
              </div>
              <p className="text-[12px] text-maestro-muted m-0">
                Unregisters the hooks and deletes the ephemeral session files, so nothing fires in a Claude session any
                more. <span className="font-mono">.claude/maestro.json</span>, the orchestrator skill and the copied
                scripts all stay — installing again switches it back on.
              </p>
            </div>

            <div className="flex flex-col gap-1.5 pt-3 border-t border-maestro">
              <div>
                <button
                  type="button"
                  disabled={!viewedRoot || busy}
                  onClick={() => void openPurge()}
                  className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg text-[13px] font-semibold border box-border transition-all duration-150 border-red-500/40 text-red-500 hover:bg-red-500/10 cursor-pointer focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                >
                  <TrashIcon size={14} />
                  <span>{phase === "purging" ? "Deleting…" : "Delete everything…"}</span>
                </button>
              </div>
              <p className="text-[12px] text-maestro-muted m-0">
                Everything above, plus the orchestrator skill, the copied scripts and{" "}
                <span className="font-mono">.claude/maestro.json</span> — your workflow graph and rule assignments. You
                will see the exact list of files before anything is deleted.{" "}
                <span className="font-mono">.claude/maestro-tasks/</span> is a separate opt-in inside that confirmation
                — purging never takes it unless you tick the box.
              </p>
            </div>
          </div>
        </div>
      </div>

      {purgePlan && (
        <PurgeDialog
          plan={purgePlan}
          busy={phase === "purging"}
          onCancel={() => setPurgePlan(null)}
          onConfirm={({ deleteMaestroTasks }) => void runUninstall(true, deleteMaestroTasks)}
        />
      )}
    </div>
  );
}
