// `281` (round 3): worktreeAdminDir accepts a worktree's admin entry only when its folder name is the worktree's
// own name AND its gitdir back-pointer names this worktree's .git. A sibling's .git, a back-pointer that names
// another folder, a missing or unreadable back-pointer must each yield null, on real temp repositories. Then the
// same resolved value is carried through workerMounts: a null entry is refused for the agent's container.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { WORKTREES_ADMIN_PATH, workerMounts, worktreeAdminDir, type Mount } from "../../src/core/worker-runtime.js";

let base: string;
let repo: string;
let t1: string;
let t2: string;
let admin1: string;
let admin2: string;

beforeEach(() => {
  base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "worktree-admin-281-")));
  repo = path.join(base, "repo");
  t1 = path.join(base, "repo-task-1");
  t2 = path.join(base, "repo-task-2");
  admin1 = path.join(repo, ".git", "worktrees", "repo-task-1");
  admin2 = path.join(repo, ".git", "worktrees", "repo-task-2");
  for (const [admin, folder] of [
    [admin1, t1],
    [admin2, t2],
  ] as const) {
    fs.mkdirSync(admin, { recursive: true });
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(admin, "gitdir"), `${path.join(folder, ".git")}\n`);
    fs.writeFileSync(path.join(folder, ".git"), `gitdir: ${admin}\n`);
  }
});

afterEach(() => {
  fs.rmSync(base, { recursive: true, force: true });
});

describe("worktreeAdminDir accepts only the worktree's own entry (281, round 3)", () => {
  it("returns each worktree's own admin directory", () => {
    expect(worktreeAdminDir(repo, t1)).toBe(admin1);
    expect(worktreeAdminDir(repo, t2)).toBe(admin2);
  });

  it("a .git pointing at a sibling's admin directory yields null, and the sibling is unchanged", () => {
    fs.writeFileSync(path.join(t1, ".git"), `gitdir: ${admin2}\n`);
    expect(worktreeAdminDir(repo, t1)).toBeNull();
    expect(worktreeAdminDir(repo, t2)).toBe(admin2);
  });

  it("an entry named for this worktree whose back-pointer names a sibling's .git yields null", () => {
    fs.writeFileSync(path.join(admin1, "gitdir"), `${path.join(t2, ".git")}\n`);
    expect(worktreeAdminDir(repo, t1)).toBeNull();
    expect(worktreeAdminDir(repo, t2)).toBe(admin2);
  });

  it("a folder whose name differs from its entry's name yields null, even with a matching back-pointer", () => {
    const t3 = path.join(base, "repo-task-3");
    fs.mkdirSync(t3);
    fs.writeFileSync(path.join(t3, ".git"), `gitdir: ${admin1}\n`);
    fs.writeFileSync(path.join(admin1, "gitdir"), `${path.join(t3, ".git")}\n`);
    expect(worktreeAdminDir(repo, t3)).toBeNull();
  });

  it("a missing back-pointer yields null", () => {
    fs.rmSync(path.join(admin1, "gitdir"));
    expect(worktreeAdminDir(repo, t1)).toBeNull();
  });

  it("an unreadable back-pointer yields null", () => {
    // a directory where the file should be: reading it fails, so the entry is not trusted
    fs.rmSync(path.join(admin1, "gitdir"));
    fs.mkdirSync(path.join(admin1, "gitdir"));
    expect(worktreeAdminDir(repo, t1)).toBeNull();
  });

  it("a relative back-pointer resolves against the admin directory and is accepted", () => {
    fs.writeFileSync(path.join(admin1, "gitdir"), `${path.relative(admin1, path.join(t1, ".git"))}\n`);
    expect(worktreeAdminDir(repo, t1)).toBe(admin1);
  });

  it("a relative gitdir line in the .git file, with a matching back-pointer, is accepted", () => {
    fs.writeFileSync(path.join(t1, ".git"), `gitdir: ${path.relative(t1, admin1)}\n`);
    expect(worktreeAdminDir(repo, t1)).toBe(admin1);
  });

  it("a back-pointer reached through a symlink to the worktree is accepted (both sides are resolved)", () => {
    const link = path.join(base, "link-task-1");
    fs.symlinkSync(t1, link);
    fs.writeFileSync(path.join(admin1, "gitdir"), `${path.join(link, ".git")}\n`);
    expect(worktreeAdminDir(repo, t1)).toBe(admin1);
  });
});

describe("worktreeAdminDir with the repository root given through a symlink (317)", () => {
  // git records resolved paths in the .git file; the launcher may be given a linked root.
  let linkRepo: string;
  beforeEach(() => {
    const link = path.join(base, "..", `${path.basename(base)}-link`);
    fs.symlinkSync(base, link);
    linkRepo = path.join(link, "repo");
  });
  afterEach(() => {
    // `317`: unlink the link itself; the macOS host's fs.rmSync refused a link to a folder ("Path is a directory").
    fs.unlinkSync(path.join(base, "..", `${path.basename(base)}-link`));
  });

  it("accepts the own entry and spells it under the given root", () => {
    const t1Link = path.join(path.dirname(linkRepo), "repo-task-1");
    expect(worktreeAdminDir(linkRepo, t1Link)).toBe(path.join(linkRepo, ".git", "worktrees", "repo-task-1"));
    expect(worktreeAdminDir(linkRepo, t1)).toBe(path.join(linkRepo, ".git", "worktrees", "repo-task-1"));
  });

  it("still refuses a .git pointing at a sibling's entry, and an entry under another repository", () => {
    fs.writeFileSync(path.join(t1, ".git"), `gitdir: ${admin2}\n`);
    expect(worktreeAdminDir(linkRepo, t1)).toBeNull();
    const other = path.join(base, "other", ".git", "worktrees", "repo-task-1");
    fs.mkdirSync(other, { recursive: true });
    fs.writeFileSync(path.join(other, "gitdir"), `${path.join(t1, ".git")}\n`);
    fs.writeFileSync(path.join(t1, ".git"), `gitdir: ${other}\n`);
    expect(worktreeAdminDir(linkRepo, t1)).toBeNull();
  });

  it("the accepted entry passes workerMounts' own-entry check under the linked root", () => {
    const own = worktreeAdminDir(linkRepo, t1);
    const m = workerMounts({
      repoRoot: linkRepo,
      worktreePath: t1,
      filteredSettingsLocal: null,
      exists: (p) => fs.existsSync(p),
      worktreeAdmin: own,
    });
    const worktrees = path.join(linkRepo, WORKTREES_ADMIN_PATH);
    expect(m.filter((x) => x.target.startsWith(worktrees))).toEqual([
      { source: worktrees, target: worktrees, readonly: true },
      { source: own, target: own, readonly: false },
    ]);
  });
});

describe("workerMounts refuses a worktree whose entry does not resolve (281, round 3)", () => {
  const worktreesDir = () => path.join(repo, WORKTREES_ADMIN_PATH);

  function mountsFor(
    worktreePath: string,
    extra: { agentFree?: boolean; worktreeAdmin?: string | null } = {}
  ): Mount[] {
    return workerMounts({
      repoRoot: repo,
      worktreePath,
      filteredSettingsLocal: null,
      exists: (p) => fs.existsSync(p),
      worktreeAdmin: worktreeAdminDir(repo, worktreePath),
      ...extra,
    });
  }

  it("a sibling-pointing worktree, given to the agent's mounts without agentFree, throws", () => {
    fs.writeFileSync(path.join(t1, ".git"), `gitdir: ${admin2}\n`);
    expect(() => mountsFor(t1)).toThrow(/create the worktree in an agent-free step first/);
  });

  it("an agent-free step mounts .git/worktrees writable and no sibling entry writable", () => {
    fs.writeFileSync(path.join(t1, ".git"), `gitdir: ${admin2}\n`);
    const m = mountsFor(t1, { agentFree: true, worktreeAdmin: null });
    const under = m.filter((x) => x.target === worktreesDir() || x.target.startsWith(worktreesDir() + path.sep));
    expect(under.filter((x) => !x.readonly).map((x) => x.target)).toEqual([worktreesDir()]);
    expect(m.some((x) => x.target === admin2)).toBe(false);
  });

  it("a worktree with its own valid entry mounts exactly that entry writable under .git/worktrees", () => {
    const m = mountsFor(t2);
    const under = m.filter((x) => x.target === worktreesDir() || x.target.startsWith(worktreesDir() + path.sep));
    expect(under).toEqual([
      { source: worktreesDir(), target: worktreesDir(), readonly: true },
      { source: admin2, target: admin2, readonly: false },
    ]);
  });
});
