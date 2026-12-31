import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@repo/ui/toast";
import TopNav from "../components/top-nav";
import ManagersSection from "../components/maestro-settings/managers-section";
import Note from "../components/maestro-settings/note";
import ProjectTagsSection from "../components/maestro-settings/tags-section";
import RemoveSection from "../components/maestro-settings/remove-section";
import RuntimeSection from "../components/maestro-settings/runtime-section";
import SkillsSection from "../components/maestro-settings/skills-section";
import WorkersSection from "../components/maestro-settings/workers-section";
import { callMain, type CallResult } from "../utils/call-main";
import {
  openSection,
  parseMaestroSearch,
  visibleSections,
  type MaestroPhase,
  type MaestroSection,
} from "../utils/maestro-sections";
import { useProject } from "../utils/project-context";
import type { InstallReport, InstallStatus, UninstallReport } from "../../../shared/ipc";

export const Route = createFileRoute("/maestro")({
  component: MaestroSettingsPage,
  validateSearch: parseMaestroSearch,
});

/** The last thing that ran: an install reports in Runtime, a removal in Remove. */
type Outcome = { kind: "install"; report: InstallReport } | { kind: "uninstall"; report: UninstallReport };

/**
 * The open project's Maestro settings: a sidebar of sections, one shown at a time, the open one in the
 * route's search. This is the project's landing page (opening one from `/` comes straight here), so it
 * always shows the app's CURRENT project, with no project picker of its own.
 *
 * This file holds the layout and what several sections share: the install status, the run in progress and
 * its report. Everything else is in `components/maestro-settings/`, one module per section.
 *
 * Every visible section stays mounted, the closed ones under `hidden`, so text typed in a card and not
 * saved survives a switch. Each card is keyed by the project, so it resets when that changes.
 */
function MaestroSettingsPage() {
  const { current } = useProject();
  const viewedRoot = current?.root ?? null;
  const navigate = useNavigate();
  const { section: asked } = Route.useSearch();
  const [status, setStatus] = useState<InstallStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [phase, setPhase] = useState<MaestroPhase>("idle");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  /**
   * `058`: the categories offered right after a first install that seeded some but didn't record
   * others, because the catalog had never held them. Set once from `configSeeded.uncatalogedProjectTags`
   * and cleared on accept/dismiss — never re-derived, never re-shown on a later status check.
   */
  const [tagOffer, setTagOffer] = useState<string[] | null>(null);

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

  /** The project this page shows right now, null once it is closed: an install can outlive both. */
  const shownRoot = useRef<string | null>(null);
  useEffect(() => {
    shownRoot.current = viewedRoot;
    return () => {
      shownRoot.current = null;
    };
  }, [viewedRoot]);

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
      if (uncataloged.length > 0 && shownRoot.current === viewedRoot) {
        setTagOffer(uncataloged);
        // The offer shows only this once, so open its section rather than wait to be found.
        void navigate({ to: "/maestro", search: { section: "project-tags" } });
      }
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

  const uninstall = async (purge: boolean, deleteMaestroTasks: boolean): Promise<boolean> => {
    setPhase(purge ? "purging" : "uninstalling");
    setOutcome(null);
    setTagOffer(null);
    try {
      const res: CallResult<UninstallReport> = await callMain(() =>
        window.maestro.install.uninstall({ purge, deleteMaestroTasks }, viewedRoot ?? undefined)
      );
      if (!res.ok) {
        toast(<>Could not uninstall: {res.error}</>, { variant: "error" });
        return false;
      }
      setStatus(res.value.status);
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
      return true;
    } finally {
      setPhase("idle");
    }
  };

  const sections = visibleSections(!!status?.installed);
  const open = openSection(asked, !!status?.installed);

  const scroller = useRef<HTMLElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [open]);

  /** What a section wants the user to know while another one is open. */
  const attention: Partial<Record<MaestroSection, string>> = {};
  if (statusError || status?.settingsUnreadable || status?.appBehind) attention.runtime = "needs attention";
  else if (status?.installed && status.stale) attention.runtime = "update available";
  if (tagOffer) attention["project-tags"] = "new categories to review";

  const shared = { status, viewedRoot };
  const body: Record<MaestroSection, React.ReactNode> = {
    runtime: (
      <RuntimeSection
        {...shared}
        statusError={statusError}
        phase={phase}
        report={outcome?.kind === "install" ? outcome.report : null}
        onInstall={() => void run()}
        onRecheck={() => void refreshStatus()}
      />
    ),
    "project-tags": <ProjectTagsSection {...shared} offer={tagOffer} onOfferDone={() => setTagOffer(null)} />,
    skills: <SkillsSection {...shared} />,
    managers: <ManagersSection {...shared} />,
    workers: <WorkersSection {...shared} />,
    remove: (
      <RemoveSection
        key={viewedRoot}
        viewedRoot={viewedRoot}
        phase={phase}
        report={outcome?.kind === "uninstall" ? outcome.report : null}
        onUninstall={uninstall}
      />
    ),
  };

  return (
    <div className="w-full h-screen bg-maestro font-sans text-maestro overflow-hidden flex flex-col">
      <TopNav />

      {!viewedRoot ? (
        <div className="w-full max-w-3xl mx-auto p-8">
          <Note variant="warn">No project is open. Choose one from the top bar first.</Note>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex">
          <nav
            aria-label="Maestro settings"
            className="w-48 shrink-0 overflow-y-auto p-3 flex flex-col gap-0.5 border-r border-maestro"
          >
            {sections.map(({ id, label }) => (
              <Link
                key={id}
                to="/maestro"
                search={{ section: id }}
                aria-current={id === open ? "page" : undefined}
                className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[13px] no-underline transition-colors ${
                  id === open
                    ? "bg-maestro-elevated font-semibold text-maestro"
                    : "text-maestro-muted hover:bg-maestro-elevated hover:text-maestro"
                }`}
              >
                {label}
                {attention[id] && (
                  <span title={attention[id]} className="w-2 h-2 shrink-0 rounded-full bg-amber-500">
                    <span className="sr-only">({attention[id]})</span>
                  </span>
                )}
              </Link>
            ))}
          </nav>

          <main ref={scroller} className="flex-1 min-w-0 overflow-y-auto">
            {sections.map(({ id, label }) => (
              // `hidden` sits on its own element: a display class beside it would show the section again.
              <div key={id} hidden={id !== open} data-testid={`maestro-section-${id}`}>
                <div className="max-w-3xl mx-auto p-8 flex flex-col gap-4">
                  <h1 className="text-[15px] font-semibold m-0">{label}</h1>
                  {body[id]}
                </div>
              </div>
            ))}
          </main>
        </div>
      )}
    </div>
  );
}
