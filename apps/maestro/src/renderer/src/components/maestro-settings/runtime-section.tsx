import Button from "@repo/ui/button";
import CopyableText from "@repo/ui/copyable-text";
import { ArrowsClockwiseIcon, CheckCircleIcon, DownloadSimpleIcon, WarningCircleIcon } from "@phosphor-icons/react";
import type { MaestroPhase, MaestroSectionProps } from "../../utils/maestro-sections";
import { RUNTIME_LINE, UPDATE_COMMAND, runtimeProblems, runtimeState } from "../../utils/runtime-status";
import InstallReportCard from "../install-report-card";
import Note from "./note";
import type { InstallReport, InstallStatus } from "../../../../shared/ipc";

/** The one line, with the details under it only when something is wrong. */
function StatusLine({ status, action }: { status: InstallStatus | null; action: React.ReactNode }) {
  const state = status && runtimeState(status);
  const problems = status ? runtimeProblems(status) : [];
  return (
    <div className="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="flex flex-wrap items-center gap-2">
        <div role="status" className="flex items-center gap-2 mr-auto text-[13px] font-semibold text-maestro">
          {state === "current" ? (
            <CheckCircleIcon size={16} weight="fill" className="shrink-0 text-maestro-success" />
          ) : (
            state && <WarningCircleIcon size={16} weight="fill" className="shrink-0 text-amber-500" />
          )}
          {state ? RUNTIME_LINE[state] : "Checking…"}
        </div>
        {action}
      </div>
      {state === "update" && (
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-maestro-muted">
          Or run this in a Claude Code session:
          <CopyableText
            text={UPDATE_COMMAND}
            className="px-1.5 py-0.5 rounded border border-maestro bg-maestro font-mono text-maestro"
          >
            {UPDATE_COMMAND}
          </CopyableText>
        </div>
      )}
      {problems.length > 0 && (
        <ul data-testid="runtime-problems" className="m-0 pl-4 list-disc text-[12px] text-maestro-muted">
          {problems.map((problem) => (
            <li key={problem} className="break-words">
              {problem}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Whether the project's runtime is current, and the one button that installs, updates or reinstalls it. */
export default function RuntimeSection({
  status,
  statusError,
  viewedRoot,
  phase,
  report,
  onInstall,
  onRecheck,
}: MaestroSectionProps & {
  statusError: string | null;
  phase: MaestroPhase;
  /** The last install's report, until the next run or project. */
  report: InstallReport | null;
  onInstall: () => void;
  onRecheck: () => void;
}) {
  const action = !status || !status.installed ? "install" : status.stale ? "update" : "reinstall";
  const checking = !status && !statusError;
  const actions = (
    <>
      <Button
        variant={action === "reinstall" ? "secondary" : "primary"}
        icon={action === "update" ? <ArrowsClockwiseIcon size={14} /> : <DownloadSimpleIcon size={14} />}
        loading={phase === "installing"}
        disabled={!viewedRoot || checking || phase !== "idle" || !!status?.appBehind}
        onClick={onInstall}
      >
        {phase === "installing"
          ? "Installing…"
          : action === "install"
            ? "Install"
            : action === "update"
              ? "Update"
              : "Reinstall"}
      </Button>
      <Button variant="ghost" icon={<ArrowsClockwiseIcon size={13} />} onClick={onRecheck}>
        Re-check
      </Button>
    </>
  );

  return (
    <>
      {statusError && <Note variant="error">Could not read the install status: {statusError}</Note>}

      {status?.settingsUnreadable && (
        <Note variant="error">
          <span className="font-mono">.claude/settings.json</span> is not valid JSON. Installing would overwrite it, so
          nothing will be written until you fix or move that file — then press the button again.
        </Note>
      )}

      {status?.appBehind && (
        <Note variant="warn">
          This project&rsquo;s runtime (<span className="font-mono">{status.appBehind.projectVersion}</span>) is newer
          than the one this app ships (<span className="font-mono">{status.appBehind.shippedVersion}</span>), so the app
          is the one out of date. Update the Maestro app; reinstalling from here would replace the project&rsquo;s
          runtime with the older one.
        </Note>
      )}

      {statusError ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : (
        <StatusLine status={status} action={actions} />
      )}

      {report && <InstallReportCard report={report} />}
    </>
  );
}
