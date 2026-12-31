import { useState } from "react";
import { ArrowsClockwiseIcon, InfoIcon, WarningIcon, XIcon } from "@phosphor-icons/react";
import { useSkillRefs } from "../utils/skill-ref-context";
import { summarizeGroupDangling } from "../utils/group-dangling";
import type { UnavailableReason } from "../utils/maestro";

/** Human wording for why a referenced skill does not resolve (`091`). */
export const SKILL_REF_REASON_LABEL: Record<UnavailableReason, string> = {
  "plugin-not-installed": "plugin not installed",
  "plugin-not-enabled": "plugin not enabled",
  "skill-not-in-plugin": "skill not in plugin",
  "skill-disabled": "switched off in settings",
  "bundled-skills-disabled": "built-in skills disabled",
  "not-found": "not found",
};

/**
 * A small amber label shown beside a skill id when it is in the dangling report; renders nothing
 * for a skill that resolves. Matched by id, so one report entry marks every place the id appears.
 * Advisory only — it never disables or removes anything.
 */
export default function SkillRefMark({ id, className = "" }: { id: string; className?: string }) {
  const { find } = useSkillRefs();
  const ref = find(id);
  if (!ref) return null;
  const label = SKILL_REF_REASON_LABEL[ref.reason];
  return (
    <span
      data-testid="skill-ref-mark"
      data-reason={ref.reason}
      title={`${id}: ${label}. Referenced in ${ref.where.join(", ")}`}
      className={`inline-flex items-center gap-0.5 shrink-0 text-[10px] font-sans text-amber-600 ${className}`}
    >
      <WarningIcon size={10} weight="fill" />
      {label}
    </span>
  );
}

/**
 * The mark beside a skill a settings list names: the dangling report's reason when it has one, else
 * "not found" when the id is not among the `known` skills. `known` is null while those are not read yet.
 */
export function SkillMissingMark({ id, known }: { id: string; known: Set<string> | null }) {
  const { find } = useSkillRefs();
  if (find(id)) return <SkillRefMark id={id} />;
  if (!known || known.has(id)) return null;
  return <span className="text-[11px] text-amber-600">not found</span>;
}

/**
 * Header indicator for a COLLAPSED plugin group: the count of dangling skills inside it, plus the
 * reason when they all share one. Renders nothing when none are dangling. The group shows it only
 * while closed — open, the per-skill `SkillRefMark`s take over.
 */
export function GroupDanglingIndicator({ ids }: { ids: readonly string[] }) {
  const { find } = useSkillRefs();
  const { count, reason } = summarizeGroupDangling(ids, find);
  if (count === 0) return null;
  const label = reason ? SKILL_REF_REASON_LABEL[reason] : undefined;
  return (
    <span
      data-testid="skill-group-dangling"
      data-count={count}
      data-reason={reason}
      title={`${count} skill${count === 1 ? "" : "s"} in this group can't be resolved${label ? `: ${label}` : ""}`}
      className="inline-flex items-center gap-0.5 shrink-0 text-[10px] font-sans normal-case font-normal tracking-normal text-amber-600"
    >
      <WarningIcon size={10} weight="fill" />
      {count}
      {label ? ` ${label}` : ""}
    </span>
  );
}

/**
 * A small always-visible "Recheck skills" control, shown whether or not the report has anything in
 * it — once the report is clean the notice is gone, and without this nothing would let the user
 * ask again after changing a plugin outside the app.
 */
export function SkillRefRecheck() {
  const { checking, recheck } = useSkillRefs();
  return (
    <button
      type="button"
      data-testid="skill-ref-recheck"
      disabled={checking}
      title="Re-read which skills and plugins are available"
      onClick={recheck}
      className="inline-flex items-center gap-1 text-[10px] normal-case font-normal tracking-normal text-maestro-muted hover:text-maestro cursor-pointer focus:outline-none disabled:opacity-60 bg-transparent border-0 p-0"
    >
      <ArrowsClockwiseIcon size={10} /> Recheck skills
    </button>
  );
}

/**
 * The dangling-skill notice, followed by the muted cannot-confirm line when the report carries one;
 * either shows without the other. Render it KEYED BY PROJECT ROOT (`key={projectRoot}`) so a project
 * switch remounts it with fresh dismissal state, like `config-issue-banner.tsx`.
 */
export function SkillRefNotice() {
  return (
    <>
      <SkillRefSuggestions />
      <SkillRefUnconfirmedNote />
    </>
  );
}

/**
 * The report's own line about plugin skills it could not check because a settings file is
 * unreadable. Nothing is known to be wrong, so it is muted rather than amber, and it is dismissed
 * on its own: closing the dangling-skill notice must not hide it, nor the reverse.
 */
function SkillRefUnconfirmedNote() {
  const { report } = useSkillRefs();
  const [dismissed, setDismissed] = useState(false);
  if (!report.unconfirmedNote || dismissed) return null;

  return (
    <div
      role="status"
      data-testid="skill-ref-unconfirmed"
      className="flex items-start gap-2 px-4 py-2 border-b border-maestro text-[12px] text-maestro-muted"
    >
      <InfoIcon size={14} className="shrink-0 mt-px" />
      <span className="flex-1 min-w-0 break-words">{report.unconfirmedNote}</span>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss"
        className="shrink-0 text-maestro-muted hover:text-maestro cursor-pointer focus:outline-none"
      >
        <XIcon size={14} />
      </button>
    </div>
  );
}

/** One dismissible, non-blocking notice listing the project-level suggestions, with a Recheck button. */
function SkillRefSuggestions() {
  const { report, checking, recheck } = useSkillRefs();
  const [dismissed, setDismissed] = useState(false);
  if (report.suggestions.length === 0 || dismissed) return null;

  return (
    <div
      role="status"
      data-testid="skill-ref-notice"
      className="flex items-start gap-2 px-4 py-2 border-b border-maestro bg-amber-500/10 text-[12px] text-maestro-muted"
    >
      <WarningIcon size={14} className="shrink-0 mt-px text-amber-500" />
      <div className="flex-1 flex flex-col gap-0.5">
        {report.suggestions.map((s, i) => (
          <span key={i}>{s}</span>
        ))}
      </div>
      <button
        type="button"
        disabled={checking}
        data-testid="skill-ref-notice-recheck"
        onClick={recheck}
        className="shrink-0 inline-flex items-center gap-1 text-maestro-muted hover:text-maestro cursor-pointer focus:outline-none disabled:opacity-60"
      >
        <ArrowsClockwiseIcon size={12} /> Recheck
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss"
        className="shrink-0 text-maestro-muted hover:text-maestro cursor-pointer focus:outline-none"
      >
        <XIcon size={14} />
      </button>
    </div>
  );
}
