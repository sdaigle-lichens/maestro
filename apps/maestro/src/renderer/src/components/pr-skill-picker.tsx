import { DEFAULT_PR_SKILL, prSkillChoices } from "../utils/landing-skill";
import { SkillMissingMark } from "./skill-ref-mark";

/** The skill `land-the-task-with-pr` opens its pull request with (`193`): one skill, never empty. */
export default function PrSkillPicker({
  value,
  available,
  known,
  busy,
  onChange,
}: {
  value: string;
  available: string[];
  known: Set<string> | null;
  busy: boolean;
  onChange: (next: string) => void;
}) {
  return (
    <div data-testid="pr-skill" className="flex flex-col gap-1.5">
      <div className="text-[12px] font-semibold text-maestro">Pull request skill</div>
      <p className="text-[12px] text-maestro-muted m-0">
        Opens the pull request when the landing skill is <span className="font-mono">land-the-task-with-pr</span>.
        Default: <span className="font-mono">{DEFAULT_PR_SKILL}</span>.
      </p>
      <div className="flex items-center gap-2">
        <select
          aria-label="Pull request skill"
          value={value}
          disabled={busy}
          onChange={(e) => onChange(e.target.value)}
          className="flex-1 min-w-0 h-7 px-2 rounded-lg border border-maestro bg-maestro text-[12px] font-mono text-maestro"
        >
          {prSkillChoices(available, value).map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <SkillMissingMark id={value} known={known} />
      </div>
    </div>
  );
}
