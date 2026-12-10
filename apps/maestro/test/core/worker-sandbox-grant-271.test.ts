// `271`: a sandboxed manager finishes a Docker worker and prunes in its own session. Everything those two
// commands touch (the worker's transcript and module folders, and the worker-image lock) lies under the
// folders install grants for read and write, and the lock stays out of every container mount.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { workerSandboxEntries, workersCacheAllowEntries } from "../../src/core/install.js";
import {
  removeWorkerModules,
  removeWorkerTranscripts,
  workerMounts,
  workerModulesDir,
  workerProjectSegment,
  workerTranscriptDir,
} from "../../src/core/worker-runtime.js";
import { acquireWorkerLock, workerLockDir } from "../../src/core/worker-lock.js";

let home: string;
let root: string;
beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-271-")));
  root = path.join(home, "repo", "proj");
  fs.mkdirSync(root, { recursive: true });
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

// The sandbox entries are `~`-relative; the fake home stands in for the real one.
const granted = () => workerSandboxEntries(root).map((e) => path.join(home, e.replace(/^~\//, "")));
const under = (p: string, dirs: string[]) => dirs.some((d) => p === d || p.startsWith(d + path.sep));

describe("worker folders sit under the install grant (271)", () => {
  it("finish-worker's deletes and a real prune's lock touch only granted paths", () => {
    const dirs = granted();
    const touched: string[] = [];
    const transcript = workerTranscriptDir(home, root, "w1");
    const modules = workerModulesDir(home, root, "w1");
    for (const d of [transcript, modules]) {
      fs.mkdirSync(path.join(d, "nested"), { recursive: true });
      fs.writeFileSync(path.join(d, "nested", "f"), "x");
      touched.push(d);
    }
    expect(removeWorkerTranscripts(home, root, "w1")).toBe(true);
    expect(removeWorkerModules(home, root, "w1")).toBe(true);

    const lockDir = workerLockDir(home, root);
    const lock = acquireWorkerLock(lockDir, { kind: "prune" });
    expect(lock.ok).toBe(true);
    touched.push(lockDir, path.join(lockDir, "owner.json"));
    expect(fs.existsSync(path.join(lockDir, "owner.json"))).toBe(true);
    if (lock.ok) lock.release();

    for (const p of touched) expect(under(p, dirs), p).toBe(true);
    // Nothing was written under the config folder.
    expect(fs.existsSync(path.join(home, ".config"))).toBe(false);
  });

  it("the lock lies under the workers cache folder and outside every worker mount", () => {
    const [cache] = workersCacheAllowEntries(root).map((e) => path.join(home, e.replace(/^~\//, "")));
    const lockDir = workerLockDir(home, root);
    expect(lockDir.startsWith(cache + path.sep)).toBe(true);
    expect(path.relative(cache, lockDir).split(path.sep)[0]).toBe(".locks");
    expect(path.basename(cache)).toBe(workerProjectSegment(root));

    const transcriptDir = workerTranscriptDir(home, root, "w1");
    const mounts = workerMounts({
      repoRoot: root,
      worktreePath: path.join(root, "wt"),
      worktreeAdmin: path.join(root, ".git/worktrees/task-271"),
      transcriptDir,
      exists: () => true,
    } as Parameters<typeof workerMounts>[0]);
    for (const m of mounts) {
      expect(lockDir === m.source || lockDir.startsWith(m.source + path.sep), m.source).toBe(false);
    }
    // A worker folder can never be named like the lock folder.
    expect(path.basename(workerTranscriptDir(home, root, ".locks"))).not.toBe(".locks");
  });

  it("two prunes, or a build and a prune, of one project serialise on the lock", () => {
    const dir = workerLockDir(home, root);
    for (const [first, second] of [
      ["prune", "prune"],
      ["build", "prune"],
    ] as const) {
      const a = acquireWorkerLock(dir, { kind: first });
      expect(a.ok && a.waited).toBe(false);
      let waited = 0;
      const b = acquireWorkerLock(dir, {
        kind: second,
        timeoutMs: 50,
        pollMs: 10,
        sleep: () => void waited++,
        onWait: () => void 0,
      });
      expect(b.ok).toBe(false);
      expect(waited).toBeGreaterThan(0);
      if (a.ok) a.release();
      const c = acquireWorkerLock(dir, { kind: second });
      expect(c.ok).toBe(true);
      if (c.ok) c.release();
    }
  });
});
