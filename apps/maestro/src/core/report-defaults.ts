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
import { REPLY_LIMIT_EXEMPT } from "./writing-style.js";

export type { ReportDefault };

/** `~/.claude/maestro-report-defaults.sqlite` — one store, every project on this machine. */
export const DEFAULT_REPORT_DEFAULTS_DB_PATH = path.join(os.homedir(), ".claude", "maestro-report-defaults.sqlite");

// `340`: the gap note of the shortened bodies (the pre-`340` channel note in fewer words). The note before `433`.
function skillGapsNoteV1(subagent: string): string {
  return (
    "If a skill you loaded lacked something you had to work out from the code, write " +
    `\`.claude/channels/<scope>/scribe/${subagent}.1.md\` (\`<scope>\` is the channel scope named in your ` +
    "injected context) with a fenced `json` block: " +
    '`{ "skill_gaps": [{ "skill": "<skill-id>", "missing": "<what it did not tell you>" }] }`. ' +
    "Leave it unwritten when nothing was missing; never write a gap just to fill the file."
  );
}

// `433`: the same note in fewer words, to make room for the reply rule.
function skillGapsNote(subagent: string): string {
  return (
    "If a loaded skill lacked something, write " +
    `\`.claude/channels/<scope>/scribe/${subagent}.1.md\` (\`<scope>\`: your channel scope) with a fenced \`json\` block: ` +
    '`{ "skill_gaps": [{ "skill": "<skill-id>", "missing": "<what was missing>" }] }`. ' +
    "Never write a gap just to fill the file."
  );
}

// `425`: one short plain-text reply replaces the JSON report. Detail a later agent needs lives in the
// handoff file's shape; the main session reads a reply, and opens a handoff file only on a `more:` line.
// `428`: `more:` is no standing field: a sentence says when to add it, in one form, a path the orchestrator
// opens under the task's channel scope (then `.consumed/`). `limit` is the limit's wording: the opening clause
// and the closing rule. The shape before `433`.
function replyFormatWith(opts: { verdict: boolean; gapsLine: boolean }, limit: { head: string; rule: string }): string {
  return (
    `End with a plain-text reply of ${limit.head}, resumed runs too. No JSON, no list of files read or ` +
    "changed, nothing your handoff file, the task file or the diff already holds:\n" +
    "\n" +
    "```\n" +
    (opts.verdict ? "verdict: SUCCESS | FAIL\n" : "") +
    "result: <one line>\n" +
    "checks: <each command and its result, and the commit or tree they ran on>\n" +
    'not run or failed: <check and reason, or "none">\n' +
    'doubts: <deviations, assumptions, untested criteria, known gaps: what could change a decision; or "none">\n' +
    (opts.gapsLine ? "SKILL_GAPS_HANDLED: <file>, <file>, … (only when it applies)\n" : "") +
    "HANDOFF: <label>\n" +
    "```\n" +
    "\n" +
    MORE_SENTENCE +
    " " +
    'The full suite left to the landing is no check "not run". ' +
    limit.rule
  );
}

const MORE_SENTENCE =
  "Add `more: <receiver>/<file>` (your handoff file, under the task's channel scope, then its `.consumed/` folder " +
  "once delivered) only when a fact that could change a decision is missing from the reply.";

// The two exceptions besides the uncounted lines, unchanged since `425`.
const OTHER_CASES =
  "Two other cases may pass 500 characters, and no fact is ever dropped to fit: a refused handoff-file write " +
  "(the reply carries the payload); a `blocked` or unrouted `partial` ending (say exactly what the user must do " +
  "or what change is left).";

// The limit before `430`: doubts passed 500 characters only when no handoff file held them.
const LIMIT_V2 = {
  head: "at most 500 characters",
  rule:
    "Only three cases may pass 500 characters, and no fact is ever dropped to fit: a refused handoff-file write " +
    "(the reply carries the payload); a `blocked` or unrouted `partial` ending (say exactly what the user must do " +
    "or what change is left); failures, skipped checks, doubts or findings with no handoff file to hold them.",
};

const EXEMPT_RULE =
  REPLY_LIMIT_EXEMPT.charAt(0).toUpperCase() +
  REPLY_LIMIT_EXEMPT.slice(1) +
  ": one short line each, only when it could change a decision; a failed or skipped check is always named. ";

// `430`: doubts, failures and failed or skipped checks never count toward the 500 characters, so none is left
// out to stay short; each takes one short line, only when it could change a decision.
const LIMIT_V3 = { head: `at most 500 characters plus ${REPLY_LIMIT_EXEMPT}`, rule: EXEMPT_RULE + OTHER_CASES };

// The format `428` shipped, before `430`.
function replyFormatV2(opts: { verdict: boolean; gapsLine: boolean }): string {
  return replyFormatWith(opts, LIMIT_V2);
}

// The format `430` shipped, before `433`.
function replyFormatV3(opts: { verdict: boolean; gapsLine: boolean }): string {
  return replyFormatWith(opts, LIMIT_V3);
}

// `433`: only facts new and useful to the main session. `result:` is the outcome, `checks:` only checks, always under
// the headings; the leave-out clause no longer covers doubts or failures. One the main session already has is named in
// a few words; a new or changed one, or one known only from a handoff file (the main session opens one only on a
// `more:` line), is one self-contained line. A point found fine is no doubt; the full suite left to the landing is
// never mentioned.
function replyFormat(opts: { verdict: boolean; gapsLine: boolean }): string {
  return (
    `End with this plain-text reply, every heading kept, at most 500 characters plus ${REPLY_LIMIT_EXEMPT}, ` +
    "resumed runs too. No JSON or file list; nothing the handoff file, task file or diff holds, except " +
    `${REPLY_LIMIT_EXEMPT}:\n` +
    "\n" +
    "```\n" +
    (opts.verdict ? "verdict: SUCCESS | FAIL\n" : "") +
    "result: <the outcome, one sentence>\n" +
    "checks: <each check, its result and the commit or tree>\n" +
    'not run or failed: <check and reason, or "none">\n' +
    'doubts: <open points that could change a decision; or "none">\n' +
    (opts.gapsLine ? "SKILL_GAPS_HANDLED: <file>, <file>, … (only when it applies)\n" : "") +
    "HANDOFF: <label>\n" +
    "```\n" +
    "\n" +
    MORE_SENTENCE +
    " " +
    EXEMPT_RULE +
    "One the main session has (prompt, task file, your earlier reply), unchanged: a few words " +
    "(`known: <test file> (2)`); else, handoff-only ones too, one line: what, why, what is needed. " +
    "A point found fine is no doubt; never mention the full suite left to the landing. " +
    OTHER_CASES
  );
}

const VERDICT_LINE_NOTE =
  "Your `verdict:` and `HANDOFF:` lines must agree: a real defect ends with the matching condition-edge label " +
  "when the workflow has one. FAIL with `HANDOFF: success`, or no `HANDOFF:` line, is never read as success.";

const BUILDER_REPLY = replyFormat({ verdict: true, gapsLine: false });

type GapNote = (subagent: string) => string;

function builderReport(subagent: string, reply: string = BUILDER_REPLY, gaps: GapNote = skillGapsNote): string {
  return reply + "\n\n" + gaps(subagent) + "\n\n" + VERDICT_LINE_NOTE;
}

// The body before `430`.
function builderReportV2(subagent: string): string {
  return builderReport(subagent, replyFormatV2({ verdict: true, gapsLine: false }), skillGapsNoteV1);
}

// The body before `433`.
function builderReportV3(subagent: string): string {
  return builderReport(subagent, replyFormatV3({ verdict: true, gapsLine: false }), skillGapsNoteV1);
}

// The backend's own lines before `433`.
const BACKEND_HINTS_V1 =
  "Test hints go only to the channel file your injected context names for `test`, in its shape; list in " +
  "`notHandled` every case you deliberately left open. Run the project's own static check yourself, through its " +
  "recipe; never leave it to the test agent.";

const BACKEND_HINTS =
  "Test hints go only to your `test` channel file, in its shape; cases left open in `notHandled`. " +
  "Run the project's own static check yourself, through its recipe, never via the test agent.";

const backendReport = (reply: string, hints: string = BACKEND_HINTS, gaps: GapNote = skillGapsNote): string =>
  reply + "\n\n" + hints + "\n" + "\n" + gaps("backend") + "\n\n" + VERDICT_LINE_NOTE;

// The body before `430`.
const BACKEND_REPORT_V11 = backendReport(
  replyFormatV2({ verdict: true, gapsLine: false }),
  BACKEND_HINTS_V1,
  skillGapsNoteV1
);
// The body before `433`.
const BACKEND_REPORT_V12 = backendReport(
  replyFormatV3({ verdict: true, gapsLine: false }),
  BACKEND_HINTS_V1,
  skillGapsNoteV1
);
const BACKEND_REPORT = backendReport(BUILDER_REPLY);

// `428`: the scribe names no file it checked and left unchanged.
const SCRIBE_UNCHANGED = "Never list files you checked and left unchanged. ";

const scribeReplyReport = (reply: string, unchanged: string): string =>
  reply +
  "\n\n" +
  unchanged +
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

// The body before `430`.
const SCRIBE_REPORT_V9 = scribeReplyReport(replyFormatV2({ verdict: false, gapsLine: true }), SCRIBE_UNCHANGED);
// The body before `433`.
const SCRIBE_REPORT_V10 = scribeReplyReport(replyFormatV3({ verdict: false, gapsLine: true }), SCRIBE_UNCHANGED);
const SCRIBE_REPORT = scribeReplyReport(replyFormat({ verdict: false, gapsLine: true }), SCRIBE_UNCHANGED);

const testReport = (reply: string, gaps: GapNote = skillGapsNote): string =>
  reply +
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
  gaps("test") +
  "\n\n" +
  VERDICT_LINE_NOTE;

// The body before `430`.
const TEST_REPORT_V13 = testReport(replyFormatV2({ verdict: true, gapsLine: false }), skillGapsNoteV1);
// The body before `433`.
const TEST_REPORT_V14 = testReport(replyFormatV3({ verdict: true, gapsLine: false }), skillGapsNoteV1);
const TEST_REPORT = testReport(BUILDER_REPLY);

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
  backend: [BACKEND_REPORT_V11, BACKEND_REPORT_V12],
  frontend: [builderReportV2("frontend"), builderReportV3("frontend")],
  mobile: [builderReportV2("mobile"), builderReportV3("mobile")],
  infra: [builderReportV2("infra"), builderReportV3("infra")],
  scribe: [SCRIBE_REPORT_V9, SCRIBE_REPORT_V10],
  test: [TEST_REPORT_V13, TEST_REPORT_V14],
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
      if (!isKnownBody(row.content, PRIOR_SEEDS[agentName] ?? [])) continue;
      update.run(current, row.version + 1, row.id);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/**
 * `430`: whether `content` is one of `bodies`, trailing whitespace ignored. A seed body ends without a newline,
 * while a copy an editor or formatter saved (the committed `.claude/reports/*.md`) ends with one, or a CRLF; that
 * copy is still unedited, so it still upgrades. Anything else must match byte for byte.
 */
export function isKnownBody(content: string, bodies: readonly string[]): boolean {
  const trimmed = content.trimEnd();
  return bodies.some((body) => body === content || body.trimEnd() === trimmed);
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
