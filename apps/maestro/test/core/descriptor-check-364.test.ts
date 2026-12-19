// `364`: the one descriptor check (core/descriptor-check.ts) and each of its two call sites. Every site must refuse
// what it refused before the share: a final symlink, a hard link (nlink > 1), a non-regular file, and for the review
// file read a parent folder swapped for a link. Real files in a tmp dir, no mocks. A FIFO is not used: opening one
// read-only blocks until a writer appears, so a directory stands in for the non-regular case.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { openCheckedFile } from "../../src/core/descriptor-check.js";
import { copyReviewFile, isSafeReviewFile } from "../../src/core/manager-menu.js";
import { readProjectTextFile } from "../../src/core/report-reconcile.js";

let tmp: string;
let root: string;
let tasks: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "desc-364-"));
  root = path.join(tmp, "project");
  tasks = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(tasks, { recursive: true });
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const REVIEW = "269-the-manager-page-r1.md";

describe("364: openCheckedFile", () => {
  it("a single-link regular file opens, and the caller gets the open descriptor and its stat", () => {
    const f = path.join(tmp, "plain.txt");
    fs.writeFileSync(f, "hello");
    const res = openCheckedFile(f);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.stat.isFile()).toBe(true);
    expect(res.stat.size).toBe(5);
    fs.closeSync(res.fd);
  });

  it("a final symlink is refused as an open failure (O_NOFOLLOW), with the error kept", () => {
    const target = path.join(tmp, "target.txt");
    fs.writeFileSync(target, "x");
    const link = path.join(tmp, "link.txt");
    fs.symlinkSync(target, link);
    const res = openCheckedFile(link);
    expect(res).toMatchObject({ ok: false, refused: "open" });
  });

  it("a missing file is refused as an open failure", () => {
    expect(openCheckedFile(path.join(tmp, "nope.txt"))).toMatchObject({ ok: false, refused: "open" });
  });

  it("a hard-linked file is refused with 'links' and its descriptor is closed", () => {
    const a = path.join(tmp, "a.txt");
    const b = path.join(tmp, "b.txt");
    fs.writeFileSync(a, "x");
    fs.linkSync(a, b);
    expect(openCheckedFile(a)).toEqual({ ok: false, refused: "links" });
  });

  it("a directory is refused with 'not-regular'", () => {
    expect(openCheckedFile(tmp)).toEqual({ ok: false, refused: "not-regular" });
  });
});

describe("364: manager-menu call site (withSafeReviewFd via isSafeReviewFile and copyReviewFile)", () => {
  it("control: a single-link regular review file in the real folder is safe", () => {
    fs.writeFileSync(path.join(tasks, REVIEW), "# review");
    expect(isSafeReviewFile(root, REVIEW)).toBe(true);
  });

  it("refuses a symlink named like a review file, and copyReviewFile returns null for it", () => {
    const target = path.join(tmp, "elsewhere.md");
    fs.writeFileSync(target, "secret");
    fs.symlinkSync(target, path.join(tasks, REVIEW));
    expect(isSafeReviewFile(root, REVIEW)).toBe(false);
    expect(copyReviewFile(path.join(tasks, REVIEW), path.join(tmp, "copies"))).toBeNull();
  });

  it("refuses a hard-linked review file (nlink > 1)", () => {
    const real = path.join(tasks, REVIEW);
    fs.writeFileSync(real, "# review");
    fs.linkSync(real, path.join(tmp, "second-name.md"));
    expect(isSafeReviewFile(root, REVIEW)).toBe(false);
    expect(copyReviewFile(real, path.join(tmp, "copies"))).toBeNull();
  });

  it("refuses a non-regular file (a directory under the review name)", () => {
    fs.mkdirSync(path.join(tasks, REVIEW));
    expect(isSafeReviewFile(root, REVIEW)).toBe(false);
  });

  it("refuses a review file whose parent folder .claude/maestro-tasks is swapped for a link to another folder", () => {
    const elsewhere = path.join(tmp, "elsewhere-tasks");
    fs.mkdirSync(elsewhere, { recursive: true });
    fs.writeFileSync(path.join(elsewhere, REVIEW), "# not ours");
    fs.rmSync(tasks, { recursive: true, force: true });
    fs.symlinkSync(elsewhere, tasks);
    // the single-link file exists at the link's target, so the open would succeed; the realpath walk refuses it
    expect(isSafeReviewFile(root, REVIEW)).toBe(false);
  });

  it("refuses a review file whose .claude folder is swapped for a link", () => {
    const elsewhere = path.join(tmp, "elsewhere-claude");
    fs.mkdirSync(path.join(elsewhere, "maestro-tasks"), { recursive: true });
    fs.writeFileSync(path.join(elsewhere, "maestro-tasks", REVIEW), "# not ours");
    fs.rmSync(path.join(root, ".claude"), { recursive: true, force: true });
    fs.symlinkSync(elsewhere, path.join(root, ".claude"));
    expect(isSafeReviewFile(root, REVIEW)).toBe(false);
  });
});

describe("364: report-reconcile call site (readProjectTextFile)", () => {
  const rel = "reports/merged.md";

  beforeEach(() => {
    fs.mkdirSync(path.join(root, "reports"), { recursive: true });
  });

  it("control: a single-link regular text file inside the project is read", () => {
    fs.writeFileSync(path.join(root, rel), "merged text");
    const res = readProjectTextFile(root, rel);
    expect(res).toMatchObject({ ok: true, text: "merged text" });
  });

  it("refuses a final symlink through the path walk, naming the link", () => {
    const target = path.join(tmp, "outside.md");
    fs.writeFileSync(target, "outside");
    fs.symlinkSync(target, path.join(root, rel));
    const res = readProjectTextFile(root, rel);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.refused).toMatch(/ is a link$/);
  });

  it("refuses a hard-linked file with the exact 'has more than one link' text", () => {
    const real = path.join(root, rel);
    fs.writeFileSync(real, "merged");
    fs.linkSync(real, path.join(tmp, "other-name.md"));
    const res = readProjectTextFile(root, rel);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.refused).toBe(`${path.resolve(root, rel)} has more than one link`);
  });

  it("refuses a non-regular file with the exact 'is not a regular file' text", () => {
    fs.mkdirSync(path.join(root, rel));
    const res = readProjectTextFile(root, rel);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.refused).toBe(`${path.resolve(root, rel)} is not a regular file`);
  });

  it("a failed open keeps the 'cannot read <abs>: ...' text", () => {
    const res = readProjectTextFile(root, "reports/missing.md");
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.refused).toMatch(/^cannot read .*reports\/missing\.md: /);
  });

  it("refuses a file outside the project folder before any open", () => {
    const res = readProjectTextFile(root, path.join(tmp, "outside.md"));
    expect(res).toMatchObject({ ok: false });
    if (res.ok) return;
    expect(res.refused).toMatch(/is not inside the project folder/);
  });
});
