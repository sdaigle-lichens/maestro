// The landing result of a task (`192`): the one record, per task, in the task tracker
// (`status.json` → `landing`), of what became of its branch. Only the task-status command writes it
// (`merge`, `land-result`, `mark-merged`); both cascade twins carry it through every rebuild.
//
// Pure, no imports: the tracker, the epic views and the tracker's three-way merge all read it.

export type LandingRecord =
  | { result: "merged"; sha?: string; at: string }
  | { result: "pr-opened"; url: string; head: string; at: string }
  | { result: "refused"; reason: string; at: string };

const text = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

/** `value` as a landing record, or `null` for anything else (a hand edit, an unknown result). */
export function parseLandingRecord(value: unknown): LandingRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const at = typeof v.at === "string" ? v.at : "";
  if (v.result === "merged") return { result: "merged", ...(text(v.sha) ? { sha: v.sha } : {}), at };
  if (v.result === "pr-opened" && text(v.url))
    return { result: "pr-opened", url: v.url, head: typeof v.head === "string" ? v.head : "", at };
  if (v.result === "refused") return { result: "refused", reason: typeof v.reason === "string" ? v.reason : "", at };
  return null;
}

/** One line for `ready` and `show`: the result, what identifies it, and when. */
export function formatLandingRecord(record: LandingRecord): string {
  const when = record.at ? ` (${record.at})` : "";
  if (record.result === "merged") return `merged${record.sha ? ` ${record.sha.slice(0, 12)}` : ""}${when}`;
  if (record.result === "pr-opened")
    return `pr-opened ${record.url}${record.head ? ` head ${record.head.slice(0, 12)}` : ""}${when}`;
  return `refused ${record.reason}${when}`;
}

/** The later of two raw tracker records by `at` (ISO 8601 sorts as text); `a` on a tie. */
export function newestLanding(a: unknown, b: unknown): unknown {
  const x = parseLandingRecord(a);
  const y = parseLandingRecord(b);
  if (!x) return y ? b : (a ?? b);
  if (!y) return a;
  return y.at > x.at ? b : a;
}
