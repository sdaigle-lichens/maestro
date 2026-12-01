import { DEFAULT_PR_SKILL, prSkillChoices } from "../utils/landing-skill";
import { useSkillRefs } from "../utils/skill-ref-context";
import SkillRefMark from "./skill-ref-mark";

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
  known: Set<string>;
  busy: boolean;
  onChange: (next: string) => void;
}) {
  const { find } = useSkillRefs();
  return (
    <div data-testid="pr-skill" className="flex flex-col gap-1.5">
      <div className="text-[12px] font-semibold text-maestro">Pull request skill</div>
      <p className="text-[12px] text-maestro-muted m-0">
        The skill the <span className="font-mono">land-the-task-with-pr</span> landing skill opens the pull request
        with, given the default branch as its base. Defaults to <span className="font-mono">{DEFAULT_PR_SKILL}</span>{" "}
        (the git plugin).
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
        {find(value) ? (
          <SkillRefMark id={value} />
        ) : (
          !known.has(value) && <span className="text-[11px] text-amber-500">not found</span>
        )}
      </div>
    </div>
  );
}
