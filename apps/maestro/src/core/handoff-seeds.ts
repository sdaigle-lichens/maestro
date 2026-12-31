// The handoff-protocol seed tier — WHAT MAESTRO SHIPS, and the floor every other tier sits on.
//
// SPLIT OUT OF handoff-defaults.ts for exactly the reason `031` split agent-fork-record.ts out of
// agent-fork.ts: this module must reach the SubagentStart hook through a bundle that runs under
// whatever `node` is on the session's PATH, and `node:sqlite` needs `node` >= 22.5. So nothing
// here may import anything that reaches `node:sqlite` — it is re-exported from
// `plugin-entries/maestro-session.ts`, the bundle the hook `require`s UNCONDITIONALLY, while the
// sqlite store gets its own bundle the hook `require`s inside a try/catch.
//
// The property to preserve, and it fails silently if you break it:
//
//   grep -c "node:sqlite" plugins/maestro/scripts/lib/maestro-session.cjs   →   0
//
// Before `033` these 23 bodies were files under `plugins/maestro/templates/handoffs/`, copied by
// every install into `<project>/.claude/templates/handoffs/` and blind-overwritten on the next
// one. That directory is gone: a fallback the installer overwrites can never hold an opinion, and
// two copies of the same default is the drift the three-tier resolution exists to remove.
//
// A handoff id is `"<sender>/<receiver>"`, bare agent names on BOTH sides (`maestro:test` is
// `test` here), which maps straight onto `.claude/handoffs/<sender>/<receiver>.md`.
//
// `036` REWROTE EVERY BODY HERE. Before `036` a body was the shape of the `handoff_details` field
// of the sender's final-message JSON — the orchestrator read that field and forwarded it verbatim
// into the next `Task` prompt. Since `036` there is no `handoff_details` field: the sender writes
// this exact JSON shape, flat (no wrapper key), to its own channel file —
// `.claude/channels/<scope>/<receiver>/<sender>.1.md` (`144`) — and the receiving agent's `SubagentStart` hook
// inlines it. The hook composes the "write this to your channel file" sentence and the per-route
// file path dynamically (it already knows both ends of the route); a body here is only ever the
// JSON shape itself.

const BACKEND_TO_FRONTEND =
  "```json\n" +
  "{\n" +
  '  "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
  '  "api_contracts": ["<endpoint — request/response shape the UI consumes>"],\n' +
  '  "integration_notes": ["<how the frontend should wire it up, or \'none\'>"],\n' +
  '  "edge_cases": ["<edge case the UI must handle, or \'none\'>"]\n' +
  "}\n" +
  "```";

const BACKEND_TO_MOBILE =
  "```json\n" +
  "{\n" +
  '  "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
  '  "api_contracts": ["<endpoint — request/response shape the app consumes>"],\n' +
  '  "integration_notes": ["<how the mobile app should wire it up, or \'none\'>"],\n' +
  '  "edge_cases": ["<edge case the app must handle, or \'none\'>"]\n' +
  "}\n" +
  "```";

// The `*_TO_REVIEWER_V2` bodies predate `239`; each current one adds RE_REVIEW_FIELD to it.
const BACKEND_TO_REVIEWER_V2 =
  "```json\n" +
  "{\n" +
  '  "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
  '  "what_changed": ["<file:area — summary of the change>"],\n' +
  '  "design_decisions": ["<decision and rationale, or \'none\'>"],\n' +
  '  "areas_of_concern": ["<spot the reviewer should scrutinize, or \'none\'>"]\n' +
  "}\n" +
  "```";

const INFRA_TO_REVIEWER_V2 =
  "```json\n" +
  "{\n" +
  '  "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
  '  "what_changed": ["<file:area — summary of the change>"],\n' +
  '  "verification_output": ["<format/validate/lint/plan-diff command — result summary>"],\n' +
  '  "areas_of_concern": ["<spot the reviewer should scrutinize, or \'none\'>"]\n' +
  "}\n" +
  "```";

// `155`: an implementer's test payload is HINTS, never the scope. The `hintsOnly` line travels
// inside the payload so @test reads the framing on every route, a resume included. `edge_cases` is
// gone: it listed what the implementer already handled; `failureModes` and `notHandled` replace it.
// The same shape is written on a direct edge to @test and as test hints for a later @test step
// (`testHintRoutes`). One builder for the four senders on purpose: this framing is a shared
// contract, unlike the per-pair bodies the comment on `SEED_HANDOFFS` warns against factoring.
const TEST_HINTS_ONLY =
  "Implementer hints, not the test scope. Derive your test plan from the ticket's acceptance criteria and the " +
  "code first, then check these hints against it. They never narrow what you test: this list is biased toward " +
  "what the implementer already handled, and the gaps are what it did not think of.";

// `239`: a builder's PARTIAL route to @test. In a tests-first workflow @test runs before the builder, so
// the route closes a cycle; the once-per-task rule bounds it and says where a second need goes.
const PARTIAL_REQUEST_FIELD =
  '  "partialRequest": "<only when you end with the PARTIAL label that routes to test: the test file or test run you ' +
  "could not write or make, and why. Use that label at most once per task: a second need goes in notHandled and you " +
  "end with success. Else 'none'>\"";

// `239`: a builder's re-review route. Every use answers one request made after the review, so the route
// adds no round the reviewer, refactor or scribe did not ask for.
const RE_REVIEW_FIELD =
  '  "fixes_requested_after_review": ["<only when you end with the re-review label: the request (who asked, what for) ' +
  "=> the fix. One re-review per request: with no new request since your last hand-off, never use that label. Else 'none'>\"]";

// `438`: the tests a builder's change breaks go to @test, who owns every test, grouped by why they fail. A
// failure the builder can't explain is its own defect, never listed; its reply gives only the count.
const BROKEN_TESTS_FIELD =
  '  "brokenTests": [{ "reason": "<why the change breaks these tests, e.g. they assert the rule it replaces; never a ' +
  'failure you can\'t explain: that is yours to fix>", "tests": ["<test file > test name>"] }]';

/** `body` with one more JSON field line after its last one. */
function withField(body: string, field: string): string {
  return body.replace(/\n}\n```$/, () => `,\n${field}\n}\n\`\`\``);
}

// `howToRun`'s placeholder from `155` to `336`; `shorterHowToRun` swaps it for the current one.
const HOW_TO_RUN_V1 =
  "\"<the project's own recipe or script that runs the relevant tests with their environment, never the raw tool " +
  "under it; or 'none: no tests for this part yet' — never a test framework, runner or structure to create>\"";
const HOW_TO_RUN =
  "\"<the project's own recipe running these tests, never the raw tool or a new framework; or 'none: no tests for " +
  "this part yet'>\"";

/** `336`: `body` with the shorter `howToRun` placeholder. */
function shorterHowToRun(body: string): string {
  return body.replace(HOW_TO_RUN_V1, () => HOW_TO_RUN);
}

// The `155` shape: the superseded `*_V3` bodies, and the base the current ones add `partialRequest` to.
function testHints(behavior: string, failureModes: string): string {
  return (
    "```json\n" +
    "{\n" +
    `  "hintsOnly": "${TEST_HINTS_ONLY}",\n` +
    '  "filesChanged": ["<added|removed|renamed|modified> <path>, or \'none\'"],\n' +
    '  "behaviors": [\n' +
    "    {\n" +
    `      "behavior": "<${behavior} — expected behavior>",\n` +
    `      "failureModes": ["<${failureModes} | ...>"],\n` +
    '      "files": ["<source files the behavior lives in>"]\n' +
    "    }\n" +
    "  ],\n" +
    '  "notHandled": ["<case the implementation deliberately does not handle or left as an open decision, or \'none\'>"],\n' +
    `  "howToRun": [${HOW_TO_RUN_V1}],\n` +
    '  "preHandoffChecks": [{ "command": "<exact command run>", "result": "pass | fail | n/a" }]\n' +
    "}\n" +
    "```"
  );
}

// Before `155`.
const BACKEND_TO_TEST_V2 =
  "```json\n" +
  "{\n" +
  '  "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
  '  "behaviors_to_test": ["<endpoint/function — expected behavior>"],\n' +
  '  "how_to_run": ["<command to exercise the new code, or \'none\'>"],\n' +
  '  "edge_cases": ["<edge case the implementation handles, or \'none\'>"]\n' +
  "}\n" +
  "```";

// Before `239`.
const BACKEND_TO_TEST_V3 = testHints(
  "function/endpoint/store method",
  "empty/closed input | missing row | conflict | stale generated copy | edge input"
);
// Before `336`.
const BACKEND_TO_TEST_V4 = withField(BACKEND_TO_TEST_V3, PARTIAL_REQUEST_FIELD);
// Before `438`.
const BACKEND_TO_TEST_V5 = shorterHowToRun(BACKEND_TO_TEST_V4);
const BACKEND_TO_TEST = withField(BACKEND_TO_TEST_V5, BROKEN_TESTS_FIELD);

// Before `336`.
const INFRA_TO_TEST_V1 = withField(
  testHints(
    "module/manifest/playbook",
    "missing or invalid variable | unexpected plan or diff | not idempotent | edge input"
  ),
  PARTIAL_REQUEST_FIELD
);
// Before `438`.
const INFRA_TO_TEST_V2 = shorterHowToRun(INFRA_TO_TEST_V1);
const INFRA_TO_TEST = withField(INFRA_TO_TEST_V2, BROKEN_TESTS_FIELD);

const FRONTEND_TO_MOBILE =
  "```json\n" +
  "{\n" +
  '  "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
  '  "component_or_screen": "<the web feature being ported>",\n' +
  '  "business_logic_to_reuse": ["<shared logic/hook/util the mobile version should reuse, or \'none\'>"],\n' +
  '  "platform_differences_to_handle": ["<web-only API, layout, or interaction that needs a native equivalent, or \'none\'>"]\n' +
  "}\n" +
  "```";

const FRONTEND_TO_REVIEWER_V2 =
  "```json\n" +
  "{\n" +
  '  "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
  '  "what_changed": ["<file:area — summary of the change>"],\n' +
  '  "design_decisions": ["<decision and rationale, or \'none\'>"],\n' +
  '  "areas_of_concern": ["<spot the reviewer should scrutinize, or \'none\'>"]\n' +
  "}\n" +
  "```";

// Before `155`.
const FRONTEND_TO_TEST_V2 =
  "```json\n" +
  "{\n" +
  '  "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
  '  "behaviors_to_test": ["<component/page — expected behavior>"],\n' +
  '  "how_to_run": ["<command to exercise the new UI, or \'none\'>"],\n' +
  '  "edge_cases": ["<edge case the implementation handles, or \'none\'>"]\n' +
  "}\n" +
  "```";

// Before `239`.
const FRONTEND_TO_TEST_V3 = testHints(
  "component/page",
  "empty/loading/error state | invalid input | missing data | edge input"
);
// Before `336`.
const FRONTEND_TO_TEST_V4 = withField(FRONTEND_TO_TEST_V3, PARTIAL_REQUEST_FIELD);
// Before `438`.
const FRONTEND_TO_TEST_V5 = shorterHowToRun(FRONTEND_TO_TEST_V4);
const FRONTEND_TO_TEST = withField(FRONTEND_TO_TEST_V5, BROKEN_TESTS_FIELD);

const MOBILE_TO_FRONTEND =
  "```json\n" +
  "{\n" +
  '  "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
  '  "component_or_screen": "<the mobile feature being ported>",\n' +
  '  "business_logic_to_reuse": ["<shared logic/hook/util the web version should reuse, or \'none\'>"],\n' +
  '  "platform_differences_to_handle": ["<native-only API, gesture, or interaction that needs a web equivalent, or \'none\'>"]\n' +
  "}\n" +
  "```";

const MOBILE_TO_REVIEWER_V2 =
  "```json\n" +
  "{\n" +
  '  "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
  '  "what_changed": ["<file:area — summary of the change>"],\n' +
  '  "design_decisions": ["<decision and rationale, or \'none\'>"],\n' +
  '  "areas_of_concern": ["<spot the reviewer should scrutinize, or \'none\'>"]\n' +
  "}\n" +
  "```";

// Before `155`.
const MOBILE_TO_TEST_V2 =
  "```json\n" +
  "{\n" +
  '  "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
  '  "behaviors_to_test": ["<screen/component — expected behavior>"],\n' +
  '  "how_to_run": ["<command to exercise the new UI, or \'none\'>"],\n' +
  '  "edge_cases": ["<edge case the implementation handles, or \'none\'>"]\n' +
  "}\n" +
  "```";

// Before `239`.
const MOBILE_TO_TEST_V3 = testHints(
  "screen/component",
  "empty/loading/error state | offline | invalid input | edge input"
);
// Before `336`.
const MOBILE_TO_TEST_V4 = withField(MOBILE_TO_TEST_V3, PARTIAL_REQUEST_FIELD);
// Before `438`.
const MOBILE_TO_TEST_V5 = shorterHowToRun(MOBILE_TO_TEST_V4);
const MOBILE_TO_TEST = withField(MOBILE_TO_TEST_V5, BROKEN_TESTS_FIELD);

// Before `342` aligned it with the tracked .claude/handoffs/backend/reviewer.md (consumers, sibling_sites).
const BACKEND_TO_REVIEWER_V3 = withField(BACKEND_TO_REVIEWER_V2, RE_REVIEW_FIELD);
const BACKEND_TO_REVIEWER = BACKEND_TO_REVIEWER_V3.replace(
  '  "areas_of_concern":',
  () =>
    '  "consumers": ["<output (command or hook and its line, record or value)> — <exact text per branch> — <reader and where it runs> — <reader\'s next action per branch>, or \'none\'"],\n' +
    '  "sibling_sites": ["<other file:function that writes or reads the same text or value> — <updated | unchanged: why>, or \'none\'"],\n' +
    '  "areas_of_concern":'
);
const INFRA_TO_REVIEWER = withField(INFRA_TO_REVIEWER_V2, RE_REVIEW_FIELD);
const FRONTEND_TO_REVIEWER = withField(FRONTEND_TO_REVIEWER_V2, RE_REVIEW_FIELD);
const MOBILE_TO_REVIEWER = withField(MOBILE_TO_REVIEWER_V2, RE_REVIEW_FIELD);

const REFACTOR_TO_BACKEND =
  "```json\n" + "{\n" + '  "issues": ["<file:line — description of the problem>"]\n' + "}\n" + "```";

const REFACTOR_TO_FRONTEND =
  "```json\n" + "{\n" + '  "issues": ["<file:line — description of the problem>"]\n' + "}\n" + "```";

const REFACTOR_TO_REVIEWER =
  "```json\n" + "{\n" + '  "summary": "<brief summary of what was delegated, for re-review>"\n' + "}\n" + "```";

// Before `090` made the gap field generic.
const REFACTOR_TO_SCRIBE_V2 =
  "```json\n" +
  "{\n" +
  '  "new_code_patterns_or_rules": ["<pattern and which agent/rule file should receive it>"],\n' +
  '  "concept_skill_gaps": [{ "skill": "<concept-skill-id>", "missing": "<what it did not tell the agent>" }]\n' +
  "}\n" +
  "```";

const REFACTOR_TO_SCRIBE =
  "```json\n" +
  "{\n" +
  '  "new_code_patterns_or_rules": ["<pattern and which agent/rule file should receive it>"],\n' +
  '  "skill_gaps": [{ "skill": "<skill-id>", "missing": "<what it did not tell the agent>" }]\n' +
  "}\n" +
  "```";

const REFACTOR_TO_TEST =
  "```json\n" + "{\n" + '  "issues": ["<file:line — description of the problem>"]\n' + "}\n" + "```";

const REVIEWER_TO_BACKEND =
  "```json\n" + "{\n" + '  "issues": ["<file:line — description of the problem>"]\n' + "}\n" + "```";

const REVIEWER_TO_FRONTEND =
  "```json\n" + "{\n" + '  "issues": ["<file:line — description of the problem>"]\n' + "}\n" + "```";

const REVIEWER_TO_REFACTOR =
  "```json\n" +
  "{\n" +
  '  "violations": ["<file:line — pattern violation, DRY issue, or code redundancy>"]\n' +
  "}\n" +
  "```";

// Before `090` made the gap field generic.
const REVIEWER_TO_SCRIBE_V2 =
  "```json\n" +
  "{\n" +
  '  "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
  '  "justfile_commands_changed": ["<old → new description, or \'none\'>"],\n' +
  '  "new_code_patterns_or_rules": ["<pattern and which agent/rule file should receive it, or \'none\'>"],\n' +
  '  "schema_changes": ["<new tables, columns, or constraints, or \'none\'>"],\n' +
  '  "workflow_or_process_changes": ["<changed agent handoff, new convention, or \'none\'>"],\n' +
  '  "concept_skill_gaps": [{ "skill": "<concept-skill-id>", "missing": "<what it did not tell the agent>" }]\n' +
  "}\n" +
  "```";

const REVIEWER_TO_SCRIBE =
  "```json\n" +
  "{\n" +
  '  "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
  '  "justfile_commands_changed": ["<old → new description, or \'none\'>"],\n' +
  '  "new_code_patterns_or_rules": ["<pattern and which agent/rule file should receive it, or \'none\'>"],\n' +
  '  "schema_changes": ["<new tables, columns, or constraints, or \'none\'>"],\n' +
  '  "workflow_or_process_changes": ["<changed agent handoff, new convention, or \'none\'>"],\n' +
  '  "skill_gaps": [{ "skill": "<skill-id>", "missing": "<what it did not tell the agent>" }]\n' +
  "}\n" +
  "```";

const REVIEWER_TO_TEST =
  "```json\n" +
  "{\n" +
  '  "failing_tests": ["<test name — failure reason>"],\n' +
  '  "missing_coverage": ["<endpoint or behavior that lacks a test>"]\n' +
  "}\n" +
  "```";

// `227`: the scribe's route back to @test, labelled with SCRIBE_TEST_FOLLOWUP_LABEL (scribe-test-label.ts):
// a documentation change needs a test edit the scribe may not make. The scribe uses it at most once
// per task, so the scribe -> test -> ... -> scribe cycle the seeded workflows form is bounded.
const SCRIBE_TO_TEST =
  "```json\n" +
  "{\n" +
  '  "test_edits_needed": ["<file:line - the exact test edit (a pin to widen or update) and the documentation change that requires it>"],\n' +
  '  "documentation_files_changed": ["<list, or \'none\'>"],\n' +
  '  "first_request_this_task": "<true; the scribe asks for a test edit at most once per task, so a second need is reported as a known gap instead>"\n' +
  "}\n" +
  "```";

// Before `239` (from 254): "once per run", while the orchestrator template already said once per task.
const SCRIBE_TO_TEST_V1 =
  "```json\n" +
  "{\n" +
  '  "test_edits_needed": ["<file:line - the exact test edit (a pin to widen or update) and the documentation change that requires it>"],\n' +
  '  "documentation_files_changed": ["<list, or \'none\'>"],\n' +
  '  "first_request_this_run": "<true; the scribe asks for a test edit at most once per run, so a second need is reported as a known gap instead>"\n' +
  "}\n" +
  "```";

// `239`: the scribe's route to the builder whose files must change (builder-followup-routes.ts). Once per
// task, like scribe -> test, which bounds the scribe -> builder -> reviewer -> scribe cycle. One builder
// for the four receivers on purpose: the bound and the fields are one shared contract.
function scribeToBuilder(files: string): string {
  return (
    "```json\n" +
    "{\n" +
    `  "changes_needed": ["<file:line - the exact change to ${files}, and what the scribe found that requires it>"],\n` +
    '  "test_edits_that_follow": ["<test file:line - the edit that follows from a change above, or \'none\'>"],\n' +
    '  "documentation_files_changed": ["<list, or \'none\'>"],\n' +
    '  "documentation_left": ["<what the scribe still has to write once the change is in, or \'none\'>"],\n' +
    '  "first_request_this_task": "<true; the scribe asks for a change at most once per task, so a second need is reported as a known gap instead>"\n' +
    "}\n" +
    "```"
  );
}

const SCRIBE_TO_BACKEND = scribeToBuilder("application code, a generated file's source or a published plugin doc");
const SCRIBE_TO_FRONTEND = scribeToBuilder("a component, a page, user-facing text or a published plugin doc");
const SCRIBE_TO_MOBILE = scribeToBuilder("a screen, a component, user-facing text or a published plugin doc");
const SCRIBE_TO_INFRA = scribeToBuilder("a manifest, a module, a generated file's source or a published plugin doc");

const TEST_TO_BACKEND =
  "```json\n" +
  "{\n" +
  '  "failing_tests": ["<test name — behavior it expects>"],\n' +
  '  "test_files_added": ["<list, or \'none\'>"],\n' +
  '  "implementation_targets": ["<endpoint/function the backend must implement>"],\n' +
  '  "how_to_run": ["<command to run the failing tests, or \'none\'>"]\n' +
  "}\n" +
  "```";

const TEST_TO_FRONTEND =
  "```json\n" +
  "{\n" +
  '  "failing_tests": ["<test name — behavior it expects>"],\n' +
  '  "test_files_added": ["<list, or \'none\'>"],\n' +
  '  "implementation_targets": ["<component/page the frontend must implement>"],\n' +
  '  "how_to_run": ["<command to run the failing tests, or \'none\'>"]\n' +
  "}\n" +
  "```";

// Before `155` added the origin split, the acceptance mapping and the skipped hints.
const TEST_TO_REVIEWER_V2 =
  "```json\n" +
  "{\n" +
  '  "tests_added": ["<test name — what it verifies>"],\n' +
  '  "results": ["<pass/fail summary>"],\n' +
  '  "commands_run": ["<exact command> => <exit code, N passed / N failed>"],\n' +
  '  "negative_control": ["<new test> - <how it was shown to fail without the fix or against the broken behaviour, or \'not demonstrated\'>"],\n' +
  '  "real_path_exercised": ["<what ran for real: process, window, filesystem, CLI; or \'unit only\'>"],\n' +
  '  "coverage_gaps": ["<behavior still untested, or \'none\'>"],\n' +
  '  "files_touched": ["<list, or \'none\'>"]\n' +
  "}\n" +
  "```";

// `155`: the reviewer checks from this payload alone that implementer hints did not narrow testing.
// Before known_gaps.
const TEST_TO_REVIEWER_V3 =
  "```json\n" +
  "{\n" +
  '  "tests_added": ["<test name — what it verifies>"],\n' +
  '  "test_origin": {\n' +
  '    "from_hints": ["<test name>"],\n' +
  '    "independent": ["<test name> - <source: acceptance criterion | file:line code path | failure mode not in hints>"]\n' +
  "  },\n" +
  '  "acceptance_coverage": ["<acceptance criterion> => <test names, or \'untested: <reason>\'>"],\n' +
  '  "hints_skipped": ["<implementer hint> - <reason>, or \'none\'"],\n' +
  '  "results": ["<pass/fail summary>"],\n' +
  '  "commands_run": ["<exact command> => <exit code, N passed / N failed>"],\n' +
  '  "negative_control": ["<new test> - <how it was shown to fail without the fix or against the broken behaviour, or \'not demonstrated\'>"],\n' +
  '  "real_path_exercised": ["<what ran for real: process, window, filesystem, CLI; or \'unit only\'>"],\n' +
  '  "coverage_gaps": ["<behavior still untested, or \'none\'>"],\n' +
  '  "files_touched": ["<list, or \'none\'>"]\n' +
  "}\n" +
  "```";

// known_gaps: what @test saw but did not fail on — work a later success-path step owns, or a check
// that can only pass after a commit. The reviewer sees them instead of a FAIL that had no owner.
// Before `164` added verified_tree and the re-run-after-last-edit rule.
const TEST_TO_REVIEWER_V4 =
  "```json\n" +
  "{\n" +
  '  "tests_added": ["<test name — what it verifies>"],\n' +
  '  "test_origin": {\n' +
  '    "from_hints": ["<test name>"],\n' +
  '    "independent": ["<test name> - <source: acceptance criterion | file:line code path | failure mode not in hints>"]\n' +
  "  },\n" +
  '  "acceptance_coverage": ["<acceptance criterion> => <test names, or \'untested: <reason>\'>"],\n' +
  '  "hints_skipped": ["<implementer hint> - <reason>, or \'none\'"],\n' +
  '  "results": ["<pass/fail summary>"],\n' +
  '  "commands_run": ["<exact command> => <exit code, N passed / N failed>"],\n' +
  '  "negative_control": ["<new test> - <how it was shown to fail without the fix or against the broken behaviour, or \'not demonstrated\'>"],\n' +
  '  "real_path_exercised": ["<what ran for real: process, window, filesystem, CLI; or \'unit only\'>"],\n' +
  '  "coverage_gaps": ["<behavior still untested, or \'none\'>"],\n' +
  "  \"known_gaps\": [\"<issue> - <owner: a later step such as @scribe, or 'after commit'> - <why it is not a failure now>, or 'none'\"],\n" +
  '  "files_touched": ["<list, or \'none\'>"]\n' +
  "}\n" +
  "```";

// `164`: every check and test reported ran AFTER the tester's last edit, and the report names the
// tree they ran against. No tool, command or package manager is named: the template is project-agnostic.
// The body before `298` left the full suite to the landing.
const TEST_TO_REVIEWER_V5 =
  "```json\n" +
  "{\n" +
  '  "tests_added": ["<test name — what it verifies>"],\n' +
  '  "test_origin": {\n' +
  '    "from_hints": ["<test name>"],\n' +
  '    "independent": ["<test name> - <source: acceptance criterion | file:line code path | failure mode not in hints>"]\n' +
  "  },\n" +
  '  "acceptance_coverage": ["<acceptance criterion> => <test names, or \'untested: <reason>\'>"],\n' +
  '  "hints_skipped": ["<implementer hint> - <reason>, or \'none\'"],\n' +
  '  "results": ["<pass/fail summary>"],\n' +
  '  "commands_run": ["<exact command> => <exit code, N passed / N failed>; include the project\'s own format, lint and type checks and the tests you report, every one run AFTER your last edit — re-run them if you edited anything since, never report an earlier run>"],\n' +
  '  "verified_tree": "<the tree those commands ran against: the commit, or the working tree state (e.g. uncommitted changes on top of a commit) — and confirm no file was edited after the runs>",\n' +
  '  "negative_control": ["<new test> - <how it was shown to fail without the fix or against the broken behaviour, or \'not demonstrated\'>"],\n' +
  '  "real_path_exercised": ["<what ran for real: process, window, filesystem, CLI; or \'unit only\'>"],\n' +
  '  "coverage_gaps": ["<behavior still untested, or \'none\'>"],\n' +
  "  \"known_gaps\": [\"<issue> - <owner: a later step such as @scribe, or 'after commit'> - <why it is not a failure now>, or 'none'\"],\n" +
  '  "files_touched": ["<list, or \'none\'>"]\n' +
  "}\n" +
  "```";

// `298`: the full suite runs once, at the landing, so the tester reports it as left there.
// Before `342` added the review inputs, the implementer's notes and the builder's consumers.
const TEST_TO_REVIEWER_V6 = TEST_TO_REVIEWER_V5.replace(
  "never report an earlier run>",
  "never report an earlier run; unless the orchestrator asked for the full suite, add the line 'full suite: left to the landing'>"
);

// `342`: the reviewer reads what the tester was given and what the builder flagged, from this payload alone.
// Before `389` a consumers row could be marked a bare 'untested'.
const TEST_TO_REVIEWER_V7 = TEST_TO_REVIEWER_V6.replace(
  "{\n",
  () =>
    "{\n" +
    '  "review_inputs": ["<path of the task file, its direction brief (.review.md) and each notes/*plan-review*.md, or \'none\'>"],\n' +
    '  "implementer_notes": ["<each notHandled entry, deviation and design decision from the builder\'s hints, copied word for word, or \'none\'>"],\n' +
    "  \"builder_consumers\": [\"<each `consumers` row from the builder's hints, copied word for word> => <test covering each branch, or 'untested'>, or 'none'\"],\n"
);

// `389`: every builder consumers row and listed behaviour gets a test, or a stated reason it has none.
// The template is published, so it names no reviewer verdict: what an untested row costs is the project's rule.
// Before `457` said which reasons count for an untested acceptance criterion.
const TEST_TO_REVIEWER_V8 = TEST_TO_REVIEWER_V7.replace(
  "  \"builder_consumers\": [\"<each `consumers` row from the builder's hints, copied word for word> => <test covering each branch, or 'untested'>, or 'none'\"],\n",
  () =>
    "  \"builder_consumers\": [\"<each `consumers` row from the builder's hints, copied word for word> => <the test covering each branch; every row needs one, or 'untested: <reason>'>, or 'none'\"],\n" +
    "  \"builder_behaviors\": [\"<each `behaviors` entry from the builder's hints> => <the test covering it; every entry needs one, or 'untested: <reason>'>, or 'none'\"],\n"
);

// `457`: the same rule the test agent and the reviewer's coverage check state.
const TEST_TO_REVIEWER = TEST_TO_REVIEWER_V8.replace(
  "<acceptance criterion> => <test names, or 'untested: <reason>'>",
  () =>
    "<acceptance criterion> => <test names, or 'untested: <what makes a test impossible here, e.g. it needs a live host>'; " +
    "'not done yet', 'out of time' and 'covered by the builder' are no reasons: do that work first. A test that passes " +
    "because its target is missing or not installed counts as no test>"
);

/**
 * The 30 handoff protocols Maestro ships, keyed `"<sender>/<receiver>"` — the JSON shape a sender
 * writes VERBATIM to `.claude/channels/<scope>/<receiver>/<sender>.1.md` (`036`, scoped by `144`).
 *
 * Written out one constant per pair, deliberately NOT factored through shared helpers even where
 * bodies are currently byte-identical (`backend|frontend|mobile -> reviewer`, and a five-way group
 * across `refactor|reviewer -> ...`). Those collisions are seed artifacts, not a shared contract:
 * a reviewer wants different evidence from a backend change than from a frontend one, and the
 * bodies are expected to diverge as the agents are refined. Factoring them would make diverging
 * one a refactor instead of an edit.
 *
 * EDITING A BODY HERE IS NOT ENOUGH ON ITS OWN — move its previous text into `PRIOR_SEEDS` below,
 * or the change reaches only machines that have never opened the global store.
 */
export const SEED_HANDOFFS: Record<string, string> = {
  "backend/frontend": BACKEND_TO_FRONTEND,
  "backend/mobile": BACKEND_TO_MOBILE,
  "backend/reviewer": BACKEND_TO_REVIEWER,
  "backend/test": BACKEND_TO_TEST,
  "frontend/mobile": FRONTEND_TO_MOBILE,
  "frontend/reviewer": FRONTEND_TO_REVIEWER,
  "frontend/test": FRONTEND_TO_TEST,
  "infra/reviewer": INFRA_TO_REVIEWER,
  "infra/test": INFRA_TO_TEST,
  "mobile/frontend": MOBILE_TO_FRONTEND,
  "mobile/reviewer": MOBILE_TO_REVIEWER,
  "mobile/test": MOBILE_TO_TEST,
  "refactor/backend": REFACTOR_TO_BACKEND,
  "refactor/frontend": REFACTOR_TO_FRONTEND,
  "refactor/reviewer": REFACTOR_TO_REVIEWER,
  "refactor/scribe": REFACTOR_TO_SCRIBE,
  "refactor/test": REFACTOR_TO_TEST,
  "reviewer/backend": REVIEWER_TO_BACKEND,
  "reviewer/frontend": REVIEWER_TO_FRONTEND,
  "reviewer/refactor": REVIEWER_TO_REFACTOR,
  "reviewer/scribe": REVIEWER_TO_SCRIBE,
  "reviewer/test": REVIEWER_TO_TEST,
  "scribe/backend": SCRIBE_TO_BACKEND,
  "scribe/frontend": SCRIBE_TO_FRONTEND,
  "scribe/infra": SCRIBE_TO_INFRA,
  "scribe/mobile": SCRIBE_TO_MOBILE,
  "scribe/test": SCRIBE_TO_TEST,
  "test/backend": TEST_TO_BACKEND,
  "test/frontend": TEST_TO_FRONTEND,
  "test/reviewer": TEST_TO_REVIEWER,
};

/**
 * Every body this file has ever seeded, per handoff id, newest-superseded first.
 *
 * `seedIfEmpty` in `handoff-defaults.ts` only fires on a store that has never been written to, so
 * on any machine that has ever opened that db, editing `SEED_HANDOFFS` above does NOTHING — the
 * new field is in the source, the agents never see it, and nothing reports the discrepancy. That
 * is the failure this list exists to close; `report-defaults.ts`'s own `PRIOR_SEEDS` header
 * carries the longer argument.
 *
 * The rule: a row whose content matches a superseded seed VERBATIM was never touched by a human,
 * so it is safe to move forward; a row matching nothing here is either current or hand-edited, and
 * either way is left alone. Comparing against known-old content rather than a stored "did we
 * migrate yet" flag is what makes it safe to run on every open and safe to run twice.
 *
 * `036`: every one of the 23 bodies above was rewritten (the `{"handoff_details": {...}}` wrapper
 * dropped — a sender now writes the flat shape straight to its channel file), so every id below
 * carries its pre-`036` body.
 */
export const PRIOR_SEEDS: Record<string, string[]> = {
  "backend/frontend": [
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
      '    "api_contracts": ["<endpoint — request/response shape the UI consumes>"],\n' +
      '    "integration_notes": ["<how the frontend should wire it up, or \'none\'>"],\n' +
      '    "edge_cases": ["<edge case the UI must handle, or \'none\'>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "backend/mobile": [
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
      '    "api_contracts": ["<endpoint — request/response shape the app consumes>"],\n' +
      '    "integration_notes": ["<how the mobile app should wire it up, or \'none\'>"],\n' +
      '    "edge_cases": ["<edge case the app must handle, or \'none\'>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "backend/reviewer": [
    BACKEND_TO_REVIEWER_V3,
    BACKEND_TO_REVIEWER_V2,
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
      '    "what_changed": ["<file:area — summary of the change>"],\n' +
      '    "design_decisions": ["<decision and rationale, or \'none\'>"],\n' +
      '    "areas_of_concern": ["<spot the reviewer should scrutinize, or \'none\'>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "backend/test": [
    BACKEND_TO_TEST_V5,
    BACKEND_TO_TEST_V4,
    BACKEND_TO_TEST_V3,
    BACKEND_TO_TEST_V2,
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
      '    "behaviors_to_test": ["<endpoint/function — expected behavior>"],\n' +
      '    "how_to_run": ["<command to exercise the new code, or \'none\'>"],\n' +
      '    "edge_cases": ["<edge case the implementation handles, or \'none\'>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "frontend/mobile": [
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
      '    "component_or_screen": "<the web feature being ported>",\n' +
      '    "business_logic_to_reuse": ["<shared logic/hook/util the mobile version should reuse, or \'none\'>"],\n' +
      '    "platform_differences_to_handle": ["<web-only API, layout, or interaction that needs a native equivalent, or \'none\'>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "frontend/reviewer": [
    FRONTEND_TO_REVIEWER_V2,
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
      '    "what_changed": ["<file:area — summary of the change>"],\n' +
      '    "design_decisions": ["<decision and rationale, or \'none\'>"],\n' +
      '    "areas_of_concern": ["<spot the reviewer should scrutinize, or \'none\'>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "frontend/test": [
    FRONTEND_TO_TEST_V5,
    FRONTEND_TO_TEST_V4,
    FRONTEND_TO_TEST_V3,
    FRONTEND_TO_TEST_V2,
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
      '    "behaviors_to_test": ["<component/page — expected behavior>"],\n' +
      '    "how_to_run": ["<command to exercise the new UI, or \'none\'>"],\n' +
      '    "edge_cases": ["<edge case the implementation handles, or \'none\'>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "infra/test": [INFRA_TO_TEST_V2, INFRA_TO_TEST_V1],
  "mobile/frontend": [
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
      '    "component_or_screen": "<the mobile feature being ported>",\n' +
      '    "business_logic_to_reuse": ["<shared logic/hook/util the web version should reuse, or \'none\'>"],\n' +
      '    "platform_differences_to_handle": ["<native-only API, gesture, or interaction that needs a web equivalent, or \'none\'>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "infra/reviewer": [INFRA_TO_REVIEWER_V2],
  "mobile/reviewer": [
    MOBILE_TO_REVIEWER_V2,
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
      '    "what_changed": ["<file:area — summary of the change>"],\n' +
      '    "design_decisions": ["<decision and rationale, or \'none\'>"],\n' +
      '    "areas_of_concern": ["<spot the reviewer should scrutinize, or \'none\'>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "mobile/test": [
    MOBILE_TO_TEST_V5,
    MOBILE_TO_TEST_V4,
    MOBILE_TO_TEST_V3,
    MOBILE_TO_TEST_V2,
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
      '    "behaviors_to_test": ["<screen/component — expected behavior>"],\n' +
      '    "how_to_run": ["<command to exercise the new UI, or \'none\'>"],\n' +
      '    "edge_cases": ["<edge case the implementation handles, or \'none\'>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "refactor/backend": [
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "issues": ["<file:line — description of the problem>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "refactor/frontend": [
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "issues": ["<file:line — description of the problem>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "refactor/reviewer": [
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "summary": "<brief summary of what was delegated, for re-review>"\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "refactor/scribe": [
    REFACTOR_TO_SCRIBE_V2,
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "new_code_patterns_or_rules": ["<pattern and which agent/rule file should receive it>"],\n' +
      '    "concept_skill_gaps": [{ "skill": "<concept-skill-id>", "missing": "<what it did not tell the agent>" }]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "refactor/test": [
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "issues": ["<file:line — description of the problem>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "reviewer/backend": [
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "issues": ["<file:line — description of the problem>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "reviewer/frontend": [
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "issues": ["<file:line — description of the problem>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "reviewer/refactor": [
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "violations": ["<file:line — pattern violation, DRY issue, or code redundancy>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "reviewer/scribe": [
    REVIEWER_TO_SCRIBE_V2,
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "files_added_removed_renamed": ["<list, or \'none\'>"],\n' +
      '    "justfile_commands_changed": ["<old → new description, or \'none\'>"],\n' +
      '    "new_code_patterns_or_rules": ["<pattern and which agent/rule file should receive it, or \'none\'>"],\n' +
      '    "schema_changes": ["<new tables, columns, or constraints, or \'none\'>"],\n' +
      '    "workflow_or_process_changes": ["<changed agent handoff, new convention, or \'none\'>"],\n' +
      '    "concept_skill_gaps": [{ "skill": "<concept-skill-id>", "missing": "<what it did not tell the agent>" }]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "reviewer/test": [
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "failing_tests": ["<test name — failure reason>"],\n' +
      '    "missing_coverage": ["<endpoint or behavior that lacks a test>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "scribe/test": [SCRIBE_TO_TEST_V1],
  "test/backend": [
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "failing_tests": ["<test name — behavior it expects>"],\n' +
      '    "test_files_added": ["<list, or \'none\'>"],\n' +
      '    "implementation_targets": ["<endpoint/function the backend must implement>"],\n' +
      '    "how_to_run": ["<command to run the failing tests, or \'none\'>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "test/frontend": [
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "failing_tests": ["<test name — behavior it expects>"],\n' +
      '    "test_files_added": ["<list, or \'none\'>"],\n' +
      '    "implementation_targets": ["<component/page the frontend must implement>"],\n' +
      '    "how_to_run": ["<command to run the failing tests, or \'none\'>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
  "test/reviewer": [
    TEST_TO_REVIEWER_V8,
    TEST_TO_REVIEWER_V7,
    TEST_TO_REVIEWER_V6,
    TEST_TO_REVIEWER_V5,
    TEST_TO_REVIEWER_V4,
    TEST_TO_REVIEWER_V3,
    TEST_TO_REVIEWER_V2,
    // `148`: the flat body before commands_run, negative_control and real_path_exercised.
    "```json\n" +
      "{\n" +
      '  "tests_added": ["<test name — what it verifies>"],\n' +
      '  "results": ["<pass/fail summary>"],\n' +
      '  "coverage_gaps": ["<behavior still untested, or \'none\'>"],\n' +
      '  "files_touched": ["<list, or \'none\'>"]\n' +
      "}\n" +
      "```",
    "```json\n" +
      "{\n" +
      '  "handoff_details": {\n' +
      '    "tests_added": ["<test name — what it verifies>"],\n' +
      '    "results": ["<pass/fail summary>"],\n' +
      '    "coverage_gaps": ["<behavior still untested, or \'none\'>"],\n' +
      '    "files_touched": ["<list, or \'none\'>"]\n' +
      "  }\n" +
      "}\n" +
      "```",
  ],
};

/**
 * A handoff id Maestro itself ships a body for. `034`'s UI uses it to say "this is Maestro's
 * default" rather than "somebody put this here"; `handoff-resolution.ts` uses it as the floor.
 */
export function isSeededHandoff(handoffId: string): boolean {
  return Object.prototype.hasOwnProperty.call(SEED_HANDOFFS, handoffId);
}

/**
 * A handoff id contains a `/` BY DESIGN and is joined straight into a filesystem path
 * (`.claude/handoffs/<sender>/<receiver>.md`), so it is the one id in this codebase that cannot be
 * guarded by "no separators". Validate it explicitly, before any `path.join`, in every module that
 * turns one into a path — the store, the sync, and the app-facing read/write in `handoffs.ts`.
 *
 * Exactly two segments, each of them bare agent-name characters: no `.`, no `..`, no absolute
 * path, no third segment, no empty side. `isValidDocSlug` in `docs.ts` guards the docs reader the
 * same way, for the same reason.
 */
export function isValidHandoffId(handoffId: unknown): handoffId is string {
  return typeof handoffId === "string" && /^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(handoffId);
}

/** Split a validated id into its two bare agent names. Throws on an id that isn't one. */
export function splitHandoffId(handoffId: string): { sender: string; receiver: string } {
  if (!isValidHandoffId(handoffId)) throw new Error(`Invalid handoff id: ${String(handoffId)}`);
  const [sender, receiver] = handoffId.split("/");
  return { sender, receiver };
}

/** The id for a route, from its two ends. Bare names on both sides — see this file's header. */
export function handoffId(sender: string, receiver: string): string {
  return `${sender}/${receiver}`;
}
