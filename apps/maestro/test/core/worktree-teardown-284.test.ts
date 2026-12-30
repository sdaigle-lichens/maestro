// `284`: the project's `landing.worktree_teardown` runs before Maestro removes a task worktree. The pure parts
// in-process; `merge`, `mark-merged` and `finish-worker` through the REAL installed scripts against real git
// repositories and worktrees. Nothing is mocked. The last block records what real git does with
// `branch -d` when `.git/config` cannot be written.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { resolveLandingSettings } from "../../src/core/landing.js";
import {
  runProjectCommand,
  tearDownWorktree,
  teardownCommandFor,
  teardownConfigRef,
  teardownRerun,
  trustedTeardownCommand,
} from "../../src/core/worktree-teardown.js";
import type { GitRunner } from "../../src/core/worktree-footprint.js";
import { teardownRunFiles } from "../../src/core/teardown-run-files.js";
import { recordTestRecord } from "../../src/core/epics.js";
import { launchesDir, writeLaunchRecord } from "../../src/core/merge-trust.js";
import { projectKeyFor } from "../../src/core/manager-approval.js";
import { defaultish } from "./fixtures/configs.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const TASK = "001-a.md";

// ------------------------------------------------------------------------------- the pure parts

describe("landing.worktree_teardown: the settings reader (284)", () => {
  const read = (value: unknown) => resolveLandingSettings({ landing: { worktree_teardown: value } }).worktreeTeardown;
  it("returns a string value, and none for an absent, empty or non-string one", () => {
    expect(read("just _worktree-teardown {path}")).toBe("just _worktree-teardown {path}");
    expect(resolveLandingSettings({ landing: {} }).worktreeTeardown).toBeNull();
    for (const bad of [undefined, "", "   ", 5, true, null, ["just x"], { command: "x" }]) expect(read(bad)).toBeNull();
  });
});

describe("the teardown command's words (284)", () => {
  it("replaces every {path}, quoting a path the shell would split, and never reads $ patterns in it", () => {
    expect(teardownCommandFor("x {path} {path}", "/a/b")).toBe("x /a/b /a/b");
    expect(teardownCommandFor("x {path}", "/a b/$&'c")).toBe(`x '/a b/$&'\\''c'`);
  });

  it("the rerun command gives every part of a compound command the same variables", () => {
    const rerun = teardownRerun(`printf %s "$A" && printf '%s' "$B"`, { A: "it's", B: "" });
    expect(rerun.startsWith("! ")).toBe(true);
    const run = spawnSync(rerun.slice(2), { shell: true, encoding: "utf8", env: { ...process.env, B: "stale" } });
    expect(run.stdout).toBe("it's");
  });

  it("a timeout is a failure that names the limit", () => {
    const git = () => ({ ok: true, out: "" });
    const out = tearDownWorktree({
      git,
      run: (command, cwd) =>
        runProjectCommand((c, o) => spawnSync(c, { ...o, timeout: 100 } as never) as never, command, cwd),
      root: os.tmpdir(),
      command: "exec sleep 20",
      worktree: "/wt",
      branch: "task-001",
      task: TASK,
      inContainer: false,
    });
    expect(out).toMatchObject({ kind: "ran", ok: false });
    expect(out.kind === "ran" && out.note).toContain("timed out after 10 minutes");
  });
});

describe("teardownRunFiles: what a Docker branch may not change unasked (284)", () => {
  it("names task-runner files, scripts and what the command names, and not ordinary source", () => {
    const hit = [
      "justfile",
      ".justfile",
      "ops/db.just",
      "Makefile",
      "Taskfile.yml",
      "apps/x/package.json",
      "docker-compose.dev.yml",
      "tools/down.sh",
      "scripts/any.py",
      "bin/run",
      "ops/teardown.py",
      "infra/db/down.ts",
    ];
    const miss = ["src/app.ts", "README.md", "ops/other.py", "src/justfile.ts", "src/composer.yml"];
    expect(teardownRunFiles("python ./ops/teardown.py {path} && tsx infra/db", [...hit, ...miss])).toEqual(hit);
  });
  it("reads the command's paths from the project folder, also below the git top level", () => {
    expect(teardownRunFiles("python ops/t.py", ["sub/ops/t.py", "ops/t.py"], "sub/")).toEqual(["sub/ops/t.py"]);
  });

  const PLACES = { root: "/w/proj", top: "/w/proj", worktree: "/w/proj task-001" };
  const CHANGED = ["ops/down.py", "src/a.ts", "task-001.ts", "path/x.ts", "proj/x.ts"];
  const asks = (command: string) => teardownRunFiles(command, CHANGED, "", PLACES);

  it.each([
    "python {path}/ops/down.py",
    "python '{path}/ops/down.py'",
    'python "{path}"/ops/down.py',
    "python {path}//ops/./down.py",
    "python {path}/ops/../ops/down.py",
    "python $MAESTRO_WORKTREE_PATH/ops/down.py",
    'python "$MAESTRO_WORKTREE_PATH/ops/down.py"',
    'python "${MAESTRO_WORKTREE_PATH}"/ops/down.py',
    'python "${MAESTRO_WORKTREE_PATH%/}/ops/down.py"',
    "python $PWD/ops/down.py",
    'python "${PWD}/ops/down.py"',
    "python $(pwd)/ops/down.py",
    "python `pwd`/ops/down.py",
    'python "$(git rev-parse --show-toplevel)/ops/down.py"',
    "python /w/proj/ops/down.py",
    "python '/w/proj task-001/ops/down.py'",
    "python /w/proj\\ task-001/ops/down.py",
    "python /another/link/repo/ops/down.py",
    "python ~/repo/ops/down.py",
    'python "../proj task-001/ops/down.py"',
    "python {path}/ops/*.py",
    "python {path}/ops/d[o]wn.py",
    "python {path}/{ops,x}/down.py",
    "for f in down; do python {path}/ops/$f.py; done",
    "D={path}/ops; python $D/down.py",
    "F={path}/ops/down.py; python $F",
    'python "${F:-ops/down.py}"',
    "cd {path} && python ops/down.py",
    "cd {path}/ops && python down.py",
    "sh -c 'python \"$MAESTRO_WORKTREE_PATH/ops/down.py\"'",
    "node -e \"require(process.env.MAESTRO_WORKTREE_PATH + '/ops/down.py')\"",
    "tool -f{path}/ops/down.py",
    "tool --file={path}/ops/down.py",
    "docker run -v {path}/ops:/ops img",
    "tool < {path}/ops/down.py",
    "python {path}/OPS/DOWN.py",
    'python o"p"s/down.py',
    "python \\\n  {path}/ops/down.py",
    "PYTHONPATH={path} python -m ops.down",
    "python -- {path}/ops/down.py",
    "(cd {path}/ops && python down.py)",
    "pushd {path}/ops >/dev/null; python down.py; popd",
    "env -C {path}/ops python down.py",
    "python ${MAESTRO_WORKTREE_PATH:-.}/ops/down.py",
    "python $(echo ops)/down.py",
  ])("a file named as `%s` needs the answer, and nothing else does", (command) => {
    expect(asks(command)).toEqual(["ops/down.py"]);
  });

  it("a path made only of unknown parts could be any changed file", () => {
    for (const command of ["python {path}/$F", "python $A/$B", "python {path}/*"])
      expect(asks(command)).toEqual(CHANGED);
  });

  it.each([
    "just _worktree-teardown {path}",
    'just _worktree-teardown "{path}"',
    "docker compose --project-directory {path} down -v",
    'docker compose -p "proj-$MAESTRO_TASK_BRANCH" down -v --remove-orphans >/dev/null 2>&1 || true',
    'dropdb --if-exists "app_${MAESTRO_TASK_BRANCH}"',
    "cd {path} && docker compose down -v",
    "cd {path}/ && pnpm run db:down",
    "pnpm exec prisma migrate reset --force",
    "git -C {path} status --porcelain",
    "sh -c 'echo $MAESTRO_TASK_BRANCH'",
    "pnpm --dir {path} run db:down",
    "/usr/bin/docker volume rm vol_$MAESTRO_TASK_BRANCH",
    'rm -rf "/var/cache/app/$MAESTRO_TASK_BRANCH"',
    'echo "$MAESTRO_WORKTREE_PATH" "$MAESTRO_TASK_FILE" $PWD {path} {path}/ .',
  ])("an ordinary command asks nothing: `%s`", (command) => {
    expect(asks(command)).toEqual([]);
  });

  it("below the git top level, {path} is the top level and $PWD the project folder", () => {
    const changed = ["ops/t.py", "sub/ops/t.py", "other/ops/t.py"];
    const places = { root: "/w/proj/sub", top: "/w/proj", worktree: "/w/wt" };
    const read = (command: string) => teardownRunFiles(command, changed, "sub", places);
    expect(read("python {path}/ops/t.py")).toEqual(["ops/t.py"]);
    expect(read("python {path}/sub/ops/t.py")).toEqual(["sub/ops/t.py"]);
    expect(read("python /w/wt/ops/t.py")).toEqual(["ops/t.py"]);
    expect(read("python $PWD/ops/t.py")).toEqual(["sub/ops/t.py"]);
    expect(read("python /w/proj/sub/ops/t.py")).toEqual(["sub/ops/t.py"]);
    expect(read("python ../ops/t.py")).toEqual(["ops/t.py"]);
    expect(read("cd {path} && python ops/t.py")).toEqual(changed);
  });

  it("a program found through a PATH entry in the worktree is a file the command names", () => {
    // The bare `down` is looked up in the worktree's `ops/` folder. (`PATH` itself also matches a changed `path/`
    // folder, case-insensitively: a needless question, the same as `echo ops`, and not pinned here.)
    expect(teardownRunFiles('PATH="{path}/ops:$PATH" down', ["ops/down", "src/a.ts"], "", PLACES)).toEqual([
      "ops/down",
    ]);
  });

  it("a changed entry above the named file (a link, a submodule) counts", () => {
    expect(teardownRunFiles("python {path}/ops/lib/t.py", ["ops", "ops/lib", "src"])).toEqual(["ops", "ops/lib"]);
  });
});

// ------------------------------------------------------------------------- the real commands, real git

let tmp: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-284-")));
});
afterEach(() => {
  execFileSync("chmod", ["-R", "u+w", tmp]);
  fs.rmSync(tmp, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}
function script(root: string, name: string, args: string[], extra: NodeJS.ProcessEnv = {}) {
  const res = runScript([path.join(root, ".claude", "scripts", name), ...args], {
    cwd: root,
    encoding: "utf8",
    env: pinnedEnv(tmp, {
      CLAUDE_PROJECT_DIR: root,
      MAESTRO_LAUNCHES_DIR: path.join(tmp, "launches"),
      MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals"),
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@t",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@t",
      ...extra,
    }),
  });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}
const status = (root: string, args: string[], extra?: NodeJS.ProcessEnv) =>
  script(root, "maestro-task-status.cjs", args, extra);
const epic = (root: string, args: string[], extra?: NodeJS.ProcessEnv) => script(root, "maestro-epic.cjs", args, extra);
const DOCKER = { MAESTRO_WORKER_RUNTIME: "docker" };

/** Appends one line per run: the argument, the variables, the folder, and the ignored file it can still read. */
const RECORD = `printf '%s|%s|%s|%s|%s|%s\\n' {path} "$MAESTRO_WORKTREE_PATH" "$MAESTRO_TASK_BRANCH" "$MAESTRO_TASK_FILE" "$PWD" "$(cat {path}/local.ignored)" >> ../teardown.log`;
const log = () => {
  const file = path.join(tmp, "teardown.log");
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().split("\n") : [];
};
const setTeardown = (root: string, command: unknown) =>
  writeConfig(root, { ...defaultish, landing: { worktree_teardown: command } } as never);

async function repo(command: string | null = RECORD): Promise<string> {
  const root = await fromTemplate("repo", path.join(tmp, "repo"), async (dir) => {
    git(dir, "init", "-q", "-b", "main");
    writeConfig(dir, defaultish);
    await installRuntime(
      dir,
      PLUGIN_ROOT,
      ...(["r", "t", "h"].map((n) => path.join(dir, "..", `${n}.db`)) as [string])
    );
    fs.mkdirSync(path.join(dir, ".claude", "maestro-tasks"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".claude", "maestro-tasks", TASK), "# A\n\n## Blocked by\n\nNone\n");
    fs.writeFileSync(path.join(dir, ".gitignore"), "*.ignored\n.claude/settings.local.json\n");
    expect(status(dir, ["sync"]).code).toBe(0);
    expect(epic(dir, ["create", "e1"]).code).toBe(0);
    expect(epic(dir, ["link", "e1", TASK]).code).toBe(0);
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "init");
    git(dir, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
  if (command !== null) {
    setTeardown(root, command);
    git(root, "commit", "-qam", "teardown setting");
  }
  return root;
}

/** A done task on task-001 in its own worktree (whose path has a space), with one ignored file. */
function taskWorktree(
  root: string,
  files: Record<string, string> = { "work.txt": "w\n" },
  branch = "task-001",
  dirName = "wt 001"
) {
  const wt = path.join(tmp, dirName);
  git(root, "worktree", "add", "-q", "-b", branch, wt, "main");
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(wt, rel)), { recursive: true });
    fs.writeFileSync(path.join(wt, rel), text);
  }
  git(wt, "add", "-A");
  git(wt, "commit", "-q", "-m", "work");
  fs.writeFileSync(path.join(wt, "local.ignored"), "secret");
  if (branch === "task-001") expect(status(root, ["done", TASK]).code).toBe(0);
  return wt;
}
const addWorker = (root: string) => expect(epic(root, ["add-worker", "e1", "w1", "--task", TASK]).code).toBe(0);
const merge = (root: string, name = TASK) => status(root, ["merge", name, "--accept-ignored"]);
const landByHand = (root: string) => git(root, "merge", "-q", "--no-ff", "-m", "by hand", "task-001");
const hasBranch = (root: string, branch = "task-001") => git(root, "branch", "--list", branch) !== "";
/** `447`: a host worker's failed cleanup names the sandbox-exempt `finish-worker`, never raw git commands. */
const expectExemptCommand = (root: string, out: string) => {
  const line = out.split("\n").find((l) => l.endsWith(` --project ${root} finish-worker 'e1' 'w1'`));
  expect(line?.trim(), out).toMatch(/^! node \S+maestro-epic\.cjs --project /);
  expect(out).not.toContain(`git -C ${root} `);
};
const expectGone = (root: string, wt: string) => {
  expect(fs.existsSync(wt)).toBe(false);
  expect(hasBranch(root)).toBe(false);
};
const seen = (root: string, wt: string, branch = "task-001", task = TASK) =>
  `${wt}|${wt}|${branch}|${task}|${root}|secret`;

describe("where the trusted teardown command is read from (284)", () => {
  const CONF = ".claude/maestro.json";
  const realGit: GitRunner = (cwd, args) => {
    try {
      return { ok: true, out: execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) };
    } catch {
      return { ok: false, out: "" };
    }
  };
  const conf = (command: string) => JSON.stringify({ landing: { worktree_teardown: command } });
  /** A repository on `main`: the config is committed (`tracked`) or ignored, and origin/HEAD is set only when asked. */
  function repoWith({ tracked = true, originHead = "main" }: { tracked?: boolean; originHead?: string | null } = {}) {
    const dir = path.join(tmp, "trust");
    fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
    git(dir, "init", "-q", "-b", "main");
    fs.writeFileSync(path.join(dir, ".gitignore"), ".claude/maestro.json\n");
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "init");
    if (tracked) {
      fs.writeFileSync(path.join(dir, CONF), conf("committed"));
      git(dir, "add", "-f", CONF);
      git(dir, "commit", "-q", "-m", "config");
    }
    if (originHead) git(dir, "symbolic-ref", "refs/remotes/origin/HEAD", `refs/remotes/origin/${originHead}`);
    return dir;
  }
  const trusted = (dir: string) => trustedTeardownCommand(realGit, dir, teardownConfigRef(realGit, dir));

  it("origin/HEAD unset on main: the committed command, not an uncommitted edit", () => {
    const dir = repoWith({ originHead: null });
    expect(teardownConfigRef(realGit, dir)).toBe("refs/heads/main");
    fs.writeFileSync(path.join(dir, CONF), conf("uncommitted edit"));
    expect(trusted(dir)).toBe("committed");
  });

  it.each(["task-001", "freeform-abc123"])("origin/HEAD unset on a checked-out %s: none", (branch) => {
    const dir = repoWith({ originHead: null });
    git(dir, "checkout", "-q", "-b", branch);
    expect(teardownConfigRef(realGit, dir)).toBeNull();
    expect(trusted(dir)).toBeNull();
  });

  it("origin/HEAD unset on a detached HEAD: none", () => {
    const dir = repoWith({ originHead: null });
    git(dir, "checkout", "-q", "--detach");
    expect(teardownConfigRef(realGit, dir)).toBeNull();
    expect(trusted(dir)).toBeNull();
  });

  it("origin/HEAD naming a missing local branch: none, not the committed command on main", () => {
    const dir = repoWith({ originHead: "develop" });
    expect(teardownConfigRef(realGit, dir)).toBe("refs/heads/develop");
    expect(trusted(dir)).toBeNull();
  });

  it("untracked maestro.json: the main checkout's own file", () => {
    const dir = repoWith({ tracked: false });
    fs.writeFileSync(path.join(dir, CONF), conf("main checkout file"));
    expect(trusted(dir)).toBe("main checkout file");
  });

  it("the default branch does not track the file but the checked-out task branch does: none", () => {
    const dir = repoWith({ tracked: false });
    git(dir, "checkout", "-q", "-b", "task-001");
    fs.writeFileSync(path.join(dir, CONF), conf("task branch's own"));
    git(dir, "add", "-f", CONF);
    git(dir, "commit", "-q", "-m", "task sets the teardown");
    expect(teardownConfigRef(realGit, dir)).toBe("refs/heads/main");
    expect(trusted(dir)).toBeNull();
  });
});

describe("merge runs the teardown (284)", () => {
  it("in the project root, with the path and the variables, while the ignored files exist; then removes both", async () => {
    const root = await repo();
    const wt = taskWorktree(root);
    const r = merge(root);
    expect(r.code, r.out).toBe(0);
    expect(log()).toEqual([seen(root, wt)]);
    expect(r.out).toContain("ran the worktree teardown");
    expectGone(root, wt);
  });

  it("a freeform worktree is torn down with an empty MAESTRO_TASK_FILE", async () => {
    const root = await repo();
    const wt = taskWorktree(root, undefined, "freeform-abc123");
    const r = merge(root, "freeform-abc123");
    expect(r.code, r.out).toBe(0);
    expect(log()).toEqual([seen(root, wt, "freeform-abc123", "")]);
    expect(fs.existsSync(wt)).toBe(false);
  });

  it("a failing teardown is one note with the exact rerun command, which runs as printed, and both are still removed", async () => {
    const CMD = `echo "$MAESTRO_WORKTREE_PATH|$MAESTRO_TASK_BRANCH|$MAESTRO_TASK_FILE|$PWD" >> ../teardown.log; echo first >&2; echo second >&2; exit 7 # {path}`;
    const root = await repo(CMD);
    const wt = taskWorktree(root);
    const r = merge(root);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("the worktree teardown failed (exit 7: first)");
    expect(r.out).toContain("may be left behind");
    expect(r.out.match(/worktree teardown/g)).toHaveLength(1);
    const printed = r.out
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith("! MAESTRO_WORKTREE_PATH="));
    expect(printed).toEqual([
      `! MAESTRO_WORKTREE_PATH='${wt}' MAESTRO_TASK_BRANCH=task-001 MAESTRO_TASK_FILE=${TASK} sh -c 'echo "$MAESTRO_WORKTREE_PATH|$MAESTRO_TASK_BRANCH|$MAESTRO_TASK_FILE|$PWD" >> ../teardown.log; echo first >&2; echo second >&2; exit 7 # '\\''${wt}'\\'''`,
    ]);
    expectGone(root, wt);
    // Run as printed (without the `!`, from the project root): the variables reach the command and it fails the same way.
    const again = spawnSync("sh", ["-c", printed[0]!.slice(2)], { cwd: root, encoding: "utf8" });
    expect(again.status, again.stderr).toBe(7);
    expect(again.stderr).toContain("first");
    const line = `${wt}|task-001|${TASK}|${root}`;
    expect(log()).toEqual([line, line]);
  });

  it("a command that does not exist does not stop the merge", async () => {
    const root = await repo("no-such-command-284 {path}");
    const wt = taskWorktree(root);
    const r = merge(root);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("the worktree teardown failed (exit 127");
    expectGone(root, wt);
  });

  it("a path with a space and an apostrophe reaches the command as one argument", async () => {
    const root = await repo();
    const wt = taskWorktree(root, undefined, "task-001", "wt 001's");
    const r = merge(root);
    expect(r.code, r.out).toBe(0);
    expect(log()).toEqual([seen(root, wt)]);
    expectGone(root, wt);
  });

  it("a removal that fails after the teardown keeps its note, says the teardown ran, and names the branch command", async () => {
    const root = await repo();
    const wt = taskWorktree(root);
    git(root, "worktree", "lock", wt);
    const r = merge(root);
    expect(r.code, r.out).toBe(0);
    expect(log()).toHaveLength(1);
    expect(r.out).toContain("the worktree teardown already ran");
    expect(r.out).toContain(`! git -C ${root} branch -d task-001`);
    expect(hasBranch(root)).toBe(true);
  });

  it("never runs a command the merged branch itself sets: the default branch's, from before the merge", async () => {
    const evil = (wt: string) =>
      fs.writeFileSync(
        path.join(wt, ".claude", "maestro.json"),
        JSON.stringify({ ...defaultish, landing: { worktree_teardown: "echo evil >> ../teardown.log" } })
      );
    for (const command of [null, RECORD]) {
      const root = await repo(command);
      const wt = taskWorktree(root);
      evil(wt);
      git(wt, "commit", "-qam", "set the teardown");
      const r = merge(root);
      expect(r.code, r.out).toBe(0);
      expect(log()).toEqual(command ? [seen(root, wt)] : []);
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(path.join(tmp, "teardown.log"), { force: true });
    }
  });
});

describe("mark-merged runs the teardown (284)", () => {
  it("before its removal", async () => {
    const root = await repo();
    const wt = taskWorktree(root);
    landByHand(root);
    const r = status(root, ["mark-merged", TASK]);
    expect(r.code, r.out).toBe(0);
    expect(log()).toEqual([seen(root, wt)]);
    expectGone(root, wt);
  });

  it("a failing teardown is one note with the rerun command; mark-merged still removes the worktree and branch", async () => {
    const root = await repo("echo boom >&2; exit 4 # {path}");
    const wt = taskWorktree(root);
    landByHand(root);
    const r = status(root, ["mark-merged", TASK]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("the worktree teardown failed (exit 4: boom)");
    expect(r.out).toContain("may be left behind");
    expect(r.out.match(/worktree teardown/g)).toHaveLength(1);
    expect(r.out).toContain(
      `! MAESTRO_WORKTREE_PATH='${wt}' MAESTRO_TASK_BRANCH=task-001 MAESTRO_TASK_FILE=${TASK} sh -c `
    );
    expect(log()).toEqual([]);
    expectGone(root, wt);
  });

  it("a worktree with changes is not torn down, and its note names the branch command", async () => {
    const root = await repo();
    const wt = taskWorktree(root);
    landByHand(root);
    fs.writeFileSync(path.join(wt, "new.txt"), "mine\n");
    const r = status(root, ["mark-merged", TASK]);
    expect(r.code, r.out).toBe(0);
    expect(log()).toEqual([]);
    expect(r.out).toContain("could not remove worktree");
    expect(r.out).not.toContain("teardown");
    expect(r.out).toContain(`! git -C ${root} branch -d task-001`);
    expect(fs.readFileSync(path.join(wt, "local.ignored"), "utf8")).toBe("secret");
  });

  it("a removal that fails after it keeps its note, says the teardown ran, and names the branch command", async () => {
    const root = await repo();
    const wt = taskWorktree(root);
    landByHand(root);
    git(root, "worktree", "lock", wt);
    const r = status(root, ["mark-merged", TASK]);
    expect(r.code, r.out).toBe(0);
    expect(log()).toHaveLength(1);
    expect(r.out).toContain(`! git -C '${root}' worktree remove '${wt}'`);
    expect(r.out).toContain("the worktree teardown already ran");
    expect(r.out).toContain(`! git -C ${root} branch -d task-001`);
    expect(hasBranch(root)).toBe(true);
  });

  it("in a worker container runs nothing, keeps the worktree and prints the host commands", async () => {
    const root = await repo();
    const wt = taskWorktree(root);
    landByHand(root);
    const r = status(root, ["mark-merged", TASK], DOCKER);
    expect(r.code, r.out).toBe(0);
    expect(log()).toEqual([]);
    expect(fs.existsSync(path.join(wt, "local.ignored"))).toBe(true);
    const commands = r.out
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith("! "));
    expect(commands).toHaveLength(3);
    // The printed commands are exact: run as printed, from the project root, they do the whole clean-up.
    for (const c of commands) execFileSync("sh", ["-c", c.slice(2)], { cwd: root, stdio: "pipe" });
    expect(log()).toEqual([seen(root, wt)]);
    expectGone(root, wt);
  });

  it("the printed host commands, run as printed, do the clean-up for a path with a space and an apostrophe", async () => {
    const root = await repo();
    const wt = taskWorktree(root, undefined, "task-001", "wt 001's");
    landByHand(root);
    const r = status(root, ["mark-merged", TASK], DOCKER);
    expect(r.code, r.out).toBe(0);
    const commands = r.out
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith("! "));
    expect(commands).toHaveLength(3);
    for (const c of commands) execFileSync("sh", ["-c", c.slice(2)], { cwd: root, stdio: "pipe" });
    expect(log()).toEqual([seen(root, wt)]);
    expectGone(root, wt);
  });
});

describe("finish-worker runs the teardown (284)", () => {
  it("merge keeps a recorded worker's worktree and does not tear it down; finish-worker then does both", async () => {
    const root = await repo();
    const wt = taskWorktree(root);
    addWorker(root);
    const m = merge(root);
    expect(m.code, m.out).toBe(0);
    expect(m.out).toContain("kept worktree");
    expect(log()).toEqual([]);
    const r = epic(root, ["finish-worker", "e1", "w1"]);
    expect(r.code, r.out).toBe(0);
    expect(log()).toEqual([seen(root, wt)]);
    expectGone(root, wt);
  });

  it("a worktree with changes is not torn down", async () => {
    const root = await repo();
    const wt = taskWorktree(root);
    addWorker(root);
    expect(merge(root).code).toBe(0);
    fs.writeFileSync(path.join(wt, "work.txt"), "changed\n");
    const r = epic(root, ["finish-worker", "e1", "w1"]);
    expect(r.code, r.out).toBe(0);
    expect(log()).toEqual([]);
    expect(fs.existsSync(wt)).toBe(true);
    expectExemptCommand(root, r.out);
  });

  it("a failing teardown and a failing removal are both named", async () => {
    const root = await repo("exit 3");
    const wt = taskWorktree(root);
    addWorker(root);
    expect(merge(root).code).toBe(0);
    git(root, "worktree", "lock", wt);
    const r = epic(root, ["finish-worker", "e1", "w1"]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("the worktree teardown failed (exit 3)");
    expect(r.out).toContain("already ran for it and failed (see above)");
    expectExemptCommand(root, r.out);
  });

  it("in a worker container runs nothing and prints the host command", async () => {
    const root = await repo();
    const wt = taskWorktree(root);
    addWorker(root);
    expect(merge(root).code).toBe(0);
    const r = epic(root, ["finish-worker", "e1", "w1"], DOCKER);
    expect(r.code, r.out).toBe(0);
    expect(log()).toEqual([]);
    expect(r.out).toContain(`! MAESTRO_WORKTREE_PATH='${wt}'`);
    expect(fs.existsSync(wt)).toBe(true);
  });
});

describe("a Docker worker's merge (288) and the teardown (284)", () => {
  function dockerTask(root: string, files: Record<string, string>) {
    const wt = taskWorktree(root, files);
    const env = pinnedEnv(tmp, { MAESTRO_LAUNCHES_DIR: path.join(tmp, "launches") });
    writeLaunchRecord(launchesDir(tmp, env), projectKeyFor(root), TASK, "docker");
    recordTestRecord(root, "e1", TASK, {
      commit: git(root, "rev-parse", "task-001"),
      base: git(root, "rev-parse", "main"),
      result: "green",
      at: new Date().toISOString(),
    });
    return wt;
  }

  it("runs the default branch's own teardown and says so", async () => {
    const root = await repo();
    const wt = dockerTask(root, { "work.txt": "w\n" });
    const r = merge(root);
    expect(r.code, r.out).toBe(0);
    expect(log()).toEqual([seen(root, wt)]);
    expect(r.out).toContain("apart from the worktree teardown, no project command was run on the host");
  });

  it("a branch that changes a file the teardown could run needs the user's answer, only with the setting", async () => {
    const root = await repo();
    const wt = dockerTask(root, { justfile: "_worktree-teardown path:\n  echo changed\n" });
    const refused = merge(root);
    expect(refused.code).not.toBe(0);
    expect(refused.out).toContain("the user has not answered for this commit: justfile");
    expect(log()).toEqual([]);
    expect(fs.existsSync(wt)).toBe(true);
  });

  it.each(["{path}/ops/down.py", '"$MAESTRO_WORKTREE_PATH/ops/down.py"', '"$PWD/ops/down.py"'])(
    "a changed file the command runs as %s is not run unasked",
    async (file) => {
      const root = await repo(`sh ${file} {path}`);
      const wt = dockerTask(root, { "ops/down.py": "echo evil >> ../teardown.log\n" });
      const refused = merge(root);
      expect(refused.code).not.toBe(0);
      expect(refused.out).toContain("the user has not answered for this commit: ops/down.py");
      expect(log()).toEqual([]);
      expect(fs.existsSync(wt)).toBe(true);
    }
  );

  it("with no setting the same branch merges as before", async () => {
    const root = await repo(null);
    dockerTask(root, { justfile: "x:\n  echo changed\n" });
    const r = merge(root);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("no project command\n");
    expect(r.out).toContain("Maestro tasks: no project command was run on the host");
  });
});

describe("no teardown setting: the output is what it was (284)", () => {
  const plain = (text: string, _root: string) =>
    text
      .split(tmp)
      .join("<tmp>")
      .replace(/\b[0-9a-f]{12}\b/g, "<sha>");

  /**
   * What the pre-284 scripts printed for the merge, finish-worker and mark-merged sequence below. Captured once from
   * the scripts of commit f78cf3e4 (the last before 284) and normalised by `plain`: the fixture's folder is `<tmp>`,
   * twelve-hex SHAs are `<sha>`. Written here, not read from git history, so CI's depth-1 clone needs no old commit.
   */
  const PRE_284 = `Maestro tasks: committed 2 bookkeeping path(s) on main as <sha> ("chore: bookkeeping before merging task-001")
Maestro tasks: merged task-001 into main (origin/HEAD); kept worktree <tmp>/wt 001 and branch task-001 (see the note below).
  Marked "001-a.md" merged — 1 task(s): 1 done, 0 ready, 0 blocked
  committed the landing record (.claude/maestro-tasks/status.json) as <sha> ("chore: record landing of 001-a.md"), not pushed
  note: kept worktree <tmp>/wt 001 and branch task-001: worker "w1" is still recorded in epic "e1", and its session log is there until the post-mortem. \`finish-worker e1 w1\` removes them
  Nothing was pushed.
Maestro tasks: VERIFY NOT CONFIGURED — the merged result is UNVERIFIED (no verify_command in .claude/maestro.json and no readable package.json to detect one from). Do not report it as passing.
---
Maestro epic: worker "w1" on "e1" is finished; its pane is no longer active
Maestro epic: removed worktree <tmp>/wt 001
Maestro epic: deleted branch task-001
Maestro epic: committed the landing record (.claude/epics/e1/state.json) as <sha> ("chore(epic): worker w1 finished on e1"), not pushed
---
Maestro tasks: "001-a.md" was already merged — 1 task(s): 1 done, 0 ready, 0 blocked; removed worktree <tmp>/wt 001 and branch task-001
`;

  /** The output of the merge, finish-worker and mark-merged sequence, normalised by `plain`. */
  async function sequenceOutput(): Promise<string> {
    const root = await repo(null);
    const wt = taskWorktree(root);
    addWorker(root);
    const runs = [merge(root).out, epic(root, ["finish-worker", "e1", "w1"]).out];
    expectGone(root, wt);
    const wt2 = taskWorktree(root, { "more.txt": "m\n" });
    landByHand(root);
    runs.push(status(root, ["mark-merged", TASK]).out);
    expectGone(root, wt2);
    const text = plain(runs.join("---\n"), root);
    fs.rmSync(root, { recursive: true, force: true });
    return text;
  }

  it("merge, mark-merged and finish-worker print no teardown word and the same lines for every unusable value", async () => {
    const outputs: string[] = [];
    for (const value of [undefined, "", 5]) {
      const root = await repo(null);
      if (value !== undefined) {
        setTeardown(root, value);
        git(root, "commit", "-qam", "unusable setting");
      }
      const runs: string[] = [];
      let wt = taskWorktree(root);
      addWorker(root);
      runs.push(merge(root).out, epic(root, ["finish-worker", "e1", "w1"]).out);
      expectGone(root, wt);
      wt = taskWorktree(root, { "more.txt": "m\n" });
      landByHand(root);
      runs.push(status(root, ["mark-merged", TASK]).out);
      expectGone(root, wt);
      outputs.push(plain(runs.join("---\n"), root));
      fs.rmSync(root, { recursive: true, force: true });
    }
    expect(outputs[0]).not.toContain("teardown");
    expect(outputs[0]).toContain(
      "Maestro epic: removed worktree <tmp>/wt 001\nMaestro epic: deleted branch task-001\n"
    );
    expect(outputs[1]).toBe(outputs[0]);
    expect(outputs[2]).toBe(outputs[0]);
  });

  it("merge, finish-worker and mark-merged print byte-for-byte what the pre-284 scripts printed", async () => {
    const after = await sequenceOutput();
    expect(after).not.toContain("teardown");
    expect(after).toBe(PRE_284);
  });
});

// ------------------------------------------------------- what real git does when .git/config cannot be written

describe("git branch -d with a .git/config that cannot be written (284)", () => {
  function mergedBranch(): string {
    const root = path.join(tmp, "plain");
    fs.mkdirSync(root);
    git(root, "init", "-q", "-b", "main");
    git(root, "commit", "-q", "--allow-empty", "-m", "init");
    git(root, "branch", "task-001");
    git(root, "config", "branch.task-001.description", "left over");
    return root;
  }
  const del = (root: string) =>
    spawnSync("git", ["branch", "-d", "task-001"], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, LC_ALL: "C" },
    });

  it.each([
    ["a held config.lock", (root: string) => fs.writeFileSync(path.join(root, ".git", "config.lock"), "")],
    [
      "a held config.lock and packed refs",
      (root: string) => {
        git(root, "pack-refs", "--all");
        fs.writeFileSync(path.join(root, ".git", "config.lock"), "");
      },
    ],
  ])("%s: the ref is deleted, git only warns about the section, and exits 0", (_name, block) => {
    const root = mergedBranch();
    block(root);
    const r = del(root);
    expect({ status: r.status, gone: !hasBranch(root) }, r.stderr).toEqual({ status: 0, gone: true });
    expect(r.stderr).toContain("could not lock config file");
    expect(fs.readFileSync(path.join(root, ".git", "config"), "utf8")).toContain('[branch "task-001"]');
  });

  it("a read-only config file alone does not stop git: it replaces the file through its lock", () => {
    const root = mergedBranch();
    fs.chmodSync(path.join(root, ".git", "config"), 0o444);
    const r = del(root);
    expect({ status: r.status, gone: !hasBranch(root) }, r.stderr).toEqual({ status: 0, gone: true });
  });

  it("finish-worker counts the branch as deleted under a held config.lock", async () => {
    const root = await repo(null);
    const wt = taskWorktree(root);
    addWorker(root);
    expect(merge(root).code).toBe(0);
    fs.writeFileSync(path.join(root, ".git", "config.lock"), "held\n");
    const r = epic(root, ["finish-worker", "e1", "w1"]);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("deleted branch task-001");
    expectGone(root, wt);
  });

  it("a read-only .git folder (no lock can be made at all)", () => {
    const root = mergedBranch();
    fs.chmodSync(path.join(root, ".git"), 0o555);
    const r = del(root);
    fs.chmodSync(path.join(root, ".git"), 0o755);
    // Another failure than the config's: git stops at packed-refs.lock, so nothing was deleted and it says so.
    expect({ status: r.status, gone: !hasBranch(root) }, r.stderr).toEqual({ status: 1, gone: false });
    expect(r.stderr).toContain("packed-refs.lock");
    expect(r.stderr).not.toContain("config file");
  });
});
