import { landingSkillChoices } from "../utils/landing-skill";
import { useSkillRefs } from "../utils/skill-ref-context";
import SkillRefMark from "./skill-ref-mark";

/** The one landing skill (`192`): a single-choice dropdown, "None" included. */
export default function LandingSkillPicker({
  value,
  available,
  known,
  busy,
  onChange,
}: {
  value: string | null;
  available: string[];
  known: Set<string>;
  busy: boolean;
  onChange: (next: string | null) => void;
}) {
  const { find } = useSkillRefs();
  return (
    <div data-testid="landing-skill" className="flex flex-col gap-1.5">
      <div className="text-[12px] font-semibold text-maestro">Landing skill</div>
      <p className="text-[12px] text-maestro-muted m-0">
        The one skill that lands a finished task, run after the Maestro end skills. None runs no landing skill.
      </p>
      <div className="flex items-center gap-2">
        <select
          aria-label="Landing skill"
          value={value ?? ""}
          disabled={busy}
          onChange={(e) => onChange(e.target.value || null)}
          className="flex-1 min-w-0 h-7 px-2 rounded-lg border border-maestro bg-maestro text-[12px] font-mono text-maestro"
        >
          <option value="">None</option>
          {landingSkillChoices(available, value).map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        {value &&
          (find(value) ? (
            <SkillRefMark id={value} />
          ) : (
            !known.has(value) && <span className="text-[11px] text-amber-500">not found</span>
          ))}
      </div>
    </div>
  );
}
