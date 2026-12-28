// `420`: the test record of a task in no epic (src/core/lone-test-record.ts): the file, its git-ignored folder, the
// read that never trusts a link, a folder or a hand edit, and the atomic replace. Pure fs, no script.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  loneTestRecordPath,
  readLoneTestRecord,
  recordLoneTestRecord,
  LONE_TEST_RECORD_REL,
} from "../../src/core/lone-test-record.js";
import type { TestRecord } from "../../src/core/merge-trust.js";

const REC: TestRecord = {
  commit: "a".repeat(40),
  base: "b".repeat(40),
  result: "green",
  at: "2026-01-01T00:00:00.000Z",
};
let root: string;
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "lone-420-")));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("lone test record file (420)", () => {
  it("lives under the task folder's tested/, named by the task's file name", () => {
    expect(LONE_TEST_RECORD_REL).toBe(".claude/maestro-tasks/tested");
    expect(loneTestRecordPath(root, "002-b.md")).toBe(path.join(root, ".claude/maestro-tasks/tested/002-b.md.json"));
    expect(loneTestRecordPath(root, "some/dir/002-b.md")).toBe(loneTestRecordPath(root, "002-b.md"));
  });

  it("reads null when there is no record", () => {
    expect(readLoneTestRecord(root, "002-b.md")).toBeNull();
  });

  it("writes the record, creating the folder with its own * .gitignore, and reads it back", () => {
    const file = recordLoneTestRecord(root, "002-b.md", REC);
    expect(file).toBe(loneTestRecordPath(root, "002-b.md"));
    expect(fs.readFileSync(path.join(root, LONE_TEST_RECORD_REL, ".gitignore"), "utf8")).toBe("*\n");
    expect(readLoneTestRecord(root, "002-b.md")).toEqual(REC);
  });

  it("keeps an existing .gitignore in the folder, and replaces an older record in one rename, leaving no temporary file", () => {
    const dir = path.join(root, LONE_TEST_RECORD_REL);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, ".gitignore"), "custom\n");
    recordLoneTestRecord(root, "002-b.md", REC);
    recordLoneTestRecord(root, "002-b.md", { ...REC, result: "red" });
    expect(fs.readFileSync(path.join(dir, ".gitignore"), "utf8")).toBe("custom\n");
    expect(readLoneTestRecord(root, "002-b.md")?.result).toBe("red");
    expect(fs.readdirSync(dir).sort()).toEqual([".gitignore", "002-b.md.json"]);
  });

  it("reads null for a folder where the record should be, a hand-edited file that is not JSON, and one that is not a record", () => {
    const file = loneTestRecordPath(root, "002-b.md");
    fs.mkdirSync(file, { recursive: true });
    expect(readLoneTestRecord(root, "002-b.md")).toBeNull();
    fs.rmSync(file, { recursive: true });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "{ not json");
    expect(readLoneTestRecord(root, "002-b.md")).toBeNull();
    fs.writeFileSync(file, JSON.stringify({ commit: "short" }));
    expect(readLoneTestRecord(root, "002-b.md")).toBeNull();
  });

  it("reads null for a symbolic link, even one to a good record (lstat, not stat)", () => {
    recordLoneTestRecord(root, "002-b.md", REC);
    const file = loneTestRecordPath(root, "002-b.md");
    const real = path.join(root, "elsewhere.json");
    fs.renameSync(file, real);
    fs.symlinkSync(real, file);
    expect(readLoneTestRecord(root, "002-b.md")).toBeNull();
  });
});
