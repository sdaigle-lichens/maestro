// Report defaults (the global tier), the pure resolution order, and the install/update sync step.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { DatabaseSync } from "node:sqlite";
import {
  readAgentReportDefault,
  readAllAgentReportDefaults,
  priorReportSeeds,
  seededReportDefault,
} from "../../src/core/report-defaults.js";
import { resolveReport } from "../../src/core/report-resolution.js";
import { syncProjectReports } from "../../src/core/report-sync.js";
import { readConfig, writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";

describe("readAgentReportDefault", () => {
  let dir: string;
  let dbPath: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-report-defaults-"));
    dbPath = path.join(dir, "reports.sqlite");
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("seeds the five bundled agents on first read against a fresh db path", () => {
    for (const agent of ["backend", "frontend", "mobile", "scribe", "test"]) {
      const row = readAgentReportDefault(agent, dbPath);
      expect(row).not.toBeNull();
      expect(row!.reportId).toBe(agent);
      expect(row!.version).toBe(1);
      expect(row!.content).toContain("HANDOFF: <label>");
      expect(row!.content).not.toContain(`"subagent"`);
    }
  });

  it("refactor and reviewer get no seeded row — unchanged behavior, no report section", () => {
    expect(readAgentReportDefault("refactor", dbPath)).toBeNull();
    expect(readAgentReportDefault("reviewer", dbPath)).toBeNull();
  });

  it("an unknown agent gets no row either", () => {
    expect(readAgentReportDefault("not-a-real-agent", dbPath)).toBeNull();
  });

  it("seeding is idempotent across repeated opens of the same db file", () => {
    readAgentReportDefault("backend", dbPath);
    const all1 = readAllAgentReportDefaults(dbPath);
    readAgentReportDefault("backend", dbPath);
    const all2 = readAllAgentReportDefaults(dbPath);
    expect(all2).toEqual(all1);
    expect(Object.keys(all1).sort()).toEqual(["backend", "frontend", "infra", "mobile", "scribe", "test"]);
  });

  it("creates the db's parent directory when it doesn't exist yet", () => {
    const nested = path.join(dir, "does", "not", "exist", "reports.sqlite");
    expect(readAgentReportDefault("backend", nested)).not.toBeNull();
    expect(fs.existsSync(nested)).toBe(true);
  });
});

describe("resolveReport", () => {
  it("prefers a project override when its content was read", () => {
    const res = resolveReport("backend", { backend: { id: "backend" } }, "custom project content", {
      reportId: "backend",
      content: "global content",
    });
    expect(res).toEqual({ source: "project", content: "custom project content", reportId: "backend" });
  });

  it("falls back to the global default when there's no project content", () => {
    const res = resolveReport("backend", undefined, null, { reportId: "backend", content: "global content" });
    expect(res).toEqual({ source: "global", content: "global content", reportId: "backend" });
  });

  it("falls back to the global default when the slice has an entry but the file couldn't be read", () => {
    const res = resolveReport("backend", { backend: { id: "backend" } }, null, {
      reportId: "backend",
      content: "global content",
    });
    expect(res).toEqual({ source: "global", content: "global content", reportId: "backend" });
  });

  it("resolves to none when neither tier has anything", () => {
    expect(resolveReport("refactor", undefined, null, null)).toEqual({ source: "none", content: null, reportId: null });
  });
});

describe("syncProjectReports", () => {
  let dir: string;
  let dbPath: string;
  let projectRoot: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-report-sync-"));
    dbPath = path.join(dir, "reports.sqlite");
    projectRoot = path.join(dir, "project");
    fs.mkdirSync(projectRoot, { recursive: true });
    // Seed the store deterministically up front, same version/content every test relies on.
    readAgentReportDefault("backend", dbPath);
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("no-ops against a project with no maestro.json", () => {
    expect(syncProjectReports(projectRoot, dbPath)).toEqual({
      materialized: [],
      refreshed: [],
      adopted: [],
      staleCustomized: [],
      unchanged: [],
    });
  });

  it("materializes a report for every agents_available entry with a global default", () => {
    writeConfig(projectRoot, { ...defaultish });
    const summary = syncProjectReports(projectRoot, dbPath);
    // defaultish's agents_available: ["backend", "test", "reviewer", "refactor", "scribe"] —
    // reviewer/refactor have no global default and are skipped.
    expect(summary.materialized.sort()).toEqual(["backend", "scribe", "test"]);
    expect(fs.existsSync(path.join(projectRoot, ".claude", "reports", "backend.md"))).toBe(true);
    const cfg = readConfig(projectRoot)!;
    expect(cfg.reports!.backend.id).toBe("backend");
    expect(cfg.reports!.backend.syncedFrom).toBeDefined();
  });

  it("is a no-op the second time — nothing to materialize, nothing changed", () => {
    writeConfig(projectRoot, { ...defaultish });
    syncProjectReports(projectRoot, dbPath);
    const second = syncProjectReports(projectRoot, dbPath);
    expect(second.materialized).toEqual([]);
    expect(second.unchanged.sort()).toEqual(["backend", "scribe", "test"]);
  });

  it("never touches a hand-authored override (no syncedFrom)", () => {
    writeConfig(projectRoot, { ...defaultish, reports: { backend: { id: "backend" } } });
    fs.mkdirSync(path.join(projectRoot, ".claude", "reports"), { recursive: true });
    fs.writeFileSync(path.join(projectRoot, ".claude", "reports", "backend.md"), "MY OWN WORDS");
    const summary = syncProjectReports(projectRoot, dbPath);
    expect(summary.materialized).not.toContain("backend");
    expect(summary.refreshed).not.toContain("backend");
    expect(summary.staleCustomized).not.toContain("backend");
    expect(fs.readFileSync(path.join(projectRoot, ".claude", "reports", "backend.md"), "utf8")).toBe("MY OWN WORDS");
  });

  it("flags a synced copy the user edited as stale-but-customized, and leaves it alone", () => {
    writeConfig(projectRoot, { ...defaultish });
    syncProjectReports(projectRoot, dbPath);
    fs.appendFileSync(path.join(projectRoot, ".claude", "reports", "backend.md"), "\nEDITED BY HAND");
    const summary = syncProjectReports(projectRoot, dbPath);
    expect(summary.staleCustomized).toEqual(["backend"]);
    expect(fs.readFileSync(path.join(projectRoot, ".claude", "reports", "backend.md"), "utf8")).toContain(
      "EDITED BY HAND"
    );
  });

  it("refreshes an unmodified copy when the global default's version has advanced", () => {
    writeConfig(projectRoot, { ...defaultish });
    syncProjectReports(projectRoot, dbPath);

    // Bump the global default directly — simulates a future global-editing UI publishing v2.
    const db = new DatabaseSync(dbPath);
    db.prepare("UPDATE reports SET content = ?, version = 2 WHERE report_id = 'backend'").run("NEW CONTENT v2");
    db.close();

    const summary = syncProjectReports(projectRoot, dbPath);
    expect(summary.refreshed).toEqual(["backend"]);
    expect(fs.readFileSync(path.join(projectRoot, ".claude", "reports", "backend.md"), "utf8")).toBe("NEW CONTENT v2");
    expect(readConfig(projectRoot)!.reports!.backend.syncedFrom).toEqual({
      version: 2,
      hash: expect.any(String),
    });
  });
});

// The seed only fires on a store that has never been written to, so on any machine that already
// has this db, editing SEED_REPORTS does nothing at all — the new field is in the source and the
// agents never see it, with nothing to report the discrepancy. `refreshSupersededSeeds` is what
// closes that, and it has to do so WITHOUT eating an edit the user made from /templates.
describe("superseded seed migration", () => {
  let dir: string;
  let dbPath: string;

  // The v1 backend body, verbatim — what a store seeded before the concept-skill feature holds.
  const BACKEND_V1 =
    "Always return a JSON report at the end of your work. Output it as a fenced `json` code block:\n" +
    "\n" +
    "```json\n" +
    "{\n" +
    '  "subagent": "backend",\n' +
    '  "verdict": "SUCCESS | FAIL",\n' +
    '  "skillsTriage": { "loaded": ["<skill-id>"], "skipped": [{ "id": "<skill-id>", "reason": "<why skipped>" }] },\n' +
    '  "filesChanged": ["<file1>", "<file2>"],\n' +
    '  "description": "<summary of what was implemented>"\n' +
    "}\n" +
    "```";

  // The v2 backend body, verbatim — what a store seeded before `036` moved `conceptSkillGaps` and
  // `filesChanged` off the report and onto the agent's channel holds.
  const BACKEND_V2 =
    "Always return a JSON report at the end of your work. Output it as a fenced `json` code block:\n" +
    "\n" +
    "```json\n" +
    "{\n" +
    '  "subagent": "backend",\n' +
    '  "verdict": "SUCCESS | FAIL",\n' +
    '  "skillsTriage": { "loaded": ["<skill-id>"], "skipped": [{ "id": "<skill-id>", "reason": "<why skipped>" }] },\n' +
    '  "conceptSkillGaps": [{ "skill": "<concept-skill-id>", "missing": "<what it did not tell you>" }],\n' +
    '  "filesChanged": ["<file1>", "<file2>"],\n' +
    '  "description": "<summary of what was implemented>"\n' +
    "}\n" +
    "```\n" +
    "\n" +
    "`conceptSkillGaps` is how a concept skill gets better: if one of the concept skills you loaded " +
    "was missing something you had to work out from the code yourself, say which skill and what was " +
    "missing, so the main session knows to hand it to the scribe. Leave the array empty when nothing " +
    "was missing — do not invent a gap to fill the field.";

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-seed-migration-"));
    dbPath = path.join(dir, "reports.sqlite");
    // A store that predates the current seed: rows present, so seedIfEmpty will not fire.
    const db = new DatabaseSync(dbPath);
    db.exec(
      "CREATE TABLE reports (report_id TEXT PRIMARY KEY, content TEXT NOT NULL, version INTEGER NOT NULL);" +
        "CREATE TABLE agent_reports (agent_name TEXT PRIMARY KEY, report_id TEXT NOT NULL);"
    );
    db.prepare("INSERT INTO reports VALUES ('backend', ?, 1)").run(BACKEND_V1);
    db.prepare("INSERT INTO reports VALUES ('scribe', 'I EDITED THIS MYSELF', 4)").run();
    db.exec("INSERT INTO agent_reports VALUES ('backend', 'backend'), ('scribe', 'scribe')");
    db.close();
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // `340`: PRIOR_SEEDS keeps only the two most recent bodies per agent, so a v1 row is no longer recognised and
  // stays as it is (the /maestro-update reconcile offer covers project copies; the store row is the user's to edit).
  it("leaves a row still carrying the v1 seed as it is: it is no longer a recorded prior (340)", () => {
    expect(priorReportSeeds("backend")).not.toContain(BACKEND_V1);
    const row = readAgentReportDefault("backend", dbPath)!;
    expect(row.content).toBe(BACKEND_V1);
    expect(row.version).toBe(1);
  });

  it("moves a row still carrying the newest superseded seed forward to current, and bumps its version", () => {
    const db = new DatabaseSync(dbPath);
    db.prepare("UPDATE reports SET content = ?, version = 1 WHERE report_id = 'backend'").run(
      priorReportSeeds("backend").at(-1)!
    );
    db.close();
    const row = readAgentReportDefault("backend", dbPath)!;
    expect(row.content).toBe(seededReportDefault("backend"));
    expect(row.content).toContain(".claude/channels/<scope>/scribe/backend.1.md"); // `144`: scoped lane
    expect(row.version).toBe(2);
    expect(readAgentReportDefault("backend", dbPath)!.version).toBe(2); // idempotent
  });

  // `036`: an ALREADY-SEEDED store (one that opened between the concept-skill feature and this
  // slice) carries the v2 body — with `conceptSkillGaps` still a report field — and must be carried
  // forward too. This is the assertion `036`'s own acceptance criteria calls for: against a store
  // seeded with the OLD bodies, not a fresh one.
  it("leaves a row carrying the v2 (pre-036) seed as it is too (340)", () => {
    const db = new DatabaseSync(dbPath);
    db.prepare("UPDATE reports SET content = ?, version = 1 WHERE report_id = 'backend'").run(BACKEND_V2);
    db.close();

    const row = readAgentReportDefault("backend", dbPath)!;
    expect(row.content).toBe(BACKEND_V2);
    expect(row.version).toBe(1);
  });

  it("leaves a row the user edited exactly as it is", () => {
    const row = readAgentReportDefault("scribe", dbPath)!;
    expect(row.content).toBe("I EDITED THIS MYSELF");
    expect(row.version).toBe(4);
  });

  it("is idempotent — a second open does not bump an unrecognised row either", () => {
    readAgentReportDefault("backend", dbPath);
    const row = readAgentReportDefault("backend", dbPath)!;
    expect(row.version).toBe(1);
  });
});

// `090`: the gap note went generic (`skill_gaps`, no "concept skill" wording) and the scribe report
// dropped `conceptSkillsUpdated`. A store already seeded with the pre-090 bodies must upgrade; the
// bodies below are verbatim copies of what shipped before, NOT imported from the source.
// `340`: these bodies are older than the two PRIOR_SEEDS keeps per agent, so a store holding one is left as it is.
describe("superseded seed migration (090: generic skill_gaps)", () => {
  const SHAPE = (subagent: string) =>
    "Always return a JSON report at the end of your work. Output it as a fenced `json` code block:\n" +
    "\n" +
    "```json\n" +
    "{\n" +
    `  "subagent": "${subagent}",\n` +
    '  "verdict": "SUCCESS | FAIL",\n' +
    '  "skillsTriage": { "loaded": ["<skill-id>"], "skipped": [{ "id": "<skill-id>", "reason": "<why skipped>" }] },\n';
  const IMPL_TAIL = '  "description": "<summary of what was implemented>"\n' + "}\n" + "```\n" + "\n";
  const OLD_NOTE = (subagent: string) =>
    "If a concept skill you loaded was missing something you had to work out from the code " +
    `yourself, write \`.claude/channels/scribe/${subagent}.1.md\` with a fenced \`json\` block: ` +
    '`{ "concept_skill_gaps": [{ "skill": "<concept-skill-id>", "missing": "<what it did not tell you>" }] }`. ' +
    "Leave it unwritten when nothing was missing — do not write a gap just to fill the file.";
  const HANDOFF_NOTE =
    'Your `"verdict"` and your final `HANDOFF:` line must agree. A real defect must end with the matching ' +
    "condition-edge label when the workflow has one. A verdict of FAIL with `HANDOFF: success` is invalid, " +
    "and so is ending with no `HANDOFF:` line — the orchestrator is told about both and never treats either as success.";

  // What the backend / frontend / mobile / infra rows held immediately before 090.
  const preBackendLike = (subagent: string) => SHAPE(subagent) + IMPL_TAIL + OLD_NOTE(subagent) + "\n\n" + HANDOFF_NOTE;
  const preTest = () =>
    SHAPE("test") +
    '  "testResult": "<N passed, N failed>",\n' +
    '  "description": "<summary of what was tested>"\n' +
    "}\n" +
    "```\n" +
    "\n" +
    OLD_NOTE("test") +
    "\n\n" +
    HANDOFF_NOTE;
  const preScribe =
    "Always return a JSON report at the end of your work. Output it as a fenced `json` code block:\n" +
    "\n" +
    "```json\n" +
    "{\n" +
    '  "subagent": "scribe",\n' +
    '  "skillsTriage": { "loaded": ["<skill-id>"], "skipped": [{ "id": "<skill-id>", "reason": "<why skipped>" }] },\n' +
    '  "agentsMdUpdated": 0,\n' +
    '  "docsUpdated": 0,\n' +
    '  "claudeFilesUpdated": 0,\n' +
    '  "conceptSkillsUpdated": 0,\n' +
    '  "changelogUpdated": false,\n' +
    '  "description": "<summary of what was updated>"\n' +
    "}\n" +
    "```\n" +
    "\n" +
    '"Claude files" covers any file under `.claude/agents/`, `.claude/rules/`, or `.claude/skills/`. ' +
    "Use the counts to keep the handoff message small — do not list individual file names unless the caller asks.\n" +
    "\n" +
    "`conceptSkillsUpdated` counts concept skills you created or revised — it is a subset of " +
    "`claudeFilesUpdated`, broken out because the caller usually wants to know whether the concept " +
    "list moved without reading the whole summary.";

  let dir: string;
  let dbPath: string;

  /** A store that already holds `rows` (agent -> content) at version 5, so seedIfEmpty will not fire. */
  function storeWith(rows: Record<string, string>): void {
    const db = new DatabaseSync(dbPath);
    db.exec(
      "CREATE TABLE reports (report_id TEXT PRIMARY KEY, content TEXT NOT NULL, version INTEGER NOT NULL);" +
        "CREATE TABLE agent_reports (agent_name TEXT PRIMARY KEY, report_id TEXT NOT NULL);"
    );
    for (const [agent, content] of Object.entries(rows)) {
      db.prepare("INSERT INTO reports VALUES (?, ?, 5)").run(agent, content);
      db.prepare("INSERT INTO agent_reports VALUES (?, ?)").run(agent, agent);
    }
    db.close();
  }

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-seed-090-"));
    dbPath = path.join(dir, "reports.sqlite");
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("backend: a stored pre-090 body is no longer a recorded prior and is left as it is (340)", () => {
    storeWith({ backend: preBackendLike("backend") });
    const row = readAgentReportDefault("backend", dbPath)!;
    expect(row.version).toBe(5);
    expect(row.content).toBe(preBackendLike("backend"));
    expect(readAgentReportDefault("backend", dbPath)!.version).toBe(5); // idempotent
  });

  // `425`: their body changed, so the pre-090 body fell off the two kept priors (pre-144 and pre-425 stay).
  it.each(["frontend", "mobile", "infra"])(
    "%s: a stored pre-090 body is no longer a recorded prior and is left as it is (425)",
    (agent) => {
      storeWith({ [agent]: preBackendLike(agent) });
      const row = readAgentReportDefault(agent, dbPath)!;
      expect(row).toMatchObject({ content: preBackendLike(agent), version: 5 });
      const fresh = readAgentReportDefault(agent, path.join(dir, "fresh.sqlite"))!.content;
      expect(fresh).toContain('"skill_gaps"');
      expect(fresh).not.toContain("concept_skill_gaps");
      expect(fresh).toContain(`.claude/channels/<scope>/scribe/${agent}.1.md`); // `144`: scoped lane
      expect(fresh).toContain("`verdict:` and `HANDOFF:` lines must agree"); // the 083 note survives
    }
  );

  // `144`: the body that shipped between 090 and 144 names the UNSCOPED scribe lane, which is never
  // delivered any more. A store holding it must upgrade to the scoped note. Verbatim copy, not imported.
  const NOTE_090 = (subagent: string) =>
    "If a skill you loaded was missing something you had to work out from the code " +
    `yourself, write \`.claude/channels/scribe/${subagent}.1.md\` with a fenced \`json\` block: ` +
    '`{ "skill_gaps": [{ "skill": "<skill-id>", "missing": "<what it did not tell you>" }] }`. ' +
    "Leave it unwritten when nothing was missing — do not write a gap just to fill the file.";
  it.each(["backend", "frontend", "mobile", "infra"])(
    "%s: a stored pre-144 body (unscoped gap lane) upgrades only while it is a kept prior (340)",
    (agent) => {
      const pre144 = SHAPE(agent) + IMPL_TAIL + NOTE_090(agent) + "\n\n" + HANDOFF_NOTE;
      storeWith({ [agent]: pre144 });
      const row = readAgentReportDefault(agent, dbPath)!;
      // `428` dropped the builders' pre-144 prior too: no agent keeps it any more, so the row stays.
      expect(priorReportSeeds(agent)).not.toContain(pre144);
      expect(row).toMatchObject({ content: pre144, version: 5 });
    }
  );

  it("test and scribe: the current seeds name only the scoped lane", () => {
    const fresh = path.join(dir, "fresh.sqlite");
    expect(readAgentReportDefault("test", fresh)!.content).toContain(".claude/channels/<scope>/scribe/test.1.md");
    expect(readAgentReportDefault("test", fresh)!.content).not.toContain(".claude/channels/scribe/");
    expect(readAgentReportDefault("scribe", fresh)!.content).not.toContain(".claude/channels/scribe/");
  });

  it("test and scribe: a stored pre-090 body is left as it is too (340)", () => {
    storeWith({ test: preTest(), scribe: preScribe });
    expect(readAgentReportDefault("test", dbPath)!).toMatchObject({ content: preTest(), version: 5 });
    expect(readAgentReportDefault("scribe", dbPath)!).toMatchObject({ content: preScribe, version: 5 });
  });

  it("the current test and scribe seeds no longer count conceptSkillsUpdated or name concept skills", () => {
    const fresh = path.join(dir, "fresh.sqlite");
    const scribe = readAgentReportDefault("scribe", fresh)!.content;
    expect(scribe).not.toContain("conceptSkillsUpdated");
    expect(scribe).not.toContain("concept");
    expect(scribe).not.toContain('"claudeFilesUpdated"'); // `425`: the counts are dropped
    expect(scribe).toContain("SKILL_GAPS_HANDLED: <file>");
    expect(readAgentReportDefault("test", fresh)!.content).not.toContain("concept_skill_gaps");
  });

  it("scribe: the current body is not its own prior (no bump on every open)", () => {
    const fresh = path.join(dir, "fresh.sqlite");
    const first = readAgentReportDefault("scribe", fresh)!;
    expect(readAgentReportDefault("scribe", fresh)!.version).toBe(first.version);
    expect(priorReportSeeds("scribe")).not.toContain(first.content);
    expect(priorReportSeeds("test")).not.toContain(readAgentReportDefault("test", fresh)!.content);
  });

  // `114`: the scribe default's ending rule: the SKILL_GAPS_HANDLED line first, the HANDOFF line last.
  it("scribe: the current body carries the ending lines, gap line first", () => {
    const content = readAgentReportDefault("scribe", path.join(dir, "fresh.sqlite"))!.content;
    expect(content).toContain("`HANDOFF: success` when the documentation is done");
    expect(content).toContain("`HANDOFF: partial`");
    expect(content.indexOf("SKILL_GAPS_HANDLED:")).toBeGreaterThan(-1);
    expect(content.indexOf("SKILL_GAPS_HANDLED:")).toBeLessThan(content.indexOf("`HANDOFF: <label>`"));
  });

  // `114` (test): a project seeded from scratch gets the ending rule too, and the committed plugin
  // bundle — what the hooks actually run — seeds the same body as the TypeScript source.
  it("scribe: a fresh seed carries the ending lines, and the plugin bundle seeds the same body", async () => {
    const fresh = readAgentReportDefault("scribe", path.join(dir, "fresh.sqlite"))!;
    expect(fresh.content).toMatch(/SKILL_GAPS_HANDLED: <file>[\s\S]*`HANDOFF: <label>` is always last/);
    expect(fresh.content).toContain("`done` or `complete` is not a label");
    const { createRequire } = await import("node:module");
    const require = createRequire(import.meta.url);
    const bundle = require(
      path.resolve(
        path.dirname(new URL(import.meta.url).pathname),
        "../../../../plugins/maestro/scripts/lib/maestro-report-defaults.cjs"
      )
    ) as { readAgentReportDefault: typeof readAgentReportDefault };
    const fromBundle = bundle.readAgentReportDefault("scribe", path.join(dir, "bundle.sqlite"))!;
    expect(fromBundle.content).toBe(fresh.content);
  });

  it("backend, test and scribe pre-090 bodies are not among their recorded priors any more (340: two per agent)", () => {
    expect(priorReportSeeds("backend")).not.toContain(preBackendLike("backend"));
    for (const a of ["frontend", "mobile", "infra"]) expect(priorReportSeeds(a)).not.toContain(preBackendLike(a)); // `425`
    expect(priorReportSeeds("test")).not.toContain(preTest());
    expect(priorReportSeeds("scribe")).not.toContain(preScribe);
  });

  it("a hand-edited body that merely extends the pre-090 one is left alone", () => {
    storeWith({ backend: preBackendLike("backend") + "\nMY EXTRA RULE" });
    const row = readAgentReportDefault("backend", dbPath)!;
    expect(row.version).toBe(5);
    expect(row.content).toContain("MY EXTRA RULE");
  });

  it("an untracked project file holding a pre-090 body is no longer adopted: left as it is (340)", () => {
    const root = path.join(dir, "project");
    fs.mkdirSync(path.join(root, ".claude", "reports"), { recursive: true });
    writeConfig(root, defaultish);
    const file = path.join(root, ".claude", "reports", "backend.md");
    fs.writeFileSync(file, preBackendLike("backend"));
    const summary = syncProjectReports(root, dbPath);
    expect(summary.adopted).not.toContain("backend");
    expect(fs.readFileSync(file, "utf8")).toBe(preBackendLike("backend"));
  });
});

// `148`: the test, scribe and backend defaults carry checkable evidence. Bodies below that held
// before this change are verbatim copies, NOT imported, and must upgrade.
describe("stricter report defaults (148)", () => {
  const HANDOFF_NOTE =
    'Your `"verdict"` and your final `HANDOFF:` line must agree. A real defect must end with the matching ' +
    "condition-edge label when the workflow has one. A verdict of FAIL with `HANDOFF: success` is invalid, " +
    "and so is ending with no `HANDOFF:` line — the orchestrator is told about both and never treats either as success.";
  const GAP_NOTE = (a: string) =>
    "If a skill you loaded was missing something you had to work out from the code " +
    `yourself, write \`.claude/channels/<scope>/scribe/${a}.1.md\` (\`<scope>\` is the channel scope ` +
    "named in your injected context) with a fenced `json` block: " +
    '`{ "skill_gaps": [{ "skill": "<skill-id>", "missing": "<what it did not tell you>" }] }`. ' +
    "Leave it unwritten when nothing was missing — do not write a gap just to fill the file.";
  const HEAD = (a: string) =>
    "Always return a JSON report at the end of your work. Output it as a fenced `json` code block:\n\n```json\n{\n" +
    `  "subagent": "${a}",\n  "verdict": "SUCCESS | FAIL",\n` +
    '  "skillsTriage": { "loaded": ["<skill-id>"], "skipped": [{ "id": "<skill-id>", "reason": "<why skipped>" }] },\n';
  const PRE_TEST =
    HEAD("test") +
    '  "testResult": "<N passed, N failed>",\n  "description": "<summary of what was tested>"\n}\n```\n\n' +
    GAP_NOTE("test") +
    "\n\n" +
    HANDOFF_NOTE;
  const PRE_BACKEND =
    HEAD("backend") +
    '  "description": "<summary of what was implemented>"\n}\n```\n\n' +
    GAP_NOTE("backend") +
    "\n\n" +
    HANDOFF_NOTE;

  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-seed-148-"));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  function storeWith(agent: string, content: string): string {
    const dbPath = path.join(dir, "reports.sqlite");
    const db = new DatabaseSync(dbPath);
    db.exec(
      "CREATE TABLE reports (report_id TEXT PRIMARY KEY, content TEXT NOT NULL, version INTEGER NOT NULL);" +
        "CREATE TABLE agent_reports (agent_name TEXT PRIMARY KEY, report_id TEXT NOT NULL);"
    );
    db.prepare("INSERT INTO reports VALUES (?, ?, 5)").run(agent, content);
    db.prepare("INSERT INTO agent_reports VALUES (?, ?)").run(agent, agent);
    db.close();
    return dbPath;
  }

  it("a fresh read returns the stricter test, scribe and backend reports", () => {
    const fresh = path.join(dir, "fresh.sqlite");
    const t = readAgentReportDefault("test", fresh)!.content;
    // `425`: the evidence moved from the JSON report to the reviewer's handoff shape.
    for (const k of ["`commands_run`", "`acceptance_coverage`", "`test_origin`", "`hints_skipped`", "`known_gaps`"])
      expect(t).toContain(k);
    expect(t).not.toContain('"notCaught"');
    expect(t).toContain("`not run or failed` with its reason");
    expect(t).not.toContain("the minimum, not the scope"); // `155`: hints never set the scope
    expect(t).toContain("A hint never makes you add a test framework"); // nor a setup the project lacks
    const s = readAgentReportDefault("scribe", fresh)!.content;
    // `425`: the per-file lines are dropped; the reply's checks and `not run or failed` lines carry the evidence.
    for (const k of ['"verifiedAgainstCode"', '"stampFailures"', "Files: <path>"]) expect(s).not.toContain(k);
    expect(s).toContain("not run or failed:");
    const b = readAgentReportDefault("backend", fresh)!.content;
    // `155`: the test targets moved off the report into the test-hints channel file.
    // `425`: checks go on the reply's `checks:` line, hints only to the channel file.
    for (const k of ["checks:", "`notHandled`", "your `test` channel file"]) expect(b).toContain(k);
    expect(b).not.toContain('"preHandoffChecks"');
    expect(b).not.toContain('"testTargets"');
    expect(readAgentReportDefault("frontend", fresh)!.content).not.toContain("testTargets");
  });

  it("names none of this repo's own commands or paths", () => {
    const fresh = path.join(dir, "fresh.sqlite");
    for (const a of ["test", "scribe", "backend"]) {
      const c = readAgentReportDefault(a, fresh)!.content;
      expect(c, a).not.toMatch(/pnpm|parity\.test|plugin-entries|apps\/maestro|plugins\//);
    }
  });

  it.each([
    ["test", PRE_TEST],
    ["backend", PRE_BACKEND],
  ])("%s: the pre-148 body is no longer a recorded prior and is left as it is (340)", (agent, pre) => {
    expect(priorReportSeeds(agent)).not.toContain(pre);
    const row = readAgentReportDefault(agent, storeWith(agent, pre))!;
    expect(row).toMatchObject({ content: pre, version: 5 });
  });
});

// `340`: PRIOR_SEEDS keeps at most the two most recently superseded bodies per agent. A store row or an untouched
// project copy one or two versions old upgrades silently; anything older is the reconcile offer's.
describe("two recorded priors per agent (340)", () => {
  const AGENTS = ["backend", "frontend", "mobile", "infra", "scribe", "test"];
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-seed-340-"));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  function storeWith(agent: string, content: string): string {
    const dbPath = path.join(dir, `${agent}-${Math.random().toString(36).slice(2)}.sqlite`);
    const db = new DatabaseSync(dbPath);
    db.exec(
      "CREATE TABLE reports (report_id TEXT PRIMARY KEY, content TEXT NOT NULL, version INTEGER NOT NULL);" +
        "CREATE TABLE agent_reports (agent_name TEXT PRIMARY KEY, report_id TEXT NOT NULL);"
    );
    db.prepare("INSERT INTO reports VALUES (?, ?, 5)").run(agent, content);
    db.prepare("INSERT INTO agent_reports VALUES (?, ?)").run(agent, agent);
    db.close();
    return dbPath;
  }

  it.each(AGENTS)("%s: at most two priors, distinct, none the current body", (agent) => {
    const priors = priorReportSeeds(agent);
    expect(priors.length).toBeGreaterThan(0);
    expect(priors.length).toBeLessThanOrEqual(2);
    expect(new Set(priors).size).toBe(priors.length);
    expect(priors).not.toContain(seededReportDefault(agent));
  });

  it.each(AGENTS)("%s: a store row holding either prior upgrades to current, bumping the version once", (agent) => {
    for (const prior of priorReportSeeds(agent)) {
      const dbPath = storeWith(agent, prior);
      expect(readAgentReportDefault(agent, dbPath)!).toMatchObject({ content: seededReportDefault(agent), version: 6 });
      expect(readAgentReportDefault(agent, dbPath)!.version).toBe(6);
    }
  });

  // `428` traded the standing `more:` line for one sentence saying when to add it; `430` only reworded the limit;
  // `433` adds the known-or-new rule and pays for most of it with shorter wording elsewhere, so each body grows by
  // less than 200 characters over its prior.
  it("the backend, test and scribe bodies grew by less than 200 characters over their prior (433)", () => {
    for (const agent of ["backend", "test", "scribe"]) {
      const grown = seededReportDefault(agent).length - priorReportSeeds(agent).at(-1)!.length;
      expect(grown, agent).toBeLessThan(200);
      expect(seededReportDefault(agent), agent).not.toContain("more: <handoff file path");
    }
  });

  it("an untouched project copy one or two versions old is adopted and refreshed silently", () => {
    for (const prior of priorReportSeeds("backend")) {
      const root = fs.mkdtempSync(path.join(dir, "project-"));
      fs.mkdirSync(path.join(root, ".claude", "reports"), { recursive: true });
      writeConfig(root, defaultish);
      const file = path.join(root, ".claude", "reports", "backend.md");
      fs.writeFileSync(file, prior);
      const summary = syncProjectReports(root, path.join(dir, "fresh.sqlite"));
      expect(summary.adopted).toContain("backend");
      expect(fs.readFileSync(file, "utf8")).toBe(seededReportDefault("backend"));
    }
  });
});

// 430 probe: a copy on disk that gained a trailing newline (the committed 428 copy of frontend.md did) is still
// the unedited body and must upgrade, from a project copy and from a store row alike. Since `433` the newest prior
// is the 430 body.
describe("an unedited prior body with trailing whitespace still upgrades (430)", () => {
  it.each(["\n", "\n\n", "\r\n"])("project copy: the 430 backend body plus %j upgrades silently", (suffix) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-nl-430-"));
    try {
      fs.mkdirSync(path.join(root, ".claude", "reports"), { recursive: true });
      writeConfig(root, { ...defaultish });
      const file = path.join(root, ".claude", "reports", "backend.md");
      fs.writeFileSync(file, priorReportSeeds("backend")[1] + suffix);
      expect(syncProjectReports(root, path.join(root, "fresh.sqlite")).adopted).toContain("backend");
      expect(fs.readFileSync(file, "utf8")).toBe(seededReportDefault("backend"));
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it.each(["\n", "\n\n", "\r\n"])("store row: the 430 backend body plus %j upgrades to current", (suffix) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-nl-430-"));
    try {
      const dbPath = path.join(root, "store.sqlite");
      const db = new DatabaseSync(dbPath);
      db.exec(
        "CREATE TABLE reports (report_id TEXT PRIMARY KEY, content TEXT NOT NULL, version INTEGER NOT NULL);" +
          "CREATE TABLE agent_reports (agent_name TEXT PRIMARY KEY, report_id TEXT NOT NULL);"
      );
      db.prepare("INSERT INTO reports VALUES (?, ?, 5)").run("backend", priorReportSeeds("backend")[1] + suffix);
      db.prepare("INSERT INTO agent_reports VALUES (?, ?)").run("backend", "backend");
      db.close();
      expect(readAgentReportDefault("backend", dbPath)!.content).toBe(seededReportDefault("backend"));
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
