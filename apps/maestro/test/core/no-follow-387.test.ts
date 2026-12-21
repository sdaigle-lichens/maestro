// `387`: the host's writes into an epic's or a task scope's worker-writable folders refuse a planted link (a
// symlink as the folder or as the target file, a hard-linked target file) and never write outside the epic folder.
// The host's reads of .verdicts and .answers refuse one too. Real epic files and real links; nothing mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import {
  createEpic,
  questionStatus,
  readEpicState,
  unacknowledgedReports,
  recordAnswer,
  recordReviewVerdict,
  updateState,
  writeQuestionText,
  writeReport,
  writeReviewRequest,
} from "../../src/core/epics.js";
import { isLinkRefusal } from "../../src/core/no-follow-fs.js";
import { ensureTurnRecordDirs, writeTurnFile } from "../../src/core/merge-turn-files.js";
import { isFreshShared, stampExisting, stampName, writeStamped } from "../../src/core/shared-stamp.js";
import { closeTask, setTaskEpic } from "../../src/core/tasks.js";

const TASK = "001-t.md";
const BODY = "# t\n\n## Acceptance criteria\n\n- it works\n";
const KEEP = "keep\n";

let tmp: string;
let root: string;
let epic: string;
let outside: string;
let victim: string;
let n = 0;

function newRoot(label: string): string {
  const r = path.join(tmp, label);
  fs.mkdirSync(path.join(r, ".claude", "maestro-tasks"), { recursive: true });
  createEpic(r, "e1");
  fs.writeFileSync(path.join(r, ".claude", "maestro-tasks", TASK), BODY);
  setTaskEpic(r, [TASK], "e1");
  return r;
}

/** A throwaway epic with the same history, to learn the id a host write gets (ids are deterministic). */
function probe<T>(fn: (p: string) => T): T {
  n += 1;
  return fn(newRoot(`probe-${n}`));
}

function request(r: string): void {
  const rel = path.join(".claude", "maestro-tasks", "001-t.review.md");
  fs.writeFileSync(path.join(r, rel), "summary\n");
  writeReviewRequest(r, TASK, rel);
}

/** A snapshot of a folder tree: names, link targets and file contents, reading nothing through a link. */
function snapshot(dir: string): string {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const name of fs.readdirSync(d).sort()) {
      const p = path.join(d, name);
      const st = fs.lstatSync(p);
      const rel = path.relative(dir, p);
      if (st.isSymbolicLink()) out.push(`${rel} -> ${fs.readlinkSync(p)}`);
      else if (st.isDirectory()) {
        out.push(`${rel}/`);
        walk(p);
      } else out.push(`${rel} ${fs.readFileSync(p, "utf8")}`);
    }
  };
  walk(dir);
  return out.join("\n");
}

/** Runs `act` and returns the link refusal it threw; any other outcome fails the test. */
function refusal(act: () => unknown): { link: string; message: string } {
  try {
    act();
  } catch (err) {
    if (isLinkRefusal(err)) return { link: err.link, message: err.message };
    throw new Error(`expected a link refusal, got: ${String(err)}`);
  }
  throw new Error("expected a link refusal, but the write went through");
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-387-links-")));
  root = newRoot("proj");
  epic = path.join(root, ".claude", "epics", "e1");
  outside = path.join(tmp, "outside");
  fs.mkdirSync(outside);
  victim = path.join(outside, "victim.txt");
  fs.writeFileSync(victim, KEEP);
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** Replaces a folder of the epic (real, from createEpic or a write) with a link to `outside`. */
function plantFolderLink(rel: string): string {
  const p = path.join(epic, rel);
  fs.rmSync(p, { recursive: true, force: true });
  fs.symlinkSync(outside, p);
  return p;
}

describe("387: the host's writes refuse a planted link and write nothing outside the epic folder", () => {
  it("control: a normal verdict is written inside the epic folder and nothing outside changes", () => {
    request(root);
    const before = snapshot(outside);
    const r = recordReviewVerdict(root, TASK, "on-track");
    expect(fs.existsSync(path.join(epic, ".verdicts", `${r.id}-001-t.json`))).toBe(true);
    expect(snapshot(outside)).toBe(before);
  });

  it(".verdicts as a symlink: refused, and nothing is written through it", () => {
    request(root);
    const link = plantFolderLink(".verdicts");
    const before = snapshot(outside);
    const r = refusal(() => recordReviewVerdict(root, TASK, "on-track"));
    expect(r.link).toBe(link);
    expect(r.message).toMatch(/is a symlink, so nothing was written through it/);
    expect(snapshot(outside)).toBe(before);
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
  });

  it("the verdict file as a symlink: refused, the linked file is untouched", () => {
    request(root);
    const id = probe((p) => {
      request(p);
      return recordReviewVerdict(p, TASK, "on-track").id;
    });
    fs.mkdirSync(path.join(epic, ".verdicts"));
    const file = path.join(epic, ".verdicts", `${id}-001-t.json`);
    fs.symlinkSync(victim, file);
    const r = refusal(() => recordReviewVerdict(root, TASK, "on-track"));
    expect(r.link).toBe(file);
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
  });

  it(".verdicts/.gitignore as a hard link: refused, the linked file keeps its content", () => {
    request(root);
    fs.mkdirSync(path.join(epic, ".verdicts"));
    const ignore = path.join(epic, ".verdicts", ".gitignore");
    fs.linkSync(victim, ignore);
    const r = refusal(() => recordReviewVerdict(root, TASK, "on-track"));
    expect(r.link).toBe(ignore);
    expect(r.message).toMatch(/is a hard link/);
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
  });

  it("the verdict file as a hard link: refused, the linked file keeps its content", () => {
    request(root);
    const id = probe((p) => {
      request(p);
      return recordReviewVerdict(p, TASK, "on-track").id;
    });
    fs.mkdirSync(path.join(epic, ".verdicts"));
    const file = path.join(epic, ".verdicts", `${id}-001-t.json`);
    fs.linkSync(victim, file);
    const r = refusal(() => recordReviewVerdict(root, TASK, "on-track"));
    expect(r.link).toBe(file);
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
  });

  it(".answers as a symlink: the answer is refused, nothing is written through it", () => {
    writeQuestionText(root, TASK, "which?", "k1");
    const link = plantFolderLink(".answers");
    const before = snapshot(outside);
    const r = refusal(() => recordAnswer(root, TASK, "this"));
    expect(r.link).toBe(link);
    expect(snapshot(outside)).toBe(before);
  });

  it("the answer file as a symlink: refused, the linked file is untouched", () => {
    const id = probe((p) => {
      writeQuestionText(p, TASK, "which?", "k1");
      return recordAnswer(p, TASK, "this").id;
    });
    writeQuestionText(root, TASK, "which?", "k1");
    fs.mkdirSync(path.join(epic, ".answers"));
    const file = path.join(epic, ".answers", `${id}-001-t.json`);
    fs.symlinkSync(victim, file);
    const r = refusal(() => recordAnswer(root, TASK, "this"));
    expect(r.link).toBe(file);
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
  });

  it("the answer file as a hard link: refused, the linked file keeps its content", () => {
    const id = probe((p) => {
      writeQuestionText(p, TASK, "which?", "k1");
      return recordAnswer(p, TASK, "this").id;
    });
    writeQuestionText(root, TASK, "which?", "k1");
    fs.mkdirSync(path.join(epic, ".answers"));
    const file = path.join(epic, ".answers", `${id}-001-t.json`);
    fs.linkSync(victim, file);
    const r = refusal(() => recordAnswer(root, TASK, "this"));
    expect(r.link).toBe(file);
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
  });

  it(".merge-turns as a symlink: the turn is refused, nothing is written outside", () => {
    const link = plantFolderLink(".merge-turns");
    const before = snapshot(outside);
    const r = refusal(() => writeTurnFile(epic, TASK, "abc1234"));
    expect(r.link).toBe(link);
    expect(snapshot(outside)).toBe(before);
  });

  it("a turn file planted as a symlink: the host takes the next sequence, the link is not written through", () => {
    const name = probe((p) => {
      const e = path.join(p, ".claude", "epics", "e1");
      writeTurnFile(e, TASK, "abc1234");
      return fs.readdirSync(path.join(e, ".merge-turns")).find((x) => x !== ".gitignore") as string;
    });
    fs.rmSync(path.join(epic, ".merge-turns"), { recursive: true, force: true });
    fs.mkdirSync(path.join(epic, ".merge-turns"));
    fs.symlinkSync(victim, path.join(epic, ".merge-turns", name));
    writeTurnFile(epic, TASK, "abc1234");
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
    expect(fs.lstatSync(path.join(epic, ".merge-turns", name)).isSymbolicLink()).toBe(true);
    expect(
      fs
        .readdirSync(path.join(epic, ".merge-turns"))
        .some((x) => /^0*2-/.test(x) && fs.lstatSync(path.join(epic, ".merge-turns", x)).isFile())
    ).toBe(true);
  });

  it("the inbox folder as a symlink: a report is refused and nothing is written outside", () => {
    const link = plantFolderLink("inbox");
    const before = snapshot(outside);
    const r = refusal(() => writeReport(root, TASK, "the body", "w1"));
    expect(r.link).toBe(link);
    expect(snapshot(outside)).toBe(before);
  });

  it("an inbox entry planted as a symlink: the host takes the next id, the link is not written through", () => {
    const name = probe((p) => {
      writeReport(p, TASK, "the body", "w1");
      return fs.readdirSync(path.join(p, ".claude", "epics", "e1", "inbox"))[0] as string;
    });
    fs.rmSync(path.join(epic, "inbox"), { recursive: true, force: true });
    fs.mkdirSync(path.join(epic, "inbox"));
    fs.symlinkSync(victim, path.join(epic, "inbox", name));
    expect(writeReport(root, TASK, "the body", "w1")).not.toBeNull();
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
    expect(fs.lstatSync(path.join(epic, "inbox", name)).isSymbolicLink()).toBe(true);
  });

  it("the epic stamp folder as a symlink: the state write is refused, nothing outside changes", () => {
    const link = plantFolderLink(".stamps");
    const before = snapshot(outside);
    const r = refusal(() =>
      updateState(root, "e1", (s) => {
        s.log.push({ kind: "note", at: "x" } as never);
      })
    );
    expect(r.link).toBe(link);
    expect(snapshot(outside)).toBe(before);
  });

  it("a stamp file of the epic planted as a symlink: refused, the linked file is untouched", () => {
    const file = path.join(epic, "note.json");
    fs.writeFileSync(file, "{}\n");
    const mine = path.join(epic, ".stamps", `note.json.${stampName(file, "{}\n")}`);
    fs.symlinkSync(victim, mine);
    const r = refusal(() => stampExisting(file));
    expect(r.link).toBe(mine);
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
  });

  it("a stamp file of the epic as a hard link: refused, the linked file keeps its content", () => {
    const file = path.join(epic, "note.json");
    fs.writeFileSync(file, "{}\n");
    const mine = path.join(epic, ".stamps", `note.json.${stampName(file, "{}\n")}`);
    fs.linkSync(victim, mine);
    const r = refusal(() => stampExisting(file));
    expect(r.link).toBe(mine);
    expect(r.message).toMatch(/is a hard link/);
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
  });

  it("the task tracker's stamp folder as a symlink: the tracker write is refused, nothing outside changes", () => {
    const link = path.join(root, ".claude", "maestro-tasks", ".stamps");
    fs.rmSync(link, { recursive: true, force: true });
    fs.symlinkSync(outside, link);
    const before = snapshot(outside);
    const r = refusal(() => closeTask(root, TASK));
    expect(r.link).toBe(link);
    expect(snapshot(outside)).toBe(before);
  });

  it("the epic's lock owner file planted as a symlink during the hold: release reads it no-follow, the target is untouched", () => {
    updateState(root, "e1", () => {
      const owner = path.join(epic, ".lock", "owner");
      fs.unlinkSync(owner);
      fs.symlinkSync(victim, owner);
    });
    expect(fs.lstatSync(path.join(epic, ".lock", "owner")).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
  });

  it("the epic's lock folder as a symlink: a stale one is unlinked, never followed", () => {
    const lock = path.join(epic, ".lock");
    fs.rmSync(lock, { recursive: true, force: true });
    fs.symlinkSync(outside, lock);
    const old = new Date(Date.now() - 60_000);
    fs.lutimesSync(lock, old, old);
    const before = snapshot(outside);
    updateState(root, "e1", () => {});
    expect(fs.existsSync(path.join(epic, ".lock")) && fs.lstatSync(lock).isSymbolicLink()).toBe(false);
    expect(snapshot(outside)).toBe(before);
  });

  it("a state.json hard-linked to an outside file is replaced by rename: the outside file keeps its content", () => {
    const state = path.join(epic, "state.json");
    const text = fs.readFileSync(state, "utf8");
    fs.rmSync(state);
    fs.writeFileSync(victim, text);
    fs.linkSync(victim, state);
    updateState(root, "e1", () => {});
    expect(fs.readFileSync(victim, "utf8")).toBe(text);
    expect(fs.lstatSync(state).nlink).toBe(1);
  });
});

describe("387: the host's reads of .verdicts and .answers refuse a planted link", () => {
  it(".verdicts as a symlink to an outside folder holding a verdict: the read is refused", () => {
    const text = probe((p) => {
      request(p);
      const id = recordReviewVerdict(p, TASK, "on-track").id;
      return fs.readFileSync(path.join(p, ".claude", "epics", "e1", ".verdicts", `${id}-001-t.json`), "utf8");
    });
    fs.writeFileSync(path.join(outside, "001-001-t.json"), text);
    request(root);
    const link = plantFolderLink(".verdicts");
    const before = snapshot(outside);
    const r = refusal(() => unacknowledgedReports(readEpicState(root, "e1") as never, epic));
    expect(r.link).toBe(link);
    expect(r.message).toMatch(/read/);
    expect(snapshot(outside)).toBe(before);
  });

  it(".answers as a symlink to an outside folder: the read is refused", () => {
    writeQuestionText(root, TASK, "which?", "k1");
    const link = plantFolderLink(".answers");
    const before = snapshot(outside);
    const r = refusal(() => questionStatus(root, TASK));
    expect(r.link).toBe(link);
    expect(r.message).toMatch(/read/);
    expect(snapshot(outside)).toBe(before);
  });

  it(".verdicts record hard-linked: the read is refused, the linked file keeps its content", () => {
    request(root);
    const id = recordReviewVerdict(root, TASK, "on-track").id;
    const file = path.join(epic, ".verdicts", `${id}-001-t.json`);
    const text = fs.readFileSync(file, "utf8");
    fs.unlinkSync(file);
    fs.writeFileSync(victim, text);
    fs.linkSync(victim, file);
    const r = refusal(() => unacknowledgedReports(readEpicState(root, "e1") as never, epic));
    expect(r.link).toBe(file);
    expect(fs.readFileSync(victim, "utf8")).toBe(text);
  });
});

describe("387: the stamp name listing does not count a planted link as a stamp", () => {
  it("isFreshShared: a link named as the current stamp is refused, not read as a fresh stamp", () => {
    const file = path.join(epic, "probe.json");
    fs.writeFileSync(file, "{}\n");
    fs.mkdirSync(path.join(epic, ".stamps"), { recursive: true });
    const mine = path.join(epic, ".stamps", `probe.json.${stampName(file, "{}\n")}`);
    fs.symlinkSync(victim, mine);
    const r = refusal(() => isFreshShared(file));
    expect(r.link).toBe(mine);
  });
});

// `387` round 2: the gaps the cold reviewer named. The shipped CJS twin is loaded as the plugin runs it.
const here = path.dirname(fileURLToPath(import.meta.url));
const requireCjs = createRequire(import.meta.url);
const libDir = path.resolve(here, "../../../../plugins/maestro/scripts/lib");
const tasksLib = requireCjs(path.join(libDir, "maestro-tasks.cjs")) as {
  writeStamped: (file: string, text: string) => void;
  stampExisting: (file: string) => void;
};

describe("387 round 2: the tracker's stamp file and the shipped CJS twin", () => {
  const tdir = () => path.join(root, ".claude", "maestro-tasks");

  it("the tracker's stamp file as a symlink: stampExisting refuses, the linked file is untouched", () => {
    const file = path.join(tdir(), "tracker-probe.json");
    fs.writeFileSync(file, "{}\n");
    fs.mkdirSync(path.join(tdir(), ".stamps"), { recursive: true });
    const mine = path.join(tdir(), ".stamps", `tracker-probe.json.${stampName(file, "{}\n")}`);
    fs.symlinkSync(victim, mine);
    const r = refusal(() => stampExisting(file));
    expect(r.link).toBe(mine);
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
  });

  it("the tracker's stamp file as a hard link: stampExisting refuses, the linked file keeps its content", () => {
    const file = path.join(tdir(), "tracker-hard.json");
    fs.writeFileSync(file, "{}\n");
    fs.mkdirSync(path.join(tdir(), ".stamps"), { recursive: true });
    const mine = path.join(tdir(), ".stamps", `tracker-hard.json.${stampName(file, "{}\n")}`);
    fs.linkSync(victim, mine);
    const r = refusal(() => stampExisting(file));
    expect(r.link).toBe(mine);
    expect(r.message).toMatch(/is a hard link/);
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
  });

  it("the shipped maestro-tasks.cjs writeStamped, with the tracker's stamp folder a symlink: refused, nothing outside changes", () => {
    const folder = path.join(tdir(), ".stamps");
    fs.rmSync(folder, { recursive: true, force: true });
    fs.symlinkSync(outside, folder);
    const before = snapshot(outside);
    const file = path.join(tdir(), "cjs-probe.json");
    let caught: { name: string; message: string } | null = null;
    try {
      tasksLib.writeStamped(file, "{}\n");
    } catch (err) {
      caught = { name: (err as Error).name, message: (err as Error).message };
    }
    expect(caught?.name).toBe("WorktreeLinkRefusal");
    expect(caught?.message).toContain(folder);
    expect(snapshot(outside)).toBe(before);
  });

  it("the shipped maestro-tasks.cjs without maestro-session.cjs beside it throws, never writing by path", () => {
    const lonely = path.join(tmp, "lonely");
    fs.mkdirSync(lonely);
    fs.copyFileSync(path.join(libDir, "maestro-tasks.cjs"), path.join(lonely, "maestro-tasks.cjs"));
    const copy = requireCjs(path.join(lonely, "maestro-tasks.cjs")) as {
      writeStamped: (file: string, text: string) => void;
    };
    const file = path.join(lonely, "x.json");
    expect(() => copy.writeStamped(file, "y")).toThrow();
    expect(fs.existsSync(file)).toBe(false);
  });
});

describe("387 round 2: the lock owner planted before the host takes the lock", () => {
  it("a stale lock folder holding an owner symlink is broken without following the link", () => {
    const lock = path.join(epic, ".lock");
    fs.rmSync(lock, { recursive: true, force: true });
    fs.mkdirSync(lock);
    fs.symlinkSync(victim, path.join(lock, "owner"));
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(lock, old, old);
    const before = snapshot(outside);
    updateState(root, "e1", () => {});
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
    expect(snapshot(outside)).toBe(before);
  });

  it("a stale lock folder holding a hard-linked owner is broken; the linked file keeps its content", () => {
    const lock = path.join(epic, ".lock");
    fs.rmSync(lock, { recursive: true, force: true });
    fs.mkdirSync(lock);
    fs.linkSync(victim, path.join(lock, "owner"));
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(lock, old, old);
    updateState(root, "e1", () => {});
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
  });
});

describe("387 round 2: the record folders' own .gitignore files", () => {
  for (const sub of [".merge-turns", ".tested"]) {
    it(`${sub}/.gitignore as a hard link: refused, the linked file keeps its content`, () => {
      fs.rmSync(path.join(epic, sub), { recursive: true, force: true });
      fs.mkdirSync(path.join(epic, sub));
      const ignore = path.join(epic, sub, ".gitignore");
      fs.linkSync(victim, ignore);
      const r = refusal(() => ensureTurnRecordDirs(epic));
      expect(r.link).toBe(ignore);
      expect(r.message).toMatch(/is a hard link/);
      expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
    });

    it(`${sub}/.gitignore as a symlink: refused, nothing is written through it`, () => {
      fs.rmSync(path.join(epic, sub), { recursive: true, force: true });
      fs.mkdirSync(path.join(epic, sub));
      const ignore = path.join(epic, sub, ".gitignore");
      fs.symlinkSync(victim, ignore);
      const before = snapshot(outside);
      const r = refusal(() => ensureTurnRecordDirs(epic));
      expect(r.link).toBe(ignore);
      expect(r.message).toMatch(/is a symlink/);
      expect(snapshot(outside)).toBe(before);
    });
  }
});

describe("387 round 2: the epic folder itself replaced by a symlink", () => {
  it("every host write under a symlinked epic folder is refused and the real epic folder is untouched", () => {
    const elsewhere = path.join(tmp, "elsewhere-epic");
    fs.renameSync(epic, elsewhere);
    fs.symlinkSync(elsewhere, epic);
    const before = snapshot(elsewhere);
    const first = refusal(() => updateState(root, "e1", () => {}));
    expect(first.link.startsWith(epic)).toBe(true);
    const second = refusal(() => writeReport(root, TASK, "the body", "w1"));
    expect(second.link.startsWith(epic)).toBe(true);
    expect(snapshot(elsewhere)).toBe(before);
  });
});

describe("387 round 2: the stamp consumer's remaining branches", () => {
  it("a stamp name that is a directory is refused as not a regular file", () => {
    const file = path.join(epic, "dirstamp.json");
    fs.writeFileSync(file, "{}\n");
    const mine = path.join(epic, ".stamps", `dirstamp.json.${stampName(file, "{}\n")}`);
    fs.mkdirSync(mine, { recursive: true });
    const r = refusal(() => isFreshShared(file));
    expect(r.link).toBe(mine);
    expect(r.message).toMatch(/not a regular file/);
  });

  it("writeStamped prunes a linked OLD stamp by removing the link, never writing through it", () => {
    const file = path.join(epic, "prune.json");
    fs.writeFileSync(file, "{}\n");
    fs.mkdirSync(path.join(epic, ".stamps"), { recursive: true });
    const old = path.join(epic, ".stamps", `prune.json.${stampName(file, "{}\n")}`);
    fs.symlinkSync(victim, old);
    writeStamped(file, '{"a":1}\n');
    expect(fs.existsSync(old)).toBe(false);
    expect(fs.readFileSync(victim, "utf8")).toBe(KEEP);
  });

  it("a missing stamp folder reads as no stamps: the file is fresh", () => {
    const file = path.join(epic, "nostamp.json");
    fs.writeFileSync(file, "{}\n");
    expect(isFreshShared(file)).toBe(true);
  });
});
