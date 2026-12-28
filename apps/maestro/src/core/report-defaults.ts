// Report defaults: the GLOBAL (per machine, every project) fallback tier for a per-agent
// "Mandatory Output Format" report, backed by `node:sqlite` — mirrors skill-tags.ts's
// ~/.claude/maestro-skill-tags.sqlite in mechanism (see that file's header for why `node:sqlite`
// over another JSON blob or a native module), but global for a DIFFERENT reason: a skill tag is
// global because "a skill is the same skill everywhere"; a report default is global because it's
// the fallback tier a project falls back to when it has no opinion of its own, and it's what
// install/update syncs a project's `.claude/reports/*.md` FROM.
//
// Two tables, exactly as specified: `agent_reports` (agent_name -> report_id) and `reports`
// (report_id -> content + version). The indirection through `report_id` — rather than keying
// content directly by agent name — is what lets a future global-editing UI point two agents at
// one shared report id without a schema change; nothing in this slice creates that sharing itself
// (the migration below seeds one row per agent, deliberately not collapsing the near-identical
// backend/frontend/mobile/infra shapes into one id — see the migration task's header for why).
//
// SEEDED ON FIRST READ, not by a one-off script: `reports` starts empty on a fresh machine, and
// every read function seeds it (backend/frontend/mobile/infra/scribe/test, version 1) the first
// time the table is empty. This is what makes a fresh install of the plugin — with no maintainer
// having run a migration script — still see the same six defaults the bundled agent files used
// to carry inline, before their `## Mandatory Output Format` sections were stripped out.
//
// The `/templates` page's Reports tab is the UI that writes here — `writeAgentReportDefault`
// below. Every write it makes is one agent -> one report, keyed by the agent's own name; it never
// creates the id-sharing indirection the schema allows for (see the header note above).
//
// DELIBERATELY NOT REKEYED BY (project_root, agent_name) — unlike agent-types.ts,
// agent-project-tags.ts and avatar-store.ts (030). Those three are Maestro's own metadata about an
// agent INSTANCE and the "same everywhere" assumption is genuinely false for a project-tier one.
// This store is a different kind of thing: it is already the GLOBAL FALLBACK TIER by definition —
// "what a reviewer outputs by default on this machine" — and every project already has its own
// override at `.claude/reports/<name>.md`, resolved project → global → none by `resolveReport`.
// Rekeying `agent_reports`/`reports` by project would collapse that two-tier design into one tier
// with two names for the same thing. `030` leaves this file alone on purpose.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SCRIBE_BUILDER_PARTIAL_LABEL } from "./builder-followup-routes.js";
import type { ReportDefault } from "./contracts.js";
import { SCRIBE_TEST_FOLLOWUP_LABEL } from "./scribe-test-label.js";

export type { ReportDefault };

/** `~/.claude/maestro-report-defaults.sqlite` — one store, every project on this machine. */
export const DEFAULT_REPORT_DEFAULTS_DB_PATH = path.join(os.homedir(), ".claude", "maestro-report-defaults.sqlite");

// `090`: the gap note is generic. Maestro names no particular kind of skill — any skill an agent
// loaded can have been missing something — and the scribe channel it lands on is read by whatever
// the project has wired to handle it (the code-graph plugin's scribe skill, for one).
// The previous, concept-skill-specific text lives on below as `conceptGapsChannelNote`, kept
// verbatim because the superseded bodies in `PRIOR_SEEDS` are rebuilt from it.
function skillGapsChannelNoteUnscoped(subagent: string): string {
  return (
    "If a skill you loaded was missing something you had to work out from the code " +
    `yourself, write \`.claude/channels/scribe/${subagent}.1.md\` with a fenced \`json\` block: ` +
    '`{ "skill_gaps": [{ "skill": "<skill-id>", "missing": "<what it did not tell you>" }] }`. ' +
    "Leave it unwritten when nothing was missing — do not write a gap just to fill the file."
  );
}

// `144`: channel lanes are scoped per task/session — `.claude/channels/<scope>/<receiver>/` — so a
// gap note naming the unscoped path would land in the legacy layout, which is never delivered. The
// agent never works out its scope: SubagentStart names it (`channelScopeLine`), and the note points
// there. The unscoped wording above is kept for the prior seeds.
function skillGapsChannelNote(subagent: string): string {
  return (
    "If a skill you loaded was missing something you had to work out from the code " +
    `yourself, write \`.claude/channels/<scope>/scribe/${subagent}.1.md\` (\`<scope>\` is the channel scope ` +
    "named in your injected context) with a fenced `json` block: " +
    '`{ "skill_gaps": [{ "skill": "<skill-id>", "missing": "<what it did not tell you>" }] }`. ' +
    "Leave it unwritten when nothing was missing — do not write a gap just to fill the file."
  );
}

// `083`: the report's verdict and the terminal HANDOFF line must agree. Appended to the reports
// that carry a verdict (everything but scribe); the previous bodies are the V3 prior seeds below.
const VERDICT_HANDOFF_NOTE =
  'Your `"verdict"` and your final `HANDOFF:` line must agree. A real defect must end with the matching ' +
  "condition-edge label when the workflow has one. A verdict of FAIL with `HANDOFF: success` is invalid, " +
  "and so is ending with no `HANDOFF:` line — the orchestrator is told about both and never treats either as success.";

// The body before `425` replaced the JSON report with the short reply.
function backendLikeV6(subagent: string): string {
  return backendLikeBody(subagent, skillGapsChannelNote(subagent)) + "\n\n" + VERDICT_HANDOFF_NOTE;
}

// The body before `144` scoped the gap note's channel path.
function backendLikeV5(subagent: string): string {
  return backendLikeBody(subagent, skillGapsChannelNoteUnscoped(subagent)) + "\n\n" + VERDICT_HANDOFF_NOTE;
}

// `155`: the orchestrator never forwards a report, so `testTargets` never reached @test. Test hints
// have one home now, the `backend/test` channel file the SubagentStart hook names (a direct route, or
// `testHintRoutes` for a later @test step), and the report only records where they went.
const BACKEND_TEST_HINTS_NOTE =
  "## Test hints\n" +
  "\n" +
  "Test hints never go in this report. When your injected context names a channel file for `test` (a direct " +
  "route, or test hints because @test runs later in this workflow), write your hints there in the shape it gives " +
  "and name that path in `testHints`; otherwise `testHints` is `none: no later @test step`. They are hints, not " +
  "@test's scope: do not try to list everything @test should cover, and do list in `notHandled` every case you " +
  "deliberately left open.\n" +
  "\n" +
  "List every pre-handoff check you ran in `preHandoffChecks`, copied verbatim with its result, and mark one `n/a` " +
  "only when it does not apply to your change. Run the project's own static check yourself before handing off, " +
  "through the project's own recipe or script rather than the raw tool under it; do not leave it to the test agent.";

// The body before `340` shortened it.
function backendReportV8(): string {
  return (
    "Always return a JSON report at the end of your work. Output it as a fenced `json` code block:\n" +
    "\n" +
    "```json\n" +
    "{\n" +
    '  "subagent": "backend",\n' +
    '  "verdict": "SUCCESS | FAIL",\n' +
    '  "skillsTriage": { "loaded": ["<skill-id>"], "skipped": [{ "id": "<skill-id>", "reason": "<why skipped>" }] },\n' +
    '  "description": "<summary of what was implemented>",\n' +
    '  "preHandoffChecks": [{ "command": "<exact command run>", "result": "pass | fail | n/a" }],\n' +
    '  "testHints": "<channel file you wrote your test hints to, or \'none: no later @test step\'>"\n' +
    "}\n" +
    "```\n" +
    "\n" +
    BACKEND_TEST_HINTS_NOTE +
    "\n\n" +
    skillGapsChannelNote("backend") +
    "\n\n" +
    VERDICT_HANDOFF_NOTE
  );
}

// `340`: the gap note of the shortened bodies: the same path, shape and rule as `skillGapsChannelNote`, in fewer words.
function skillGapsNote(subagent: string): string {
  return (
    "If a skill you loaded lacked something you had to work out from the code, write " +
    `\`.claude/channels/<scope>/scribe/${subagent}.1.md\` (\`<scope>\` is the channel scope named in your ` +
    "injected context) with a fenced `json` block: " +
    '`{ "skill_gaps": [{ "skill": "<skill-id>", "missing": "<what it did not tell you>" }] }`. ' +
    "Leave it unwritten when nothing was missing; never write a gap just to fill the file."
  );
}

// `340`: the opening line every shortened body shares.
const REPORT_INTRO = "Always end your work with a JSON report in a fenced `json` code block:\n";

// `340`: shorter wording, the same fields and rules. The gap and verdict notes stay verbatim (shared with
// the frontend, mobile and infra bodies).
// The body before `425`.
const BACKEND_REPORT_V9 =
  REPORT_INTRO +
  "\n" +
  "```json\n" +
  "{\n" +
  '  "subagent": "backend",\n' +
  '  "verdict": "SUCCESS | FAIL",\n' +
  '  "skillsTriage": { "loaded": ["<skill-id>"], "skipped": [{ "id": "<skill-id>", "reason": "<why skipped>" }] },\n' +
  '  "description": "<summary of what was implemented>",\n' +
  '  "preHandoffChecks": [{ "command": "<exact command run>", "result": "pass | fail | n/a" }],\n' +
  '  "testHints": "<channel file you wrote your test hints to, or \'none: no later @test step\'>"\n' +
  "}\n" +
  "```\n" +
  "\n" +
  "## Test hints\n" +
  "\n" +
  "Never put test hints in this report. When your injected context names a channel file for `test` (a direct " +
  "route, or a later @test step), write them there in its shape and name that path in `testHints`; else " +
  "`testHints` is `none: no later @test step`. Hints are not @test's scope: don't list all it should cover, but " +
  "list in `notHandled` every case you deliberately left open.\n" +
  "\n" +
  "`preHandoffChecks`: every pre-handoff check you ran, verbatim with its result; `n/a` only when one does not " +
  "apply to your change. Run the project's own static check yourself, through its recipe or script (not the raw " +
  "tool under it); never leave it to the test agent.\n" +
  "\n" +
  skillGapsNote("backend") +
  "\n\n" +
  VERDICT_HANDOFF_NOTE;

function backendLikeBody(subagent: string, gapsNote: string): string {
  return (
    "Always return a JSON report at the end of your work. Output it as a fenced `json` code block:\n" +
    "\n" +
    "```json\n" +
    "{\n" +
    `  "subagent": "${subagent}",\n` +
    '  "verdict": "SUCCESS | FAIL",\n' +
    '  "skillsTriage": { "loaded": ["<skill-id>"], "skipped": [{ "id": "<skill-id>", "reason": "<why skipped>" }] },\n' +
    '  "description": "<summary of what was implemented>"\n' +
    "}\n" +
    "```\n" +
    "\n" +
    gapsNote
  );
}

// `114`: the scribe carries no verdict, so `VERDICT_HANDOFF_NOTE` never reached it, and a finished
// scribe ended `HANDOFF: done` — a label no workflow routes, so the orchestrator stopped and asked.
// `112`'s acknowledgement line lived only in the SubagentStart block, which a RESUMED scribe never
// gets. Both rules travel here (and in plugins/maestro/agents/scribe.md), in the order
// `parseGapsHandled` and `lastHandoffLabel` read them: the gap line first, the HANDOFF line last.
// `239` (from 254): an unfinished scribe picks its label by which files must still change.
const SCRIBE_UNFINISHED =
  "When an edit you may not make is left, pick the label by the files that must still change:\n" +
  `   - Every remaining edit is in a test file (a pin to widen or update): \`HANDOFF: ${SCRIBE_TEST_FOLLOWUP_LABEL}\`.\n` +
  "   - Any other file must change too, even when the test edit follows from it: " +
  `\`HANDOFF: ${SCRIBE_BUILDER_PARTIAL_LABEL}\`. When your injected routes hold one such label per builder, ` +
  "copy the one that names the builder of those files.\n" +
  "   - Your injected routes have no such label: `HANDOFF: partial` with the reason in the body. The orchestrator's " +
  "unrouted check stops there and asks the user. Write the bare word only in this case: where the label above " +
  "exists, `partial` is read as that label.\n" +
  "   Use each of the first two labels at most once per task: report a second need as a known gap in the body " +
  "and end with `HANDOFF: success`.";

function scribeEndingNote(gapsDir: string, unfinished: string): string {
  return (
    "End your final message with these plain-text lines, in this order:\n" +
    "\n" +
    "1. `SKILL_GAPS_HANDLED: <file>, <file>, …` — only when you acted on skill-gap reports from " +
    `\`${gapsDir}\`. Name every gap file you acted on, including one handled by enrichment only, ` +
    "one with a remainder left to enrich, and one with no graph to enrich. A gap file you do not " +
    "name stays in your channel for the next scribe run.\n" +
    "2. `HANDOFF: <label>` — always last. `HANDOFF: success` when the documentation is done, even if you " +
    "skipped a step (a graph refresh skipped for lack of a tsconfig, targets left to enrich): report skipped " +
    "steps in the report body, never through the label. `done` or `complete` is not a label — no workflow " +
    "routes it. " +
    unfinished
  );
}

// `148`: a count tells the reader nothing checkable, so the report names each file, the source it
// was verified against, any stamp failure, and what was deliberately left alone. Project-neutral.
const scribeReport = (unfinished: string): string =>
  "Always return a JSON report at the end of your work. Output it as a fenced `json` code block:\n" +
  "\n" +
  "```json\n" +
  "{\n" +
  '  "subagent": "scribe",\n' +
  '  "skillsTriage": { "loaded": ["<skill-id>"], "skipped": [{ "id": "<skill-id>", "reason": "<why skipped>" }] },\n' +
  '  "agentsMdUpdated": 0,\n' +
  '  "docsUpdated": 0,\n' +
  '  "claudeFilesUpdated": 0,\n' +
  '  "changelogUpdated": false,\n' +
  '  "description": "<summary of what was updated>",\n' +
  '  "files": [\n' +
  "    {\n" +
  '      "path": "<file path>",\n' +
  '      "action": "edited | stamped-only",\n' +
  '      "verifiedAgainstCode": ["<source file(s) actually read to support the claims>"],\n' +
  '      "stampFailures": ["<exact error text, or omit if none>"]\n' +
  "    }\n" +
  "  ],\n" +
  '  "changelogEntryAdded": "yes | no (<why>)",\n' +
  '  "intentionallyNotTouched": ["<published, generated or changelog files left alone>"]\n' +
  "}\n" +
  "```\n" +
  "\n" +
  "After the JSON block, add these lines in plain text:\n" +
  "\n" +
  "- `Verified against code: <source file(s) read>` for each edited file.\n" +
  "- `CHANGELOG entry added: yes/no (<why>)`.\n" +
  "- `Files: <path> — edited | stamped only` per file, then `Stamp failures: <path> — <exact error>` (or `none`).\n" +
  "- `Intentionally NOT touched: <files left alone>` (or `none`).\n" +
  "\n" +
  "The scribe is read-only on application code and on published or generated files: never edit them.\n" +
  "\n" +
  scribeEndingNote(".claude/channels/<scope>/scribe/", unfinished) +
  "\n\n" +
  '"Claude files" covers any file under `.claude/agents/`, `.claude/rules/`, or `.claude/skills/`. ' +
  "Use the counts to keep the handoff message small — do not list individual file names unless the caller asks.";

// The body before `340` shortened it.
const SCRIBE_REPORT_V6 = scribeReport(SCRIBE_UNFINISHED);

// `340`: shorter wording, the same fields, lines and ending rule. The ending note keeps the order
// `parseGapsHandled` and `lastHandoffLabel` read: the gap line first, the HANDOFF line last.
// The body before `425`.
const SCRIBE_REPORT_V7 =
  REPORT_INTRO +
  "\n" +
  "```json\n" +
  "{\n" +
  '  "subagent": "scribe",\n' +
  '  "skillsTriage": { "loaded": ["<skill-id>"], "skipped": [{ "id": "<skill-id>", "reason": "<why skipped>" }] },\n' +
  '  "agentsMdUpdated": 0,\n' +
  '  "docsUpdated": 0,\n' +
  '  "claudeFilesUpdated": 0,\n' +
  '  "changelogUpdated": false,\n' +
  '  "description": "<summary of what was updated>",\n' +
  '  "files": [\n' +
  "    {\n" +
  '      "path": "<file path>",\n' +
  '      "action": "edited | stamped-only",\n' +
  '      "verifiedAgainstCode": ["<source file(s) actually read to support the claims>"],\n' +
  '      "stampFailures": ["<exact error text, or omit if none>"]\n' +
  "    }\n" +
  "  ],\n" +
  '  "changelogEntryAdded": "yes | no (<why>)",\n' +
  '  "intentionallyNotTouched": ["<published, generated or changelog files left alone>"]\n' +
  "}\n" +
  "```\n" +
  "\n" +
  "Then, in plain text: `Verified against code: <source file(s) read>` per edited file; " +
  "`CHANGELOG entry added: yes/no (<why>)`; `Files: <path> — edited | stamped only` per file, then " +
  "`Stamp failures: <path> — <exact error>` (or `none`); `Intentionally NOT touched: <files left alone>` (or `none`).\n" +
  "\n" +
  'Never edit application code or published or generated files. "Claude files" are files under ' +
  "`.claude/agents/`, `.claude/rules/` or `.claude/skills/`; the counts keep the handoff small, so name files " +
  "only when the caller asks.\n" +
  "\n" +
  "End your final message with these plain-text lines, in this order:\n" +
  "\n" +
  "1. `SKILL_GAPS_HANDLED: <file>, <file>, …` — only when you acted on skill-gap reports from " +
  "`.claude/channels/<scope>/scribe/`. Name every gap file you acted on (enrichment only, a remainder left to " +
  "enrich, or no graph to enrich included); one you do not name stays in your channel for the next scribe run.\n" +
  "2. `HANDOFF: <label>` — always last. `HANDOFF: success` when the documentation is done, even with a step " +
  "skipped (a graph refresh with no tsconfig, targets left to enrich): report skipped steps in the body, never " +
  "through the label. `done` or `complete` is not a label — no workflow routes it. When an edit you may not make " +
  "is left, pick the label by the files that must still change:\n" +
  `   - Every remaining edit is in a test file (a pin to widen or update): \`HANDOFF: ${SCRIBE_TEST_FOLLOWUP_LABEL}\`.\n` +
  "   - Any other file must change too, even when the test edit follows from it: " +
  `\`HANDOFF: ${SCRIBE_BUILDER_PARTIAL_LABEL}\`; when your injected routes hold one such label per builder, ` +
  "copy the one naming the builder of those files.\n" +
  "   - Your injected routes have no such label: `HANDOFF: partial` with the reason in the body; the orchestrator's " +
  "unrouted check stops there and asks the user. Only then write the bare word: where the label above exists, " +
  "`partial` is read as that label.\n" +
  "   Use each of the first two labels at most once per task: report a second need as a known gap in the body " +
  "and end with `HANDOFF: success`.";

// `155`: implementer hints (`<sender>/test` in the test lane) never set the scope. The plan comes from
// the acceptance criteria and the code first; the three new fields make that checkable by the
// reviewer, through the test -> reviewer handoff that carries the same three.
// The body before `knownGaps`.
const TEST_REPORT_V8 =
  "Always return a JSON report at the end of your work. Output it as a fenced `json` code block:\n" +
  "\n" +
  "```json\n" +
  "{\n" +
  '  "subagent": "test",\n' +
  '  "verdict": "SUCCESS | FAIL",\n' +
  '  "skillsTriage": { "loaded": ["<skill-id>"], "skipped": [{ "id": "<skill-id>", "reason": "<why skipped>" }] },\n' +
  '  "testResult": "<N passed, N failed>",\n' +
  '  "description": "<summary of what was tested>",\n' +
  '  "gates": [{ "command": "<exact command run>", "result": "<exit code, N passed / N failed>" }],\n' +
  '  "gatesSkipped": [{ "command": "<command not run>", "reason": "<why>" }],\n' +
  '  "acceptanceCoverage": [{ "criterion": "<ticket acceptance criterion>", "tests": ["<test name>"], "reason": "<required when tests is empty>" }],\n' +
  '  "testOrigin": {\n' +
  '    "fromHints": ["<test name>"],\n' +
  '    "independent": [{ "test": "<test name>", "source": "<acceptance criterion | file:line code path | failure mode not in hints>" }]\n' +
  "  },\n" +
  '  "hintsSkipped": [{ "hint": "<implementer hint>", "reason": "<one line>" }],\n' +
  '  "notCaught": ["<one line per new test: what this test would NOT catch>"]\n' +
  "}\n" +
  "```\n" +
  "\n" +
  "`gates` lists the exact verify commands you ran, copied verbatim with their result: the project test suite, " +
  "lint, static check or typecheck, and any parity or generated-artifact check the change touches. " +
  "Any of those you did not run goes in `gatesSkipped` with a reason. A verdict of SUCCESS is invalid if any of " +
  "them was skipped without a stated reason.\n" +
  "\n" +
  "Build your test plan from the ticket's acceptance criteria and the code (the diff and the modules it touches) " +
  "before you read any implementer hints in your channel. The hints are neither the minimum nor the scope, and they " +
  "never narrow your plan. Then compare: add a hint that names a real behavior, failure mode or `notHandled` case " +
  "your plan missed; drop one you judge wrong or redundant and list it in `hintsSkipped` with the reason. Run tests " +
  "through the project's own recipe or script (the hints' `howToRun` names it), never the raw tool under it.\n" +
  "\n" +
  "A hint never makes you add a test framework, runner, config, folder structure or kind of test the project does " +
  "not have yet. Work within the test setup that exists; a hint that only an absent setup could cover goes in " +
  "`hintsSkipped` with that reason, so the user can decide whether to add one.\n" +
  "\n" +
  "`acceptanceCoverage` maps every acceptance criterion to its tests, or gives the reason it has none. `testOrigin` " +
  "splits your tests between those a hint suggested and those you found yourself, each with its source. Write the " +
  "same three facts into the reviewer's handoff (`acceptance_coverage`, `test_origin`, `hints_skipped`).\n" +
  "\n" +
  "For each new test you write, add one line to `notCaught` saying what that test would NOT catch, for example " +
  "closed or empty input, a copy of a file that no test compares, or a missing feature rather than a wrong one.\n" +
  "\n" +
  skillGapsChannelNote("test") +
  "\n\n" +
  VERDICT_HANDOFF_NOTE;

// `knownGaps`: @test failed a run for outdated docs a later @scribe owned, and for a generated-file
// diff against HEAD that nothing commits during a run. Neither had a route, so the run stopped.
// Built from V8 by two anchored inserts; the report-defaults test asserts both landed.
// The body before `298` left the full suite to the landing.
const TEST_REPORT_V9 = TEST_REPORT_V8.replace(
  '  "notCaught": [',
  '  "knownGaps": [{ "issue": "<what is not right yet>", "owner": "<later step, e.g. @scribe, or \'after commit\'>", "reason": "<why it is not a failure of this step>" }],\n' +
    '  "notCaught": ['
).replace(
  "\n\nFor each new test you write",
  "\n\n" +
    "FAIL only for a defect in the code or tests this task changed. Two things are never a FAIL, and go in " +
    "`knownGaps` instead: work a LATER step on the workflow's success path owns (outdated README, CLAUDE.md or " +
    "docs when @scribe runs after you; a review finding when @reviewer does), and a check that can only pass " +
    "once the work is committed (for example a generated-file check that diffs against HEAD: compare the " +
    "regenerated files to the working tree instead, and record the result). Write the same list into the " +
    "reviewer's handoff as `known_gaps`.\n" +
    "\n" +
    "For each new test you write"
);

// `298`: the full suite runs once, at the landing. Not running it before that is a stated reason.
// The body before `340` shortened it.
const TEST_REPORT_V10 = TEST_REPORT_V9.replace(
  "copied verbatim with their result: the project test suite, ",
  "copied verbatim with their result: the tests you wrote plus those affected by the change, "
).replace(
  "them was skipped without a stated reason.\n",
  "them was skipped without a stated reason. The project's full suite runs once, at the landing: unless the " +
    "orchestrator asked you to run it, list it in `gatesSkipped` with the reason `full suite: left to the landing`, " +
    "which is a valid reason.\n"
);

// `340`: shorter wording, the same fields and rules. The gap and verdict notes stay verbatim.
// The body before `425`.
const TEST_REPORT_V11 =
  REPORT_INTRO +
  "\n" +
  "```json\n" +
  "{\n" +
  '  "subagent": "test",\n' +
  '  "verdict": "SUCCESS | FAIL",\n' +
  '  "skillsTriage": { "loaded": ["<skill-id>"], "skipped": [{ "id": "<skill-id>", "reason": "<why skipped>" }] },\n' +
  '  "testResult": "<N passed, N failed>",\n' +
  '  "description": "<summary of what was tested>",\n' +
  '  "gates": [{ "command": "<exact command run>", "result": "<exit code, N passed / N failed>" }],\n' +
  '  "gatesSkipped": [{ "command": "<command not run>", "reason": "<why>" }],\n' +
  '  "acceptanceCoverage": [{ "criterion": "<ticket acceptance criterion>", "tests": ["<test name>"], "reason": "<required when tests is empty>" }],\n' +
  '  "testOrigin": {\n' +
  '    "fromHints": ["<test name>"],\n' +
  '    "independent": [{ "test": "<test name>", "source": "<acceptance criterion | file:line code path | failure mode not in hints>" }]\n' +
  "  },\n" +
  '  "hintsSkipped": [{ "hint": "<implementer hint>", "reason": "<one line>" }],\n' +
  '  "knownGaps": [{ "issue": "<what is not right yet>", "owner": "<later step, e.g. @scribe, or \'after commit\'>", "reason": "<why it is not a failure of this step>" }],\n' +
  '  "notCaught": ["<one line per new test: what this test would NOT catch>"]\n' +
  "}\n" +
  "```\n" +
  "\n" +
  "`gates`: each verify command you ran, verbatim with its result: the tests you wrote plus those affected by the " +
  "change, lint, static check or typecheck, and any parity or generated-artifact check the change touches. One not " +
  "run goes in `gatesSkipped` with a reason; SUCCESS is invalid if one was skipped without a reason. The full suite " +
  "runs once, at the landing: unless the orchestrator asked for it, list it in `gatesSkipped` with the reason " +
  "`full suite: left to the landing`, which is a valid reason.\n" +
  "\n" +
  "Plan from the ticket's acceptance criteria and the code (the diff and the modules it touches) before reading the " +
  "implementer hints in your channel: hints are neither the minimum nor the scope and never narrow the plan. Then " +
  "add a hint naming a real behavior, failure mode or `notHandled` case you missed; list one you judge wrong or " +
  "redundant in `hintsSkipped` with the reason. Run tests through the project's own recipe or script (the hints' " +
  "`howToRun`), never the raw tool under it.\n" +
  "\n" +
  "A hint never makes you add a test framework, runner, config, folder structure or kind of test the project does " +
  "not have yet: one only an absent setup could cover goes in `hintsSkipped` with that reason, for the user to decide.\n" +
  "\n" +
  "`acceptanceCoverage` maps every acceptance criterion to its tests, or the reason it has none; `testOrigin` " +
  "splits your tests into hint-suggested and self-found, each with its source. Copy these three into the " +
  "reviewer's handoff (`acceptance_coverage`, `test_origin`, `hints_skipped`).\n" +
  "\n" +
  "FAIL only for a defect in the code or tests this task changed. Two things are never a FAIL; they go in " +
  "`knownGaps` (in the reviewer's handoff, `known_gaps`): work a LATER step on the workflow's success path owns " +
  "(outdated README, CLAUDE.md or docs when @scribe runs after you; a review finding when @reviewer does), and a " +
  "check that can only pass once the work is committed (a generated-file diff against HEAD: compare the " +
  "regenerated files to the working tree instead, and record the result).\n" +
  "\n" +
  "Per new test, one `notCaught` line on what it would NOT catch (closed or empty input, a file copy no test " +
  "compares, a missing feature rather than a wrong one).\n" +
  "\n" +
  skillGapsNote("test") +
  "\n\n" +
  VERDICT_HANDOFF_NOTE;

// `425`: one short plain-text reply replaces the JSON report. Detail a later agent needs lives in the
// handoff file's shape; the main session reads a reply, and opens a handoff file only on a `more:` line.
function replyFormat(opts: { verdict: boolean; gapsLine: boolean }): string {
  return (
    "End with a plain-text reply of at most 500 characters, resumed runs too. No JSON, no list of files read or " +
    "changed, nothing your handoff file, the task file or the diff already holds:\n" +
    "\n" +
    "```\n" +
    (opts.verdict ? "verdict: SUCCESS | FAIL\n" : "") +
    "result: <one line>\n" +
    "checks: <each command and its result, and the commit or tree they ran on>\n" +
    'not run or failed: <check and reason, or "none">\n' +
    'doubts: <deviations, assumptions, untested criteria, known gaps: what could change a decision; or "none">\n' +
    "more: <handoff file path, only when something important did not fit>\n" +
    (opts.gapsLine ? "SKILL_GAPS_HANDLED: <file>, <file>, … (only when it applies)\n" : "") +
    "HANDOFF: <label>\n" +
    "```\n" +
    "\n" +
    'The full suite left to the landing is no check "not run". Only three cases may pass 500 characters, and no ' +
    "fact is ever dropped to fit: a refused handoff-file write (the reply carries the payload); a `blocked` or " +
    "unrouted `partial` ending (say exactly what the user must do or what change is left); failures, skipped " +
    "checks, doubts or findings with no handoff file to hold them."
  );
}

const VERDICT_LINE_NOTE =
  "Your `verdict:` and `HANDOFF:` lines must agree: a real defect ends with the matching condition-edge label " +
  "when the workflow has one. FAIL with `HANDOFF: success`, or no `HANDOFF:` line, is never read as success.";

const BUILDER_REPLY = replyFormat({ verdict: true, gapsLine: false });

function builderReport(subagent: string): string {
  return BUILDER_REPLY + "\n\n" + skillGapsNote(subagent) + "\n\n" + VERDICT_LINE_NOTE;
}

const BACKEND_REPORT =
  BUILDER_REPLY +
  "\n\n" +
  "Test hints go only to the channel file your injected context names for `test`, in its shape; list in " +
  "`notHandled` every case you deliberately left open. Run the project's own static check yourself, through its " +
  "recipe; never leave it to the test agent.\n" +
  "\n" +
  skillGapsNote("backend") +
  "\n\n" +
  VERDICT_LINE_NOTE;

const SCRIBE_REPORT =
  replyFormat({ verdict: false, gapsLine: true }) +
  "\n\n" +
  "Never edit application code or published or generated files.\n" +
  "\n" +
  "`SKILL_GAPS_HANDLED` names every gap file from `.claude/channels/<scope>/scribe/` you acted on (enrichment " +
  "only, a remainder left to enrich, or no graph to enrich included); one you do not name stays for the next " +
  "scribe run. `HANDOFF: <label>` is always last. `HANDOFF: success` when the documentation is done, even with a " +
  "step skipped (a graph refresh with no tsconfig, targets left to enrich): put skipped steps on `not run or " +
  "failed`, never in the label. `done` or `complete` is not a label. When an edit you may not make is left, pick " +
  "the label by the files that must still change:\n" +
  `   - Every remaining edit is in a test file (a pin to widen or update): \`HANDOFF: ${SCRIBE_TEST_FOLLOWUP_LABEL}\`.\n` +
  "   - Any other file must change too, even when the test edit follows from it: " +
  `\`HANDOFF: ${SCRIBE_BUILDER_PARTIAL_LABEL}\`; when your injected routes hold one such label per builder, ` +
  "copy the one naming the builder of those files.\n" +
  "   - Your injected routes have no such label: `HANDOFF: partial` with the reason in the reply; the " +
  "orchestrator's unrouted check stops there and asks the user. Only then write the bare word: where the label " +
  "above exists, `partial` is read as that label.\n" +
  "   Use each of the first two labels at most once per task: report a second need on `doubts` as a known gap and " +
  "end with `HANDOFF: success`.";

const TEST_REPORT =
  BUILDER_REPLY +
  "\n\n" +
  "Checks: the tests you wrote plus those affected by the change, lint, static check or typecheck, and any parity " +
  "or generated-artifact check the change touches, each run after your last edit. One not run goes on `not run or " +
  "failed` with its reason; SUCCESS is invalid if one was skipped without a reason. The full suite runs once, at " +
  "the landing, unless the orchestrator asked for it.\n" +
  "\n" +
  "Plan from the ticket's acceptance criteria and the code (the diff and the modules it touches) before reading the " +
  "implementer hints in your channel: hints are neither the minimum nor the scope and never narrow the plan. Then " +
  "add a hint naming a real behavior, failure mode or `notHandled` case you missed. Run tests through the " +
  "project's own recipe or script (the hints' `howToRun`), never the raw tool under it. A hint never makes you add " +
  "a test framework, runner, config, folder structure or kind of test the project does not have yet: skip it, " +
  "for the user to decide.\n" +
  "\n" +
  "The reviewer's handoff carries the detail: `commands_run`, `acceptance_coverage` (every criterion to its " +
  "tests, or why none), `test_origin` (hint-suggested vs self-found, with sources), `hints_skipped` (each with its " +
  "reason) and `known_gaps`. With no reviewer handoff, failures, untested criteria and known gaps go in the reply.\n" +
  "\n" +
  "FAIL only for a defect in the code or tests this task changed. Never a FAIL, a known gap instead: work a LATER " +
  "step on the success path owns (docs when @scribe runs after you; a review finding when @reviewer does), and a " +
  "check that can only pass once the work is committed (a generated-file diff against HEAD: compare the " +
  "regenerated files to the working tree instead).\n" +
  "\n" +
  skillGapsNote("test") +
  "\n\n" +
  VERDICT_LINE_NOTE;

/**
 * The exact bodies stripped from
 * `plugins/maestro/agents/{backend,frontend,mobile,infra,scribe,test}.md` — one row per agent,
 * `report_id` equal to the agent's own name. `infra` never had a report body inline to begin with
 * (`050` wrote it stripped, the same as the other three implementation agents by this point) and
 * is seeded here directly rather than "moved" from a prior body. `refactor`/`reviewer` are
 * deliberately absent: they never had a `## Mandatory Output Format` section (their own
 * `## Mandatory Output` sections are a different heading and untouched by this migration), so they
 * get no seed row and resolve to `"none"`, exactly as before.
 */
const SEED_REPORTS: Record<string, string> = {
  backend: BACKEND_REPORT,
  frontend: builderReport("frontend"),
  mobile: builderReport("mobile"),
  infra: builderReport("infra"),
  scribe: SCRIBE_REPORT,
  test: TEST_REPORT,
};

// ---------------------------------------------------------------------------
// Superseded seeds
// ---------------------------------------------------------------------------

/**
 * The superseded bodies this file still recognises, per agent, oldest first.
 *
 * `seedIfEmpty` only fires on a store that has never been written to, so on any machine that has
 * ever opened this db, editing `SEED_REPORTS` above does NOTHING on its own. This list closes that:
 * a row whose content matches a body here VERBATIM was never touched by a human, so it is safe to
 * move forward; a row that matches nothing here is either current or hand-edited, and either way is
 * left alone. `report-sync.ts` uses the same list to adopt an untracked project file.
 *
 * `340`: IT KEEPS AT MOST TWO BODIES PER AGENT, the two most recently superseded. A store row or an
 * untouched project copy one or two versions behind still upgrades silently; an older one no longer
 * matches and is left as it is. That is safe because `/maestro-update`'s reconcile offer
 * (`report-reconcile.ts`, `maestro-report-reconcile.cjs`) handles every copy the sync reports
 * stale-customized, and it is what stops this list from growing by one body per wording change.
 *
 * When you change a body in `SEED_REPORTS`, move its previous text here verbatim and drop the oldest
 * entry past two. A body changed without being recorded here simply stops propagating — silently.
 */
const PRIOR_SEEDS: Record<string, string[]> = {
  backend: [backendReportV8(), BACKEND_REPORT_V9],
  frontend: [backendLikeV5("frontend"), backendLikeV6("frontend")],
  mobile: [backendLikeV5("mobile"), backendLikeV6("mobile")],
  infra: [backendLikeV5("infra"), backendLikeV6("infra")],
  scribe: [SCRIBE_REPORT_V6, SCRIBE_REPORT_V7],
  test: [TEST_REPORT_V10, TEST_REPORT_V11],
};

function openDb(dbPath: string): DatabaseSync {
  // Can be opened on a machine where `~/.claude` itself doesn't exist yet (no Claude Code session
  // has ever run there) — `DatabaseSync` doesn't create parent directories, so this makes the
  // store as robust as the file it's meant to complement.
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS reports (
      report_id TEXT PRIMARY KEY,
      content   TEXT NOT NULL,
      version   INTEGER NOT NULL
    )
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS agent_reports (
      agent_name TEXT PRIMARY KEY,
      report_id  TEXT NOT NULL
    )
  `);
  seedIfEmpty(db);
  refreshSupersededSeeds(db);
  return db;
}

/**
 * Move any row still carrying a superseded seed body forward to the current one, bumping its
 * `version` so `report-sync.ts` refreshes the project copies it has already materialized.
 *
 * A row the user edited matches nothing in `PRIOR_SEEDS` and is left exactly as it is — the same
 * "never clobber a customization" rule `syncProjectReports` applies to `.claude/reports/*.md`.
 * Idempotent: after one pass the content matches the CURRENT seed, which is not in the prior list.
 */
function refreshSupersededSeeds(db: DatabaseSync): void {
  const select = db.prepare(
    "SELECT r.report_id AS id, r.content AS content, r.version AS version" +
      " FROM reports r JOIN agent_reports a ON a.report_id = r.report_id WHERE a.agent_name = ?"
  );
  const update = db.prepare("UPDATE reports SET content = ?, version = ? WHERE report_id = ?");

  db.exec("BEGIN");
  try {
    for (const [agentName, current] of Object.entries(SEED_REPORTS)) {
      const row = select.get(agentName) as { id: string; content: string; version: number } | undefined;
      if (!row) continue;
      if (!(PRIOR_SEEDS[agentName] ?? []).includes(row.content)) continue;
      update.run(current, row.version + 1, row.id);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/** Idempotent: only runs when `reports` has never been written to, on THIS db file. */
function seedIfEmpty(db: DatabaseSync): void {
  const row = db.prepare("SELECT COUNT(*) AS n FROM reports").get() as { n: number };
  if (row.n > 0) return;
  db.exec("BEGIN");
  try {
    const insertReport = db.prepare("INSERT INTO reports (report_id, content, version) VALUES (?, ?, 1)");
    const insertAgent = db.prepare("INSERT OR REPLACE INTO agent_reports (agent_name, report_id) VALUES (?, ?)");
    for (const [agentName, content] of Object.entries(SEED_REPORTS)) {
      insertReport.run(agentName, content);
      insertAgent.run(agentName, agentName);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/**
 * Every body ever seeded for `agentName`, oldest first — the superseded history `refreshSupersededSeeds`
 * above checks against, exported so a caller can tell an untracked project file that merely
 * matches an OLD default from one that matches nothing at all (`059`). Empty for an agent this
 * module has never seeded (`refactor`, `reviewer`, or any agent whose default was only ever
 * written by hand through `/templates`) — those have no recorded history, so only the current
 * content counts as "known" for them.
 */
export function priorReportSeeds(agentName: string): string[] {
  return PRIOR_SEEDS[agentName] ?? [];
}

/**
 * The body THIS build seeds for `agentName`, or null for an agent it seeds nothing for. Read without
 * opening any store (`171`): `maestro-install.js --checkout-seeds`, which `pnpm refresh:runtime` runs,
 * syncs a checkout's tracked `.claude/reports/` from this instead of the machine-wide store, whose
 * rows any other checkout's build moves forward to ITS seed on open.
 */
export function seededReportDefault(agentName: string): string | null {
  return Object.hasOwn(SEED_REPORTS, agentName) ? (SEED_REPORTS[agentName] as string) : null;
}

/** The global default report for one agent, or null when it has none. */
export function readAgentReportDefault(
  agentName: string,
  dbPath: string = DEFAULT_REPORT_DEFAULTS_DB_PATH
): ReportDefault | null {
  const db = openDb(dbPath);
  try {
    const row = db
      .prepare(
        `SELECT r.report_id AS reportId, r.content AS content, r.version AS version
         FROM agent_reports a JOIN reports r ON r.report_id = a.report_id
         WHERE a.agent_name = ?`
      )
      .get(agentName) as { reportId: string; content: string; version: number } | undefined;
    return row ?? null;
  } finally {
    db.close();
  }
}

/** One report row by its own id — for a sync step re-checking a version it already recorded. */
export function readReportById(
  reportId: string,
  dbPath: string = DEFAULT_REPORT_DEFAULTS_DB_PATH
): { content: string; version: number } | null {
  const db = openDb(dbPath);
  try {
    const row = db.prepare("SELECT content, version FROM reports WHERE report_id = ?").get(reportId) as
      { content: string; version: number } | undefined;
    return row ?? null;
  } finally {
    db.close();
  }
}

/** Every agent with a global default, keyed by agent name — what install/update sync walks. */
export function readAllAgentReportDefaults(
  dbPath: string = DEFAULT_REPORT_DEFAULTS_DB_PATH
): Record<string, ReportDefault> {
  const db = openDb(dbPath);
  try {
    const rows = db
      .prepare(
        `SELECT a.agent_name AS agentName, r.report_id AS reportId, r.content AS content, r.version AS version
         FROM agent_reports a JOIN reports r ON r.report_id = a.report_id`
      )
      .all() as Array<{ agentName: string; reportId: string; content: string; version: number }>;
    const out: Record<string, ReportDefault> = {};
    for (const row of rows) out[row.agentName] = { reportId: row.reportId, content: row.content, version: row.version };
    return out;
  } finally {
    db.close();
  }
}

/**
 * Upsert `agentName`'s global default. Keyed by the agent's OWN name — same convention the seed
 * established, and the one restriction this UI carries: it never points an agent at a `report_id`
 * shared with another agent, so `report_id` is always `agentName` here.
 *
 * Bumps `version` by 1 when a `reports` row for `agentName` already exists, else inserts at
 * version 1 — this is what makes `report-sync.ts`'s "global version advanced past
 * `syncedFrom.version`" refresh logic fire for a project that already synced the old content.
 * `reports` and `agent_reports` move together in one transaction, same discipline as `seedIfEmpty`.
 */
export function writeAgentReportDefault(
  agentName: string,
  content: string,
  dbPath: string = DEFAULT_REPORT_DEFAULTS_DB_PATH
): ReportDefault {
  const db = openDb(dbPath);
  try {
    db.exec("BEGIN");
    try {
      const existing = db.prepare("SELECT version FROM reports WHERE report_id = ?").get(agentName) as
        { version: number } | undefined;
      const version = existing ? existing.version + 1 : 1;
      db.prepare(
        `INSERT INTO reports (report_id, content, version) VALUES (?, ?, ?)
         ON CONFLICT(report_id) DO UPDATE SET content = excluded.content, version = excluded.version`
      ).run(agentName, content, version);
      db.prepare("INSERT OR REPLACE INTO agent_reports (agent_name, report_id) VALUES (?, ?)").run(
        agentName,
        agentName
      );
      db.exec("COMMIT");
      return { reportId: agentName, content, version };
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  } finally {
    db.close();
  }
}
