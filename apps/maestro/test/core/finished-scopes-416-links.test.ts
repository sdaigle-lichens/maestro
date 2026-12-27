// `416` cold review round 4 (row 45 and the entries a worker plants in .consumed/ and .context/): the finished
// scope cleanup against a folder swapped for a link mid-run, a hard link to an outside file, and a named pipe.
// In-process, real files and links under a temp folder. The mid-run swap uses no-follow-fs's test seam
// (setAfterFolderCheckForTests): it runs after a folder is confirmed and before the act on it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { cleanFinishedScopes } from "../../src/core/finished-scopes.js";
import { setAfterFolderCheckForTests } from "../../src/core/no-follow-fs.js";

const MERGED = { result: "merged", sha: "abc123def456", at: "2026-12-12T10:00:00.000Z" };
const linux = process.platform === "linux";

let tmp: string;
let proj: string;
let outside: string;
let savedRuntime: string | undefined;

const put = (file: string, body: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
};
const read = (file: string) => fs.readFileSync(file, "utf8");
const chan = (...parts: string[]) => path.join(proj, ".claude", "channels", ...parts);
const tracker = (entries: Record<string, unknown>) =>
  put(path.join(proj, ".claude", "maestro-tasks", "status.json"), JSON.stringify(entries));

/** A finished task-001 folder: a delivered message in .consumed/test, and an undelivered lane file. */
function seedScope(): string {
  const base = chan("task-001");
  put(path.join(base, ".consumed", "test", "backend.1.md"), "delivered\n");
  put(path.join(base, "test", "backend.1.md"), "UNDELIVERED\n");
  return base;
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "fs416-links-")));
  proj = path.join(tmp, "proj");
  outside = path.join(tmp, "outside");
  fs.mkdirSync(path.join(proj, ".claude"), { recursive: true });
  fs.mkdirSync(outside, { recursive: true });
  savedRuntime = process.env.MAESTRO_WORKER_RUNTIME;
  delete process.env.MAESTRO_WORKER_RUNTIME;
});
afterEach(() => {
  setAfterFolderCheckForTests(null);
  if (savedRuntime === undefined) delete process.env.MAESTRO_WORKER_RUNTIME;
  else process.env.MAESTRO_WORKER_RUNTIME = savedRuntime;
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("a folder swapped for a link mid-run (416, row 45)", () => {
  it.runIf(linux)(
    "the .consumed folder swapped for a link after its listing: outside untouched, run stops as link-refused, lane kept",
    () => {
      tracker({ "001-a.md": { status: "done", landing: MERGED } });
      const base = seedScope();
      const consumed = path.join(base, ".consumed");
      put(path.join(outside, "test", "backend.1.md"), "OUTSIDE\n");
      let swapped = false;
      setAfterFolderCheckForTests((dir) => {
        if (swapped || dir !== path.join(consumed, "test")) return;
        swapped = true;
        fs.renameSync(consumed, path.join(base, ".consumed-moved"));
        fs.symlinkSync(outside, consumed);
      });
      const r = cleanFinishedScopes(proj);
      expect(swapped).toBe(true);
      expect(r.skipped).toBe("link-refused");
      expect(read(path.join(outside, "test", "backend.1.md"))).toBe("OUTSIDE\n");
      expect(read(path.join(base, "test", "backend.1.md"))).toBe("UNDELIVERED\n");
    }
  );

  it.runIf(linux)(
    "a nested folder (.consumed/test) swapped for a link after its listing: the next act refuses it as link-refused, nothing removed through it, outside untouched",
    () => {
      tracker({ "001-a.md": { status: "done", landing: MERGED } });
      const base = seedScope();
      const nested = path.join(base, ".consumed", "test");
      put(path.join(outside, "backend.1.md"), "OUTSIDE\n");
      let swapped = false;
      setAfterFolderCheckForTests((dir) => {
        if (swapped || dir !== nested) return;
        swapped = true;
        fs.renameSync(nested, path.join(base, ".consumed", "test-moved"));
        fs.symlinkSync(outside, nested);
      });
      const r = cleanFinishedScopes(proj);
      expect(swapped).toBe(true);
      expect(r.skipped).toBe("link-refused");
      expect(fs.lstatSync(nested).isSymbolicLink()).toBe(true);
      expect(read(path.join(outside, "backend.1.md"))).toBe("OUTSIDE\n");
      expect(fs.existsSync(path.join(base, ".consumed", "test-moved", "backend.1.md"))).toBe(true);
      expect(read(path.join(base, "test", "backend.1.md"))).toBe("UNDELIVERED\n");
    }
  );
});

describe("entries a worker plants in .consumed/ (416, cold review round 4)", () => {
  it("a hard link to a file outside the worktree never writes or removes its target", () => {
    tracker({ "001-a.md": { status: "done", landing: MERGED } });
    const base = seedScope();
    const target = path.join(outside, "secret.md");
    fs.writeFileSync(target, "OUTSIDE\n");
    fs.linkSync(target, path.join(base, ".consumed", "hard.md"));
    const r = cleanFinishedScopes(proj);
    expect(r.skipped).toBeUndefined();
    expect(read(target)).toBe("OUTSIDE\n");
    expect(read(path.join(base, "test", "backend.1.md"))).toBe("UNDELIVERED\n");
  });

  it.runIf(linux)(
    "a named pipe in .consumed/ is not a regular file: left alone, its folder kept, the delivered file removed",
    () => {
      tracker({ "001-a.md": { status: "done", landing: MERGED } });
      const base = seedScope();
      const fifo = path.join(base, ".consumed", "pipe");
      execFileSync("mkfifo", [fifo]);
      const r = cleanFinishedScopes(proj);
      expect(r.skipped).toBeUndefined();
      expect(fs.lstatSync(fifo).isFIFO()).toBe(true);
      expect(fs.existsSync(path.join(base, ".consumed", "test", "backend.1.md"))).toBe(false);
      expect(fs.existsSync(path.join(base, ".consumed"))).toBe(true);
      expect(read(path.join(base, "test", "backend.1.md"))).toBe("UNDELIVERED\n");
    }
  );
});

describe("a container's final end with no session and no scope (416, cold review round 4)", () => {
  it("keeps every folder: the caller's own scope is unknown, so the container cleans nothing (container-other)", () => {
    process.env.MAESTRO_WORKER_RUNTIME = "docker";
    tracker({ "001-a.md": { status: "done", landing: MERGED } });
    const base = seedScope();
    const r = cleanFinishedScopes(proj, { self: { id: "sess-gone-416", ending: true } });
    expect(r.skipped).toBe("container-other");
    expect(fs.existsSync(path.join(base, ".consumed"))).toBe(true);
  });
});
