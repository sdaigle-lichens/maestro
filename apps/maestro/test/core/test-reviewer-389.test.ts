// `389`: the published test -> reviewer template asks for a test for every builder consumers row and
// listed behaviour, or 'untested: <reason>', and claims no reviewer verdict (only this repository's own
// test agent carries that rule). The superseded body is a prior seed, so an install whose rendered copy
// was never edited is brought to the new text by the real sync path. Real modules, temp project.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { SEED_HANDOFFS, PRIOR_SEEDS } from "../../src/core/handoff-seeds.js";
import { readHandoffDefault, writeHandoffDefault } from "../../src/core/handoff-defaults.js";
import { syncProjectHandoffs, handoffFilePath } from "../../src/core/handoff-sync.js";
import { writeConfig } from "../../src/core/config.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { defaultish } from "./fixtures/configs.js";

const ID = "test/reviewer";
const PRE_389 = PRIOR_SEEDS[ID][1]; // [0] is the pre-`457` body

/** `defaultish` with @reviewer between test and the human review, so the sync wires test -> reviewer. */
function withReviewer(): MaestroConfigV3 {
  const cfg = JSON.parse(JSON.stringify(defaultish)) as MaestroConfigV3;
  const wf = cfg.workflows[0];
  wf.nodes.push({ id: "reviewer", type: "agent", instance: "reviewer", position: { x: 200, y: 340 } });
  const testSuccess = wf.edges.find((e) => e.from === "test" && e.kind === "success")!;
  wf.edges.push({ ...testSuccess, from: "reviewer" });
  testSuccess.to = "reviewer";
  return cfg;
}

let tmp: string;
let dbPath: string;
let projectRoot: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-389-")));
  dbPath = path.join(tmp, "handoff-defaults.sqlite");
  projectRoot = path.join(tmp, "project");
  fs.mkdirSync(projectRoot, { recursive: true });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("389: the test -> reviewer template", () => {
  it("asks for a test for every consumers row and listed behaviour, or 'untested: <reason>'", () => {
    const body = SEED_HANDOFFS[ID];
    expect(body).toContain('"builder_consumers"');
    expect(body).toContain('"builder_behaviors"');
    expect(body).toContain("every row needs one, or 'untested: <reason>'");
    expect(body).toContain("every entry needs one, or 'untested: <reason>'");
    expect(body).not.toContain("or 'untested'>");
  });

  it("claims no reviewer verdict", () => {
    expect(SEED_HANDOFFS[ID]).not.toMatch(/\bFAIL\b|\bverdict\b|\bPASS\b/);
  });

  it("keeps the pre-389 body, with its bare 'untested', as a prior seed", () => {
    expect(PRE_389).toContain("<test covering each branch, or 'untested'>");
    expect(PRE_389).not.toContain('"builder_behaviors"');
    expect(PRIOR_SEEDS[ID]).not.toContain(SEED_HANDOFFS[ID]);
  });
});

describe("389: an existing install's unedited copy moves to the new body", () => {
  it("a store row holding the pre-389 body upgrades, once", () => {
    writeHandoffDefault(ID, PRE_389, dbPath);
    const row = readHandoffDefault(ID, dbPath)!;
    expect(row.content).toBe(SEED_HANDOFFS[ID]);
    expect(readHandoffDefault(ID, dbPath)!.version).toBe(row.version);
  });

  it("an unmodified rendered .claude/handoffs/test/reviewer.md holding the pre-389 body is brought to the new body", () => {
    writeConfig(projectRoot, withReviewer());
    const file = handoffFilePath(projectRoot, ID);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, PRE_389);

    expect(syncProjectHandoffs(projectRoot, dbPath).adopted).toContain(ID);
    expect(fs.readFileSync(file, "utf8")).toBe(SEED_HANDOFFS[ID]);
    expect(syncProjectHandoffs(projectRoot, dbPath).unchanged).toContain(ID);
  });

  it("a rendered copy the user edited is left as it is", () => {
    writeConfig(projectRoot, withReviewer());
    const file = handoffFilePath(projectRoot, ID);
    const edited = PRE_389 + "\nmy own rule\n";
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, edited);

    expect(syncProjectHandoffs(projectRoot, dbPath).adopted).not.toContain(ID);
    expect(fs.readFileSync(file, "utf8")).toBe(edited);
  });
});
