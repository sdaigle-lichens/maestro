import { useEffect, useState } from "react";
import Button from "@repo/ui/button";
import { toast } from "@repo/ui/toast";
import { PowerIcon, TrashIcon, WarningIcon } from "@phosphor-icons/react";
import { callMain } from "../../utils/call-main";
import type { MaestroPhase } from "../../utils/maestro-sections";
import type { UninstallPlan, UninstallReport } from "../../../../shared/ipc";

/** What the uninstall took — and, just as importantly, what it left. */
function RemovalCard({ report }: { report: UninstallReport }) {
  // Own frame, not SettingsCard: a one-off report with no slice, laid out tighter (gap-2, no icon).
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
          {(report.secretScanLines ?? []).map((line, i) => (
            <li key={`scan-${i}`} className="break-words">
              {line}
            </li>
          ))}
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
 * `432`: the plain Uninstall's confirmation, shown only when Maestro's secret scan hook is installed: it is
 * removed for the whole repository (every worktree of the clone), so the files are named first.
 */
function ScanUninstallDialog({
  files,
  busy,
  onCancel,
  onConfirm,
}: {
  files: string[];
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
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
        <div className="text-[13px] font-semibold text-maestro">Uninstall Maestro from this project</div>
        <p className="text-[12px] text-maestro-muted m-0">
          This also removes Maestro&rsquo;s pre-commit secret scan for the whole repository, every worktree included. A
          hook of your own and the scan&rsquo;s allowlist are kept; your maestro.json is kept.
        </p>
        <ul className="list-none p-2 m-0 flex flex-col rounded-lg border border-maestro bg-maestro-elevated">
          {files.map((file) => (
            <li key={file} className="font-mono text-[11px] leading-5 break-all text-maestro-muted">
              {file}
            </li>
          ))}
        </ul>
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
            onClick={onConfirm}
            className="px-3 py-1.5 text-[12px] rounded-lg bg-maestro-elevated border border-maestro text-maestro hover:bg-maestro cursor-pointer focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
          >
            Uninstall
          </button>
        </div>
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
        {plan.secretScanFiles.length > 0 && (
          <div className="flex flex-col gap-1 px-3 py-2 rounded-lg text-[12px] bg-amber-500/10 text-maestro-muted">
            <span>
              Maestro's pre-commit secret scan is removed for the whole repository, every worktree included (plain{" "}
              <b>Uninstall</b> removes it too). A hook of your own and the scan's allowlist are kept:
            </span>
            {plan.secretScanFiles.map((file) => (
              <span key={file} className="font-mono text-maestro break-all">
                {file}
              </span>
            ))}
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
 * Two removal levels, kept visibly apart. The default is the one a user reaching for "turn this off"
 * means; the purge is a differently-shaped, differently-coloured control behind a confirmation that
 * names its files. Collapsing them into one button, or giving the destructive one the same weight, is
 * how "stop the hooks firing" becomes data loss.
 */
export default function RemoveSection({
  viewedRoot,
  phase,
  report,
  onUninstall,
}: {
  viewedRoot: string | null;
  phase: MaestroPhase;
  /** The last removal's report, until the next run or project. */
  report: UninstallReport | null;
  /** Runs the removal; resolves to whether main accepted it. */
  onUninstall: (purge: boolean, deleteMaestroTasks: boolean) => Promise<boolean>;
}) {
  /** Non-null while the purge confirmation is open, and it is the only way to reach a purge. */
  const [purgePlan, setPurgePlan] = useState<UninstallPlan | null>(null);
  const [scanPlan, setScanPlan] = useState<UninstallPlan | null>(null);
  const busy = phase !== "idle";

  const runUninstall = async (purge: boolean, deleteMaestroTasks = false) => {
    if (await onUninstall(purge, deleteMaestroTasks)) setPurgePlan(null);
  };

  /**
   * Plain Uninstall. `432`: when Maestro's secret scan hook is installed, it goes too, for the whole
   * repository, so the user sees the files first; otherwise it runs straight away, as before.
   */
  const startUninstall = async () => {
    const res = await callMain(() => window.maestro.install.uninstallPlan(viewedRoot ?? undefined));
    if (res.ok && res.value.secretScanFiles.length > 0) {
      setScanPlan(res.value);
      return;
    }
    await runUninstall(false);
  };

  /** Fetch the plan, then open the confirmation: the dialog never renders an unnamed file list. */
  const openPurge = async () => {
    const res = await callMain(() => window.maestro.install.uninstallPlan(viewedRoot ?? undefined));
    if (!res.ok) {
      toast(<>Could not work out what to delete: {res.error}</>, { variant: "error" });
      return;
    }
    // The dialog is also how the maestro-tasks opt-in is offered, so it still has to open when
    // purgeFiles is empty but the task queue isn't; otherwise that queue has no route to deletion.
    const hasTasks = res.value.maestroTasks.files.length > 0 || res.value.maestroTasks.hasStatusJson;
    if (res.value.purgeFiles.length === 0 && !hasTasks && res.value.secretScanFiles.length === 0) {
      toast(<>No Maestro files to delete — this project has none left.</>);
      return;
    }
    setPurgePlan(res.value);
  };

  return (
    <>
      <div className="p-4 rounded-lg border border-maestro bg-maestro-elevated flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <div>
            <Button
              variant="secondary"
              icon={<PowerIcon size={14} />}
              loading={phase === "uninstalling"}
              disabled={!viewedRoot || busy}
              onClick={() => void startUninstall()}
            >
              Uninstall
            </Button>
          </div>
          <p className="text-[12px] text-maestro-muted m-0">
            Unregisters the hooks and deletes the ephemeral session files, so nothing fires in a Claude session any
            more. <span className="font-mono">.claude/maestro.json</span>, the orchestrator skill and the copied scripts
            all stay — installing again switches it back on.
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
            <span className="font-mono">.claude/maestro.json</span> — your workflow graph and rule assignments. You will
            see the exact list of files before anything is deleted.{" "}
            <span className="font-mono">.claude/maestro-tasks/</span> is a separate opt-in inside that confirmation —
            purging never takes it unless you tick the box.
          </p>
        </div>
      </div>

      {report && <RemovalCard report={report} />}

      {purgePlan && (
        <PurgeDialog
          plan={purgePlan}
          busy={phase === "purging"}
          onCancel={() => setPurgePlan(null)}
          onConfirm={({ deleteMaestroTasks }) => void runUninstall(true, deleteMaestroTasks)}
        />
      )}
      {scanPlan && (
        <ScanUninstallDialog
          files={scanPlan.secretScanFiles}
          busy={phase === "uninstalling"}
          onCancel={() => setScanPlan(null)}
          onConfirm={() => {
            setScanPlan(null);
            void runUninstall(false);
          }}
        />
      )}
    </>
  );
}
