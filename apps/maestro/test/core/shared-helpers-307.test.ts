// `307`: the one shared `sha256` (shared-stamp.ts) and the one list-shortening helper behind the
// worktree-footprint notices. Both are behaviour-preserving moves: the digests are pinned against
// literal known values (recorded hashes and seeds are compared against them), and every notice is
// pinned byte for byte at exactly its limit and one past it.

import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";

import { sha256 } from "../../src/core/shared-stamp.js";
import {
  WORKTREE_INCLUDE_FILE,
  formatIgnoredNotice,
  formatIgnoredTaskProvision,
  formatWorktreeInclude,
} from "../../src/core/worktree-footprint.js";

const ABC_DIGEST = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

describe("sha256 (shared-stamp)", () => {
  it("returns the known hex digest of a string", () => {
    expect(sha256("abc")).toBe(ABC_DIGEST);
    expect(sha256("abc")).toBe(createHash("sha256").update("abc").digest("hex"));
  });

  it("returns the known hex digest of a Buffer, the same as its string form for the same bytes", () => {
    const bytes = Buffer.from([0, 1, 2, 255]);
    expect(sha256(bytes)).toBe("3d1f57c984978ef98a18378c8166c1cb8ede02c03eeb6aee7e2f121dfeee3e56");
    expect(sha256(bytes)).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(sha256(Buffer.from("abc"))).toBe(ABC_DIGEST);
  });
});

const items = (n: number, prefix = "p"): string[] => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);

describe("formatIgnoredNotice list shortening (limit 20, '... and K more')", () => {
  const tail =
    "Pick one for each:\n" +
    "  1. commit them: `git add -f <path>` in the worktree, then commit (the user approves the commit);\n" +
    "  2. delete them if nothing needs them;\n" +
    "  3. waive the check with `merge <task> --accept-ignored` if losing them is intended.\n";
  const head = (n: number) =>
    `Maestro tasks: ${n} ignored path(s) exist ONLY in the worktree /wt. Git ignores them, so the ` +
    `commit does not carry them: whatever depended on them passed here but will not on the merged branch, and they ` +
    `are deleted with the worktree.\n`;

  it("lists all 20 at exactly the limit, with no '... and K more' line", () => {
    const list = items(20);
    const lines = list.map((p) => `  ${p}`).join("\n");
    expect(formatIgnoredNotice(list, "/wt")).toBe(`${head(20)}${lines}\n${tail}`);
  });

  it("lists the first 20 then '  ... and 1 more' at 21", () => {
    const list = items(21);
    const lines = [...items(20).map((p) => `  ${p}`), "  ... and 1 more"].join("\n");
    expect(formatIgnoredNotice(list, "/wt")).toBe(`${head(21)}${lines}\n${tail}`);
  });

  it("counts every path past the limit in the '... and K more' line, byte for byte at 25", () => {
    const lines = [...items(20).map((p) => `  ${p}`), "  ... and 5 more"].join("\n");
    expect(formatIgnoredNotice(items(25), "/wt")).toBe(`${head(25)}${lines}\n${tail}`);
  });
});

describe("formatIgnoredTaskProvision NOT-copied list (limit 20, ', and K more')", () => {
  const notice = (shown: string) =>
    `Maestro tasks: NOT copied (could not be written, git would not ignore the copy, or a link's target is not in the worktree): ${shown}. ` +
    "The worker runs without them; tell the user before launching.\n";
  const r = (warned: string[]) => ({ task: "not-ignored" as const, runtime: 0, warned });

  it("lists all 20 at exactly the limit", () => {
    expect(formatIgnoredTaskProvision(r(items(20)), "t.md")).toBe(notice(items(20).join(", ")));
  });

  it("lists the first 20 then ', and 1 more' at 21", () => {
    expect(formatIgnoredTaskProvision(r(items(21)), "t.md")).toBe(notice(`${items(20).join(", ")}, and 1 more`));
  });

  it("lists the first 20 then ', and 25 more' at 45 (K well past one)", () => {
    expect(formatIgnoredTaskProvision(r(items(45)), "t.md")).toBe(notice(`${items(20).join(", ")}, and 25 more`));
  });
});

describe("formatWorktreeInclude lists (limit 40, ', and K more')", () => {
  const copiedLine = (n: number, shown: string) =>
    `Maestro tasks: copied ${n} git-ignored path(s) listed in ${WORKTREE_INCLUDE_FILE} into the worktree: ${shown}.\n`;
  const skippedLine = (shown: string) => `Maestro tasks: ${WORKTREE_INCLUDE_FILE} paths NOT copied: ${shown}.\n`;
  const skipped = (n: number) => items(n, "s").map((path) => ({ path, reason: "why" }));
  const skippedText = (n: number) =>
    items(n, "s")
      .map((p) => `${p} (why)`)
      .join(", ");

  it("lists all 40 copied paths at exactly the limit", () => {
    expect(formatWorktreeInclude({ copied: items(40), skipped: [] })).toBe(copiedLine(40, items(40).join(", ")));
  });

  it("lists the first 40 copied paths then ', and 1 more' at 41", () => {
    expect(formatWorktreeInclude({ copied: items(41), skipped: [] })).toBe(
      copiedLine(41, `${items(40).join(", ")}, and 1 more`)
    );
  });

  it("lists all 40 skipped paths with their reasons at exactly the limit", () => {
    expect(formatWorktreeInclude({ copied: [], skipped: skipped(40) })).toBe(skippedLine(skippedText(40)));
  });

  it("lists the first 40 skipped paths then ', and 1 more' at 41", () => {
    expect(formatWorktreeInclude({ copied: [], skipped: skipped(41) })).toBe(
      skippedLine(`${skippedText(40)}, and 1 more`)
    );
  });

  it("lists the first 40 copied paths then ', and 5 more' at 45", () => {
    expect(formatWorktreeInclude({ copied: items(45), skipped: [] })).toBe(
      copiedLine(45, `${items(40).join(", ")}, and 5 more`)
    );
  });

  it("lists the first 40 skipped paths then ', and 5 more' at 45", () => {
    expect(formatWorktreeInclude({ copied: [], skipped: skipped(45) })).toBe(
      skippedLine(`${skippedText(40)}, and 5 more`)
    );
  });

  it("prints both lines, copied first, when both lists are non-empty", () => {
    expect(formatWorktreeInclude({ copied: items(2), skipped: skipped(1) })).toBe(
      `${copiedLine(2, "p1, p2")}${skippedLine("s1 (why)")}`
    );
  });
});
