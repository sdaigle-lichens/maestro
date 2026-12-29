import { FolderOpenIcon, WarningIcon } from "@phosphor-icons/react";
import type { InstallReport } from "../../../shared/ipc";

type SyncRecord = Pick<InstallReport["reportsSync"], "materialized" | "refreshed" | "staleCustomized">;

/**
 * The three lines one sync tier reports (materialized, refreshed, stale but customized), each only
 * when it has entries. `staleCustomized` is worded per tier, so the caller supplies its lead.
 */
function SyncLines({
  sync,
  noun,
  staleLead,
}: {
  sync: SyncRecord;
  noun: string;
  staleLead: (many: boolean) => string;
}) {
  const plural = (list: string[]) => (list.length === 1 ? "" : "s");
  const names = (list: string[]) => <span className="font-mono text-maestro-muted">{list.join(", ")}</span>;
  return (
    <>
      {sync.materialized.length > 0 && (
        <li>
          {noun}
          {plural(sync.materialized)} materialized from the global default: {names(sync.materialized)}
        </li>
      )}
      {sync.refreshed.length > 0 && (
        <li>
          {noun}
          {plural(sync.refreshed)} refreshed from a newer global default: {names(sync.refreshed)}
        </li>
      )}
      {sync.staleCustomized.length > 0 && (
        <li>
          {staleLead(sync.staleCustomized.length !== 1)} — left alone since you edited{" "}
          {sync.staleCustomized.length === 1 ? "it" : "them"}: {names(sync.staleCustomized)}
        </li>
      )}
    </>
  );
}

/**
 * What the run did to the skill settings in `maestro.json`. Seeding a list, removing the old `gates`
 * key and migrating the landing skill (`192`) happen independently, so each is worded only when done.
 */
function SkillListsLines({ seeded }: { seeded: NonNullable<InstallReport["skillListsSeeded"]> }) {
  const lists = [seeded.start_skills && "start_skills", seeded.end_skills && "end_skills"].filter(Boolean).join(", ");
  return (
    <>
      {lists && (
        <li>
          Skill lists seeded with the defaults: <span className="font-mono text-maestro-muted">{lists}</span>
          {seeded.gatesRemoved && " (a leftover gates key was removed)"}. Change them in the skill lists card on this
          page.
        </li>
      )}
      {!lists && seeded.gatesRemoved && <li>A leftover gates key was removed from .claude/maestro.json.</li>}
      {seeded.landingSkillMigrated && (
        <li>
          Removed <span className="font-mono text-maestro">{seeded.landingSkillMigrated}</span> from{" "}
          <span className="font-mono">end_skills.maestro</span>: the landing skill is now its own setting,{" "}
          <span className="font-mono">landing_skill</span>. Check it in the skill lists card on this page.
        </li>
      )}
    </>
  );
}

/** What the install did, listed file by file — the report the plan asks the action to produce. */
export default function InstallReportCard({ report }: { report: InstallReport }) {
  const { orchestratorSkill: skill, scriptsWritten, hooksAdded } = report;
  // The install refused to touch an unusable `.claude/maestro.json` and wrote nothing, so the
  // "What changed on disk" framing (and its "Nothing — already current" line) would be wrong.
  if (report.configRefusal) {
    return (
      <div role="alert" className="flex flex-col gap-2 p-4 rounded-lg border border-red-500/40 bg-red-500/10">
        <div className="flex items-center gap-2 text-[11px] font-semibold text-red-500 uppercase tracking-wide">
          <WarningIcon size={14} className="shrink-0" /> Install refused — nothing was changed
        </div>
        <p className="text-[12px] text-maestro m-0">{report.configRefusal.message}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide">What changed on disk</div>
      {report.unchanged ? (
        <p className="text-[12px] text-maestro-muted m-0">
          Nothing — this project already has the runtime the app ships.
        </p>
      ) : (
        <ul className="list-none p-0 m-0 flex flex-col gap-1 text-[12px] text-maestro-muted">
          {skill.action !== "unchanged" && (
            <li>
              Orchestrator skill:{" "}
              <span className="text-maestro">
                {skill.action === "installed" && "installed"}
                {skill.action === "synced" && `re-synced (${skill.regions.join(", ")})`}
                {skill.action === "migrated" && "replaced — it predates Maestro's managed regions"}
              </span>
              {skill.backup && (
                <>
                  {" "}
                  <button
                    type="button"
                    onClick={() => void window.maestro.shell.reveal(skill.backup!)}
                    className="inline-flex items-center gap-1 text-maestro-primary underline cursor-pointer bg-transparent border-0 p-0 text-[12px]"
                  >
                    <FolderOpenIcon size={11} /> show the backup
                  </button>
                </>
              )}
            </li>
          )}
          {scriptsWritten.length > 0 && (
            <li>
              {scriptsWritten.length} runtime file{scriptsWritten.length === 1 ? "" : "s"} written:{" "}
              {/*
                A first install writes ~35 files, most of them handoff-protocol templates. Listing
                every one buries the two lines that matter (the skill, the hooks) under a wall of
                paths, so the tail is summarised instead.
              */}
              <span className="font-mono text-maestro-muted">
                {scriptsWritten.slice(0, 6).join(", ")}
                {scriptsWritten.length > 6 && ` and ${scriptsWritten.length - 6} more`}
              </span>
            </li>
          )}
          {hooksAdded.length > 0 && (
            <li>
              {hooksAdded.length} hook{hooksAdded.length === 1 ? "" : "s"} registered in{" "}
              <span className="font-mono text-maestro">.claude/settings.json</span>:{" "}
              <span className="font-mono text-maestro-muted">{hooksAdded.join(", ")}</span>
            </li>
          )}
          {(report.hooksMigrated?.length ?? 0) > 0 && (
            <li>
              {report.hooksMigrated!.length} hook{report.hooksMigrated!.length === 1 ? "" : "s"} removed from the
              project&rsquo;s settings: the maestro plugin runs {report.hooksMigrated!.length === 1 ? "it" : "them"}{" "}
              now.
            </li>
          )}
          {report.gitignoreUpdated && <li>Session files added to the repo&rsquo;s .gitignore.</li>}
          <SyncLines sync={report.reportsSync} noun="Report" staleLead={() => "Stale but customized"} />
          {/*
            The same three lines one tier over (`033`/`034`). Entries are `"<sender>/<receiver>"`
            handoff ids rather than agent names, and a wired route with no template at any tier
            appears in NO bucket — nothing was written, so there is nothing to report.
          */}
          <SyncLines
            sync={report.handoffsSync}
            noun="Handoff protocol"
            staleLead={(many) => `Handoff protocol${many ? "s" : ""} stale but customized`}
          />
          {report.skillListsSeeded && <SkillListsLines seeded={report.skillListsSeeded} />}
        </ul>
      )}
      {/*
        Duplicate-agent-type collisions (`041`) — never auto-repaired, so this is a report, not a
        change, and it must render even when nothing else did (`report.unchanged`): the runtime can
        be current while a hand-edited config still carries the collision. Kept out of the `ul`
        above and its `unchanged` gate for that reason.
      */}
      {/*
        `290`: whether the hooks run from the protected plugin or from `.claude/scripts`, which a sandboxed
        session can replace. Shown even when nothing changed: it is the install's security state, not a change.
      */}
      {report.hooksProtected !== undefined && (
        <p className={`text-[12px] m-0 ${report.hooksProtected ? "text-maestro-muted" : "text-amber-500"}`}>
          {report.hooksProtected
            ? "Hooks are protected: the installed maestro plugin runs them from its own folder."
            : `Hooks are not protected: they run from .claude/scripts, which a sandboxed session can replace (${report.hooksWhy ?? "no protected maestro plugin"}).`}
        </p>
      )}
      {/*
        `432`: the secret scan's own lines (installed, refreshed, skipped with its reason, still installed while
        off with the removal command, the first scan's findings). Shown even when nothing changed.
      */}
      {(report.secretScan?.lines.length ?? 0) > 0 && (
        <ul className="list-none p-0 m-0 flex flex-col gap-1 text-[12px]">
          {report.secretScan!.lines.map((line, i) => (
            <li
              key={i}
              className={`break-words ${
                report.secretScan!.state === "skipped" ||
                report.secretScan!.state === "off-installed" ||
                (report.secretScan!.findings?.length ?? 0) > 0
                  ? "text-amber-500"
                  : "text-maestro-muted"
              }`}
            >
              {line}
            </li>
          ))}
        </ul>
      )}
      {(report.oldFormWorktrees?.length ?? 0) > 0 && (
        <p className="text-[12px] m-0 text-amber-500">
          Task worktrees still on the old hook form until updated: {report.oldFormWorktrees!.join(", ")}
        </p>
      )}
      {report.configIssues.length > 0 && (
        <ul className="list-none p-0 m-0 flex flex-col gap-1 text-[12px]">
          {report.configIssues.map((issue, i) => (
            <li key={i} className="text-amber-500">
              {issue.detail}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
