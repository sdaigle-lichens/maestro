// runtime-helpers.ts (`213`): the one shared definition of the small runtime helpers. Real fs, real
// symlinks, real processes; no module under test is mocked.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import {
  gitdirOf,
  hasAcceptanceCriteria,
  isProcessAlive,
  realResolve,
  shellQuoteAlways,
  shellQuoteIfNeeded,
  taskStem,
  writeAtomic,
} from "../../src/core/runtime-helpers.js";

let tmp: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rh213-")));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("isProcessAlive (pinned rule: non-integer or pid <= 1 is dead)", () => {
  it("treats pid 0 and pid 1 as dead, even though pid 1 exists", () => {
    expect(isProcessAlive(0)).toBe(false);
    expect(isProcessAlive(1)).toBe(false);
  });

  it("treats negative and non-integer pids as dead", () => {
    expect(isProcessAlive(-1)).toBe(false);
    expect(isProcessAlive(-42)).toBe(false);
    expect(isProcessAlive(1.5)).toBe(false);
    expect(isProcessAlive(Number.NaN)).toBe(false);
  });

  it("reports a live pid (this process) as alive", () => {
    expect(isProcessAlive(process.pid)).toBe(true);
  });

  it("reports a pid that has exited as dead", () => {
    // One spawn: the child has exited by the time spawnSync returns, so its pid no longer exists.
    const child = spawnSync(process.execPath, ["-e", ""]);
    expect(typeof child.pid).toBe("number");
    expect(isProcessAlive(child.pid as number)).toBe(false);
  });
});

describe("realResolve (write guards: null on a dangling symlink, never the literal path)", () => {
  it("returns null for a dangling symlink", () => {
    const link = path.join(tmp, "dangling");
    fs.symlinkSync(path.join(tmp, "nowhere"), link);
    expect(realResolve(link)).toBeNull();
  });

  it("returns null for a path under a dangling symlink", () => {
    const link = path.join(tmp, "dangling");
    fs.symlinkSync(path.join(tmp, "nowhere"), link);
    expect(realResolve(path.join(link, "child", "file.md"))).toBeNull();
  });

  it("resolves a missing tail through the deepest existing real folder", () => {
    const real = path.join(tmp, "real");
    fs.mkdirSync(real);
    const link = path.join(tmp, "link");
    fs.symlinkSync(real, link);
    expect(realResolve(path.join(link, "new", "file.md"))).toBe(path.join(real, "new", "file.md"));
  });

  it("resolves an existing path through its symlink", () => {
    const real = path.join(tmp, "real");
    fs.mkdirSync(real);
    const link = path.join(tmp, "link");
    fs.symlinkSync(real, link);
    expect(realResolve(link)).toBe(real);
  });
});

describe("writeAtomic", () => {
  it("creates the folder, writes the text and leaves no temp file behind", () => {
    const file = path.join(tmp, "deep", "folder", "state.json");
    writeAtomic(file, '{"a":1}');
    expect(fs.readFileSync(file, "utf8")).toBe('{"a":1}');
    expect(fs.readdirSync(path.dirname(file))).toEqual(["state.json"]);
  });

  // `319`: the rename is the only step that can fail after the temp file exists. The failure is injected on
  // node's fs (the module under test runs for real), as a crash or a full disk would make it.
  it("a rename that throws leaves the original bytes and no temp file, and the error reaches the caller", () => {
    const file = path.join(tmp, "settings.json");
    fs.writeFileSync(file, '{"original":true}');
    const spy = vi.spyOn(fs, "renameSync").mockImplementation(() => {
      throw Object.assign(new Error("EIO: injected rename failure"), { code: "EIO" });
    });
    try {
      expect(() => writeAtomic(file, '{"new":true}')).toThrow(/injected rename failure/);
    } finally {
      spy.mockRestore();
    }
    expect(fs.readFileSync(file, "utf8")).toBe('{"original":true}');
    expect(fs.readdirSync(tmp)).toEqual(["settings.json"]);
  });

  it("a rename onto a folder fails for real: the folder stays and no temp file is left", () => {
    const target = path.join(tmp, "taken");
    fs.mkdirSync(path.join(target, "inside"), { recursive: true });
    expect(() => writeAtomic(target, "text")).toThrow();
    expect(fs.statSync(target).isDirectory()).toBe(true);
    expect(fs.readdirSync(tmp)).toEqual(["taken"]);
  });
});

describe("gitdirOf", () => {
  it("resolves a linked worktree's gitdir line against the checkout", () => {
    const checkout = path.join(tmp, "wt");
    fs.mkdirSync(checkout);
    fs.writeFileSync(path.join(checkout, ".git"), "gitdir: ../main/.git/worktrees/wt  \n");
    expect(gitdirOf(checkout)).toBe(path.resolve(checkout, "../main/.git/worktrees/wt"));
  });

  it("keeps an absolute gitdir as it is", () => {
    const checkout = path.join(tmp, "wt");
    fs.mkdirSync(checkout);
    fs.writeFileSync(path.join(checkout, ".git"), `gitdir: ${path.join(tmp, "admin")}\n`);
    expect(gitdirOf(checkout)).toBe(path.join(tmp, "admin"));
  });

  it("returns null for a main checkout (a .git folder)", () => {
    fs.mkdirSync(path.join(tmp, "main", ".git"), { recursive: true });
    expect(gitdirOf(path.join(tmp, "main"))).toBeNull();
  });

  it("returns null for a missing .git and for a .git file with no gitdir line", () => {
    fs.mkdirSync(path.join(tmp, "bare"));
    expect(gitdirOf(path.join(tmp, "bare"))).toBeNull();
    fs.mkdirSync(path.join(tmp, "junk"));
    fs.writeFileSync(path.join(tmp, "junk", ".git"), "not a pointer\n");
    expect(gitdirOf(path.join(tmp, "junk"))).toBeNull();
  });
});

describe("taskStem", () => {
  it("gives the file name without its folder or .md extension", () => {
    expect(taskStem("/a/b/.claude/maestro-tasks/213-name.md")).toBe("213-name");
    expect(taskStem("213-name.md")).toBe("213-name");
  });

  it("keeps a name that does not end in .md", () => {
    expect(taskStem("/a/notes.txt")).toBe("notes.txt");
  });
});

describe("hasAcceptanceCriteria (the task-body heading test)", () => {
  it("accepts the level-2 heading at the start of any line, in any case", () => {
    expect(hasAcceptanceCriteria("# T\n\n## Acceptance criteria\n- [ ] x")).toBe(true);
    expect(hasAcceptanceCriteria("## acceptance CRITERIA")).toBe(true);
  });

  it("rejects a deeper heading, plain text and a heading that is not at the line start", () => {
    expect(hasAcceptanceCriteria("### Acceptance criteria")).toBe(false);
    expect(hasAcceptanceCriteria("Acceptance criteria")).toBe(false);
    expect(hasAcceptanceCriteria("text ## Acceptance criteria")).toBe(false);
  });
});

describe("shell quoting: two helpers, two names", () => {
  it("shellQuoteIfNeeded leaves a safe string bare", () => {
    expect(shellQuoteIfNeeded("apps/maestro/x_y-1.md")).toBe("apps/maestro/x_y-1.md");
    expect(shellQuoteIfNeeded("user@host:path=a+b")).toBe("user@host:path=a+b");
  });

  it("shellQuoteIfNeeded quotes an unsafe or empty string", () => {
    expect(shellQuoteIfNeeded("a b")).toBe("'a b'");
    expect(shellQuoteIfNeeded("")).toBe("''");
    expect(shellQuoteIfNeeded("it's")).toBe(`'it'\\''s'`);
  });

  it("shellQuoteAlways quotes even a safe string", () => {
    expect(shellQuoteAlways("abc")).toBe("'abc'");
    expect(shellQuoteAlways("it's")).toBe(`'it'\\''s'`);
  });
});
