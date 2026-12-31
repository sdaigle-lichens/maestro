// Which outgoing edge does a HANDOFF label name (`198`)? The ONE answer, for the app's tests, the
// SubagentStop route check and the loop-back's payload expectation. Pure and `fs`-free.
//
// An agent can shorten or paraphrase a condition label (task 197's test agent ended
// `FAIL: backend code` for the edge `FAIL: backend code (a test exposes a defect)`). The exact match
// (case-insensitive, after `normalizeHandoffLabel`) is tried first, so today's behaviour is unchanged
// for every label that already routes. Only when no edge matches exactly is a near-miss considered,
// and only when exactly ONE outgoing edge of the same verdict class fits. No fuzzy scoring.
//
// Grammar of the near-miss rule:
//   verdict class  FAIL when the label starts with FAIL/FAILURE/FAILED; non-FAIL when it starts with
//                  SUCCESS/PASS or any other text. A label with no verdict prefix takes the report's
//                  verdict as a tiebreak (FAIL, else non-FAIL).
//   candidates     the edges of the same class; the `success` edge is never a target.
//   written text   the label without its verdict prefix and edge punctuation, lowercased.
//   fits           the written text is a word-boundary prefix of the edge's own text (verdict prefix
//                  stripped), OR names the edge's receiver as a whole word.
//   result         one fit = near; two or more = ambiguous; none = none.
//
// The success receiver's bare name (`457`), tried before the rule above: a report whose verdict is
// SUCCESS and whose WHOLE label is the name of the agent the step's success edge leads to
// (`HANDOFF: reviewer`) means success, and routes there as a near-miss on the `success` edge. It is
// ambiguous, so nothing is guessed, when a condition edge leads to that same agent, when a condition
// label fits the word too, or when the caller marked the success route `receiverShared`. With a FAIL
// verdict or none, or with any other word in the label, this rule never applies.

import { normalizeHandoffLabel } from "./handoff-label.js";

/** The slice of a route this rule needs: its label, and the agent that receives it when there is one. */
export interface RouteRef {
  label: string;
  receiver?: string | null;
  /** `457`: on a `success` route only, see `HandoffRoute.receiverShared`. */
  receiverShared?: boolean;
}

export type RouteResolution<R extends RouteRef> =
  | { kind: "exact"; route: R }
  | { kind: "near"; route: R; written: string }
  | { kind: "ambiguous"; candidates: R[] }
  | { kind: "none" };

const SUCCESS_LABEL = "success";
const VERDICT_PREFIX_RE = /^(fail(?:ure|ed)?|success|pass(?:ed)?)\b[\s:;,.\-–—]*/i;
const EDGE_PUNCT_RE = /^[\s"'“”‘’:;,.\-–—]+|[\s"'“”‘’:;,.!\-–—]+$/g;

function isFailLabel(label: string): boolean {
  return /^fail(?:ure|ed)?\b/i.test(label.trim());
}

/** The text of a label without its verdict prefix and edge punctuation, lowercased, spaces collapsed. */
function bodyOf(label: string): string {
  return label.trim().replace(VERDICT_PREFIX_RE, "").replace(EDGE_PUNCT_RE, "").replace(/\s+/g, " ").toLowerCase();
}

function isWordPrefix(prefix: string, text: string): boolean {
  if (!prefix || !text.startsWith(prefix)) return false;
  return text.length === prefix.length || !/\w/.test(text[prefix.length]) || !/\w/.test(prefix[prefix.length - 1]);
}

function namesWord(written: string, word: string): boolean {
  const escaped = word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`).test(written);
}

/**
 * Resolve `label` against the sender's outgoing `routes` in the active workflow. `verdict` is the
 * report's verdict, used only when the label carries no verdict prefix of its own.
 */
export function resolveHandoffRoute<R extends RouteRef>(
  label: string,
  routes: R[],
  verdict?: "SUCCESS" | "FAIL" | null
): RouteResolution<R> {
  const written = normalizeHandoffLabel(label);
  const want = written.toLowerCase();
  const exact = routes.find((r) => r.label.toLowerCase() === want);
  if (exact) return { kind: "exact", route: exact };
  if (want === SUCCESS_LABEL) return { kind: "none" };

  const prefixed = VERDICT_PREFIX_RE.test(written);
  const wantsFail = prefixed ? isFailLabel(written) : verdict === "FAIL";
  const text = bodyOf(written);
  if (!text) return { kind: "none" };

  const fits = routes.filter((r) => {
    if (r.label.toLowerCase() === SUCCESS_LABEL) return false;
    if (isFailLabel(r.label) !== wantsFail) return false;
    if (isWordPrefix(text, bodyOf(r.label))) return true;
    return !!r.receiver && namesWord(text, r.receiver);
  });

  // `457`: the bare name of the success receiver. Same answer whichever caller asks, exact text only.
  const onward =
    verdict === "SUCCESS"
      ? routes.find((r) => r.label.toLowerCase() === SUCCESS_LABEL && r.receiver && want === r.receiver.toLowerCase())
      : undefined;
  if (onward) {
    const others = routes.filter(
      (r) =>
        r.label.toLowerCase() !== SUCCESS_LABEL && (r.receiver?.toLowerCase() === want || fits.some((f) => f === r))
    );
    if (others.length === 0 && !onward.receiverShared) return { kind: "near", route: onward, written };
    return { kind: "ambiguous", candidates: [onward, ...others] };
  }

  if (fits.length === 1) return { kind: "near", route: fits[0], written };
  if (fits.length > 1) return { kind: "ambiguous", candidates: fits };
  return { kind: "none" };
}

/**
 * The edge label a HANDOFF label routes to: itself when exact, the chosen edge's label for a unique
 * near-miss, else null. Payload checks and loop-back expectations judge against this label.
 */
export function resolvedEdgeLabel<R extends RouteRef>(
  label: string,
  routes: R[],
  verdict?: "SUCCESS" | "FAIL" | null
): string | null {
  const res = resolveHandoffRoute(label, routes, verdict);
  return res.kind === "exact" || res.kind === "near" ? res.route.label : null;
}
