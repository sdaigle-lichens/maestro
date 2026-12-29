// `340`: the report seeds and /maestro-update's reconcile offer, end to end on real temp projects. Each scenario runs
// through BOTH sync paths: the app's syncProjectReports (report-sync.ts) and the terminal installer
// (maestro-install.js, spawned for real through runScript). Stores are real sqlite files opened by the real code.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

import {
  readAgentReportDefault,
  writeAgentReportDefault,
  seededReportDefault,
  priorReportSeeds,
} from "../../src/core/report-defaults.js";
import { syncProjectReports } from "../../src/core/report-sync.js";
import { applyReportReconcile, listReportReconciles } from "../../src/core/report-reconcile.js";
import { readConfig, writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";
import { pinnedEnv } from "../helpers/env.js";

const SCRIPTS = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const INSTALLER = path.join(SCRIPTS, "maestro-install.js");
const RECONCILE = path.join(SCRIPTS, "maestro-report-reconcile.cjs");
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

type SyncPath = "app" | "terminal";
const PATHS: SyncPath[] = ["app", "terminal"];

let dir: string;
let home: string;
let root: string;
let reportFile: string;
let cfgFile: string;

beforeEach(() => {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "report-seeds-340-")));
  home = path.join(dir, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  root = path.join(dir, "project");
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  writeConfig(root, defaultish);
  reportFile = path.join(root, ".claude", "reports", "backend.md");
  cfgFile = path.join(root, ".claude", "maestro.json");
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

/** The store each path reads: the app's own file, or the machine-wide one the terminal installer opens under HOME. */
const storeFor = (p: SyncPath) =>
  p === "app" ? path.join(dir, "app-store.sqlite") : path.join(home, ".claude", "maestro-report-defaults.sqlite");

/** Opens (and seeds) the store as the app does, then sets its backend row to `content` at `version`. */
function storeHolding(p: SyncPath, content?: string, version?: number): void {
  readAgentReportDefault("backend", storeFor(p));
  if (content === undefined) return;
  const db = new DatabaseSync(storeFor(p));
  db.prepare("UPDATE reports SET content = ?, version = ? WHERE report_id = 'backend'").run(content, version ?? 1);
  db.close();
}

/** One sync pass through the path under test; the same summary keys either way. */
function syncVia(p: SyncPath): Record<string, string[]> {
  if (p === "app") return syncProjectReports(root, storeFor(p)) as unknown as Record<string, string[]>;
  const r = runScript([INSTALLER, root], { cwd: root, env: pinnedEnv(home) });
  expect(r.status, r.stderr).toBe(0);
  return JSON.parse(r.stdout).reportsSync as Record<string, string[]>;
}

/** The list step of the reconcile offer, through the path under test. */
function listVia(p: SyncPath): { agent: string; hash: string; defaultText: string }[] {
  if (p === "app") return listReportReconciles(root, storeFor(p));
  const r = runScript([RECONCILE, "list"], { cwd: root, env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root }) });
  expect(r.status, r.stderr).toBe(0);
  return JSON.parse(r.stdout).copies;
}

/** The apply step (on yes) through the path under test. */
function applyVia(p: SyncPath, merged: string, expectHash: string): boolean {
  if (p === "app") return applyReportReconcile(root, "backend", merged, expectHash, storeFor(p)).ok;
  // `344`: apply reads merged texts only from inside the project folder.
  const mergedFile = path.join(root, ".claude", "logs", `merged-${sha(merged).slice(0, 8)}.md`);
  fs.mkdirSync(path.dirname(mergedFile), { recursive: true });
  fs.writeFileSync(mergedFile, merged);
  const r = runScript([RECONCILE, "apply", "--agent", "backend", "--file", mergedFile, "--expect-hash", expectHash], {
    cwd: root,
    env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root }),
  });
  return r.status === 0;
}

const readCfg = () => JSON.parse(fs.readFileSync(cfgFile, "utf8"));
const writeReportsSlice = (reports: Record<string, unknown>) => {
  const c = readConfig(root)!;
  (c as unknown as { reports: unknown }).reports = reports;
  writeConfig(root, c);
};
const bytes = () => ({ file: fs.readFileSync(reportFile, "utf8"), config: fs.readFileSync(cfgFile, "utf8") });
const edit = (extra: string) => fs.writeFileSync(reportFile, fs.readFileSync(reportFile, "utf8") + extra);

describe.each(PATHS)("%s path: an earlier default moves silently, an edited copy waits for a yes", (p) => {
  it.each([0, 1])(
    "an untouched copy tracked on known prior body %i refreshes silently (one or two versions old)",
    (i) => {
      const prior = priorReportSeeds("backend")[i];
      storeHolding(p, prior, 5);
      fs.mkdirSync(path.dirname(reportFile), { recursive: true });
      fs.writeFileSync(reportFile, prior);
      writeReportsSlice({ backend: { id: "backend", syncedFrom: { version: 5, hash: sha(prior) } } });
      const s = syncVia(p);
      expect(s.refreshed).toContain("backend");
      expect(s.staleCustomized).not.toContain("backend");
      expect(fs.readFileSync(reportFile, "utf8")).toBe(seededReportDefault("backend"));
      expect(readCfg().reports.backend.syncedFrom).not.toHaveProperty("baseHash");
    }
  );

  it.each([0, 1])("an untracked file holding known prior body %i is adopted and brought to the current text", (i) => {
    const prior = priorReportSeeds("backend")[i];
    storeHolding(p);
    fs.mkdirSync(path.dirname(reportFile), { recursive: true });
    fs.writeFileSync(reportFile, prior);
    writeReportsSlice({});
    expect(syncVia(p).adopted).toContain("backend");
    expect(fs.readFileSync(reportFile, "utf8")).toBe(seededReportDefault("backend"));
  });

  it("legacy maestro.json (syncedFrom with no baseHash): an edited copy is stale-customized, and on no the file and maestro.json stay byte-identical", () => {
    storeHolding(p);
    syncVia(p); // materialize the copy as today's sync does
    expect(readCfg().reports.backend.syncedFrom).not.toHaveProperty("baseHash");
    edit("\nPROJECT RULE: always name the migration file.\n");
    writeAgentReportDefault("backend", seededReportDefault("backend") + "\nNEW DEFAULT RULE.\n", storeFor(p));
    const before = bytes();
    const s = syncVia(p);
    expect(s.staleCustomized).toContain("backend");
    expect(s.refreshed).not.toContain("backend");
    expect(bytes()).toEqual(before);
    // The offer still lists it; listing alone changes nothing.
    expect(listVia(p).map((c) => c.agent)).toEqual(["backend"]);
    expect(bytes()).toEqual(before);
  });

  it("on yes: the copy holds the newest default with the edits carried over, the next update reads it unchanged, and a later default advance reads stale-customized, not refresh", () => {
    storeHolding(p);
    syncVia(p);
    edit("\nPROJECT RULE: always name the migration file.\n");
    const next = seededReportDefault("backend") + "\nNEW DEFAULT RULE.\n";
    writeAgentReportDefault("backend", next, storeFor(p));
    const [c] = listVia(p);
    const merged = next + "\nPROJECT RULE: always name the migration file.\n";
    expect(applyVia(p, merged, c.hash)).toBe(true);
    expect(fs.readFileSync(reportFile, "utf8")).toBe(merged);
    const s = syncVia(p);
    expect(s.unchanged).toContain("backend");
    expect(s.staleCustomized).not.toContain("backend");
    expect(listVia(p)).toEqual([]);

    writeAgentReportDefault("backend", next + "\nA LATER RULE.\n", storeFor(p));
    const later = syncVia(p);
    expect(later.staleCustomized).toContain("backend");
    expect(later.refreshed).not.toContain("backend");
    expect(fs.readFileSync(reportFile, "utf8")).toBe(merged);
  });
});

describe("terminal installer: --checkout-seeds with a reconciled copy", () => {
  function reconciledOn(next: string): void {
    storeHolding("terminal");
    syncVia("terminal");
    edit("\nPROJECT RULE: always name the migration file.\n");
    if (next !== seededReportDefault("backend")) writeAgentReportDefault("backend", next, storeFor("terminal"));
    const [c] = listVia("terminal");
    expect(applyVia("terminal", next + "\nPROJECT RULE: always name the migration file.\n", c.hash)).toBe(true);
  }

  it("a copy reconciled onto this checkout's seed reads unchanged: not refreshed, version not bumped, file kept", () => {
    const seed = seededReportDefault("backend");
    reconciledOn(seed);
    const before = bytes();
    const r = runScript([INSTALLER, root, "--checkout-seeds"], { cwd: root, env: pinnedEnv(home) });
    expect(r.status, r.stderr).toBe(0);
    const s = JSON.parse(r.stdout).reportsSync as Record<string, string[]>;
    expect(s.unchanged).toContain("backend");
    expect(s.refreshed).not.toContain("backend");
    expect(fs.readFileSync(reportFile, "utf8")).toBe(before.file);
    expect(fs.readFileSync(cfgFile, "utf8")).toBe(before.config);
  });

  it("a copy reconciled onto a newer store text is never refreshed to this checkout's seed: stale-customized, file kept", () => {
    const newer = seededReportDefault("backend") + "\nNEWER STORE TEXT.\n";
    reconciledOn(newer);
    const before = bytes();
    const r = runScript([INSTALLER, root, "--checkout-seeds"], { cwd: root, env: pinnedEnv(home) });
    expect(r.status, r.stderr).toBe(0);
    const s = JSON.parse(r.stdout).reportsSync as Record<string, string[]>;
    expect(s.refreshed).not.toContain("backend");
    expect(s.staleCustomized).toContain("backend");
    expect(fs.readFileSync(reportFile, "utf8")).toBe(before.file);
  });
});

describe("maestro-report-reconcile.cjs refusals", () => {
  it("apply without --expect-hash, or with an unreadable --file, exits 1 with a usage or read message and no stack trace", () => {
    storeHolding("terminal");
    syncVia("terminal");
    edit("\nX\n");
    writeAgentReportDefault("backend", seededReportDefault("backend") + "\nNEW\n", storeFor("terminal"));
    const before = bytes();
    const env = pinnedEnv(home, { CLAUDE_PROJECT_DIR: root });
    const noHash = runScript([RECONCILE, "apply", "--agent", "backend", "--file", path.join(dir, "x.md")], {
      cwd: root,
      env,
    });
    expect(noHash.status).toBe(1);
    expect(noHash.stdout + noHash.stderr).toContain("usage");
    const noFile = runScript(
      [RECONCILE, "apply", "--agent", "backend", "--file", path.join(dir, "missing.md"), "--expect-hash", "x"],
      { cwd: root, env }
    );
    expect(noFile.status).toBe(1);
    expect(noFile.stdout + noFile.stderr).not.toMatch(/\n\s+at /);
    expect(bytes()).toEqual(before);
  });
});

// `340`: the two verdict-bearing bodies still carry the hand-off note verbatim, and the three bodies kept every
// rule a subagent acts on. Character ceilings are the before counts from the done report (2055, 4449, 3048).
// `425`: the JSON report became a short plain-text reply; the fields moved to the reply lines and handoff shapes.
describe("340 shorter report bodies", () => {
  const VERDICT_NOTE =
    "Your `verdict:` and `HANDOFF:` lines must agree: a real defect ends with the matching condition-edge label " +
    "when the workflow has one. FAIL with `HANDOFF: success`, or no `HANDOFF:` line, is never read as success.";
  const REPLY_LINES = [
    "result: <the outcome, one sentence>",
    "checks:",
    "not run or failed:",
    "doubts:",
    "more:",
    "HANDOFF: <label>",
  ];

  it("each body is shorter than before", () => {
    expect(seededReportDefault("backend").length).toBeLessThanOrEqual(2055);
    expect(seededReportDefault("test").length).toBeLessThanOrEqual(4449);
    expect(seededReportDefault("scribe").length).toBeLessThanOrEqual(3048);
  });

  it("backend and test carry the verdict hand-off note verbatim", () => {
    expect(seededReportDefault("backend")).toContain(VERDICT_NOTE);
    expect(seededReportDefault("test")).toContain(VERDICT_NOTE);
  });

  it("backend keeps its reply lines and the channel and hint instructions", () => {
    const b = seededReportDefault("backend");
    for (const field of ["verdict: SUCCESS | FAIL", ...REPLY_LINES, "notHandled", "skill_gaps", "static check"])
      expect(b, field).toContain(field);
    for (const gone of ["skillsTriage", "preHandoffChecks", '"subagent"']) expect(b, gone).not.toContain(gone);
  });

  it("test keeps its checks, plan, FAIL and gap rules, and points the detail at the reviewer handoff", () => {
    const t = seededReportDefault("test");
    for (const field of [
      "verdict: SUCCESS | FAIL",
      ...REPLY_LINES,
      "commands_run",
      "acceptance_coverage",
      "test_origin",
      "hints_skipped",
      "known_gaps",
      "never mention the full suite left to the landing", // `433`
      "FAIL only for a defect in the code or tests this task changed",
      "skill_gaps",
    ])
      expect(t, field).toContain(field);
    for (const gone of ["skillsTriage", "notCaught", "gatesSkipped"]) expect(t, gone).not.toContain(gone);
  });

  it("scribe keeps its ending lines and label choices, with SKILL_GAPS_HANDLED before HANDOFF last, and no verdict", () => {
    const sc = seededReportDefault("scribe");
    for (const field of REPLY_LINES) expect(sc, field).toContain(field);
    expect(sc).not.toContain("verdict:");
    for (const gone of ["agentsMdUpdated", "claudeFilesUpdated", "Verified against code", "Stamp failures"])
      expect(sc, gone).not.toContain(gone);
    for (const label of [
      "HANDOFF: test change needed that scribe cannot make",
      "HANDOFF: PARTIAL: a code change or published plugin doc the scribe may not make",
      "HANDOFF: partial",
      "HANDOFF: success",
    ])
      expect(sc, label).toContain(label);
    expect(sc.indexOf("SKILL_GAPS_HANDLED:")).toBeLessThan(sc.lastIndexOf("HANDOFF:"));
  });
});

// `430`: an unedited copy of a known body still counts as that body with trailing whitespace added (an editor or
// formatter newline, CRLF). The last recorded prior is the body task 430 shipped (the 428 one before `433`). A BOM or a leading
// space is an edit and is not trimmed.
describe.each(PATHS)("%s path: known body + trailing whitespace is still unedited (430)", (p) => {
  const prior = () => priorReportSeeds("backend").at(-1)!;
  const BOM = String.fromCharCode(0xfeff);

  it.each(["\n", "\n\n", "  \n", "\r\n"])(
    "an untracked file holding the last prior body plus %j is adopted and brought to the current text",
    (ws) => {
      storeHolding(p);
      fs.mkdirSync(path.dirname(reportFile), { recursive: true });
      fs.writeFileSync(reportFile, prior() + ws);
      writeReportsSlice({});
      expect(syncVia(p).adopted).toContain("backend");
      expect(fs.readFileSync(reportFile, "utf8")).toBe(seededReportDefault("backend"));
    }
  );

  it.each([BOM, " "])(
    "an untracked file with a leading %j before the last prior body is an edit: not adopted, left as it is",
    (lead) => {
      storeHolding(p);
      fs.mkdirSync(path.dirname(reportFile), { recursive: true });
      const copy = lead + prior() + "\n";
      fs.writeFileSync(reportFile, copy);
      writeReportsSlice({});
      expect(syncVia(p).adopted).not.toContain("backend");
      expect(fs.readFileSync(reportFile, "utf8")).toBe(copy);
    }
  );

  it("a store row holding the last prior body plus a newline is upgraded to current (430)", () => {
    storeHolding(p, prior() + "\n", 3);
    const row = readAgentReportDefault("backend", storeFor(p))!;
    expect(row.content).toBe(seededReportDefault("backend"));
    expect(row.version).toBe(4);
  });

  it("a store row holding the current body plus a newline is not a prior and is left as it is (430)", () => {
    const body = seededReportDefault("backend")! + "\n";
    storeHolding(p, body, 3);
    const row = readAgentReportDefault("backend", storeFor(p))!;
    expect(row.content).toBe(body);
    expect(row.version).toBe(3);
  });
});
