// 356: which installed-plugins record applies to a project. The record scoped to this project wins, wherever it is
// listed; a project-scope record of the main checkout applies to its linked worktrees (Claude Code's worktree docs);
// a record scoped to any other project never applies; otherwise the user-scope record applies; else none.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { installAppliesTo, isProtectedCopy, protectedPluginCopy } from "../../src/core/protected-plugin.js";
import { hookDelivery } from "../../src/core/hook-delivery.js";
import { PLUGIN_ROOT, pluginVersion } from "../helpers/protected-copy.js";

let tmp: string;
let home: string;
let project: string;
let other: string;

const env = (): NodeJS.ProcessEnv => ({
  HOME: home,
  CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
  SANDBOX_RUNTIME: "0",
});

type Entry = { scope?: string; projectPath?: string; version?: string };

/** Each entry names a distinct real folder (a child of PLUGIN_ROOT) so the chosen record is visible by its root. */
const ROOTS: Record<string, string> = {
  user: PLUGIN_ROOT,
  scoped: path.join(PLUGIN_ROOT, "scripts", ".."),
};

function record(entries: (Entry & { installPath: string })[]): void {
  const file = path.join(home, ".claude", "plugins", "installed_plugins.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const plugins = { "maestro@lichens-test": entries.map((e) => ({ version: pluginVersion(), ...e })) };
  fs.writeFileSync(file, JSON.stringify({ version: 2, plugins }));
}

/** The record `protectedPluginCopy` chose, by its scope and projectPath (null when none applies). */
function chosen(dir: string): { scope: string | null; projectPath: string | null } | null {
  const copy = protectedPluginCopy(dir, { env: env() });
  if (!isProtectedCopy(copy)) return null;
  return { scope: copy.scope ?? null, projectPath: copy.projectPath ?? null };
}

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, stdio: "ignore", env: { ...process.env, HOME: home, GIT_CONFIG_NOSYSTEM: "1" } });

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "p356-")));
  home = path.join(tmp, "home");
  project = path.join(tmp, "project");
  other = path.join(tmp, "other");
  for (const d of [home, project, other]) fs.mkdirSync(d, { recursive: true });
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("recordedInstall order (356)", () => {
  const user = (): Entry & { installPath: string } => ({ scope: "user", installPath: ROOTS.user! });
  const scoped = (p: string, scope = "project"): Entry & { installPath: string } => ({
    scope,
    projectPath: p,
    installPath: ROOTS.scoped!,
  });

  it("scoped first: the record scoped to this project wins over a later user record", () => {
    record([scoped(project), user()]);
    expect(chosen(project)).toEqual({ scope: "project", projectPath: project });
  });

  it("scoped last: the record scoped to this project wins over an earlier user record", () => {
    record([user(), scoped(project, "local")]);
    expect(chosen(project)).toEqual({ scope: "local", projectPath: project });
  });

  it("another project's record first: never chosen; the later user record applies", () => {
    record([scoped(other), user()]);
    expect(chosen(project)).toEqual({ scope: "user", projectPath: null });
  });

  it("another project's record first and this project's record last: this project's record wins", () => {
    record([scoped(other), scoped(project, "local")]);
    expect(chosen(project)).toEqual({ scope: "local", projectPath: project });
  });

  it("another project's record alone: none applies, and the reason names that record", () => {
    record([scoped(other, "local")]);
    const copy = protectedPluginCopy(project, { env: env() });
    expect(isProtectedCopy(copy)).toBe(false);
    expect((copy as { why: string }).why).toContain(`local-scope install for ${other}`);
  });

  it("user record only: it applies", () => {
    record([user()]);
    expect(chosen(project)).toEqual({ scope: "user", projectPath: null });
  });

  it("no record: none, with the not-installed reason", () => {
    const copy = protectedPluginCopy(project, { env: env() });
    expect(isProtectedCopy(copy)).toBe(false);
    expect((copy as { why: string }).why).toMatch(/not installed on this machine/);
  });

  it("the first of two user records applies (record order)", () => {
    record([user(), { scope: "user", installPath: ROOTS.scoped!, version: "9.9.9" }]);
    const copy = protectedPluginCopy(project, { env: env() });
    expect(isProtectedCopy(copy) && copy.version).toBe(pluginVersion());
  });
});

describe("installAppliesTo (356)", () => {
  it("reads a record with no scope as user-wide, and a project record with no projectPath as never applying", () => {
    expect(installAppliesTo({ scope: null, projectPath: null }, project)).toBe("user");
    expect(installAppliesTo({ scope: "project", projectPath: null }, project)).toBeNull();
    expect(installAppliesTo({ scope: "local", projectPath: "relative/path" }, project)).toBeNull();
  });

  it("matches this project through a link to it (real paths)", () => {
    const link = path.join(tmp, "link");
    fs.symlinkSync(project, link);
    expect(installAppliesTo({ scope: "project", projectPath: link }, project)).toBe("project");
  });

  describe("a linked worktree of the main checkout", () => {
    let wt: string;
    beforeEach(() => {
      git(project, "init", "-q", "-b", "main");
      git(project, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "init");
      wt = path.join(tmp, "project-task-1");
      git(project, "worktree", "add", "-q", wt, "-b", "task-1");
    });

    it("main's project-scope record applies to the worktree, after the worktree's own and before user", () => {
      expect(installAppliesTo({ scope: "project", projectPath: project }, wt)).toBe("main-checkout");
      record([
        { scope: "user", installPath: ROOTS.user! },
        { scope: "project", projectPath: project, installPath: ROOTS.scoped! },
      ]);
      expect(chosen(wt)).toEqual({ scope: "project", projectPath: project });
      record([
        { scope: "project", projectPath: project, installPath: ROOTS.scoped! },
        { scope: "local", projectPath: wt, installPath: ROOTS.scoped! },
      ]);
      expect(chosen(wt)).toEqual({ scope: "local", projectPath: wt });
    });

    it("main's local-scope record does not apply to the worktree, nor a worktree's record to main", () => {
      expect(installAppliesTo({ scope: "local", projectPath: project }, wt)).toBeNull();
      expect(installAppliesTo({ scope: "project", projectPath: wt }, project)).toBeNull();
    });

    it("a worktree whose gitdir back-pointer is repointed elsewhere is not main's", () => {
      const admin = path.join(project, ".git", "worktrees", "project-task-1");
      fs.writeFileSync(path.join(admin, "gitdir"), path.join(other, ".git") + "\n");
      expect(installAppliesTo({ scope: "project", projectPath: project }, wt)).toBeNull();
    });

    it("hookDelivery accepts main's project-scope record for the worktree", () => {
      record([{ scope: "project", projectPath: project, installPath: PLUGIN_ROOT }]);
      fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
      fs.writeFileSync(
        path.join(home, ".claude", "settings.json"),
        JSON.stringify({ enabledPlugins: { "maestro@lichens-test": true } })
      );
      expect(hookDelivery(wt, { env: env() })).toMatchObject({ protected: true, delivery: "plugin" });
      expect(hookDelivery(other, { env: env() }).protected).toBe(false);
    });
  });
});
