// `239`: the three condition routes every builder (implementation agent) on a workflow's success path
// gets when the workflow also has a test, a reviewer and a scribe step. The ONE spelling of their
// labels, read by the seed (`seed.ts`) and, through the `maestro-seed` bundle, by the plugin's drift
// check, which offers them to a project that lacks them.
//
// Routing is keyed by (sender, label), so two edges leaving the scribe with the same label would make
// the second builder unreachable (`handoffRoutes`). With several builders the scribe's label therefore
// names its builder at the end; the bare label then fits more than one edge and the orchestrator asks.
//
// Never put "blocked" in a label: that hand-off word means "stop for the user".
//
// Each route is bounded by its hand-off protocol (`handoff-seeds.ts`): the two PARTIAL routes are used
// at most once per task, and the re-review route only answers a request made after the review.

/** What the scribe ends with when a file other than a test must change and it may not change it. */
export const SCRIBE_BUILDER_PARTIAL_LABEL = "PARTIAL: a code change or published plugin doc the scribe may not make";

/** What a builder ends with once a fix requested after the review is in. */
export const BUILDER_RE_REVIEW_LABEL =
  "a fix asked for after the review (by reviewer, refactor or scribe) is done: re-review";

/** What a builder ends with when a test file or run is left for @test. */
export function builderTestPartialLabel(builder: string): string {
  return `PARTIAL: a test file or test run the ${builder} could not write or make`;
}

export interface BuilderFollowupRoute {
  /** `"test"`, `"reviewer"` and `"scribe"` are roles; anything else is one of `builders`. */
  from: string;
  to: string;
  label: string;
}

/**
 * The three routes of each builder, in the order the seed writes them. The order matters on the canvas:
 * a builder's edges alternate sides (`sideTracker`), and with the re-review route first its PARTIAL
 * route takes the side that the test's own FAIL route back to the builder does not use.
 */
export function builderFollowupRoutes(builders: string[]): BuilderFollowupRoute[] {
  return builders.flatMap((b) => [
    { from: b, to: "reviewer", label: BUILDER_RE_REVIEW_LABEL },
    { from: b, to: "test", label: builderTestPartialLabel(b) },
    {
      from: "scribe",
      to: b,
      label: builders.length > 1 ? `${SCRIBE_BUILDER_PARTIAL_LABEL} (${b})` : SCRIBE_BUILDER_PARTIAL_LABEL,
    },
  ]);
}
