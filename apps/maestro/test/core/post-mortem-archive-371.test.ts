// `371`: decided post-mortem items move to post-mortem-archive.json at the epic end boundary,
// unreviewed ones stay; ids keep counting across both files; post-mortem-show and post-mortem-decide find
// an archived item. Real plugin script for the CLI, the core boundary for the end step.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { writeConfig } from "../../src/core/config.js";
import { formatBoundary, runEpicBoundary } from "../../src/core/epic-boundary.js";
import { defaultish } from "./fixtures/configs.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const CLI = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-epic.cjs");
const EPIC = "e371";
const T1 = "401-a.md";

let tmp: string;
let root: string;

const epicDir = () => path.join(root, ".claude", "epics", EPIC);
const live = () => path.join(epicDir(), "post-mortem.json");
const archive = () => path.join(epicDir(), "post-mortem-archive.json");
const items = (file: string) =>
  (JSON.parse(fs.readFileSync(file, "utf8")) as { items: { id: string; status: string }[] }).items;

function setStatus(status: string) {
  fs.writeFileSync(
    path.join(root, ".claude", "maestro-tasks", "status.json"),
    JSON.stringify({ [T1]: { status, epic: EPIC } })
  );
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-371-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks", "claims"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", T1), "# a\n\n## Touched surfaces\n\n- a.ts\n");
  setStatus("ready");
  fs.mkdirSync(epicDir(), { recursive: true });
  fs.writeFileSync(
    path.join(epicDir(), "state.json"),
    JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: null, workers: [], log: [] })
  );
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function cli(args: string[]) {
  const env = pinnedEnv(tmp, {});
  env.CLAUDE_PROJECT_DIR = root;
  delete env.MAESTRO_WORKER_RUNTIME;
  return runScript([CLI, ...args], { cwd: root, encoding: "utf8", env });
}

const add = (description: string, evidence = "log line") =>
  cli(["post-mortem-add", EPIC, "--description", description, "--evidence", evidence]);

/** p001..p003 recorded, p001 and p003 decided, the task done, then the end boundary run with `end`. */
function prepare(end: string[] = []) {
  add("first problem", "evidence one");
  add("second problem");
  add("third problem");
  expect(cli(["post-mortem-decide", EPIC, "drop", "p001", "--note", "known"]).status).toBe(0);
  expect(cli(["post-mortem-decide", EPIC, "fix", "p003"]).status).toBe(0);
  setStatus("done");
  writeConfig(root, {
    ...defaultish,
    start_skills: { maestro: [], to_maestro_tasks: [], maestro_manager: [] },
    end_skills: { maestro: [], maestro_manager: end },
  });
}

/** `prepare`, then the end boundary run in core. */
function archived(end: string[] = []) {
  prepare(end);
  return runEpicBoundary(root, EPIC, "end");
}

describe("post-mortem archive at the epic end boundary (371)", () => {
  it("the end boundary moves decided items to the archive and keeps the unreviewed ones", () => {
    const r = archived(["sweep"]);
    expect(r).toMatchObject({ outcome: "run", archive: { moved: 2 } });
    const [line, archiveLine, ...rest] = formatBoundary(r).split("\n");
    expect(line).toMatch(/^Maestro epic: boundary due: run sweep with scope file .* \(\d+ paths\)$/);
    expect(archiveLine).toBe("Maestro epic: 2 decided post-mortem item(s) moved to post-mortem-archive.json");
    expect(rest).toEqual([]);
    expect(items(live()).map((i) => i.id)).toEqual(["p002"]);
    expect(items(archive()).map((i) => [i.id, i.status])).toEqual([
      ["p001", "drop"],
      ["p003", "fix"],
    ]);
    // the review still lists the unreviewed one only
    const out = cli(["post-mortem-review", EPIC]).stdout;
    expect(out).toContain("p002");
    expect(out).not.toContain("p001");
  });

  it("a re-run after the end boundary ran still says it already ran, and archives an item decided since on its own line", () => {
    const first = archived(["sweep"]);
    expect(first.outcome).toBe("run");
    expect(cli(["post-mortem-decide", EPIC, "task", "p002"]).status).toBe(0);
    const again = runEpicBoundary(root, EPIC, "end");
    expect(again).toMatchObject({ outcome: "already-ran", archive: { moved: 1 } });
    const [line, archiveLine, ...rest] = formatBoundary(again).split("\n");
    expect(line).toMatch(/^Maestro epic: boundary already ran at \d{4}-\d{2}-\d{2}T[^ ]+$/);
    expect(archiveLine).toBe("Maestro epic: 1 decided post-mortem item(s) moved to post-mortem-archive.json");
    expect(rest).toEqual([]);
    expect(items(live())).toEqual([]);
    expect(items(archive()).map((i) => i.id)).toEqual(["p001", "p003", "p002"]);
    // nothing left to move: the line is the plain already-ran line, alone
    expect(formatBoundary(runEpicBoundary(root, EPIC, "end"))).toMatch(
      /^Maestro epic: boundary already ran at [^\n]+$/
    );
  });

  it("with no end list, a finished epic's end boundary still archives; an unfinished one does not", () => {
    add("x");
    expect(cli(["post-mortem-decide", EPIC, "drop", "p001"]).status).toBe(0);
    writeConfig(root, {
      ...defaultish,
      start_skills: { maestro: [], to_maestro_tasks: [], maestro_manager: [] },
      end_skills: { maestro: [], maestro_manager: [] },
    });
    expect(runEpicBoundary(root, EPIC, "end")).toEqual({ outcome: "none" });
    expect(fs.existsSync(archive())).toBe(false);
    setStatus("done");
    expect(runEpicBoundary(root, EPIC, "end")).toMatchObject({ outcome: "none", archive: { moved: 1 } });
    expect(items(live())).toEqual([]);
    // nothing decided left: a second run moves nothing and writes nothing
    const before = fs.readFileSync(archive(), "utf8");
    expect(runEpicBoundary(root, EPIC, "end")).toMatchObject({ archive: { moved: 0 } });
    expect(fs.readFileSync(archive(), "utf8")).toBe(before);
  });

  it("a new item after an archive gets an id higher than every archived id", () => {
    archived();
    // p003, the highest id, is archived; the live file holds only p002
    expect(items(live()).map((i) => i.id)).toEqual(["p002"]);
    const r = add("fourth problem");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("p004");
    expect(items(live()).map((i) => i.id)).toEqual(["p002", "p004"]);
  });

  it("post-mortem-show finds an archived item, in full, and a live one", () => {
    archived();
    const r = cli(["post-mortem-show", EPIC, "p001", "p002"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("p001 [normal] drop (archived)");
    expect(r.stdout).toContain("evidence: evidence one");
    expect(r.stdout).toContain("decided: drop");
    expect(r.stdout).toContain("known");
    expect(r.stdout).toContain("p002 [normal] unreviewed,");
    const json = JSON.parse(cli(["post-mortem-show", EPIC, "p003", "--json"]).stdout) as unknown[];
    expect(json).toEqual([expect.objectContaining({ archived: true, item: expect.objectContaining({ id: "p003" }) })]);
    const none = cli(["post-mortem-show", EPIC, "p009"]);
    expect(none.status).not.toBe(0);
    expect(none.stderr).toContain('no post-mortem item "p009"');
  });

  it("post-mortem-decide on an archived item says it is already decided and writes nothing", () => {
    archived();
    const before = [fs.readFileSync(live(), "utf8"), fs.readFileSync(archive(), "utf8")];
    const r = cli(["post-mortem-decide", EPIC, "task", "p002", "p001"]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("p001 is already decided (drop) and archived");
    expect([fs.readFileSync(live(), "utf8"), fs.readFileSync(archive(), "utf8")]).toEqual(before);
  });
});

describe("post-mortem archive: failure, retry, recovery and the CLI (371)", () => {
  it("an unreadable archive gives the NOT done line on its own line, exit 0 and keeps every item; the next end run retries", () => {
    prepare(["sweep"]);
    fs.writeFileSync(archive(), "{not json");
    const r = cli(["boundary", EPIC, "end"]);
    expect(r.status).toBe(0);
    const lines = r.stdout.trimEnd().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^Maestro epic: boundary due: run sweep with scope file .* \(\d+ paths\)$/);
    expect(lines[1]).toMatch(
      /^Maestro epic: post-mortem archive NOT done: .+; nothing was written; run boundary e371 end again to retry$/
    );
    // 371 (user decision): the retry line names the real epic, never a literal <slug>
    expect(lines[1]).not.toContain("<slug>");
    // nothing was lost: the live file still holds all three items
    expect(items(live()).map((i) => i.id)).toEqual(["p001", "p002", "p003"]);
    // repair the archive; the next end run is already-ran and still archives the decided items
    fs.rmSync(archive());
    const retry = cli(["boundary", EPIC, "end"]);
    expect(retry.status).toBe(0);
    const retryLines = retry.stdout.trimEnd().split("\n");
    expect(retryLines).toHaveLength(2);
    expect(retryLines[0]).toMatch(/^Maestro epic: boundary already ran at /);
    expect(retryLines[1]).toBe("Maestro epic: 2 decided post-mortem item(s) moved to post-mortem-archive.json");
    expect(items(live()).map((i) => i.id)).toEqual(["p002"]);
    expect(items(archive()).map((i) => i.id)).toEqual(["p001", "p003"]);
  });

  it("a run cut short between the two writes is finished by the next end run, with no duplicate in the archive", () => {
    prepare(["sweep"]);
    const liveBefore = fs.readFileSync(live(), "utf8");
    expect(runEpicBoundary(root, EPIC, "end")).toMatchObject({ outcome: "run", archive: { moved: 2 } });
    // the crash state: the archive was written, the live file was not rewritten
    fs.writeFileSync(live(), liveBefore);
    expect(items(archive()).map((i) => i.id)).toEqual(["p001", "p003"]);
    expect(items(live()).map((i) => i.id)).toEqual(["p001", "p002", "p003"]);
    const r = cli(["boundary", EPIC, "end"]);
    expect(r.status).toBe(0);
    expect(r.stdout.trimEnd().split("\n")[1]).toBe(
      "Maestro epic: 2 decided post-mortem item(s) moved to post-mortem-archive.json"
    );
    expect(items(live()).map((i) => i.id)).toEqual(["p002"]);
    expect(items(archive()).map((i) => i.id)).toEqual(["p001", "p003"]);
    // and the one after that is a plain already-ran line
    expect(cli(["boundary", EPIC, "end"]).stdout.trim()).toMatch(/^Maestro epic: boundary already ran at [^\n]+$/);
  });

  it("boundary <slug> end through the CLI prints the boundary line and the archive line, end to end", () => {
    prepare(["sweep"]);
    const r = cli(["boundary", EPIC, "end"]);
    expect(r.status).toBe(0);
    const lines = r.stdout.trimEnd().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^Maestro epic: boundary due: run sweep with scope file .* \(\d+ paths\)$/);
    expect(lines[1]).toBe("Maestro epic: 2 decided post-mortem item(s) moved to post-mortem-archive.json");
    expect(items(live()).map((i) => i.id)).toEqual(["p002"]);
    expect(items(archive()).map((i) => [i.id, i.status])).toEqual([
      ["p001", "drop"],
      ["p003", "fix"],
    ]);
  });

  it("post-mortem-show with no id exits non-zero with its usage line, and with no slug either", () => {
    archived();
    const noId = cli(["post-mortem-show", EPIC]);
    expect(noId.status).not.toBe(0);
    expect(noId.stderr).toContain("name at least one item id. Usage: post-mortem-show <slug> <id>...");
    expect(noId.stdout).toBe("");
    const noSlug = cli(["post-mortem-show"]);
    expect(noSlug.status).not.toBe(0);
    expect(noSlug.stderr).toContain("missing argument. Usage: post-mortem-show");
  });

  it("post-mortem-show with an unknown id exits 1, names it, and prints nothing, not even the known items", () => {
    archived();
    const r = cli(["post-mortem-show", EPIC, "p001", "p009"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('no post-mortem item "p009" in epic "e371"');
    expect(r.stdout).toBe("");
  });
});
