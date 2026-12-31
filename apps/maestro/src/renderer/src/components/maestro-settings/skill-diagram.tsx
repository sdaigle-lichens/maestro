import type { ReactNode } from "react";
import { SkillMissingMark } from "../skill-ref-mark";

/** A step with no `skills` has nothing to choose: it is drawn greyed out and is not a control. */
export interface DiagramStep<K extends string> {
  label: string;
  skills?: {
    key: K;
    /** The skills the step runs now, in order. */
    ids: string[];
    /** Set when the current settings never run this step; it stays editable. */
    unused?: boolean;
  };
}

/** The workflows page's edge: its colour and width, pointing down to the next step. */
function Arrow() {
  return (
    <svg aria-hidden width="10" height="16" viewBox="0 0 10 16" className="block mx-auto text-slate-400">
      <path d="M5 0v14M1.5 10.5 5 14l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function SkillStep<K extends string>({
  label,
  skills,
  selected,
  known,
  panelId,
  onSelect,
}: {
  label: string;
  skills: NonNullable<DiagramStep<K>["skills"]>;
  selected: boolean;
  known: Set<string> | null;
  panelId: string;
  onSelect: () => void;
}) {
  const { key, ids, unused } = skills;
  return (
    <button
      type="button"
      data-testid={`skill-step-${key}`}
      aria-pressed={selected}
      aria-controls={selected ? panelId : undefined}
      onClick={onSelect}
      className={`w-full px-2.5 py-2 flex flex-col gap-1 text-left rounded-lg border-2 shadow-sm bg-violet-50 text-violet-900 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-1 ${
        selected ? "border-violet-500" : "border-violet-300 hover:border-violet-400"
      } ${unused ? "border-dashed" : ""}`}
    >
      <span className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-violet-800">
        {label}
        {unused && (
          <span className="shrink-0 px-1.5 rounded-full border border-dashed border-violet-300 text-[10px] font-normal normal-case tracking-normal text-violet-700">
            not in use
          </span>
        )}
      </span>
      {ids.length === 0 ? (
        <span className="text-[11px] italic text-violet-700">No skills</span>
      ) : (
        ids.map((id, i) => (
          <span key={id} className="flex flex-wrap items-baseline gap-x-1 text-[11px] font-mono">
            {ids.length > 1 && <span className="text-violet-700">{i + 1}.</span>}
            <span className="min-w-0 break-all">{id}</span>
            <SkillMissingMark id={id} known={known} />
          </span>
        ))
      )}
    </button>
  );
}

/**
 * One run drawn as its fixed steps, top to bottom, in the workflows page's node colours. The user picks
 * the skills of a step, never the steps. Plain elements rather than the workflows canvas, so it cannot pan
 * or zoom away; the selected step's picker (`children`) sits beside it, and under it in a narrow window.
 */
export default function SkillDiagram<K extends string>({
  id,
  title,
  steps,
  selected,
  known,
  onSelect,
  children,
}: {
  id: string;
  title: string;
  steps: DiagramStep<K>[];
  selected: K | null;
  known: Set<string> | null;
  onSelect: (key: K) => void;
  children: ReactNode;
}) {
  const panelId = `${id}-picker`;
  const open = steps.find((s) => s.skills && s.skills.key === selected);
  return (
    <section data-testid={id} aria-label={title} className="flex flex-col gap-2 pt-3 border-t border-maestro">
      <h2 className="m-0 font-mono text-[12px] font-semibold text-maestro">{title}</h2>
      <div className="flex flex-wrap items-start gap-4">
        <ol className="list-none p-0 m-0 w-60 max-w-full shrink-0">
          {steps.map((step, i) => (
            <li key={step.label}>
              {i > 0 && <Arrow />}
              {step.skills ? (
                <SkillStep
                  label={step.label}
                  skills={step.skills}
                  selected={step === open}
                  known={known}
                  panelId={panelId}
                  onSelect={() => step.skills && onSelect(step.skills.key)}
                />
              ) : (
                <div className="px-2.5 py-1.5 rounded-lg border-2 border-maestro text-[12px] text-maestro-muted opacity-70">
                  {step.label}
                </div>
              )}
            </li>
          ))}
        </ol>
        {open && (
          <div
            id={panelId}
            role="region"
            aria-label={`${title}: ${open.label}`}
            className="flex-1 min-w-[260px] p-3 rounded-lg border border-maestro bg-maestro"
          >
            {children}
          </div>
        )}
      </div>
    </section>
  );
}
