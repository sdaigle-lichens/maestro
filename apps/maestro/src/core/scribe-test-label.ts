// The condition label @scribe ends with when its documentation change needs a test edit it may not
// make (a test pin to widen or update). One constant read by the seed (core, also bundled into the
// plugin) and by this repo's own workflows, so the route is spelled the same everywhere. The seeded
// workflows route it from scribe to @test, which makes the change, runs the affected tests and hands back on
// the workflow's normal path.
export const SCRIBE_TEST_FOLLOWUP_LABEL = "test change needed that scribe cannot make";
