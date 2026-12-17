// `329`: a prepare step's NOT ready line stops the Docker launch (prepareNotReadyReason / prepareRefusalMessage),
// and the no-follow write primitives accept a plain NEW file in a fresh worktree while still refusing a swapped
// folder and a hard link. Real temp folders under os.tmpdir(); nothing is mocked. The Linux-only swap case
// goes through the real /proc path check, the same one worker-worktree-310 uses.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { prepareNotReadyReason, prepareRefusalMessage } from "../../src/core/worker-runtime.js";
import {
  isLinkRefusal,
  readFileNoFollow,
  setAfterFolderCheckForTests,
  writeFileNoFollow,
} from "../../src/core/worktree-footprint.js";

let tmp: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-329-")));
});
afterEach(() => {
  setAfterFolderCheckForTests(null);
  fs.rmSync(tmp, { recursive: true, force: true });
});

const LINE = (task: string, why: string) => `Maestro tasks: worker worktree for ${task} is NOT ready: ${why}`;

describe("prepareNotReadyReason (329)", () => {
  it("returns the reason of one NOT ready line", () => {
    expect(
      prepareNotReadyReason(LINE("001-a.md", "git ignores .claude/settings.local.json, and it is a symlink"))
    ).toBe("git ignores .claude/settings.local.json, and it is a symlink");
  });

  it("returns null for the ready line, for empty output and for whitespace", () => {
    expect(prepareNotReadyReason("Maestro tasks: worker worktree for 001-a.md is ready: grant written\n")).toBeNull();
    expect(prepareNotReadyReason("")).toBeNull();
    expect(prepareNotReadyReason("   \n\t\n")).toBeNull();
  });

  it("returns null when the NOT ready text has no reason after the colon", () => {
    expect(prepareNotReadyReason("Maestro tasks: worker worktree for 001-a.md is NOT ready:")).toBeNull();
    expect(prepareNotReadyReason("Maestro tasks: worker worktree for 001-a.md is NOT ready:   ")).toBeNull();
  });

  it("returns null for the same words without the Maestro tasks prefix, or with the text in mid-line", () => {
    expect(prepareNotReadyReason("worker worktree for 001-a.md is NOT ready: why")).toBeNull();
    expect(prepareNotReadyReason("note: Maestro tasks: worker worktree for 001-a.md is NOT ready: why")).toBeNull();
  });

  it("finds the line among other output and tolerates CRLF and indentation", () => {
    const out = ["maestro worker: starting", "  " + LINE("001-a.md", "a reason"), "done"].join("\r\n");
    expect(prepareNotReadyReason(out)).toBe("a reason");
  });

  it("joins several NOT ready lines in output order, separated by one space", () => {
    const out = [LINE("001-a.md", "first."), LINE("001-a.md", "second.")].join("\n");
    expect(prepareNotReadyReason(out)).toBe("first. second.");
  });

  it("ignores a ready line that sits beside a NOT ready one", () => {
    const out = "Maestro tasks: worker worktree for 001-a.md is ready: grant written\n" + LINE("001-a.md", "why");
    expect(prepareNotReadyReason(out)).toBe("why");
  });
});

describe("prepareRefusalMessage (329)", () => {
  it("names the reason and says the worker was not started, with no install and no container", () => {
    const msg = prepareRefusalMessage("the grant file is a symlink");
    expect(msg).toContain("the grant file is a symlink");
    expect(msg).toContain("NOT ready");
    expect(msg).toContain("no install, no container");
  });

  it("keeps the reason verbatim, even when it holds quotes or a colon", () => {
    const why = "a link named 'x': no grant";
    expect(prepareRefusalMessage(why).endsWith(why)).toBe(true);
  });
});

describe("no-follow writes into a fresh worktree (329)", () => {
  it("writes a plain NEW file in an existing folder: one regular file, one link, the bytes written", () => {
    const wt = path.join(tmp, "wt");
    fs.mkdirSync(path.join(wt, ".claude"), { recursive: true });
    const file = path.join(wt, ".claude", "settings.local.json");
    writeFileNoFollow(wt, file, '{"ok":true}\n');
    const st = fs.lstatSync(file);
    expect(st.isFile()).toBe(true);
    expect(st.nlink).toBe(1);
    expect(fs.readFileSync(file, "utf8")).toBe('{"ok":true}\n');
    expect(readFileNoFollow(wt, file)).toBe('{"ok":true}\n');
  });

  it("overwrites a plain existing file in the same folder (a re-run of prepare)", () => {
    const wt = path.join(tmp, "wt");
    fs.mkdirSync(path.join(wt, ".claude"), { recursive: true });
    const file = path.join(wt, ".claude", "settings.local.json");
    writeFileNoFollow(wt, file, "first\n");
    writeFileNoFollow(wt, file, "second\n");
    expect(fs.readFileSync(file, "utf8")).toBe("second\n");
  });

  it.runIf(process.platform === "linux")(
    "a NEW file in a folder swapped for a link after its check is refused; nothing lands outside",
    () => {
      const wt = path.join(tmp, "wt");
      const outside = path.join(tmp, "out");
      const claude = path.join(wt, ".claude");
      fs.mkdirSync(claude, { recursive: true });
      fs.mkdirSync(outside);
      let swapped = false;
      setAfterFolderCheckForTests((dir) => {
        if (swapped || dir !== claude) return;
        swapped = true;
        fs.renameSync(claude, path.join(wt, ".claude-moved"));
        fs.symlinkSync(outside, claude);
      });
      let err: unknown;
      try {
        writeFileNoFollow(wt, path.join(claude, "new.txt"), "x\n");
      } catch (e) {
        err = e;
      }
      expect(swapped).toBe(true);
      expect(isLinkRefusal(err)).toBe(true);
      expect(fs.readdirSync(outside)).toEqual([]);
    }
  );

  it("refuses to write a file that already has a second hard link, and the link's target is unchanged", () => {
    const wt = path.join(tmp, "wt");
    fs.mkdirSync(path.join(wt, ".claude"), { recursive: true });
    const outside = path.join(tmp, "outside.json");
    fs.writeFileSync(outside, "untouched\n");
    const file = path.join(wt, ".claude", "settings.local.json");
    fs.linkSync(outside, file);
    let err: unknown;
    try {
      writeFileNoFollow(wt, file, "clobbered\n");
    } catch (e) {
      err = e;
    }
    expect(isLinkRefusal(err)).toBe(true);
    expect(fs.readFileSync(outside, "utf8")).toBe("untouched\n");
  });
});
