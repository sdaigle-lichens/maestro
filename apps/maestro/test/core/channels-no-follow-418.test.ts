// `418` (guard-design row 45): the channel age-out (`sweep`), the scribe's acknowledgement and
// `gap-reports --drop` never delete, move, read into a result, or write through a link out of
// `.claude/channels/`: a folder that already is a link, and one swapped for a link while the act runs.
// In-process, real files and links under a temp folder; only node's own fs is wrapped, to time the swap.
//
// Where the swap lands: every case runs on macOS and Linux. macOS has no /proc/self/fd, so there an act goes
// by path right after a fresh check; a swap between that last check and the act cannot be timed from a test
// and stays the accepted limit. Only the case that says "Linux only" depends on the descriptor.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { dropGapReports, orphanGapReports } from "../../src/core/finished-scopes.js";
import { acknowledgeGaps, sweep } from "../../src/core/handoff-channels.js";
import {
  createFileNoFollow,
  inFolder,
  mkdirNoFollow,
  readFileNoFollow,
  removeNoFollow,
  setAfterFolderCheckForTests,
  WorktreeLinkRefusal,
  writeFileNoFollow,
} from "../../src/core/no-follow-fs.js";
import { GAP_EXAMPLE_TEXT } from "../helpers/skill-gaps-contract.js";

const DAY = 24 * 60 * 60 * 1000;
const GAP = "```json\n" + GAP_EXAMPLE_TEXT + "\n```\n";
const SCOPE = "task-001";
const linux = process.platform === "linux";

let tmp: string;
let proj: string;
let outside: string;
let moved: string;

const chan = (...parts: string[]) => path.join(proj, ".claude", "channels", ...parts);
const put = (file: string, body: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
};
function age(dir: string, ms = 30 * DAY): void {
  const t = new Date(Date.now() - ms);
  if (fs.lstatSync(dir).isDirectory()) for (const n of fs.readdirSync(dir)) age(path.join(dir, n), ms);
  fs.utimesSync(dir, t, t);
}
/** Every path under `dir` with its content, links named and never entered. */
function snapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (p: string) => {
    for (const d of fs.readdirSync(p, { withFileTypes: true })) {
      const c = path.join(p, d.name);
      const rel = path.relative(dir, c);
      if (d.isDirectory()) {
        out[rel] = "<dir>";
        walk(c);
      } else out[rel] = d.isFile() ? fs.readFileSync(c, "utf8") : "<other>";
    }
  };
  walk(dir);
  return out;
}

/** An aged scope: a live lane, a delivered file, a context part, a loose file, and an emptied folder of each kind. */
function seedScope(base: string): void {
  put(path.join(base, "test", "backend.1.md"), "lane\n");
  put(path.join(base, "scribe", "test.1.md"), "plain\n");
  put(path.join(base, ".consumed", "test", "backend.1.md"), "delivered\n");
  put(path.join(base, ".context", "agent1", "part.md"), "context\n");
  put(path.join(base, "defect-classes.md"), "ledger\n");
  for (const d of ["emptylane", ".consumed/empty", ".context/empty"])
    fs.mkdirSync(path.join(base, d), { recursive: true });
  age(base);
}

/** Replace the folder `target` with a link to the same place under `outside`, keeping the real one in `moved`. */
function swap(target: string, base: string): void {
  fs.renameSync(target, moved);
  fs.symlinkSync(path.join(outside, path.relative(base, target)), target);
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "nf418-")));
  proj = path.join(tmp, "proj");
  outside = path.join(tmp, "outside");
  moved = path.join(tmp, "moved");
  fs.mkdirSync(path.join(proj, ".claude"), { recursive: true });
});
afterEach(() => {
  setAfterFolderCheckForTests(null);
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const FOLDERS: [string, string][] = [
  ["the scope folder", "."],
  ["a lane", "test"],
  ["the scribe lane", "scribe"],
  ["an emptied lane", "emptylane"],
  [".consumed", ".consumed"],
  ["a delivered folder", ".consumed/test"],
  [".context", ".context"],
  ["a context folder", ".context/agent1"],
];

describe("sweep() and a link in place of a channel folder (418)", () => {
  for (const [label, rel] of FOLDERS)
    for (const own of [true, false])
      it(`${label} is a link${own ? ", final end of the own scope" : ", age-out only"}: outside untouched, the rest still aged out`, () => {
        const base = chan(SCOPE);
        seedScope(base);
        seedScope(outside);
        seedScope(chan("task-002"));
        swap(path.join(base, rel), base);
        const before = snapshot(outside);
        sweep(proj, own ? { scope: SCOPE, reason: "clear" } : {});
        expect(snapshot(outside)).toEqual(before);
        expect(fs.lstatSync(path.join(base, rel)).isSymbolicLink()).toBe(true);
        // One planted link never switches the age-out off for the other scopes.
        expect(fs.existsSync(chan("task-002", "test", "backend.1.md"))).toBe(false);
        expect(fs.existsSync(chan("task-002", ".consumed", "test", "backend.1.md"))).toBe(false);
      });

  for (const rel of [".consumed", ".consumed/test", "test"])
    it(`the legacy unscoped ${rel} is a link: outside untouched`, () => {
      const base = chan();
      seedScope(base);
      seedScope(outside);
      swap(path.join(base, rel), base);
      const before = snapshot(outside);
      sweep(proj);
      expect(snapshot(outside)).toEqual(before);
    });

  it("the channels root itself is a link: nothing behind it is touched", () => {
    seedScope(path.join(outside, SCOPE));
    seedScope(outside);
    fs.symlinkSync(outside, chan());
    const before = snapshot(outside);
    expect(sweep(proj, { scope: SCOPE, reason: "clear" }).removed).toEqual([]);
    expect(snapshot(outside)).toEqual(before);
  });
});

describe("sweep() and a folder swapped for a link while it runs (418)", () => {
  for (const [label, rel] of FOLDERS)
    it(`${label}, swapped right after it is listed: outside and the moved folder untouched`, () => {
      const base = chan(SCOPE);
      seedScope(base);
      seedScope(outside);
      const before = snapshot(outside);
      const target = path.join(base, rel);
      const ino = fs.statSync(target).ino;
      let movedBefore: Record<string, string> | null = null;
      // The listing is recognised by inode, so this times the swap whether the code lists by path or by descriptor.
      const real = fs.readdirSync;
      vi.spyOn(fs, "readdirSync").mockImplementation(((dir: string, opts: never) => {
        const listed = real(dir, opts);
        if (!movedBefore && fs.statSync(dir).ino === ino) {
          movedBefore = {};
          swap(target, base);
          movedBefore = snapshot(moved);
        }
        return listed;
      }) as never);
      sweep(proj, { scope: SCOPE, reason: "clear" });
      vi.restoreAllMocks();
      expect(movedBefore).not.toBeNull();
      expect(snapshot(outside)).toEqual(before);
      expect(snapshot(moved)).toEqual(movedBefore);
    });

  for (const [label, rel] of FOLDERS)
    it(`${label}, swapped after each folder check in turn: outside and the moved folder untouched every time`, () => {
      let points = 0;
      for (let nth = 1; ; nth++) {
        for (const d of [chan(), outside, moved]) fs.rmSync(d, { recursive: true, force: true });
        const base = chan(SCOPE);
        seedScope(base);
        seedScope(outside);
        const before = snapshot(outside);
        let seen = 0;
        let movedBefore: Record<string, string> | null = null;
        setAfterFolderCheckForTests(() => {
          if (++seen !== nth || !fs.existsSync(path.join(base, rel))) return;
          swap(path.join(base, rel), base);
          movedBefore = snapshot(moved);
        });
        sweep(proj, { scope: SCOPE, reason: "clear" });
        setAfterFolderCheckForTests(null);
        expect(snapshot(outside), `swap at check ${nth}`).toEqual(before);
        if (movedBefore) {
          points++;
          expect(snapshot(moved), `swap at check ${nth}`).toEqual(movedBefore);
        }
        if (seen < nth) break;
      }
      expect(points).toBeGreaterThan(3);
    });

  it("a folder it cannot list never throws and the other scopes are still aged out", () => {
    seedScope(chan(SCOPE));
    seedScope(chan("task-002"));
    fs.chmodSync(chan(SCOPE, "test"), 0o000);
    try {
      expect(() => sweep(proj)).not.toThrow();
      expect(fs.existsSync(chan("task-002", "test", "backend.1.md"))).toBe(false);
    } finally {
      fs.chmodSync(chan(SCOPE, "test"), 0o755);
    }
  });

  it("a scribe file swapped for a named pipe after the listing does not hang the sweep", () => {
    const report = chan(SCOPE, "scribe", "test.1.md");
    seedScope(chan(SCOPE));
    const real = fs.openSync;
    let swapped = false;
    vi.spyOn(fs, "openSync").mockImplementation(((p: string, flags: number, mode: number) => {
      if (!swapped && path.basename(String(p)) === "test.1.md") {
        swapped = true;
        fs.unlinkSync(report);
        execFileSync("mkfifo", [report]);
        // Without O_NONBLOCK the open would block for ever, so fail the test rather than hang the run.
        if (!(flags & fs.constants.O_NONBLOCK)) throw new Error("blocking open of a pipe");
      }
      return real(p, flags, mode);
    }) as never);
    sweep(proj);
    expect(swapped).toBe(true);
    for (const r of vi.mocked(fs.openSync).mock.results)
      if (r.type === "throw") expect(String(r.value)).not.toContain("blocking open");
    vi.restoreAllMocks();
    expect(fs.lstatSync(report).isFIFO()).toBe(true);
  });
});

/** An orphan gap report in the project, and the same tree outside holding a different one. */
function seedReports(): string {
  const base = chan(SCOPE);
  put(path.join(base, "scribe", "reviewer.2.md"), GAP);
  fs.mkdirSync(path.join(base, ".consumed", "scribe"), { recursive: true });
  put(path.join(outside, "scribe", "reviewer.2.md"), GAP + "OUTSIDE\n");
  fs.mkdirSync(path.join(outside, ".consumed", "scribe"), { recursive: true });
  return path.join(base, "scribe", "reviewer.2.md");
}

const DROP_FOLDERS: [string, string][] = [
  ["the scope folder", "."],
  ["the scribe lane", "scribe"],
  [".consumed", ".consumed"],
  [".consumed/scribe", ".consumed/scribe"],
];

describe("gap-reports --drop and links (418)", () => {
  for (const [label, rel] of DROP_FOLDERS) {
    it(`${label} is a link: nothing is dropped, listed from, moved or written outside`, () => {
      const report = seedReports();
      swap(path.join(chan(SCOPE), rel), chan(SCOPE));
      const before = snapshot(outside);
      const movedBefore = snapshot(moved);
      if (rel === "." || rel === "scribe") expect(orphanGapReports(proj)).toEqual([]);
      expect(dropGapReports(proj, [report])).toEqual([]);
      expect(acknowledgeGaps(proj, SCOPE, ["reviewer.2.md"])).toEqual([]);
      expect(snapshot(outside)).toEqual(before);
      expect(snapshot(moved)).toEqual(movedBefore);
      if (rel.startsWith(".consumed")) expect(fs.readFileSync(report, "utf8")).toBe(GAP);
    });

    for (const via of ["dropGapReports", "acknowledgeGaps"] as const)
      it(`${label}, swapped after each folder check of ${via} in turn: outside untouched, outside text never returned`, () => {
        let points = 0;
        for (let nth = 1; ; nth++) {
          for (const d of [chan(), outside, moved]) fs.rmSync(d, { recursive: true, force: true });
          const report = seedReports();
          const before = snapshot(outside);
          let seen = 0;
          let movedBefore: Record<string, string> | null = null;
          setAfterFolderCheckForTests(() => {
            if (++seen !== nth) return;
            swap(path.join(chan(SCOPE), rel), chan(SCOPE));
            movedBefore = snapshot(moved);
          });
          const result =
            via === "dropGapReports"
              ? dropGapReports(proj, [report])
              : acknowledgeGaps(proj, SCOPE, ["reviewer.2.md"]).map((e) => e.body);
          setAfterFolderCheckForTests(null);
          expect(JSON.stringify(result), `swap at check ${nth}`).not.toContain("OUTSIDE");
          expect(snapshot(outside), `swap at check ${nth}`).toEqual(before);
          if (movedBefore) {
            points++;
            expect(snapshot(moved), `swap at check ${nth}`).toEqual(movedBefore);
          }
          if (seen < nth) break;
        }
        expect(points).toBeGreaterThan(3);
      });
  }

  it("creates the missing delivered folder and drops the report", () => {
    const report = seedReports();
    fs.rmSync(chan(SCOPE, ".consumed"), { recursive: true });
    expect(dropGapReports(proj, [report])).toEqual([report]);
    expect(fs.existsSync(report)).toBe(false);
    expect(fs.readFileSync(chan(SCOPE, ".consumed", "scribe", "reviewer.2.md"), "utf8")).toBe(GAP);
  });

  it("a report hard-linked to an outside file is neither listed nor dropped", () => {
    const report = seedReports();
    fs.unlinkSync(report);
    fs.linkSync(path.join(outside, "scribe", "reviewer.2.md"), report);
    expect(orphanGapReports(proj)).toEqual([]);
    expect(dropGapReports(proj, [report])).toEqual([]);
    expect(fs.existsSync(report)).toBe(true);
  });
});

describe("sweep() keeps what it must not age out or remove (418)", () => {
  it("an aged scribe-lane gap report that is a hard link to an outside file is kept, outside untouched", () => {
    const base = chan(SCOPE);
    fs.mkdirSync(path.join(base, "scribe"), { recursive: true });
    const outsideFile = path.join(outside, "scribe", "reviewer.2.md");
    put(outsideFile, GAP);
    const report = path.join(base, "scribe", "reviewer.2.md");
    fs.linkSync(outsideFile, report);
    age(outsideFile);
    const before = snapshot(outside);
    sweep(proj);
    expect(fs.readFileSync(report, "utf8")).toBe(GAP);
    expect(snapshot(outside)).toEqual(before);
  });

  it("a plain lane file rewritten between its listing and its unlink is kept", () => {
    const lane = chan(SCOPE, "test");
    const file = path.join(lane, "backend.1.md");
    put(file, "lane\n");
    age(lane);
    // The first stat of the file is the listing's; the second is the unlink's fresh stat. The rewrite lands between them.
    let stats = 0;
    const real = fs.lstatSync;
    vi.spyOn(fs, "lstatSync").mockImplementation(((p: fs.PathLike, ...rest: unknown[]) => {
      if (path.basename(String(p)) === "backend.1.md" && ++stats === 2 && fs.existsSync(file))
        fs.utimesSync(file, new Date(), new Date());
      return (real as (...a: unknown[]) => fs.Stats)(p, ...rest);
    }) as never);
    sweep(proj, { scope: SCOPE, reason: "clear" });
    vi.restoreAllMocks();
    expect(fs.readFileSync(file, "utf8")).toBe("lane\n");
  });
});

describe("the shared no-follow helpers refuse a root that is itself a link (418, worktree and epic callers)", () => {
  it("writes, creates, makes folders and removes nothing behind a link root", () => {
    const real = path.join(outside, "root");
    fs.mkdirSync(real, { recursive: true });
    fs.writeFileSync(path.join(real, "z.txt"), "keep\n");
    const link = path.join(tmp, "wt");
    fs.symlinkSync(real, link);
    expect(() => writeFileNoFollow(link, path.join(link, "x.txt"), "data")).toThrow(WorktreeLinkRefusal);
    expect(() => createFileNoFollow(link, path.join(link, "y.txt"), "data")).toThrow(WorktreeLinkRefusal);
    expect(() => mkdirNoFollow(link, path.join(link, "sub"))).toThrow(WorktreeLinkRefusal);
    expect(() => removeNoFollow(link, path.join(link, "z.txt"))).toThrow(WorktreeLinkRefusal);
    expect(fs.readdirSync(real).sort()).toEqual(["z.txt"]);
    expect(fs.readFileSync(path.join(real, "z.txt"), "utf8")).toBe("keep\n");
  });

  it("mkdirNoFollow rechecks each folder before it makes the next: a folder swapped mid-walk is refused", () => {
    const root = path.join(tmp, "wt");
    fs.mkdirSync(path.join(root, "a"), { recursive: true });
    // The folder a swap points at must exist, or the act fails on a dangling link rather than writing through it.
    fs.mkdirSync(path.join(outside, "a"), { recursive: true });
    const folder = path.join(root, "a");
    setAfterFolderCheckForTests((dir) => {
      if (dir !== folder) return;
      swap(folder, root);
    });
    expect(() => mkdirNoFollow(root, path.join(root, "a", "b"))).toThrow(WorktreeLinkRefusal);
    setAfterFolderCheckForTests(null);
    expect(fs.existsSync(path.join(outside, "a", "b"))).toBe(false);
    expect(fs.existsSync(path.join(moved, "b"))).toBe(false);
  });

  it("readFileNoFollow refuses a named pipe without blocking on its open", () => {
    const root = path.join(tmp, "wt");
    const pipe = path.join(root, "pipe.md");
    fs.mkdirSync(root, { recursive: true });
    execFileSync("mkfifo", [pipe]);
    const real = fs.openSync;
    vi.spyOn(fs, "openSync").mockImplementation(((p: string, flags: number, mode: number) => {
      // Without O_NONBLOCK the open of a pipe waits for a writer for ever: fail the test rather than hang the run.
      if (path.basename(String(p)) === "pipe.md" && !(flags & fs.constants.O_NONBLOCK))
        throw new Error("blocking open of a pipe");
      return real(p, flags, mode);
    }) as never);
    expect(() => readFileNoFollow(root, pipe)).toThrow(WorktreeLinkRefusal);
    vi.restoreAllMocks();
  });
});

describe("the act itself goes through the open folder (418)", () => {
  it.runIf(linux)("Linux only (/proc/self/fd): an entry named after the swap still resolves in the real folder", () => {
    const report = seedReports();
    const lane = path.dirname(report);
    const text = inFolder(chan(), lane, (at) => {
      swap(lane, chan(SCOPE));
      return fs.readFileSync(at("reviewer.2.md"), "utf8");
    });
    expect(text).toBe(GAP);
  });
});
