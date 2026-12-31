import { landingSkillChoices } from "../utils/landing-skill";
import { SkillMissingMark } from "./skill-ref-mark";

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
  known: Set<string> | null;
  busy: boolean;
  onChange: (next: string | null) => void;
}) {
  return (
    <div data-testid="landing-skill" className="flex flex-col gap-1.5">
      <div className="text-[12px] font-semibold text-maestro">Landing skill</div>
      <p className="text-[12px] text-maestro-muted m-0">Lands a finished task, after the end skills.</p>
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
        {value && <SkillMissingMark id={value} known={known} />}
      </div>
    </div>
  );
}
