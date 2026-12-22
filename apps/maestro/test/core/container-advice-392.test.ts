// `392`: inside a Docker worker (MAESTRO_WORKER_RUNTIME=docker) no output names maestro-sandbox-allow or
// /maestro-update; a host-only step is the host user's `!` line naming the main checkout (the container
// mounts it at the host's own path), never a container path. On the host every text is unchanged.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { PLUGIN_ROOT } from "../helpers/protected-copy.js";

const SCRIPTS = path.join(PLUGIN_ROOT, "scripts");
const FORBIDDEN = /maestro-sandbox-allow|\/maestro-update/;
const DOCKER = { MAESTRO_WORKER_RUNTIME: "docker" };

interface CheckRuntime {
  INSTRUCTIONS: Record<string, string>;
  instructionsFor(dir: string, env: NodeJS.ProcessEnv, probe?: Probe): Record<string, string>;
  containerRefreshAdvice(dir: string, env: NodeJS.ProcessEnv, probe?: Probe): string | null;
  resolveMainCheckout(dir: string): { main?: string; why?: string };
  hostCheckLine(dir: string, env: NodeJS.ProcessEnv, probe?: Probe): string | null;
}
/** `trustedHostScript`'s write probe: null when writable, else the error code. */
type Probe = (p: string) => string | null;
/** The real main checkout in a Docker worker: a read-only mount (EROFS), which no fixture can build by chmod. */
const EROFS: Probe = () => "EROFS";
const cr = createRequire(import.meta.url)(path.join(SCRIPTS, "maestro-check-runtime.cjs")) as CheckRuntime;

let tmp: string;
let main: string;
let wt: string;
let home: string;

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "container-advice-392-")));
  main = path.join(tmp, "repo");
  wt = path.join(tmp, "repo-task-1");
  home = path.join(tmp, "home");
  // A linked worktree's layout, as git writes it: the worktree's .git file points at its admin folder,
  // whose commondir leads back to the main checkout's .git.
  fs.mkdirSync(path.join(main, ".git", "worktrees", "repo-task-1"), { recursive: true });
  fs.writeFileSync(path.join(main, ".git", "worktrees", "repo-task-1", "commondir"), "../..\n");
  fs.mkdirSync(path.join(main, ".claude", "scripts"), { recursive: true });
  fs.writeFileSync(path.join(main, ".claude", "scripts", "maestro-check-runtime.cjs"), "");
  fs.mkdirSync(path.join(wt, "src"), { recursive: true });
  fs.writeFileSync(path.join(wt, ".git"), `gitdir: ${path.join(main, ".git", "worktrees", "repo-task-1")}\n`);
  fs.mkdirSync(home, { recursive: true });
});

afterAll(() => {
  for (const d of [
    path.join(tmp, "planted-ro"),
    path.join(tmp, "planted-ro", ".claude"),
    path.join(tmp, "planted-ro", ".claude", "scripts"),
  ])
    if (fs.existsSync(d)) fs.chmodSync(d, 0o755);
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("maestro-check-runtime.cjs instructions (392)", () => {
  it("keeps the host text unchanged", () => {
    expect(cr.instructionsFor(wt, { HOME: home })).toBe(cr.INSTRUCTIONS);
    expect(cr.INSTRUCTIONS.update).toBe(
      "Run /maestro-update first, then say in one line what it changed and carry on."
    );
    expect(cr.containerRefreshAdvice(wt, { HOME: home })).toBeNull();
  });

  it("names no update command in a container and gives the host ! line with the main checkout's path", () => {
    const line = `! node ${path.join(main, ".claude", "scripts", "maestro-check-runtime.cjs")} ${main}`;
    const i = cr.instructionsFor(wt, { ...DOCKER, HOME: home }, EROFS);
    for (const text of [
      i.update,
      i.install,
      cr.containerRefreshAdvice(path.join(wt, "src"), { ...DOCKER, HOME: home }, EROFS),
    ]) {
      expect(text).not.toMatch(FORBIDDEN);
      expect(text).toContain(line);
      expect(text).not.toContain(`! node ${wt}`);
    }
  });

  it("prints no ! line when the main checkout is under the container's home", () => {
    const text = cr.instructionsFor(wt, { ...DOCKER, HOME: tmp }, EROFS).update;
    expect(text).not.toMatch(FORBIDDEN);
    expect(text).not.toContain("! ");
    expect(text).toContain(main);
  });
});

describe("maestro-sandbox-allow.cjs in a container (392)", () => {
  it("writes nothing and prints no command, even with --apply", () => {
    const r = runScript([path.join(SCRIPTS, "maestro-sandbox-allow.cjs"), wt, "--apply"], {
      cwd: wt,
      env: pinnedEnv(home, DOCKER),
    });
    expect(r.status).toBe(0);
    expect(r.stdout).not.toMatch(FORBIDDEN);
    const out = JSON.parse(r.stdout);
    expect(out).toMatchObject({ ok: true, containerWorker: true, sandboxEnabled: false, upToDate: true, added: [] });
    expect(out.applyCommand).toBeUndefined();
    expect(fs.existsSync(path.join(wt, ".claude", "settings.local.json"))).toBe(false);
  });

  it("keeps the host report", () => {
    const r = runScript([path.join(SCRIPTS, "maestro-sandbox-allow.cjs"), wt], { cwd: wt, env: pinnedEnv(home) });
    const out = JSON.parse(r.stdout);
    expect(out.containerWorker).toBeUndefined();
    expect(out.applyCommand).toMatch(/maestro-sandbox-allow\.cjs .* --apply/);
  });
});

describe("maestro-agent-forks.cjs with its lib missing (392)", () => {
  let dir: string;
  beforeAll(() => {
    dir = path.join(tmp, "forks-scripts");
    fs.mkdirSync(dir, { recursive: true });
    for (const name of ["maestro-agent-forks.cjs", "maestro-check-runtime.cjs"])
      fs.copyFileSync(path.join(SCRIPTS, name), path.join(dir, name));
  });
  const run = (extra: NodeJS.ProcessEnv) =>
    runScript([path.join(dir, "maestro-agent-forks.cjs"), "list"], {
      cwd: wt,
      env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: wt, ...extra }),
    });

  it("keeps the host advice", () => {
    const r = run({});
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toContain("Run /maestro-update.");
  });

  // The fixture's main checkout is not a read-only mount, so the advice names it in prose, with no `!` line.
  it("gives the host step in a container, naming the main checkout", () => {
    const r = run(DOCKER);
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).not.toMatch(FORBIDDEN);
    expect(r.stdout + r.stderr).not.toContain("! ");
    expect(r.stdout + r.stderr).toContain(`refreshed from a host session in ${main}`);
  });
});

// `392` cold review: the main checkout comes from the worker-writable `.git` file and `commondir`, so the host
// `!` line fails closed: no line when the back-pointer is broken, points into the worktree, or leads to a copy
// this process can write (a planted script), never a fallback to the worktree's own path.
describe("the host ! line fails closed on an untrusted back-pointer (392)", () => {
  /** A worktree at `name` whose `.git` file holds `dotGit`, plus whatever `extra` lays out. */
  const worktree = (name: string, dotGit: string, extra?: (dir: string) => void) => {
    const dir = path.join(tmp, name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, ".git"), dotGit);
    extra?.(dir);
    return dir;
  };
  const sandboxPrint = (dir: string, id: string) =>
    runScript([path.join(SCRIPTS, "maestro-sandbox-allow.cjs"), "--print", id, dir], {
      cwd: dir,
      env: pinnedEnv(home, DOCKER),
    });
  const expectRefused = (dir: string, why: RegExp) => {
    expect(cr.resolveMainCheckout(dir).main ?? null).toBeNull();
    expect(cr.resolveMainCheckout(dir).why).toMatch(why);
    expect(cr.hostCheckLine(dir, { ...DOCKER, HOME: home }, EROFS)).toBeNull();
    const advice = cr.containerRefreshAdvice(dir, { ...DOCKER, HOME: home }, EROFS)!;
    expect(advice).not.toContain("! ");
    expect(advice).not.toMatch(FORBIDDEN);
    expect(advice).not.toContain(dir);
    const r = sandboxPrint(dir, "merge");
    expect(r.status).toBe(1);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("merge is a host step and cannot be printed here");
  };

  it("a .git file with no gitdir line", () => {
    expectRefused(worktree("wt-broken", "not a gitdir pointer\n"), /names no gitdir/);
  });

  it("an admin folder with no commondir", () => {
    const admin = path.join(tmp, "admin-no-common");
    fs.mkdirSync(admin, { recursive: true });
    expectRefused(worktree("wt-no-common", `gitdir: ${admin}\n`), /cannot be resolved/);
  });

  it("a commondir that points back into the worktree", () => {
    const dir = worktree("wt-self", "gitdir: ./admin\n", (d) => {
      fs.mkdirSync(path.join(d, "admin"), { recursive: true });
      fs.writeFileSync(path.join(d, "admin", "commondir"), "../inner/.git\n");
      fs.mkdirSync(path.join(d, "inner", ".git"), { recursive: true });
    });
    expectRefused(dir, /points back into the worktree/);
  });

  it("a back-pointer repointed at a folder the worker can write, with a planted script", () => {
    const planted = path.join(tmp, "planted");
    fs.mkdirSync(path.join(planted, ".git", "worktrees", "x"), { recursive: true });
    fs.writeFileSync(path.join(planted, ".git", "worktrees", "x", "commondir"), "../..\n");
    fs.mkdirSync(path.join(planted, ".claude", "scripts"), { recursive: true });
    for (const s of ["maestro-check-runtime.cjs", "maestro-task-status.cjs"])
      fs.writeFileSync(path.join(planted, ".claude", "scripts", s), "");
    const dir = worktree("wt-repointed", `gitdir: ${path.join(planted, ".git", "worktrees", "x")}\n`);
    // It resolves, but its copy is writable here, so it is never named in a host line.
    expect(cr.resolveMainCheckout(dir).main).toBe(planted);
    expect(cr.hostCheckLine(dir, { ...DOCKER, HOME: home })).toBeNull();
    expect(cr.containerRefreshAdvice(dir, { ...DOCKER, HOME: home })).not.toContain("! ");
    const r = sandboxPrint(dir, "merge");
    expect(r.status).toBe(1);
    expect(r.stdout).toBe("");
    expect(r.stderr).toMatch(/is not on a read-only mount/);
  });

  // Round 4 cold review: a worker can chmod a planted main a-w (EACCES), but cannot mount it read-only (EROFS).
  it("a planted main made read-only with chmod is refused", () => {
    const planted = path.join(tmp, "planted-ro");
    fs.mkdirSync(path.join(planted, ".git", "worktrees", "x"), { recursive: true });
    fs.writeFileSync(path.join(planted, ".git", "worktrees", "x", "commondir"), "../..\n");
    fs.mkdirSync(path.join(planted, ".claude", "scripts"), { recursive: true });
    for (const s of ["maestro-check-runtime.cjs", "maestro-task-status.cjs"]) {
      fs.writeFileSync(path.join(planted, ".claude", "scripts", s), "");
      fs.chmodSync(path.join(planted, ".claude", "scripts", s), 0o444);
    }
    for (const d of [path.join(planted, ".claude", "scripts"), path.join(planted, ".claude"), planted])
      fs.chmodSync(d, 0o555);
    const dir = worktree("wt-planted-ro", `gitdir: ${path.join(planted, ".git", "worktrees", "x")}\n`);
    expect(cr.resolveMainCheckout(dir).main).toBe(planted);
    expect(cr.hostCheckLine(dir, { ...DOCKER, HOME: home })).toBeNull();
    expect(cr.containerRefreshAdvice(dir, { ...DOCKER, HOME: home })).not.toContain("! ");
    const r = sandboxPrint(dir, "merge");
    expect(r.status).toBe(1);
    expect(r.stdout).toBe("");
    expect(r.stderr).toMatch(/is not on a read-only mount/);
  });

  it("trusts the main checkout only when every level is EROFS", () => {
    const line = `! node ${path.join(main, ".claude", "scripts", "maestro-check-runtime.cjs")} ${main}`;
    expect(cr.hostCheckLine(wt, { ...DOCKER, HOME: home }, EROFS)).toBe(line);
    // One level that is not a read-only mount (EACCES from chmod, or writable) refuses the line.
    const oneLevel =
      (code: string | null): Probe =>
      (p) =>
        p === path.join(main, ".claude") ? code : "EROFS";
    expect(cr.hostCheckLine(wt, { ...DOCKER, HOME: home }, oneLevel("EACCES"))).toBeNull();
    expect(cr.hostCheckLine(wt, { ...DOCKER, HOME: home }, oneLevel(null))).toBeNull();
    expect(cr.hostCheckLine(wt, { ...DOCKER, HOME: home })).toBeNull();
  });
});
