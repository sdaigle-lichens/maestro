// 388: a Docker worker's host merge with a differing local file runs as one sandbox-exempt docker-merge command:
// merge-plan prints one docker-merge --set-aside step, and the command stashes the set-aside paths (hooks and
// fsmonitor off), merges, and restores them, or keeps the named stash on a restore conflict. Real git repos and
// worktrees under os.tmpdir(), the REAL installed maestro-task-status.cjs, HOME pinned. Nothing is mocked.
// The file runs every script in a spawned node process (MAESTRO_TEST_SPAWN=1), so the exit code is the real one.

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addWorker, createEpic, recordTestRecord, type WorkerLaunchSettings } from "../../src/core/epics.js";
import { projectKeyFor } from "../../src/core/manager-approval.js";
import { launchesDir, writeLaunchRecord } from "../../src/core/merge-trust.js";
import { protectedCommandFor } from "../../src/core/protected-plugin.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";
import { skipInSandbox } from "../helpers/sandbox-skip.js";

// 420: skipped only where it breaks, with this reason (.claude/rules/sandbox-skipped-tests.md).
const IN_SANDBOX = skipInSandbox("the sandbox does not let it make the XDG_RUNTIME_DIR folder in /var/tmp");

const TASK_STATUS = path.join(PLUGIN_ROOT, "scripts", "maestro-task-status.cjs");
const TASK = "001-a.md";
const BRANCH = "task-001";
const STASH = "maestro-merge-task-001";
const GIT_ID = ["-c", "user.name=qa", "-c", "user.email=qa@example.invalid"];
const DOCKER: WorkerLaunchSettings = { runtime: "docker", manager_approval: false };
const STEP = /^STEP (\d+) (\S+)( SANDBOX-BLOCKED)?( SEPARATE)?: (.*)$/;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", [...GIT_ID, ...args], { cwd, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" }).trim();
const write = (root: string, rel: string, content: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), content);
};
const read = (root: string, rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const out = (r: { stdout?: string | null; stderr?: string | null }) => `${r.stdout ?? ""}${r.stderr ?? ""}`;

let savedSpawn: string | undefined;
beforeAll(() => {
  savedSpawn = process.env.MAESTRO_TEST_SPAWN;
  process.env.MAESTRO_TEST_SPAWN = "1";
});
afterAll(() => {
  if (savedSpawn === undefined) delete process.env.MAESTRO_TEST_SPAWN;
  else process.env.MAESTRO_TEST_SPAWN = savedSpawn;
});

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

interface Fixture {
  base: string;
  root: string;
  home: string;
  env: NodeJS.ProcessEnv;
}

/**
 * A repo with task 001 on task-001 (its own worktree), the branch's edits committed. A Docker worker's task with a
 * green test record for its commit (`host: true` makes it a host task instead). `exclusion` commits the pinned
 * docker-merge exclusion into the project's settings, so the sandbox exclusion is in effect.
 */
function repo(
  branchEdits: Record<string, string>,
  opts: { exclusion?: boolean; host?: boolean; tracked?: Record<string, string> } = {}
): Fixture {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dm388-")));
  dirs.push(base);
  const home = path.join(base, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  recordInstalledPlugin(home);
  const root = path.join(base, "repo");
  fs.mkdirSync(root);
  git(root, "init", "-q", "-b", "main");
  git(root, "config", "user.email", "t@t");
  git(root, "config", "user.name", "t");
  write(root, "app.txt", "one\ntwo\nthree\n");
  for (const [rel, content] of Object.entries(opts.tracked ?? {})) write(root, rel, content);
  write(root, `.claude/maestro-tasks/${TASK}`, "# task\n");
  write(root, ".claude/maestro-tasks/status.json", JSON.stringify({ [TASK]: { status: "done" } }));
  const env = pinnedEnv(home, {
    MAESTRO_LAUNCHES_DIR: path.join(home, "launches"),
    MAESTRO_APPROVALS_DIR: path.join(home, "approvals"),
    CLAUDE_PROJECT_DIR: root,
  });
  if (opts.exclusion) {
    const exclusion = protectedCommandFor(root, "docker-merge", "", { env }).replace(/^! /, "");
    write(root, ".claude/settings.local.json", JSON.stringify({ sandbox: { excludedCommands: [`${exclusion} *`] } }));
  }
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "init");
  git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  const wt = path.join(base, "wt");
  git(root, "worktree", "add", "-q", "-b", BRANCH, wt, "main");
  for (const [rel, content] of Object.entries(branchEdits)) write(wt, rel, content);
  git(wt, "add", "-A");
  git(wt, "commit", "-q", "-m", "work");
  if (!opts.host) {
    createEpic(root, "e1");
    addWorker(root, "e1", "w1", TASK, undefined, DOCKER);
    writeLaunchRecord(launchesDir(home, env), projectKeyFor(root), TASK, "docker");
    recordTestRecord(root, "e1", TASK, {
      commit: git(root, "rev-parse", BRANCH),
      base: git(root, "rev-parse", "main"),
      result: "green",
      at: new Date().toISOString(),
    });
  }
  return { base, root, home, env };
}

const CLEAN = { "app.txt": "ONE\ntwo\nthree\n" }; // the branch changes line 1
const CONFLICT = { "app.txt": "one\ntwo\n3-branch\n" }; // the branch changes line 3 as the local edit does
const localEdit = (f: Fixture) => write(f.root, "app.txt", "one\ntwo\nTHREE\n"); // local change, line 3

const script = (f: Fixture, args: string[]) =>
  runScript([TASK_STATUS, "--project", f.root, ...args], { cwd: f.root, encoding: "utf8", env: f.env });
const plan = (f: Fixture) => {
  const r = script(f, ["merge-plan", TASK]);
  const lines = out(r).split("\n");
  const steps = lines.flatMap((l) => {
    const m = STEP.exec(l);
    return m ? [{ kind: m[2]!, blocked: !!m[3], separate: !!m[4], command: m[5]! }] : [];
  });
  return { r, lines, steps };
};
const stashList = (root: string) => git(root, "stash", "list");

describe("merge-plan prints one exempt command for a Docker worker's set-aside (388)", () => {
  it("with the exclusion in effect: one SEPARATE docker-merge --set-aside step, no git step around it", () => {
    const f = repo(CLEAN, { exclusion: true });
    localEdit(f);
    const p = plan(f);
    expect(out(p.r)).toContain("SET-ASIDE app.txt");
    expect(p.steps.map((s) => s.kind)).toEqual(["merge"]);
    const [merge] = p.steps;
    expect(merge!.separate).toBe(true);
    expect(merge!.command).toMatch(/ docker-merge '?001-a\.md'? --set-aside '?app\.txt'?$/);
    expect(p.lines.some((l) => /^STEP .*(git |stash)/.test(l))).toBe(false);
    expect(p.steps.some((s) => s.kind === "set-aside" || s.kind === "restore-stash")).toBe(false);
  });

  it("without the exclusion (the ! form): the set-aside and restore stay separate steps, as before", () => {
    const f = repo(CLEAN);
    localEdit(f);
    const p = plan(f);
    expect(p.steps.map((s) => s.kind)).toEqual(["set-aside", "merge", "restore-stash"]);
    expect(p.steps.some((s) => s.command.includes("--set-aside"))).toBe(false);
  });

  it("a host task keeps the separate set-aside and restore steps (the host merge is not excluded)", () => {
    const f = repo(CLEAN, { host: true });
    localEdit(f);
    const p = plan(f);
    expect(p.steps.map((s) => s.kind)).toEqual(["set-aside", "merge", "restore-stash"]);
  });
});

describe("docker-merge --set-aside sets aside, merges and restores in one command (388)", () => {
  it("a clean merge restores the set-aside file with its local content, and leaves no stash", () => {
    const f = repo(CLEAN, { exclusion: true });
    localEdit(f);
    const r = script(f, ["--project", f.root, "docker-merge", TASK, "--set-aside", "app.txt"].slice(2));
    const text = out(r);
    expect(r.status, text).toBe(0);
    expect(text).toContain(`set aside app.txt in stash ${STASH}; it is restored after the merge`);
    const last = (r.stdout ?? "").trimEnd().split("\n").at(-1);
    expect(last).toBe(`Maestro tasks: restored the set-aside changes from stash ${STASH}.`);
    expect(read(f.root, "app.txt")).toBe("ONE\ntwo\nTHREE\n");
    expect(stashList(f.root)).toBe("");
    expect(git(f.root, "show", "main:app.txt")).toBe("ONE\ntwo\nthree");
  });

  it("a restore conflict keeps the named stash, says so with today's message, and exits 1", () => {
    const f = repo(CONFLICT, { exclusion: true });
    localEdit(f);
    const r = script(f, ["docker-merge", TASK, "--set-aside", "app.txt"]);
    const text = out(r);
    expect(r.status, text).toBe(1);
    const last = (r.stdout ?? "").trimEnd().split("\n").at(-1)!;
    expect(last).toContain(`Maestro tasks: restoring the set-aside changes conflicted (`);
    expect(last).toContain(`git keeps them in stash ${STASH} (stash@{0}): see \`git -C '${f.root}' stash list\`.`);
    expect(last).toContain("Name it to the user and stop; never drop it.");
    expect(stashList(f.root)).toContain(STASH);
    // the merge landed: the branch's line is on main
    expect(git(f.root, "show", "main:app.txt")).toBe("one\ntwo\n3-branch");
  });

  it("a second set-aside while that stash is still kept is refused, and the stash is untouched", () => {
    const f = repo(CONFLICT, { exclusion: true });
    localEdit(f);
    expect(script(f, ["docker-merge", TASK, "--set-aside", "app.txt"]).status).toBe(1);
    const kept = stashList(f.root);
    expect(kept).toContain(STASH);
    write(f.root, "app.txt", "one\ntwo\nAGAIN\n");
    const r = script(f, ["docker-merge", TASK, "--set-aside", "app.txt"]);
    const text = out(r);
    expect(r.status, text).toBe(1);
    expect(text).toContain("merge REFUSED");
    expect(text).toContain(`a stash named ${STASH} from an earlier merge is still kept (stash@{0})`);
    expect(text).toMatch(/`git -C '[^']+' stash apply [0-9a-f]{40}` \(stash@\{0\}\)/);
    expect(stashList(f.root)).toBe(kept);
    expect(read(f.root, "app.txt")).toBe("one\ntwo\nAGAIN\n");
  });

  it("paths that differ from the plan's SET-ASIDE list are refused: no stash, main unchanged", () => {
    const f = repo(CLEAN, { exclusion: true });
    localEdit(f);
    const before = git(f.root, "rev-parse", "main");
    const r = script(f, ["docker-merge", TASK, "--set-aside", "zzz.txt"]);
    const text = out(r);
    expect(r.status, text).toBe(1);
    expect(text).toContain("merge REFUSED");
    expect(text).toContain("the paths given to set aside (zzz.txt) are not the ones merge-plan finds now (app.txt)");
    expect(text).toContain("Next: run merge-plan again and run the merge command it prints.");
    expect(stashList(f.root)).toBe("");
    expect(git(f.root, "rev-parse", "main")).toBe(before);
    expect(read(f.root, "app.txt")).toBe("one\ntwo\nTHREE\n");
  });

  it("--set-aside with no path is refused when nothing is to be set aside", () => {
    const f = repo(CLEAN, { exclusion: true });
    const before = git(f.root, "rev-parse", "main");
    const r = script(f, ["docker-merge", TASK, "--set-aside"]);
    const text = out(r);
    expect(r.status, text).toBe(1);
    expect(text).toContain("the paths given to set aside (none) are not the ones merge-plan finds now (none)");
    expect(stashList(f.root)).toBe("");
    expect(git(f.root, "rev-parse", "main")).toBe(before);
  });

  it("a docker-merge with a config.lock placeholder present still merges: no git step here writes .git/config", () => {
    const f = repo(CLEAN, { exclusion: true });
    localEdit(f);
    const lock = path.join(f.root, ".git", "config.lock");
    fs.writeFileSync(lock, "");
    fs.chmodSync(lock, 0o444);
    const r = script(f, ["docker-merge", TASK, "--set-aside", "app.txt"]);
    expect(r.status, out(r)).toBe(0);
    expect(git(f.root, "show", "main:app.txt")).toBe("ONE\ntwo\nthree");
    expect(fs.existsSync(lock)).toBe(true);
  });
});

describe("the exempt stash steps run with hooks and fsmonitor off (388)", () => {
  it("a control git status fires the repo's fsmonitor and hooks; the docker-merge --set-aside run fires neither", () => {
    const f = repo(CLEAN, { exclusion: true });
    localEdit(f);
    const marker = path.join(f.base, "marker.txt");
    const hooks = path.join(f.base, "hooks");
    fs.mkdirSync(hooks);
    for (const name of [
      "pre-commit",
      "post-merge",
      "post-checkout",
      "post-commit",
      "pre-merge-commit",
      "reference-transaction",
    ]) {
      fs.writeFileSync(path.join(hooks, name), `#!/bin/sh\necho ${name} >> '${marker}'\n`);
      fs.chmodSync(path.join(hooks, name), 0o755);
    }
    const fsmonitor = path.join(f.base, "fsmonitor.sh");
    fs.writeFileSync(fsmonitor, `#!/bin/sh\necho fsmonitor >> '${marker}'\nexit 0\n`);
    fs.chmodSync(fsmonitor, 0o755);
    git(f.root, "config", "core.hooksPath", hooks);
    git(f.root, "config", "core.fsmonitor", fsmonitor);

    // control: a plain git status on this repo runs the fsmonitor, so the marker proves the wiring works
    execFileSync("git", ["status", "--porcelain"], { cwd: f.root, stdio: ["ignore", "pipe", "pipe"] });
    expect(fs.existsSync(marker)).toBe(true);
    fs.rmSync(marker);

    const r = script(f, ["docker-merge", TASK, "--set-aside", "app.txt"]);
    expect(r.status, out(r)).toBe(0);
    expect(read(f.root, "app.txt")).toBe("ONE\ntwo\nTHREE\n");
    expect(fs.existsSync(marker), fs.existsSync(marker) ? fs.readFileSync(marker, "utf8") : "").toBe(false);
  });
});

// round 3 (388): the set-aside's stash push, the restore's stash lookup and the lock gate's branches that were
// uncovered. A PATH wrapper around the real git stands in for the one race each case needs (a push that saves
// nothing, a second stash with the same name, a stash dropped by another session during the merge). The wrapper
// only changes the calls it names; every other git call is the real one.
const REAL = "/usr/bin/git";
const WRAP = `#!/bin/sh
REAL='${REAL}'
pushcall=0
prev=""
for a in "$@"; do
  if [ "$prev" = stash ] && [ "$a" = push ]; then pushcall=1; fi
  prev="$a"
done
if [ "$pushcall" = 1 ] && [ -n "$QA_NOOP_PUSH" ]; then exit 0; fi
if [ "$pushcall" = 1 ] && [ -n "$QA_PUSH_MARK" ]; then "$REAL" "$@" || exit $?; : > "$QA_PUSH_MARK"; exit 0; fi
if [ "$pushcall" = 1 ] && [ -n "$QA_DUP_PUSH" ]; then
  "$REAL" "$@" || exit $?
  printf 'o2\\n' > "$QA_DUP_PUSH/other.txt"
  "$REAL" stash push -q -m "\${QA_DUP_NAME:-maestro-merge-task-001}" -- other.txt || exit $?
  exit 0
fi
if [ -n "$QA_PUSH_MARK" ] && [ -f "$QA_PUSH_MARK" ]; then
  for a in "$@"; do
    case "$a" in --grep-reflog=*) echo "fatal: simulated stash list failure" >&2; exit 1;; esac
  done
fi
for a in "$@"; do
  if [ "$a" = merge ] && [ -n "$QA_DROP_ON_MERGE" ]; then "$REAL" stash drop -q >/dev/null 2>&1; fi
done
exec "$REAL" "$@"
`;

function scriptWith(f: Fixture, args: string[], extra: Record<string, string> = {}) {
  const wrapDir = path.join(f.base, "wrap");
  fs.mkdirSync(wrapDir, { recursive: true });
  fs.writeFileSync(path.join(wrapDir, "git"), WRAP);
  fs.chmodSync(path.join(wrapDir, "git"), 0o755);
  return runScript([TASK_STATUS, "--project", f.root, ...args], {
    cwd: f.root,
    encoding: "utf8",
    env: { ...f.env, ...extra, PATH: `${wrapDir}:${process.env.PATH}` },
  });
}
const SETASIDE = ["docker-merge", TASK, "--set-aside", "app.txt"];

describe("set-aside refuses when its push makes no stash, and touches nothing else (388)", () => {
  it("the push saved nothing: refused with the no-stash reason, main unmerged, the unrelated stash and the file untouched", () => {
    const f = repo(CLEAN, { exclusion: true, tracked: { "other.txt": "o\n" } });
    write(f.root, "other.txt", "o2\n");
    git(f.root, "stash", "push", "-q", "-m", "unrelated", "--", "other.txt");
    localEdit(f);
    const before = stashList(f.root);
    const main = git(f.root, "rev-parse", "main");
    const r = scriptWith(f, SETASIDE, { QA_NOOP_PUSH: "1" });
    const text = out(r);
    expect(r.status, text).toBe(1);
    expect(text).toContain("merge REFUSED");
    expect(text).toContain(
      "setting aside app.txt made no stash named maestro-merge-task-001 (the paths no longer differ)"
    );
    expect(text).toContain("Next: run merge-plan again and run the merge command it prints.");
    expect(text).not.toContain("restored the set-aside");
    expect(stashList(f.root)).toBe(before);
    expect(git(f.root, "rev-parse", "main")).toBe(main);
    expect(read(f.root, "app.txt")).toBe("one\ntwo\nTHREE\n");
  });
});

describe("restore when the set-aside stash entry is gone from the list (388)", () => {
  it("prints the NOT restored line with the commit to apply, exits 1, and that commit still holds the local edit", () => {
    const f = repo(CLEAN, { exclusion: true });
    localEdit(f);
    const r = scriptWith(f, SETASIDE, { QA_DROP_ON_MERGE: "1" });
    const text = out(r);
    expect(r.status, text).toBe(1);
    const line = (r.stdout ?? "").trimEnd().split("\n").at(-1)!;
    expect(line).toContain(
      "Maestro tasks: the set-aside changes were NOT restored: no entry in the stash list is their stash commit"
    );
    const sha = /stash commit ([0-9a-f]{40}) \(maestro-merge-task-001\)/.exec(line)?.[1];
    expect(sha, line).toBeTruthy();
    expect(line).toContain(`\`git -C '${f.root}' stash apply ${sha}\` puts them back.`);
    expect(line).toContain("Name it to the user and stop; never drop it.");
    expect(stashList(f.root)).toBe("");
    expect(git(f.root, "show", `${sha}:app.txt`)).toBe("one\ntwo\nTHREE");
    expect(git(f.root, "show", "main:app.txt")).toBe("ONE\ntwo\nthree");
  });
});

describe("a second stash with the same name made by the push is refused, and neither is dropped (388)", () => {
  it("names both commits, refuses, and keeps both stash entries", () => {
    const f = repo(CLEAN, { exclusion: true, tracked: { "other.txt": "o\n" } });
    localEdit(f);
    const r = scriptWith(f, SETASIDE, { QA_DUP_PUSH: f.root });
    const text = out(r);
    expect(r.status, text).toBe(1);
    expect(text).toContain("merge REFUSED");
    expect(text).toContain("setting aside app.txt made more than one stash named maestro-merge-task-001 (");
    const kept = git(f.root, "stash", "list", "--format=%gd %H", `--grep-reflog=${STASH}`).split("\n");
    expect(kept).toHaveLength(2);
    // q060: each kept entry is named with the exact command that restores the user's files
    for (const line of kept) {
      const [ref, sha] = line.split(" ");
      expect(text).toContain(`\`git -C '${f.root}' stash apply ${sha}\` (${ref})`);
    }
    expect(text).toContain("they are never dropped");
    expect(git(f.root, "stash", "list", "--format=%gd %H", `--grep-reflog=${STASH}`).split("\n")).toEqual(kept);
    const shas = kept.map((l) => l.split(" ")[1]!);
    // the first stash holds the local edit; the second holds other.txt. Neither was dropped or applied.
    expect(git(f.root, "show", `${shas[1]}:app.txt`)).toBe("one\ntwo\nTHREE");
    expect(git(f.root, "show", `${shas[0]}:other.txt`)).toBe("o2");
  });
});

describe("the exempt run keeps the separate set-aside step when the base moved under the branch (388)", () => {
  IN_SANDBOX(
    "merge-plan with a conflicting merge into the base prints SET-ASIDE, merge and restore as separate steps",
    () => {
      const f = repo(CLEAN, { exclusion: true });
      write(f.root, "app.txt", "ONE-main\ntwo\nthree\n");
      git(f.root, "add", "-A");
      git(f.root, "commit", "-q", "-m", "main moves line 1");
      write(f.root, "app.txt", "ONE-main\ntwo\nTHREE\n");
      const xdg = fs.mkdtempSync("/var/tmp/maestro-388-xdg-");
      dirs.push(xdg);
      fs.chmodSync(xdg, 0o700);
      const text = out(scriptWith(f, ["merge-plan", TASK], { XDG_RUNTIME_DIR: xdg }));
      const steps = text.split("\n").flatMap((l) => {
        const m = STEP.exec(l);
        return m ? [{ kind: m[2]!, command: m[5]! }] : [];
      });
      // the base moved under the branch and the merge conflicts: the preview's own count, not the fold, decides
      expect(text).toContain("BEHIND 1 main merges=conflicts");
      expect(text).toContain("CONFLICT app.txt");
      expect(steps.map((s) => s.kind)).toEqual(["set-aside"]);
      expect(steps[0]!.command).toBe(`git -C ${f.root} stash push -m ${STASH} -- app.txt`);
      expect(text).not.toContain("docker-merge");
      expect(text).not.toContain("--set-aside");
    }
  );
});

describe("a set-aside refused before its push names every kept stash and its restore command (388, q060)", () => {
  it("two kept entries with the name: each is named with its stash apply command, and both stay", () => {
    const f = repo(CLEAN, { exclusion: true });
    localEdit(f);
    git(f.root, "stash", "push", "-q", "-m", STASH, "--", "app.txt");
    write(f.root, "app.txt", "one\ntwo\nAGAIN\n");
    git(f.root, "stash", "push", "-q", "-m", STASH, "--", "app.txt");
    const kept = git(f.root, "stash", "list", "--format=%gd %H", `--grep-reflog=${STASH}`).split("\n");
    expect(kept).toHaveLength(2);
    localEdit(f);
    const r = script(f, SETASIDE);
    const text = out(r);
    expect(r.status, text).toBe(1);
    expect(text).toContain("merge REFUSED");
    for (const line of kept) {
      const [ref, sha] = line.split(" ");
      expect(text).toContain(`\`git -C '${f.root}' stash apply ${sha}\` (${ref})`);
    }
    expect(text).toContain("they are never dropped");
    expect(git(f.root, "stash", "list", "--format=%gd %H", `--grep-reflog=${STASH}`).split("\n")).toEqual(kept);
  });
});

describe("a stash list that fails after the push is refused with the stash and its commands, and nothing is dropped (388, q060)", () => {
  it("exit 1 with the stash name, the list and apply commands; the entry is still there; main not merged", () => {
    const f = repo(CLEAN, { exclusion: true });
    localEdit(f);
    const main = git(f.root, "rev-parse", "main");
    const r = scriptWith(f, SETASIDE, { QA_PUSH_MARK: path.join(f.base, "pushed") });
    const text = out(r);
    expect(r.status, text).toBe(1);
    expect(text).toContain("merge REFUSED");
    expect(text).toContain(
      `setting aside app.txt in stash ${STASH}: git stashed them but could not list the stashes to check the entry (fatal: simulated stash list failure)`
    );
    expect(text).toContain("stash list --format='%gd %H %gs'");
    expect(text).toContain("stash apply <its commit>");
    expect(text).toContain("it is never dropped");
    expect(stashList(f.root)).toContain(STASH);
    expect(git(f.root, "rev-parse", "main")).toBe(main);
  });
});

describe("two or more earlier kept stashes are all named before a push (388, q060 round 6)", () => {
  it("three kept entries: each named with its stash apply command, nothing pushed, nothing dropped", () => {
    const f = repo(CLEAN, { exclusion: true });
    for (const edit of ["one\ntwo\nA1\n", "one\ntwo\nA2\n", "one\ntwo\nA3\n"]) {
      write(f.root, "app.txt", edit);
      git(f.root, "stash", "push", "-q", "-m", STASH, "--", "app.txt");
    }
    localEdit(f);
    const kept = git(f.root, "stash", "list", "--format=%gd %H", `--grep-reflog=${STASH}`).split("\n");
    expect(kept).toHaveLength(3);
    const main = git(f.root, "rev-parse", "main");
    const r = script(f, SETASIDE);
    const text = out(r);
    expect(r.status, text).toBe(1);
    expect(text).toContain("merge REFUSED");
    expect(text).toContain(
      `a stash named ${STASH} from an earlier merge is still kept (stash@{0}, stash@{1}, stash@{2})`
    );
    for (const line of kept) {
      const [ref, sha] = line.split(" ");
      expect(text).toContain(`\`git -C '${f.root}' stash apply ${sha}\` (${ref})`);
    }
    expect(text).toContain("they are never dropped");
    expect(git(f.root, "stash", "list", "--format=%gd %H", `--grep-reflog=${STASH}`).split("\n")).toEqual(kept);
    expect(read(f.root, "app.txt")).toBe("one\ntwo\nTHREE\n");
    expect(git(f.root, "rev-parse", "main")).toBe(main);
  });
});

describe("an unrelated stash whose name only starts with this branch's stash name (388, round 6 probe)", () => {
  it("a kept maestro-merge-task-0010 does not stop a set-aside for task-001: the merge proceeds", () => {
    const f = repo(CLEAN, { exclusion: true, tracked: { "other.txt": "o\n" } });
    write(f.root, "other.txt", "o2\n");
    git(f.root, "stash", "push", "-q", "-m", "maestro-merge-task-0010", "--", "other.txt");
    const unrelated = git(f.root, "stash", "list", "--format=%H");
    localEdit(f);
    const r = script(f, SETASIDE);
    const text = out(r);
    expect(text).not.toContain("still kept");
    expect(text).not.toContain("maestro-merge-task-0010");
    expect(r.status, text).toBe(0);
    expect(git(f.root, "show", "main:app.txt")).toBe("ONE\ntwo\nthree");
    expect(git(f.root, "stash", "list", "--format=%H")).toBe(unrelated);
  });
});

describe("a stash whose message only contains this name is not this task's stash (388, round 7)", () => {
  it("before the push: a kept 'wip maestro-merge-task-001' does not refuse the set-aside; it is left as it was", () => {
    const f = repo(CLEAN, { exclusion: true, tracked: { "other.txt": "o\n" } });
    write(f.root, "other.txt", "o2\n");
    git(f.root, "stash", "push", "-q", "-m", "wip maestro-merge-task-001", "--", "other.txt");
    const before = git(f.root, "stash", "list", "--format=%H");
    localEdit(f);
    const r = script(f, SETASIDE);
    const text = out(r);
    expect(text).not.toContain("still kept");
    expect(r.status, text).toBe(0);
    expect(git(f.root, "show", "main:app.txt")).toBe("ONE\ntwo\nthree");
    expect(read(f.root, "app.txt")).toBe("ONE\ntwo\nTHREE\n");
    expect(git(f.root, "stash", "list", "--format=%H")).toBe(before);
  });

  it("after the push: a longer-named stash created by the same moment is not counted, so the set-aside completes and restores", () => {
    const f = repo(CLEAN, { exclusion: true, tracked: { "other.txt": "o\n" } });
    localEdit(f);
    const r = scriptWith(f, SETASIDE, { QA_DUP_PUSH: f.root, QA_DUP_NAME: "maestro-merge-task-0010" });
    const text = out(r);
    expect(r.status, text).toBe(0);
    expect((r.stdout ?? "").trimEnd().split("\n").at(-1)).toBe(
      `Maestro tasks: restored the set-aside changes from stash ${STASH}.`
    );
    expect(read(f.root, "app.txt")).toBe("ONE\ntwo\nTHREE\n");
    const left = git(f.root, "stash", "list", "--format=%gs");
    expect(left).toContain("maestro-merge-task-0010");
    expect(left).not.toMatch(/: maestro-merge-task-001$/m);
  });
});

describe("the printed restore-stash command pops only the exact entry (388, round 7)", () => {
  it("with a longer-named stash on top, the command from merge-plan pops the task's own entry and leaves the other", () => {
    const f = repo(CLEAN, { host: true, tracked: { "other.txt": "o\n" } });
    localEdit(f);
    const restore = plan(f).steps.find((s) => s.kind === "restore-stash");
    expect(restore, "merge-plan prints a restore-stash step").toBeTruthy();
    // the set-aside the user's run made, then a longer-named stash on top of it
    git(f.root, "stash", "push", "-q", "-m", STASH, "--", "app.txt");
    write(f.root, "other.txt", "o2\n");
    git(f.root, "stash", "push", "-q", "-m", "maestro-merge-task-0010", "--", "other.txt");
    const r = execFileSync("sh", ["-c", restore!.command], {
      cwd: f.root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    expect(r).toBeDefined();
    expect(read(f.root, "app.txt")).toBe("one\ntwo\nTHREE\n");
    const left = git(f.root, "stash", "list", "--format=%gs");
    expect(left).toBe("On main: maestro-merge-task-0010");
  });
});
