import { useState } from "react";
import Button from "@repo/ui/button";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, XIcon } from "@phosphor-icons/react";
import { bareSkillName } from "../../utils/landing-skill";
import { SkillMissingMark } from "../skill-ref-mark";

/** One ordered picker: the chosen skills with reorder/remove, and a select of the rest to add. */
export default function SkillListPicker({
  testId,
  label,
  blurb,
  ids,
  available,
  known,
  busy,
  onChange,
}: {
  testId: string;
  label: string;
  blurb: React.ReactNode;
  ids: string[];
  available: string[];
  known: Set<string> | null;
  busy: boolean;
  onChange: (next: string[]) => void;
}) {
  const [pick, setPick] = useState("");
  const chosen = new Set(ids.map(bareSkillName));
  const choices = available.filter((a) => !chosen.has(bareSkillName(a)));
  const move = (i: number, by: -1 | 1) => {
    const next = [...ids];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  const btn =
    "inline-flex items-center justify-center w-6 h-6 rounded border border-maestro text-maestro-muted hover:text-maestro cursor-pointer bg-transparent disabled:opacity-40 disabled:cursor-not-allowed";
  return (
    <div data-testid={testId} className="flex flex-col gap-1.5">
      <div className="text-[12px] font-semibold text-maestro">{label}</div>
      <p className="text-[12px] text-maestro-muted m-0">{blurb}</p>
      {ids.length === 0 ? (
        <p className="text-[12px] text-maestro-muted m-0 italic">No skills — nothing runs here.</p>
      ) : (
        <ol className="list-none p-0 m-0 flex flex-col gap-1">
          {ids.map((id, i) => (
            <li
              key={id}
              data-testid={`${testId}-item`}
              className="flex items-center gap-2 px-2 py-1 rounded-lg border border-maestro bg-maestro"
            >
              <span className="text-[11px] text-maestro-muted w-4">{i + 1}.</span>
              <span className="font-mono text-[12px] text-maestro flex-1 min-w-0 truncate">{id}</span>
              <SkillMissingMark id={id} known={known} />
              <button
                type="button"
                aria-label={`Move ${id} up`}
                disabled={busy || i === 0}
                onClick={() => move(i, -1)}
                className={btn}
              >
                <ArrowUpIcon size={12} />
              </button>
              <button
                type="button"
                aria-label={`Move ${id} down`}
                disabled={busy || i === ids.length - 1}
                onClick={() => move(i, 1)}
                className={btn}
              >
                <ArrowDownIcon size={12} />
              </button>
              <button
                type="button"
                aria-label={`Remove ${id}`}
                disabled={busy}
                onClick={() => onChange(ids.filter((x) => x !== id))}
                className={btn}
              >
                <XIcon size={12} />
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="flex items-center gap-2">
        <select
          aria-label={`Add a skill to ${label}`}
          value={pick}
          disabled={busy || choices.length === 0}
          onChange={(e) => setPick(e.target.value)}
          className="flex-1 min-w-0 h-7 px-2 rounded-lg border border-maestro bg-maestro text-[12px] font-mono text-maestro"
        >
          <option value="">{choices.length === 0 ? "No more skills to add" : "Choose a skill…"}</option>
          {choices.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <Button
          variant="secondary"
          icon={<PlusIcon size={12} />}
          disabled={busy || !pick}
          onClick={() => {
            onChange([...ids, pick]);
            setPick("");
          }}
        >
          Add
        </Button>
      </div>
    </div>
  );
}
