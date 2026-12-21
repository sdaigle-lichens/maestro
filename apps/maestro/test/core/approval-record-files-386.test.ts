// `386`: the numbered record store's writer lock, checked directly on the module (no CLI spawn): a stale lock is
// broken, a fresh lock makes the writer give up after its wait, and a failed write leaves no numbered file behind.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { newestRecordFile, writeRecordFile } from "../../src/core/approval-record-files.js";

const COMMIT = "abcdef1234567";
let tmp: string;
let folder: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-386-lock-")));
  folder = path.join(tmp, "approvals", "proj", "epic", "task", "commit");
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("386: the record folder's writer lock", () => {
  it("breaks a lock older than 30 s and writes the record", () => {
    const lock = `${folder}.lock`;
    fs.mkdirSync(lock, { recursive: true });
    fs.writeFileSync(path.join(lock, "owner"), "a dead writer");
    const old = (Date.now() - 60_000) / 1000;
    fs.utimesSync(lock, old, old);

    const file = writeRecordFile(folder, '{"ok":true}', COMMIT);

    expect(path.basename(file)).toMatch(/^0{11}1-abcdef1234567\.json$/);
    expect(fs.existsSync(lock)).toBe(false);
    const newest = newestRecordFile(folder);
    expect(newest.kind === "record" && newest.text).toBe('{"ok":true}');
  });

  it("gives up with a locked-by-another-writer error when a fresh lock is held past the 10 s wait, and leaves the lock alone", () => {
    const lock = `${folder}.lock`;
    fs.mkdirSync(lock, { recursive: true });
    fs.writeFileSync(path.join(lock, "owner"), "a live writer");
    const real = Date.now();
    let calls = 0;
    // The first two reads (the token and the wait's start) are real; every later read is 11 s on.
    vi.spyOn(Date, "now").mockImplementation(() => (calls++ < 2 ? real : real + 11_000));

    expect(() => writeRecordFile(folder, '{"ok":true}', COMMIT)).toThrow(/locked by another writer/);

    expect(fs.existsSync(path.join(lock, "owner"))).toBe(true);
    expect(newestRecordFile(folder).kind).toBe("none");
  });

  it("a failed numbered write leaves no numbered file and releases the lock", () => {
    // A plain file where the record folder should be: the folder cannot be created.
    fs.mkdirSync(path.dirname(folder), { recursive: true });
    fs.writeFileSync(folder, "not a folder");

    expect(() => writeRecordFile(folder, '{"ok":true}', COMMIT)).toThrow();

    expect(fs.existsSync(`${folder}.lock`)).toBe(false);
    expect(newestRecordFile(folder).kind).toBe("bad");
  });
});
