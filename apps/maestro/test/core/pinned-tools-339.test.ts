// `339` manager direction 2: the sandbox-exempt image and prune runs refuse a docker, git, node or claude found
// through PATH whose real path (links followed) lies in a folder a sandboxed session can write. Real folders, real
// links, real git repository; the fake tools are shell or node scripts, never a daemon. HOME is a throwaway folder
// under /tmp/claude-<uid>/ (the sandbox's own temp folder, which is a writable root), pinned per spawn.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { pinnedToolCheck } from "../../src/core/protected-plugin.js";
import { recordInstalledPlugin } from "../helpers/protected-copy.js";
import { pinnedEnv } from "../helpers/env.js";
import { skipInClaudeTemp } from "../helpers/sandbox-skip.js";

// 420: skipped only where it breaks, with this reason (.claude/rules/sandbox-skipped-tests.md).
const CLAUDE_TEMP = skipInClaudeTemp(
  "pinnedToolCheck counts it as writable, and these fixtures put the accepted tools there"
);

const uid = process.getuid?.() ?? 0;

let tmp: string;
let home: string;
let main: string;
let writable: string; // a folder a sandboxed session can write: under /tmp/claude-<uid>/ (a checkout's parent folder is writable too, so
// the checkout sits one level down and the system-like folders are its siblings' neighbours, never its parent's children)
let sysbin: string; // a folder outside every writable root
let wbin: string; // another writable folder (for the CLI test)

const sh = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

const SYS_GIT = (() => {
  for (const p of ["/usr/bin/git", "/bin/git"]) if (fs.existsSync(p)) return fs.realpathSync(p);
  return null;
})();

function fakeExe(dir: string, name: string, body = "exit 0"): string {
  const file = path.join(dir, name);
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`);
  fs.chmodSync(file, 0o755);
  return fs.realpathSync(file);
}

beforeEach(() => {
  fs.mkdirSync(`/tmp/claude-${uid}`, { recursive: true });
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "t339-tools-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(tmp, "tmpdir"), { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  recordInstalledPlugin(home);
  main = path.join(tmp, "proj", "repo");
  fs.mkdirSync(main, { recursive: true });
  sh(main, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(main, "a.txt"), "a\n");
  sh(main, "add", "-A");
  sh(main, "commit", "-q", "-m", "first");
  writable = fs.realpathSync(fs.mkdtempSync(path.join(`/tmp/claude-${uid}`, "t339-w-")));
  wbin = fs.realpathSync(fs.mkdtempSync(path.join(`/tmp/claude-${uid}`, "t339-wb-")));
  sysbin = fs.realpathSync(fs.mkdtempSync(path.join(tmp, "sys-")));
});

afterEach(() => {
  fs.rmSync(writable, { recursive: true, force: true });
  fs.rmSync(wbin, { recursive: true, force: true });
  fs.rmSync(tmp, { recursive: true, force: true });
});

const env = () => pinnedEnv(home, { TMPDIR: path.join(tmp, "tmpdir") });

describe("pinnedToolCheck refuses a tool found through PATH in a writable folder (339)", () => {
  for (const name of ["docker", "git", "claude"]) {
    it(`refuses ${name} found in a writable folder, naming the tool and its resolved path`, () => {
      const file = fakeExe(writable, name);
      const r = pinnedToolCheck(main, [name], { ...env(), PATH: writable }, tmp);
      expect(r).toHaveProperty("refused");
      expect((r as { refused: string }).refused).toContain(name);
      expect((r as { refused: string }).refused).toContain(file);
      expect((r as { refused: string }).refused).toContain(writable);
    });
  }

  it("refuses node found in a writable folder on PATH", () => {
    const file = fakeExe(writable, "node");
    const r = pinnedToolCheck(main, ["node"], { ...env(), PATH: writable }, tmp);
    expect((r as { refused?: string }).refused).toContain(file);
  });

  it("refuses the running node when its execPath is in a writable folder", () => {
    const fake = fakeExe(writable, "node-running");
    const r = pinnedToolCheck(main, [], { ...env(), PATH: sysbin }, tmp, fake);
    expect((r as { refused?: string }).refused).toContain("node (the running process)");
  });

  it("follows a link: a link in a system folder pointing at a writable tool is refused, naming the real path", () => {
    const target = fakeExe(writable, "docker");
    const link = path.join(sysbin, "docker");
    fs.symlinkSync(target, link);
    const r = pinnedToolCheck(main, ["docker"], { ...env(), PATH: sysbin }, tmp);
    expect((r as { refused?: string }).refused).toContain(target);
  });

  it("refuses a relative PATH entry that resolves into a writable folder (the current folder)", () => {
    const file = fakeExe(writable, "git");
    const r = pinnedToolCheck(main, ["git"], { ...env(), PATH: "." }, writable);
    expect((r as { refused?: string }).refused).toContain(file);
  });

  CLAUDE_TEMP("a name not found on PATH is not refused: its spawn fails on its own", () => {
    const r = pinnedToolCheck(main, ["docker"], { ...env(), PATH: sysbin }, tmp);
    expect(r).not.toHaveProperty("refused", expect.any(String));
    expect((r as { path: string }).path).toBe(sysbin);
  });
});

describe("pinnedToolCheck accepts tools outside writable folders and filters PATH (339)", () => {
  it.skipIf(!SYS_GIT)("a symlink in a writable folder to a system binary is accepted: the real path is outside", () => {
    fs.symlinkSync(SYS_GIT!, path.join(writable, "git"));
    const r = pinnedToolCheck(main, ["git"], { ...env(), PATH: writable }, tmp);
    expect(r).not.toHaveProperty("refused", expect.any(String));
  });

  CLAUDE_TEMP("a real git in a system-like folder is accepted (a negative control for the refusals above)", () => {
    fakeExe(sysbin, "git");
    const r = pinnedToolCheck(main, ["git"], { ...env(), PATH: sysbin }, tmp);
    expect({ main, sysbin, refused: (r as { refused?: string }).refused }).toEqual({
      main,
      sysbin,
      refused: undefined,
    });
  });

  CLAUDE_TEMP("on success the PATH keeps only absolute entries outside writable folders, in order", () => {
    fakeExe(sysbin, "git");
    fakeExe(writable, "tool-planted-later");
    const PATH = [writable, "relative/dir", "", sysbin].join(path.delimiter);
    const r = pinnedToolCheck(main, ["git"], { ...env(), PATH }, tmp);
    expect(r).not.toHaveProperty("refused", expect.any(String));
    expect((r as { path: string }).path).toBe(sysbin);
  });
});
