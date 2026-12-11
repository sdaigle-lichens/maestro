// `189`: a containerized worker's mount list over the main checkout's .git. The host rewrites some git
// files by atomic rename, so a worker that binds single files or a writable .git could act on a stale
// view and overwrite the host's index, HEAD or refs. The contract under test is the ORDER of the bind
// mounts (Docker applies a later mount over an earlier one): `.git` read-only first, the writable git
// directories after it, the task worktree last. Pure functions; the launcher's real run is in
// worker-base-commit-189.test.ts.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  GIT_REQUIRED_DIRS,
  GIT_WRITABLE_PATHS,
  READONLY_PATHS,
  WORKER_BASE_ENV,
  workerMounts,
  workerRunArgs,
  type Mount,
  type MountInput,
  WORKTREES_ADMIN_PATH,
  worktreeAdminDir,
} from "../../src/core/worker-runtime.js";

const repo = "/home/u/gits/proj";
const wt = "/home/u/gits/proj-task-189";
const abs = (rel: string) => path.join(repo, rel);

/** Mounts for a repo where every listed path exists on the host. */
// `281`: the own entry is given, as the launcher gives it once the worktree exists.
function mountsWith(exists: (p: string) => boolean, worktreePath: string | null = wt): Mount[] {
  return workerMounts({
    repoRoot: repo,
    worktreePath,
    filteredSettingsLocal: null,
    exists,
    worktreeAdmin: abs(".git/worktrees/task-189"),
  });
}

const everything = () => true;

describe("the read-only .git mount (189)", () => {
  it("the whole .git directory is read-only, and it comes before the paths nested under it", () => {
    const m = mountsWith(everything);
    const gitRo = m.findIndex((x) => x.target === abs(".git") && x.readonly);
    expect(gitRo).toBeGreaterThanOrEqual(0);
    for (const nested of [".git/hooks", ".git/config"]) {
      const i = m.findIndex((x) => x.target === abs(nested));
      expect(i, nested).toBeGreaterThan(gitRo);
      expect(m[i]!.readonly, nested).toBe(true);
    }
  });

  it("READONLY_PATHS lists .git before .git/hooks and .git/config", () => {
    const at = (p: string) => READONLY_PATHS.indexOf(p as (typeof READONLY_PATHS)[number]);
    expect(at(".git")).toBeGreaterThanOrEqual(0);
    expect(at(".git")).toBeLessThan(at(".git/hooks"));
    expect(at(".git")).toBeLessThan(at(".git/config"));
  });

  it("does not mount .git twice: no writable .git itself", () => {
    const m = mountsWith(everything);
    expect(m.some((x) => x.target === abs(".git") && !x.readonly)).toBe(false);
  });
});

describe("the writable git directories (189)", () => {
  it("are mounted writable, after the read-only .git and before the task worktree", () => {
    const m = mountsWith(everything);
    const gitRo = m.findIndex((x) => x.target === abs(".git"));
    const worktree = m.findIndex((x) => x.target === wt);
    const writableGit = m.filter((x) => GIT_WRITABLE_PATHS.some((rel) => abs(rel) === x.target));
    expect(writableGit.map((x) => x.target)).toEqual(GIT_WRITABLE_PATHS.map(abs));
    for (const x of writableGit) {
      expect(x.readonly, x.target).toBe(false);
      const i = m.indexOf(x);
      expect(i, x.target).toBeGreaterThan(gitRo);
      expect(i, x.target).toBeLessThan(worktree);
    }
  });

  it("skip a writable directory that does not exist yet, rather than mounting a missing path", () => {
    const present = new Set([".git", ".git/objects", ".git/refs"].map((rel) => abs(rel)));
    const m = mountsWith((p) => present.has(p));
    const targets = m.map((x) => x.target);
    expect(targets).toContain(abs(".git/objects"));
    expect(targets).toContain(abs(".git/refs"));
    expect(targets).not.toContain(abs(".git/logs"));
    expect(targets).not.toContain(abs(".git/worktrees"));
  });

  it("are never the index, HEAD, packed-refs or config, and never the .git root", () => {
    const m = mountsWith(everything);
    const writable = m.filter((x) => !x.readonly).map((x) => x.target);
    for (const forbidden of [".git", ".git/index", ".git/HEAD", ".git/packed-refs", ".git/config", ".git/hooks"]) {
      expect(writable, forbidden).not.toContain(abs(forbidden));
    }
    for (const rel of GIT_WRITABLE_PATHS) expect(rel.startsWith(".git/")).toBe(true);
  });

  it("the .git/refs writable mount does not expose .git/index or .git/HEAD (they are different files)", () => {
    // Only the listed directories are writable; the rest of .git stays read-only through .git.
    const writableRel = GIT_WRITABLE_PATHS.map((rel) => rel.slice(".git/".length));
    expect(writableRel).not.toContain("index");
    expect(writableRel).not.toContain("HEAD");
    expect(writableRel).not.toContain("config");
  });

  it("the launcher creates the four directories it needs on the host, so the mounts have a target", () => {
    expect(GIT_REQUIRED_DIRS).toEqual([".git/objects", ".git/refs", ".git/logs", ".git/worktrees"]);
    // `281`: .git/worktrees is the one required directory NOT in the plain writable list; its own entry is mounted instead.
    for (const rel of GIT_REQUIRED_DIRS.filter((r) => r !== WORKTREES_ADMIN_PATH))
      expect(GIT_WRITABLE_PATHS as readonly string[]).toContain(rel);
    expect(GIT_WRITABLE_PATHS as readonly string[]).not.toContain(WORKTREES_ADMIN_PATH);
  });
});

describe(".git as a file, not a directory (189)", () => {
  it("a worktree's .git file is mounted read-only and no writable git directory is mounted over it", () => {
    // A linked worktree of another repo has `.git` as a FILE; the `.git/...` paths do not exist.
    const m = mountsWith((p) => p === abs(".git"));
    expect(m.find((x) => x.target === abs(".git"))).toEqual({
      source: abs(".git"),
      target: abs(".git"),
      readonly: true,
    });
    expect(m.some((x) => x.target.startsWith(abs(".git/")))).toBe(false);
    expect(m[m.length - 1]).toEqual({ source: wt, target: wt, readonly: false });
  });

  it("a repo with no .git at all mounts the repo and the worktree only", () => {
    const m = mountsWith(() => false);
    expect(m).toEqual([
      // `256`: the repo root is read-only; only the worktree is writable here.
      { source: repo, target: repo, readonly: true },
      { source: wt, target: wt, readonly: false },
    ]);
  });
});

describe("docker run arguments for the git mounts (189)", () => {
  const args = (over: Partial<Parameters<typeof workerRunArgs>[0]> = {}) =>
    workerRunArgs({
      tag: "img:1",
      name: "e1-189",
      taskRel: ".claude/maestro-tasks/189-x.md",
      model: undefined,
      repoRoot: repo,
      mounts: mountsWith(everything),
      ...over,
    });

  it("passes .git read-only and each writable git directory without the :ro suffix", () => {
    const a = args();
    expect(a).toContain(`${abs(".git")}:${abs(".git")}:ro`);
    for (const rel of GIT_WRITABLE_PATHS) expect(a).toContain(`${abs(rel)}:${abs(rel)}`);
    expect(a).not.toContain(`${abs(".git/objects")}:${abs(".git/objects")}:ro`);
  });

  it("passes MAESTRO_WORKER_BASE when the launcher read the host's default-branch commit", () => {
    const sha = "a".repeat(40);
    const a = args({ baseCommit: sha });
    expect(a).toContain(`${WORKER_BASE_ENV}=${sha}`);
    expect(WORKER_BASE_ENV).toBe("MAESTRO_WORKER_BASE");
  });

  it("omits MAESTRO_WORKER_BASE when there is no base commit, so the worker can warn rather than guess", () => {
    const a = args({ baseCommit: undefined });
    expect(a.some((x) => x.startsWith(`${WORKER_BASE_ENV}=`))).toBe(false);
  });
});

// `281`: the agent container gets .git/worktrees read-only, and only its own entry writable over it. Inside, every
// sibling looks missing, so a prune there would delete the sibling's admin directory on the host.
describe("the worker's own worktree registration (281)", () => {
  const worktrees = abs(WORKTREES_ADMIN_PATH);
  const own = abs(".git/worktrees/task-189");
  const run = (over: Partial<MountInput> = {}): Mount[] =>
    workerMounts({
      repoRoot: repo,
      worktreePath: wt,
      filteredSettingsLocal: null,
      exists: everything,
      worktreeAdmin: own,
      ...over,
    });
  const underWorktrees = (m: Mount[]) =>
    m.filter((x) => x.target === worktrees || x.target.startsWith(worktrees + path.sep));

  it("WORKTREES_ADMIN_PATH is .git/worktrees and is not in the plain writable list", () => {
    expect(WORKTREES_ADMIN_PATH).toBe(".git/worktrees");
    expect(GIT_WRITABLE_PATHS as readonly string[]).not.toContain(WORKTREES_ADMIN_PATH);
  });

  it("the agent container gets .git/worktrees read-only, then only its own entry writable over it, then the worktree", () => {
    const m = run();
    expect(underWorktrees(m)).toEqual([
      { source: worktrees, target: worktrees, readonly: true },
      { source: own, target: own, readonly: false },
    ]);
    expect(m[m.length - 1]).toEqual({ source: wt, target: wt, readonly: false });
  });

  it("the agent container never gets a writable .git/worktrees, whatever the registration state", () => {
    const states: Array<[string, Partial<MountInput>]> = [
      ["no own entry (first launch, no worktree yet)", { worktreeAdmin: null }],
      ["own entry not given", { worktreeAdmin: undefined }],
      ["own entry outside .git/worktrees", { worktreeAdmin: abs(".git/elsewhere/task-189") }],
      ["own entry missing on disk", { exists: (p: string) => p !== own }],
      ["no worktree path", { worktreePath: null, worktreeAdmin: null }],
    ];
    for (const [label, over] of states)
      expect(() => run(over), label).toThrow(/create the worktree in an agent-free step first/);
  });

  it("an agent-free step may keep .git/worktrees writable while the own entry does not exist yet (prepare, first launch)", () => {
    expect(underWorktrees(run({ agentFree: true, worktreeAdmin: null }))).toEqual([
      { source: worktrees, target: worktrees, readonly: false },
    ]);
  });

  it("an agent-free step with the own entry present still narrows .git/worktrees", () => {
    expect(underWorktrees(run({ agentFree: true }))).toEqual([
      { source: worktrees, target: worktrees, readonly: true },
      { source: own, target: own, readonly: false },
    ]);
  });

  it("without agentFree, no run mounts a writable path under .git/worktrees except the own entry", () => {
    const existsCases = [everything, (p: string) => p !== own];
    const admins: Array<string | null | undefined> = [null, undefined, own, abs(".git/elsewhere/task-189")];
    let mounted = 0;
    for (const exists of existsCases)
      for (const worktreeAdmin of admins) {
        let m: Mount[];
        try {
          m = run({ exists, worktreeAdmin });
        } catch {
          continue;
        }
        mounted++;
        expect(
          underWorktrees(m)
            .filter((x) => !x.readonly)
            .map((x) => x.target)
        ).toEqual([own]);
      }
    expect(mounted).toBeGreaterThan(0);
  });

  it("a repo with no .git/worktrees needs no own entry and mounts nothing there", () => {
    expect(underWorktrees(run({ exists: (p) => p !== worktrees && p !== own, worktreeAdmin: null }))).toEqual([]);
  });
});

describe("worktreeAdminDir reads the worker's own entry from its .git file (281)", () => {
  it("returns the existing entry, and null for every broken or foreign one", () => {
    const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "worker-281-admin-")));
    try {
      const repoRoot = path.join(base, "repo");
      const admin = path.join(repoRoot, ".git", "worktrees", "repo-task-281");
      const folder = path.join(base, "repo-task-281");
      fs.mkdirSync(admin, { recursive: true });
      fs.mkdirSync(folder);
      fs.writeFileSync(path.join(admin, "gitdir"), `${path.join(folder, ".git")}\n`); // git's back-pointer
      const pointAt = (gitdir: string) => fs.writeFileSync(path.join(folder, ".git"), `gitdir: ${gitdir}\n`);
      pointAt(admin);
      expect(worktreeAdminDir(repoRoot, folder)).toBe(admin);
      pointAt(path.relative(folder, admin));
      expect(worktreeAdminDir(repoRoot, folder), "relative gitdir").toBe(admin);
      expect(worktreeAdminDir(repoRoot, null), "no worktree yet").toBeNull();
      pointAt(path.join(repoRoot, ".git", "worktrees", "gone"));
      expect(worktreeAdminDir(repoRoot, folder), "missing entry").toBeNull();
      const modules = path.join(repoRoot, ".git", "modules", "sub");
      fs.mkdirSync(modules, { recursive: true });
      pointAt(modules);
      expect(worktreeAdminDir(repoRoot, folder), "outside .git/worktrees").toBeNull();
      fs.writeFileSync(path.join(folder, ".git"), "not a gitdir line\n");
      expect(worktreeAdminDir(repoRoot, folder), "unparseable .git file").toBeNull();
      fs.rmSync(path.join(folder, ".git"));
      expect(worktreeAdminDir(repoRoot, folder), "no .git file").toBeNull();
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
});
