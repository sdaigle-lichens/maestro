// 289: the protected plugin copy. Pure-API cases over src/core/protected-plugin.ts with an isolated HOME and
// CLAUDE_CONFIG_DIR per test (a record is written only there, never the developer's real ~/.claude). The
// command-line cases (sandbox-allow script, worker-worktree, merge, switch-back) are in their own files.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  EXCLUDED_IDS,
  HOST_ONLY_IDS,
  excludedCommands,
  excludedCommandText,
  isOursAbsoluteExcluded,
  isProtectedCopy,
  isRetiredExcluded,
  protectedCommandFor,
  protectedPluginCopy,
  RETIRED_EXCLUDED,
  sandboxWritableRoots,
  userEntryRunsWritableFile,
  workerWritableRoots,
} from "../../src/core/protected-plugin.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";

let tmp: string;
let home: string;
let main: string;

const envFor = (extra: Record<string, string> = {}) => ({
  HOME: home,
  CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
  SANDBOX_RUNTIME: "0",
  ...extra,
});

const under = (file: string, dir: string) => {
  const rel = path.relative(dir, file);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
};

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "p289-")));
  home = path.join(tmp, "home");
  main = path.join(tmp, "main");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(path.join(main, ".claude"), { recursive: true });
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("no protected copy (289)", () => {
  it("with no recorded install: no entry is written, every id is listed for the user's `!`, and the reason is named", () => {
    const res = excludedCommands(main, { env: envFor() });
    expect(res.entries).toEqual([]);
    expect(res.needBang).toEqual([...EXCLUDED_IDS]);
    expect(res.why).toMatch(/not installed/);
    expect(isProtectedCopy(res.copy)).toBe(false);
  });

  it("the printed command is the project copy with a `!` prefix, never a bare command", () => {
    const text = protectedCommandFor(main, "approval-check", "", { env: envFor() });
    expect(text.startsWith("! node ")).toBe(true);
    expect(text).toContain(path.join(main, ".claude", "scripts"));
  });

  it("hidden user settings fail closed: no copy, and the hidden file is named", () => {
    recordInstalledPlugin(home);
    const copy = protectedPluginCopy(main, { env: envFor({ SANDBOX_RUNTIME: "1" }) });
    expect(isProtectedCopy(copy)).toBe(false);
    if (!isProtectedCopy(copy)) expect(copy.hidden?.length ?? 0).toBeGreaterThan(0);
  });
});

describe("a protected copy is present (289)", () => {
  beforeEach(() => {
    recordInstalledPlugin(home);
  });

  it("writes every exclusion with the absolute plugin script, pinned to the project, none relative", () => {
    const res = excludedCommands(main, { env: envFor() });
    expect(res.entries.map((e) => e.id)).toEqual([...EXCLUDED_IDS]);
    expect(res.needBang).toEqual([]);
    for (const e of res.entries) {
      expect(e.value.startsWith(`node ${fs.realpathSync(PLUGIN_ROOT)}/scripts/`), e.value).toBe(true);
      // the installer names the project as a plain argument; every other entry names it with --project
      expect(e.value).toContain(fs.realpathSync(main));
      expect(isOursAbsoluteExcluded(e.value), e.value).toBe(true);
    }
  });

  it("the host-only ids (merge, rebase, switch-back) are never excluded", () => {
    const ids = excludedCommands(main, { env: envFor() }).entries.map((e) => e.id);
    for (const host of HOST_ONLY_IDS) expect(ids).not.toContain(host);
  });

  it.each([...HOST_ONLY_IDS])("%s is printed with a `!` on the protected copy, never inside the sandbox", (id) => {
    const r = excludedCommandText(main, id, { env: envFor() });
    expect(r.text).not.toBeNull();
    expect(r.text!.startsWith("! node ")).toBe(true);
    expect(r.text!).toContain(`${fs.realpathSync(PLUGIN_ROOT)}/scripts/`);
    expect(r.text!).not.toContain(`${fs.realpathSync(main)}/.claude/scripts/`);
    expect(r.text!.endsWith(` ${id}`)).toBe(true);
  });

  it("no printed command names the main checkout's .claude/scripts folder while the copy exists", () => {
    const real = fs.realpathSync(main);
    for (const id of [...EXCLUDED_IDS, ...HOST_ONLY_IDS]) {
      const text = protectedCommandFor(main, id, "", { env: envFor() });
      expect(text, id).not.toContain(`${real}/.claude/scripts/`);
    }
  });

  it("every written entry sits outside the folders a worker can write", () => {
    const writable = workerWritableRoots(main, [], envFor());
    for (const e of excludedCommands(main, { env: envFor() }).entries) {
      const file = /^node (\S+) /.exec(e.value)?.[1] ?? "";
      expect(path.isAbsolute(file), e.value).toBe(true);
      for (const w of writable) expect(under(file, w), `${file} under ${w}`).toBe(false);
    }
  });

  it("the copy is refused when a worker-writable folder holds it (the record names a folder under the project)", () => {
    const inside = path.join(main, "plugin-copy");
    fs.mkdirSync(path.join(inside, "scripts"), { recursive: true });
    recordInstalledPlugin(home, { installPath: inside });
    const copy = protectedPluginCopy(main, { env: envFor() });
    expect(isProtectedCopy(copy)).toBe(false);
    if (!isProtectedCopy(copy)) expect(copy.why).toContain("which the worker can write");
  });

  it("the copy is refused when project settings grant a write over its folder", () => {
    fs.writeFileSync(
      path.join(main, ".claude", "settings.local.json"),
      JSON.stringify({ sandbox: { filesystem: { allowWrite: [path.dirname(fs.realpathSync(PLUGIN_ROOT))] } } })
    );
    const copy = protectedPluginCopy(main, { env: envFor() });
    expect(isProtectedCopy(copy)).toBe(false);
  });
});

describe("a user's own entry (289)", () => {
  it("a node entry running a file under a writable folder is reported with that file", () => {
    const file = path.join(main, "scripts", "mine.cjs");
    expect(userEntryRunsWritableFile(`node ${file} x`, main, envFor())).toBe(file);
  });

  it("a node entry running the protected plugin's file is not reported as writable", () => {
    const file = path.join(fs.realpathSync(PLUGIN_ROOT), "scripts", "maestro-task-status.cjs");
    expect(userEntryRunsWritableFile(`node ${file} merge`, main, envFor())).toBeNull();
  });

  it("the retired relative forms are recognised as retired, and no written entry is", () => {
    expect(isRetiredExcluded(RETIRED_EXCLUDED[0]!)).toBe(true);
    expect(isRetiredExcluded("gh *")).toBe(false);
    recordInstalledPlugin(home);
    for (const e of excludedCommands(main, { env: envFor() }).entries) expect(isRetiredExcluded(e.value)).toBe(false);
  });
});

// R4 (289): a worker-writable root inside the install folder refuses the protected copy: no exclusion is written and
// the reason names both paths. Each case writes the grant into the test's own main checkout only.
describe("a write grant inside the installed plugin refuses the copy (289, R4)", () => {
  const installRoot = () => fs.realpathSync(PLUGIN_ROOT);
  const writeLocal = (settings: unknown) =>
    fs.writeFileSync(path.join(main, ".claude", "settings.local.json"), JSON.stringify(settings));

  beforeEach(() => {
    recordInstalledPlugin(home);
  });

  it("sandbox.filesystem.allowWrite naming <installPath>/scripts refuses the copy, and no exclusion is written", () => {
    const scripts = path.join(installRoot(), "scripts");
    writeLocal({ sandbox: { filesystem: { allowWrite: [scripts] } } });
    const copy = protectedPluginCopy(main, { env: envFor() });
    expect(isProtectedCopy(copy)).toBe(false);
    if (!isProtectedCopy(copy)) {
      expect(copy.why).toContain(scripts);
      expect(copy.why).toContain(installRoot());
    }
    const res = excludedCommands(main, { env: envFor() });
    expect(res.entries).toEqual([]);
    expect(res.needBang).toEqual([...EXCLUDED_IDS]);
  });

  it("permissions.additionalDirectories naming <installPath> refuses the copy, and no exclusion is written", () => {
    writeLocal({ permissions: { additionalDirectories: [installRoot()] } });
    const copy = protectedPluginCopy(main, { env: envFor() });
    expect(isProtectedCopy(copy)).toBe(false);
    expect(excludedCommands(main, { env: envFor() }).entries).toEqual([]);
  });

  it("permissions.additionalDirectories naming a folder deeper inside <installPath> refuses the copy", () => {
    writeLocal({ permissions: { additionalDirectories: [path.join(installRoot(), "scripts", "lib")] } });
    expect(isProtectedCopy(protectedPluginCopy(main, { env: envFor() }))).toBe(false);
  });

  it("control: a grant beside the install folder (not inside it) keeps the copy", () => {
    writeLocal({ sandbox: { filesystem: { allowWrite: [path.join(tmp, "elsewhere")] } } });
    expect(isProtectedCopy(protectedPluginCopy(main, { env: envFor() }))).toBe(true);
  });
});

describe("the sandboxed session's writable roots: one list (331)", () => {
  const installDir = () => fs.realpathSync(path.dirname(PLUGIN_ROOT));
  const grant = (folder: string) => ({ sandbox: { filesystem: { allowWrite: [folder] } } });

  it("a project grant over the install folder refuses the copy, and the same holder is in the list", () => {
    recordInstalledPlugin(home);
    fs.writeFileSync(path.join(main, ".claude", "settings.local.json"), JSON.stringify(grant(installDir())));
    const copy = protectedPluginCopy(main, { env: envFor() });
    const writable = sandboxWritableRoots(fs.realpathSync(main), [{ dir: fs.realpathSync(main) }], envFor());
    expect(isProtectedCopy(copy)).toBe(false);
    expect("roots" in writable && writable.roots).toContain(installDir());
    if (!isProtectedCopy(copy)) expect(copy.why).toContain(installDir());
  });

  it("a worktree session's injected local settings grant is in the same list and refuses the copy", () => {
    recordInstalledPlugin(home);
    const wt = path.join(tmp, "wt");
    fs.mkdirSync(wt, { recursive: true });
    const local = grant(installDir());
    const copy = protectedPluginCopy(main, { env: envFor(), worktree: wt, localSettings: local });
    const writable = sandboxWritableRoots(
      fs.realpathSync(main),
      [{ dir: fs.realpathSync(main) }, { dir: fs.realpathSync(wt), local }],
      envFor()
    );
    expect(isProtectedCopy(copy)).toBe(false);
    expect("roots" in writable && writable.roots).toContain(installDir());
  });

  it("control: a grant beside the install folder keeps the copy and leaves the install folder out of the list", () => {
    recordInstalledPlugin(home);
    const elsewhere = path.join(tmp, "elsewhere");
    fs.mkdirSync(elsewhere, { recursive: true });
    fs.writeFileSync(path.join(main, ".claude", "settings.local.json"), JSON.stringify(grant(elsewhere)));
    expect(isProtectedCopy(protectedPluginCopy(main, { env: envFor() }))).toBe(true);
    const writable = sandboxWritableRoots(fs.realpathSync(main), [{ dir: fs.realpathSync(main) }], envFor());
    expect("roots" in writable && writable.roots).not.toContain(installDir());
  });

  it("the list always carries the sandbox's own temp folder for this user", () => {
    if (typeof process.getuid !== "function") return;
    const writable = sandboxWritableRoots(fs.realpathSync(main), [{ dir: fs.realpathSync(main) }], envFor());
    expect("roots" in writable && writable.roots.some((r) => r.endsWith(`/claude-${process.getuid!()}`))).toBe(true);
  });
});
