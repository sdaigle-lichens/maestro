// `433`: a subagent's reply carries only facts new and useful to the main session. The seeded formats say so,
// the 430 body is kept as a prior so an unedited copy upgrades, a customized one is kept, and the orchestrator
// names the known failures and open doubts in each dispatch prompt.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

import { readAgentReportDefault, priorReportSeeds, seededReportDefault } from "../../src/core/report-defaults.js";
import { syncProjectReports } from "../../src/core/report-sync.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const SEEDED = ["backend", "frontend", "mobile", "infra", "test", "scribe"];
const RULE = "PROJECT RULE: name the migration file.";

describe("the seeded reply formats (433)", () => {
  it.each(SEEDED)("%s: result is one sentence on the outcome, checks only checks, every heading kept", (agent) => {
    const body = seededReportDefault(agent)!;
    expect(body).toContain("every heading kept");
    expect(body).toContain("result: <the outcome, one sentence>");
    expect(body).toContain("checks: <each check, its result and the commit or tree>");
    expect(body).toContain('doubts: <open points that could change a decision; or "none">');
  });

  it.each(SEEDED)("%s: a known item is named in a few words, a new one stands alone", (agent) => {
    const body = seededReportDefault(agent)!;
    expect(body).toContain("One the main session has (prompt, task file, your earlier reply), unchanged: a few words");
    expect(body).toContain("`known: <test file> (2)`");
    expect(body).toContain("else, handoff-only ones too, one line: what, why, what is needed");
    expect(body).toContain("A point found fine is no doubt");
    expect(body).toContain("never mention the full suite left to the landing");
    expect(body).not.toContain('The full suite left to the landing is no check "not run"');
  });

  it.each(SEEDED)("%s: the leave-out clause no longer covers doubts and failures; the exceptions stay", (agent) => {
    const body = seededReportDefault(agent)!;
    expect(body).toContain(
      "nothing the handoff file, task file or diff holds, except doubts, failures, failed or skipped checks"
    );
    expect(body).not.toContain("nothing your handoff file, the task file or the diff already holds");
    expect(body).toContain("at most 500 characters plus doubts, failures, failed or skipped checks");
    expect(body).toContain("resumed runs too");
    expect(body).toContain("Two other cases may pass 500 characters");
    expect(body).toContain("refused handoff-file write");
  });

  // The instructions an agent receives grow by at most 300 characters over the 430 body.
  it.each(SEEDED)("%s: grows by at most 300 characters over the 430 body", (agent) => {
    expect(seededReportDefault(agent)!.length - priorReportSeeds(agent).at(-1)!.length).toBeLessThanOrEqual(300);
  });
});

describe("an unedited 430 body upgrades, a customized one is kept (433)", () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-433-"));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const body430 = (agent: string) => priorReportSeeds(agent).at(-1)!;

  function storeWith(agent: string, content: string): string {
    const dbPath = path.join(dir, agent + ".sqlite");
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

  function projectWith(content: string): string {
    const root = fs.mkdtempSync(path.join(dir, "project-"));
    fs.mkdirSync(path.join(root, ".claude", "reports"), { recursive: true });
    writeConfig(root, { ...defaultish });
    fs.writeFileSync(path.join(root, ".claude", "reports", "backend.md"), content);
    return root;
  }

  it.each(SEEDED)("%s: the 430 body is the newest prior", (agent) => {
    const b = body430(agent);
    expect(b).toContain('The full suite left to the landing is no check "not run"');
    expect(b).toContain("at most 500 characters plus doubts, failures, failed or skipped checks");
    expect(b).not.toContain("known: <test file>");
  });

  it.each(SEEDED)("%s: a store row holding the 430 body upgrades to current", (agent) => {
    const row = readAgentReportDefault(agent, storeWith(agent, body430(agent)))!;
    expect(row).toMatchObject({ content: seededReportDefault(agent), version: 6 });
  });

  it.each(SEEDED)("%s: a store row holding a customized 430 body is kept", (agent) => {
    const custom = body430(agent) + "\n" + RULE + "\n";
    const row = readAgentReportDefault(agent, storeWith(agent, custom))!;
    expect(row).toMatchObject({ content: custom, version: 5 });
  });

  it("a project copy holding the unedited 430 backend body is adopted and refreshed", () => {
    const root = projectWith(body430("backend"));
    expect(syncProjectReports(root, path.join(dir, "fresh.sqlite")).adopted).toContain("backend");
    expect(fs.readFileSync(path.join(root, ".claude", "reports", "backend.md"), "utf8")).toBe(
      seededReportDefault("backend")
    );
  });

  it("a project copy holding a customized 430 backend body is left as it is", () => {
    const custom = body430("backend") + "\n" + RULE + "\n";
    const root = projectWith(custom);
    const s = syncProjectReports(root, path.join(dir, "fresh.sqlite"));
    expect(s.adopted).not.toContain("backend");
    expect(s.refreshed).not.toContain("backend");
    expect(fs.readFileSync(path.join(root, ".claude", "reports", "backend.md"), "utf8")).toBe(custom);
  });
});

describe("the reviewer and refactor agent files carry the same rules (433)", () => {
  it.each([
    "plugins/maestro/agents/reviewer.md",
    "plugins/maestro/agents/refactor.md",
    ".claude/agents/reviewer--cold-review.md",
  ])("%s", (rel) => {
    const text = fs.readFileSync(path.join(REPO, rel), "utf8");
    expect(text).toContain("every heading kept");
    expect(text).toContain("One the main session has (prompt, task file, your earlier reply), unchanged: a few words");
    expect(text).toContain("A point found fine is no doubt");
    expect(text).toMatch(/never mentioned|Never mention the full suite/);
    expect(text).toContain("Two other cases may pass 500 characters");
  });
});

describe("the orchestrator names the known failures and open doubts in each dispatch prompt (433)", () => {
  it.each(["plugins/maestro/templates/maestro/SKILL.md", ".claude/skills/maestro/SKILL.md"])("%s", (rel) => {
    const text = fs.readFileSync(path.join(REPO, rel), "utf8");
    expect(text).toContain("names the known failures and open doubts");
    expect(text).toContain("with no test step, a builder's says it fixes the tests it breaks");
  });
});
