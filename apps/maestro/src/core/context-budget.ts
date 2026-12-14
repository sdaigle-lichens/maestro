// Keeping a subagent's starting context under Claude Code's hook-output cap (`300`).
//
// Claude Code's hooks page (https://code.claude.com/docs/en/hooks, "Hook input and output > JSON
// output", read 2026-12-14) caps a hook's `additionalContext` at 10,000 characters, measured per
// field. Longer output is saved to a file and replaced by its path plus a 2,000-character preview,
// and Claude is never told to read that file. A host worker's sandboxed shell cannot read it either,
// so an agent that got the preview lost its HANDOFF labels (task 291).
//
// `fitContext` takes the hook's parts in order, each with a tier, and returns the text to emit:
//   - `required` parts always stay inline (routing labels, notes, warnings);
//   - `spillable` parts move first, largest first, to `<spillDir>/<id>.md`;
//   - `inline-preferred` parts move only once every spillable part has, largest first too.
// A moved part leaves its `keep` text (if any) and a one-line pointer naming the file, or the
// caller's own `replacement` text when the content already has a file (a channel lane file).
// When everything fits, the text is exactly `parts.join(separator)`: a small context is unchanged.
// Never truncates and never drops a required part: when the required parts alone are over budget the
// text is still returned, with `overBudget` set for the caller to log.
//
// `fs`/`path` only: rides in the maestro-session bundle, which must stay free of `node:sqlite`.

import fs from "node:fs";
import path from "node:path";

/** Claude Code's documented cap on one `additionalContext` string, in characters. */
export const HOOK_OUTPUT_CAP = 10_000;

/** The margin kept under the cap: the docs leave open whether the JSON wrapping counts. */
export const CONTEXT_BUDGET_MARGIN = 1_500;

/** The default budget for a SubagentStart `additionalContext` string. */
export const CONTEXT_BUDGET = HOOK_OUTPUT_CAP - CONTEXT_BUDGET_MARGIN;

/** Env var that LOWERS the budget (never raises it), for a live check that forces a by-path item. */
export const CONTEXT_BUDGET_ENV = "MAESTRO_CONTEXT_BUDGET";

/** The separator the SubagentStart hook joins its parts with. */
export const CONTEXT_SEPARATOR = "\n\n---\n\n";

export type ContextTier = "required" | "inline-preferred" | "spillable";

export interface ContextPart {
  /** Stable id, also the spill file's name (`<id>.md`). Letters, digits, `-` and `_`. */
  id: string;
  text: string;
  tier: ContextTier;
  /** What the pointer line calls the moved content, e.g. "Your mandatory output format". */
  label?: string;
  /** Text that stays inline when the part moves, before the pointer (e.g. the payload file names). */
  keep?: string;
  /** Inline text used INSTEAD of writing a spill file (content that already has a file of its own). */
  replacement?: string;
}

export interface SpilledPart {
  id: string;
  /** Absolute path of the spill file written, or null when the part's `replacement` was used. */
  path: string | null;
}

export interface FitResult {
  text: string;
  spilled: SpilledPart[];
  /** The text is still over budget: the required parts (and replacements) alone do not fit. */
  overBudget: boolean;
}

/**
 * The budget in effect: {@link CONTEXT_BUDGET}, or a positive integer from `env[CONTEXT_BUDGET_ENV]`
 * when it is LOWER. A higher, non-numeric or non-positive value is ignored.
 */
export function contextBudget(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env[CONTEXT_BUDGET_ENV];
  if (typeof raw !== "string" || !/^\s*\d+\s*$/.test(raw)) return CONTEXT_BUDGET;
  const n = Number(raw.trim());
  return n > 0 && n < CONTEXT_BUDGET ? n : CONTEXT_BUDGET;
}

/** The one-line pointer a moved part leaves behind. */
export function spillPointer(label: string, file: string): string {
  return `${label} was moved to a file to keep this starting context under Claude Code's size limit. Read \`${file}\` with the Read tool before you start: it is part of your instructions.`;
}

function safeId(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, "_") || "part";
}

function movedText(part: ContextPart, file: string): string {
  const pointer = spillPointer(part.label || `The \`${part.id}\` block`, file);
  return part.keep ? `${part.keep}\n\n${pointer}` : pointer;
}

/**
 * Fit `parts` (in order) under `opts.budget` characters, measured on the joined string. See the
 * header for the tiers and the guarantees. `spillDir` must be absolute; it is created only when a
 * part is written to it.
 */
export function fitContext(
  parts: ContextPart[],
  opts: { budget: number; spillDir: string; separator?: string }
): FitResult {
  const sep = opts.separator ?? CONTEXT_SEPARATOR;
  const texts = parts.map((p) => p.text);
  const length = () => texts.join(sep).length;
  const spilled: SpilledPart[] = [];
  if (length() <= opts.budget) return { text: texts.join(sep), spilled, overBudget: false };

  const order = (tier: ContextTier) =>
    parts
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.tier === tier)
      .sort((a, b) => b.p.text.length - a.p.text.length || a.i - b.i);
  const candidates = [...order("spillable"), ...order("inline-preferred")];

  for (const { p, i } of candidates) {
    if (length() <= opts.budget) break;
    // A part whose moved form is no shorter than itself stays inline: moving it gains nothing.
    if (p.replacement !== undefined) {
      if (p.replacement.length >= p.text.length) continue;
      texts[i] = p.replacement;
      spilled.push({ id: p.id, path: null });
      continue;
    }
    const file = path.join(opts.spillDir, `${safeId(p.id)}.md`);
    const moved = movedText(p, file);
    if (moved.length >= p.text.length) continue;
    fs.mkdirSync(opts.spillDir, { recursive: true });
    fs.writeFileSync(file, p.text.endsWith("\n") ? p.text : `${p.text}\n`);
    texts[i] = moved;
    spilled.push({ id: p.id, path: file });
  }
  const text = texts.join(sep);
  return { text, spilled, overBudget: text.length > opts.budget };
}
