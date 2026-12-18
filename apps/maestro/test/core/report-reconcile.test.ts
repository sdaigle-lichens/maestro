// `340`: /maestro-update's report reconcile offer — the state half (report-reconcile.ts), its CLI
// (maestro-report-reconcile.cjs) and the installer's plain-JS mirror of the carried-edits rule (maestro-install.js).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";

import { readAgentReportDefault, writeAgentReportDefault } from "../../src/core/report-defaults.js";
import { syncProjectReports } from "../../src/core/report-sync.js";
import { listReportReconciles, applyReportReconcile } from "../../src/core/report-reconcile.js";
import { readConfig, writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";
import { pinnedEnv } from "../helpers/env.js";

const SCRIPTS = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

let dir: string;
let root: string;
let dbPath: string;
let reportFile: string;

/** A project whose backend copy is synced from the store's current default, then edited by hand. */
function editedProject(): string {
  syncProjectReports(root, dbPath);
  const edited = fs.readFileSync(reportFile, "utf8") + "\nPROJECT RULE: always name the migration file.\n";
  fs.writeFileSync(reportFile, edited);
  return edited;
}

/** The default moves on: a new store version with a new paragraph. */
function advanceDefault(extra = "\nNEW DEFAULT RULE.\n"): string {
  const next = readAgentReportDefault("backend", dbPath)!.content + extra;
  writeAgentReportDefault("backend", next, dbPath);
  return next;
}

const bytes = () => ({
  file: fs.readFileSync(reportFile, "utf8"),
  config: fs.readFileSync(path.join(root, ".claude", "maestro.json"), "utf8"),
});

beforeEach(() => {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "report-reconcile-")));
  root = path.join(dir, "project");
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  writeConfig(root, defaultish);
  dbPath = path.join(dir, "reports.sqlite");
  reportFile = path.join(root, ".claude", "reports", "backend.md");
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("listReportReconciles", () => {
  it("lists nothing when no copy is edited, and writes nothing", () => {
    syncProjectReports(root, dbPath);
    const before = bytes();
    expect(listReportReconciles(root, dbPath)).toEqual([]);
    expect(bytes()).toEqual(before);
  });

  it("lists an edited copy whose default advanced, with the newest default, a diff, the hash and the base body", () => {
    const base = readAgentReportDefault("backend", dbPath)?.content;
    const edited = editedProject();
    const next = advanceDefault();
    const before = bytes();
    const [c, ...rest] = listReportReconciles(root, dbPath);
    expect(rest).toEqual([]);
    expect(c).toMatchObject({
      agent: "backend",
      reportId: "backend",
      path: reportFile,
      defaultText: next,
      defaultAdvanced: true,
      hash: sha(edited),
      baseBody: base, // the shipped seed the copy was synced from
    });
    expect(c.diffText).toContain("PROJECT RULE");
    expect(c.diffText).toContain("NEW DEFAULT RULE");
    expect(bytes()).toEqual(before); // list never writes
  });

  it("lists an edited copy on the newest default with defaultAdvanced false", () => {
    editedProject();
    expect(listReportReconciles(root, dbPath).map((c) => [c.agent, c.defaultAdvanced])).toEqual([["backend", false]]);
  });

  it("gives a null base body when the default the copy was synced from is no longer recorded", () => {
    editedProject();
    advanceDefault("\nONE\n");
    advanceDefault("\nTWO\n"); // the synced-from text is neither current nor a seeded prior now
    // The synced-from body was the seed, which is no longer the store's content but is not a prior either.
    const cfg = readConfig(root)!;
    cfg.reports!.backend.syncedFrom!.hash = sha("A BODY NOBODY RECORDED");
    writeConfig(root, cfg);
    expect(listReportReconciles(root, dbPath)[0].baseBody).toBeNull();
  });
});

describe("applyReportReconcile", () => {
  it("on yes: writes the merged copy, and the next sync reports it unchanged", () => {
    const edited = editedProject();
    const next = advanceDefault();
    const merged = next + "\nPROJECT RULE: always name the migration file.\n";
    const r = applyReportReconcile(root, "backend", merged, sha(edited), dbPath);
    expect(r).toMatchObject({ ok: true, file: reportFile });
    expect(fs.readFileSync(reportFile, "utf8")).toBe(merged);
    const entry = readConfig(root)!.reports!.backend;
    expect(entry.syncedFrom).toEqual({
      version: readAgentReportDefault("backend", dbPath)!.version,
      hash: sha(merged),
      baseHash: sha(next),
    });
    const summary = syncProjectReports(root, dbPath);
    expect(summary.unchanged).toContain("backend");
    expect(summary.staleCustomized).not.toContain("backend");
    expect(fs.readFileSync(reportFile, "utf8")).toBe(merged);
    expect(listReportReconciles(root, dbPath)).toEqual([]);
  });

  it("when the default later advances, a reconciled copy is never refreshed: stale-customized again, file kept", () => {
    const edited = editedProject();
    const merged = advanceDefault() + "\nPROJECT RULE\n";
    applyReportReconcile(root, "backend", merged, sha(edited), dbPath);
    advanceDefault("\nA LATER RULE\n");
    const summary = syncProjectReports(root, dbPath);
    expect(summary.staleCustomized).toContain("backend");
    expect(summary.refreshed).not.toContain("backend");
    expect(fs.readFileSync(reportFile, "utf8")).toBe(merged);
    const [c] = listReportReconciles(root, dbPath);
    expect(c.defaultAdvanced).toBe(true);
    // The merge was rebased onto a store text that has since been replaced and is recorded nowhere.
    expect(c.baseBody).toBeNull();
  });

  it("merged text equal to the default records a plain tracked copy, refreshed like any other", () => {
    const edited = editedProject();
    const next = advanceDefault();
    applyReportReconcile(root, "backend", next, sha(edited), dbPath);
    expect(readConfig(root)!.reports!.backend.syncedFrom).not.toHaveProperty("baseHash");
    const later = advanceDefault("\nLATER\n");
    expect(syncProjectReports(root, dbPath).refreshed).toContain("backend");
    expect(fs.readFileSync(reportFile, "utf8")).toBe(later);
  });

  it("refuses, writing nothing, when the copy changed since it was listed", () => {
    const edited = editedProject();
    advanceDefault();
    const before = bytes();
    const r = applyReportReconcile(root, "backend", "MERGED", sha(edited + "x"), dbPath);
    expect(r.ok).toBe(false);
    expect(bytes()).toEqual(before);
  });

  it("refuses, writing nothing, when the copy is not stale-customized", () => {
    syncProjectReports(root, dbPath);
    const before = bytes();
    const r = applyReportReconcile(root, "backend", "MERGED", sha(before.file), dbPath);
    expect(r).toMatchObject({ ok: false });
    expect((r as { refused: string }).refused).toContain("not stale-customized");
    expect(bytes()).toEqual(before);
  });

  it("refuses an empty merge, an unknown agent and a copy reached through a link", () => {
    const edited = editedProject();
    advanceDefault();
    expect(applyReportReconcile(root, "backend", "  \n", sha(edited), dbPath).ok).toBe(false);
    expect(applyReportReconcile(root, "nobody", "X", sha(edited), dbPath).ok).toBe(false);
    const real = path.join(dir, "elsewhere");
    fs.renameSync(path.join(root, ".claude", "reports"), real);
    fs.symlinkSync(real, path.join(root, ".claude", "reports"));
    const before = fs.readFileSync(path.join(real, "backend.md"), "utf8");
    const r = applyReportReconcile(root, "backend", "MERGED", sha(edited), dbPath);
    expect(r).toMatchObject({ ok: false });
    expect(fs.readFileSync(path.join(real, "backend.md"), "utf8")).toBe(before);
  });
});

describe("the CLI and the installer mirror", () => {
  it("list, then apply, through maestro-report-reconcile.cjs; then maestro-install.js keeps the copy", () => {
    const home = path.join(dir, "home");
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    dbPath = path.join(home, ".claude", "maestro-report-defaults.sqlite");
    const edited = editedProject();
    const next = advanceDefault();
    const env = pinnedEnv(home, { CLAUDE_PROJECT_DIR: root });
    const script = path.join(SCRIPTS, "maestro-report-reconcile.cjs");

    const listed = runScript([script, "list"], { cwd: root, env });
    expect(listed.status).toBe(0);
    const [c] = (JSON.parse(listed.stdout) as { copies: { agent: string; hash: string }[] }).copies;
    expect(c).toMatchObject({ agent: "backend", hash: sha(edited) });

    // `344`: apply reads merged texts only from inside the project folder.
    const mergedFile = path.join(root, ".claude", "logs", "merged.md");
    fs.mkdirSync(path.dirname(mergedFile), { recursive: true });
    const merged = next + "\nPROJECT RULE\n";
    fs.writeFileSync(mergedFile, merged);
    const stale = runScript([script, "apply", "--agent", "backend", "--file", mergedFile, "--expect-hash", "0"], {
      cwd: root,
      env,
    });
    expect(stale.status).toBe(1);
    expect(fs.readFileSync(reportFile, "utf8")).toBe(edited);
    const applied = runScript([script, "apply", "--agent", "backend", "--file", mergedFile, "--expect-hash", c.hash], {
      cwd: root,
      env,
    });
    expect(applied.status).toBe(0);
    expect(fs.readFileSync(reportFile, "utf8")).toBe(merged);

    // The default advances again: the installer's own sync must read the carried edits as stale-customized too.
    advanceDefault("\nA LATER RULE\n");
    const install = runScript([path.join(SCRIPTS, "maestro-install.js"), root], { cwd: root, env });
    expect(install.status, install.stderr).toBe(0);
    expect(JSON.parse(install.stdout).reportsSync.staleCustomized).toContain("backend");
    expect(fs.readFileSync(reportFile, "utf8")).toBe(merged);
  });
});
