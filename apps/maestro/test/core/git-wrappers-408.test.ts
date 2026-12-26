// 408: the pinned-run git planner reads a shell started through another program (env, nice, timeout, xargs, find, ...)
// the way it reads a shell named directly. Planner-level cases in both forms (the string form, shellGitPlan; the
// argument-list form, planGitSpawn), then the wrapped spawnSync and execSync with shell: true through pinGitSpawns.
// The wrapper list is written out here (the planner's list at 408) so this file also runs against the base commit,
// where git-spawn-wrappers.ts does not exist.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import childProcess, { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { recordInstalledPlugin } from "../helpers/protected-copy.js";
import {
  hardenExcludedRun,
  PinnedRefusal,
  pinGitSpawns,
  planGitSpawn,
  shellGitPlan,
  type ChildProcessModule,
  type GitRun,
  type GitSpawnPlan,
} from "../../src/core/protected-plugin.js";

/** The programs that run another program's arguments (not shells), as the planner lists them at 408. */
const WRAPPERS = [
  "env",
  "xargs",
  "nice",
  "nohup",
  "timeout",
  "time",
  "stdbuf",
  "sudo",
  "doas",
  "command",
  "exec",
  "script",
  "ionice",
  "taskset",
  "setsid",
  "chronic",
  "unbuffer",
  "find",
  "parallel",
  "watch",
  "flock",
];
const GIT_ID = ["-c", "user.name=qa", "-c", "user.email=qa@example.invalid"];

// The script a shell runs, in each disguise. G is plain; the others are the same git.
const G = "git --git-dir=elsewhere status";
const GQ = "g''it --git-dir=elsewhere status"; // quoted name, as a shell reads it
const GBS = "\\git --git-dir=elsewhere status"; // backslash name
const GANSI = "$'\\x67it' --git-dir=elsewhere status"; // ANSI-C name
const GDYN = "$X --git-dir=elsewhere status"; // command name built at run time

let base: string;
let tmp: string;
let home: string;

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "git408-")));
  base = path.join(tmp, "base");
  fs.mkdirSync(base);
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  recordInstalledPlugin(home);
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** The string form: a shell string as the pinned run's planner reads it. */
const str = (cmd: string) => shellGitPlan(cmd, base);
/** The argument-list form: program then arguments, not through a shell. */
const argv = (...words: string[]) => planGitSpawn(words[0]!, words.slice(1), false, base);
const why = (p: GitSpawnPlan) => (p.kind === "refuse" ? p.why : "");

function expectRefuse(p: GitSpawnPlan, re?: RegExp) {
  expect(p.kind, JSON.stringify(p)).toBe("refuse");
  if (re) expect(why(p)).toMatch(re);
}
function expectPin(p: GitSpawnPlan) {
  expect(p.kind, JSON.stringify(p)).toBe("pin");
}

/** A shell string's double-quoted form of a script: \$ keeps a $ literal, so the outer shell reads the script text. */
const dq = (script: string) => '"' + script.replace(/\$/g, () => "\\$") + '"';

type Case = [string, RegExp?];
type ArgvCase = [string[], RegExp?];
function refuseStr(cases: Case[]) {
  for (const [cmd, re] of cases) it("refuses (string) " + cmd, () => expectRefuse(str(cmd), re));
}
function pinStr(cmds: string[]) {
  for (const cmd of cmds) it("pins (string) " + cmd, () => expectPin(str(cmd)));
}
function refuseArgv(cases: ArgvCase[]) {
  for (const [words, re] of cases)
    it("refuses (argv) " + JSON.stringify(words), () => expectRefuse(argv(...words), re));
}
function pinArgv(cases: string[][]) {
  for (const words of cases) it("pins (argv) " + JSON.stringify(words), () => expectPin(argv(...words)));
}

// ── criterion 1: every wrapper, a shell's -c behind it is refused in both forms ─────────────────────────────

describe("408 criterion 1: a shell's -c behind every wrapper is refused in both forms", () => {
  for (const w of WRAPPERS) {
    for (const shell of [["bash"], ["busybox", "sh"]]) {
      const name = [w, ...shell].join(" ");
      it("refuses " + name + " -c (string and argv)", () => {
        expectRefuse(str(name + " -c '" + G + "'"));
        expectRefuse(argv(w, ...shell, "-c", GQ));
      });
    }
  }
  it("refuses sudo -u x bash -c (string)", () => expectRefuse(str("sudo -u x bash -c '" + G + "'")));
  it("refuses find . -exec bash -c (string)", () => expectRefuse(str("find . -exec bash -c '" + G + "' \\;")));
  it("refuses time -p bash -c (string)", () => expectRefuse(str("time -p bash -c '" + G + "'")));
  it("refuses flock f bash -c (string)", () => expectRefuse(str("flock f bash -c '" + G + "'")));
  it("refuses flock f bash -c (argv, flock is a wrapper now)", () =>
    expectRefuse(argv("flock", "f", "bash", "-c", GQ)));
});

// ── criterion 2: the script with git's name disguised, or built at run time, behind env and nice ────────────

describe("408 criterion 2: disguised or runtime git name behind env and nice is refused in both forms", () => {
  for (const w of ["env", "nice"]) {
    for (const [label, script] of [
      ["quoted", GQ],
      ["backslash", GBS],
      ["ansi-c", GANSI],
      ["runtime", GDYN],
    ] as const) {
      it(w + " bash -c with a " + label + " git name refuses (string)", () => {
        expectRefuse(str(w + " bash -c " + dq(script)));
      });
      it(w + " bash -c with a " + label + " git name refuses (argv)", () => {
        expectRefuse(argv(w, "bash", "-c", script));
      });
    }
  }
});

// ── criterion 3: options and operands before the shell, and chains, do not hide it ──────────────────────────

describe("408 criterion 3: options, operands and chains before a shell do not hide it", () => {
  refuseStr([
    ["nice -n 5 bash -c '" + G + "'"],
    ["timeout 5 bash -c '" + G + "'"],
    ["exec -a x bash -c '" + G + "'"],
    ["time -p bash -c '" + G + "'"],
    ["env nice bash -c '" + G + "'"],
    ["busybox env sh -c '" + G + "'"],
    ["nice busybox sh -c '" + G + "'"],
    ["command eval '" + G + "'", /eval/],
    ["eval '" + G + "'", /eval/],
    ["command unset GIT_DIR && git status", /unset/],
    ["command . ./x.sh"],
  ]);
  refuseArgv([
    [["nice", "-n", "5", "bash", "-c", GQ]],
    [["timeout", "5", "bash", "-c", GQ]],
    [["exec", "-a", "x", "bash", "-c", GQ]],
    [["time", "-p", "bash", "-c", GQ]],
    [["env", "nice", "bash", "-c", GQ]],
    [["busybox", "env", "sh", "-c", GQ]],
    [["command", "eval", G]],
    [["command", "eval", "echo hi"], /eval/],
    [["command", "unset", "GIT_DIR"], /unset/],
  ]);
  it("timeout 60 eslint . keeps its pin (the . is not a setter it runs)", () => expectPin(str("timeout 60 eslint .")));
  it("command eslint . keeps its pin", () => expectPin(str("command eslint .")));
});

// ── criterion 4: text given to env -S, script -c, flock -c, watch and parallel is read or refused ───────────

describe("408 criterion 4: text a program runs as a command is read or refused in both forms", () => {
  refuseStr([
    ["env -S 'git --git-dir=elsewhere status'"],
    ["env -S'git --git-dir=elsewhere status'"],
    ["env -iS 'git status'"],
    ["env --split-string='git --git-dir=elsewhere status'"],
    ["env --split-string 'git --git-dir=elsewhere status'"],
    ["script -c 'git --git-dir=elsewhere status' /dev/null"],
    ["script -qc 'git --git-dir=elsewhere status' /dev/null"],
    ["flock f -c 'git --git-dir=elsewhere status'"],
    ["watch 'git --git-dir=elsewhere status'"],
    ["parallel 'git --git-dir=elsewhere status'"],
    ["echo 'git --git-dir=elsewhere status' | parallel"],
    ["parallel ::: 'git --git-dir=elsewhere status'"],
    ["parallel -j 4 ::: a"],
  ]);
  refuseArgv([
    [["env", "-S", "git --git-dir=elsewhere status"]],
    [["script", "-c", "git --git-dir=elsewhere status", "/dev/null"]],
    [["watch", "git --git-dir=elsewhere status"]],
    [["parallel", ":::", "a"]],
    [["env", "-Sgit --git-dir=elsewhere status"]],
    [["env", "-iS", "git status"]],
    [["env", "--split-string=git --git-dir=elsewhere status"]],
    [["script", "-qc", "git --git-dir=elsewhere status", "/dev/null"]],
    [["flock", "f", "-c", "git --git-dir=elsewhere status"]],
  ]);
  pinStr([
    "env -S 'pnpm test'",
    "script -c 'pnpm test' /dev/null",
    "watch -n 5 'pnpm test'",
    "flock /tmp/l pnpm test",
    "parallel gzip ::: a",
    "parallel gzip",
  ]);
});

// ── criterion 5: flock is a wrapper ─────────────────────────────────────────────────────────────────────────

describe("408 criterion 5: flock runs another program", () => {
  it("refuses flock f bash -c in the string form", () => expectRefuse(str("flock f bash -c '" + G + "'")));
  it("refuses flock f bash -c in the argv form", () => expectRefuse(argv("flock", "f", "bash", "-c", GQ)));
  pinStr(["flock /tmp/l pnpm test"]);
  pinArgv([["flock", "/tmp/l", "pnpm", "test"]]);
});

// ── criterion 6: a shell with no script behind a wrapper ─────────────────────────────────────────────────────

describe("408 criterion 6: a shell with no script behind a wrapper", () => {
  refuseStr([
    ["env bash", /stdin/],
    ["env sh -x", /stdin/],
    ["timeout 5 pnpm run sh"],
    ["find . -name bash", /stdin/],
    ["xargs grep bash"],
    ["nice git grep bash"],
    ["timeout 5 git log -- sh"],
  ]);
  refuseArgv([
    [["env", "bash"], /stdin/],
    [["env", "sh", "-x"], /stdin/],
    [["find", ".", "-name", "bash"], /stdin/],
    [["xargs", "grep", "bash"]],
  ]);
  pinStr(["command -v bash", "command -v bash >/dev/null && pnpm test", "command -V bash"]);
  pinArgv([
    ["command", "-v", "bash"],
    ["command", "-V", "bash"],
  ]);
});

// ── criterion 7: environment changes before a shell or git, sudo and doas ────────────────────────────────────

describe("408 criterion 7: environment changes before a shell or git are refused", () => {
  refuseStr([
    ["env -i bash -c 'git status'", /env -i/],
    ["env -u GIT_DIR bash -c 'git status'", /env -u/],
    ["env -C /x bash -c 'git status'", /env -C/],
    ["nice env -i git status", /env -i/],
    ["nice env -i bash -c 'git status'", /env -i/],
    ["exec -c bash -c 'git status'", /exec -c/],
    ["exec -cl bash -c 'git status'", /exec/],
    ["exec -lc bash -c 'git status'", /exec/],
    ["exec -c git status", /exec -c/],
    ["exec -cl git status", /exec/],
    ["env -u GIT_DIR git status", /env/],
    ["env - git status", /env/],
    ["sudo git status", /sudo/],
    ["doas git status", /doas/],
    ["sudo bash -c 'git status'", /sudo/],
    ["doas bash -c 'git status'", /doas/],
  ]);
  refuseArgv([
    [["nice", "env", "-i", "bash", "-c", GQ]],
    [["nice", "env", "PATH=/x", "bash", "-c", GQ]],
    [["nice", "env", "-i", "git", "status"]],
    [["sudo", "git", "status"]],
    [["doas", "bash", "-c", "git status"]],
    [["env", "-u", "GIT_DIR", "bash", "-c", "git status"]],
    [["env", "-C", "/x", "bash", "-c", "git status"]],
    [["sudo", "bash", "-c", "git status"]],
    [["doas", "git", "status"]],
  ]);
  it("env bash -c 'CI=1 pnpm test' names the variable assignment", () =>
    expectRefuse(str("env bash -c 'CI=1 pnpm test'"), /variable assignment/));
  it("env PATH= before a shell names it (argv)", () => expectRefuse(argv("env", "PATH=/x", "bash", "-c", GQ), /PATH=/));
  it("env GIT_DIR= at a later env of a chain is refused (argv)", () =>
    expectRefuse(argv("nice", "env", "FOO=1", "env", "GIT_DIR=/x", "bash", "-c", "pnpm test")));
  it("env PATH= at a later env of a chain is refused (argv, the env rule itself)", () =>
    expectRefuse(argv("nice", "env", "FOO=1", "env", "PATH=/x", "bash", "-c", "pnpm test"), /PATH=/));
  it("env GIT_DIR= in a string chain is refused (string)", () =>
    expectRefuse(str("nice env FOO=1 env GIT_DIR=/x bash -c 'pnpm test'")));
});

// ── criterion 8: argument-list form keeps every refusal, adds the new ones; nice bash -c pnpm pins ───────────

describe("408 criterion 8: argument-list form", () => {
  refuseArgv([
    [["nice", "bash", "-c", "git status"]],
    [["env", "bash", "-c", "git --git-dir=elsewhere status"]],
    [["nice", "bash", "-c", "git --git-dir=elsewhere status"]],
    [["env", "-i", "bash", "-c", "git status"]],
    [["exec", "-c", "git", "status"]],
    [["command", "exec", "-c", "git", "status"]],
  ]);
  pinArgv([
    ["nice", "bash", "-c", "pnpm test"],
    ["env", "bash", "-c", "pnpm test"],
    ["env", "git", "status"],
    ["timeout", "5", "pnpm", "test"],
  ]);
});

// ── criterion 9: a shell in a container is left alone; before the docker word it is still read ──────────────

describe("408 criterion 9: docker and podman exec or run", () => {
  pinStr(["timeout 600 docker compose exec app sh -c 'CI=1 pnpm test'", "timeout 5 docker exec app sh -c 'pnpm test'"]);
  pinArgv([["timeout", "600", "docker", "compose", "exec", "app", "sh", "-c", "CI=1 pnpm test"]]);
  refuseStr([["timeout 5 bash -c '" + G + "' docker exec"], ["find docker run -exec bash -c '" + G + "' \\;"]]);
});

// ── criterion 10: the pins that must stay ────────────────────────────────────────────────────────────────────

describe("408 criterion 10: pins that must hold in the string form", () => {
  pinStr([
    "env bash -c 'pnpm test'",
    "timeout 5 pnpm test",
    "nice pnpm test",
    "timeout 60 eslint .",
    "command eslint .",
    "env bash run.sh",
    "env git status",
    "pnpm verify",
    "(just verify) 2>&1",
    "nice bash -c 'git status'",
    "nice git status",
    "sudo bash -c 'pnpm test'",
  ]);
});

// ── cold-review rounds (the reviewer's list), refused and pinned ─────────────────────────────────────────────

describe("408 cold review: scan past the first git, exec in the chain, exec -a value", () => {
  refuseStr([
    ["find . -exec git status \\; -exec bash -c '" + G + "' \\;"],
    ["find . -exec git status \\; -exec git --git-dir=x status \\;"],
    ["watch git status ';' git --git-dir=x status"],
    ["command exec -c git status"],
    ["command exec -c bash -c 'git status'"],
    ["command -p exec -c git status"],
    ["nice command exec -c git status"],
    ["exec -c git status"],
    ["exec -a x -c git status"],
    ["exec -a x -c bash -c 'git status'"],
    ["command exec -a x -c git status"],
    ["exec -la x -c git status"],
    ["exec -a bash -c git status"],
    ["exec -a sh -c bash -c 'git status'"],
    ["command exec -a dash -c git status"],
    ["exec -ca bash git status"],
    ["exec -ac bash git status"],
    ["exec -a bash -- -c git status"],
    ["exec -a -c git status"],
  ]);
  refuseArgv([[["command", "exec", "-c", "git", "status"]]]);
  pinStr([
    "command exec git status",
    "timeout 60 kubectl exec -c ctr pod -- sh -c 'pnpm test'",
    "kubectl exec -a x -c ctr pod -- sh -c 'pnpm test'",
    "exec -a x git status",
    "exec git status",
    "exec bash -c 'pnpm test'",
    "exec -a x -c pnpm test",
    "exec -l bash -c 'pnpm test'",
    "exec -l git status",
  ]);
});

// ── accepted false refusals: one test each, refused (guard-design row 44) ─────────────────────────────────────

describe("408 accepted false refusals (guard-design row 44)", () => {
  refuseStr([
    ["find . -name bash", /stdin/],
    ["xargs grep bash"],
    ["timeout 5 pnpm run sh"],
    ["nice git grep bash"],
    ["timeout 5 git log -- sh"],
    ['nice git log --grep="don\'t stop"'],
    // Row 44 quotes the same kind of message after the history-writing subcommand; this log form has the identical planner path and quoted-message shape.
    ["timeout 600 docker compose -f x.yml exec app sh -c 'CI=1 pnpm test'", /assignment/],
    ["env $X git status"],
    ["nice -n $N git status"],
    ["env -iS 'git status'"],
    ["nice git log -m'a b'"],
    ["timeout -k'1 2' 5 pnpm test"],
    ["find . -exec git add {} \\; -exec git status \\;"],
    ["exec pnpm test -c x git status"],
    ["exec -a x bash -c 'pnpm test'"],
    ["exec -a x -- bash -c 'git status'"],
  ]);
});

// ── the limits the catalogue accepts: a program missing from the list, env -i before a git-running program ──

describe("408 limits still not read (pinned)", () => {
  pinStr([
    "env -i pnpm verify",
    "echo 'git --git-dir=elsewhere status' | parallel --tmpdir /tmp",
    "firejail bash -c 'git --git-dir=elsewhere status'",
  ]);
});

// ── the wrapped spawnSync and execSync with shell: true, through pinGitSpawns ────────────────────────────────

const GIT_RUN: GitRun = (args, cwd, env) => {
  const r = spawnSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return r.status === 0 ? r.stdout : null;
};

describe("408 criterion 11: the wrapped spawnSync and execSync with shell: true", () => {
  let repo: string;
  let cp: ChildProcessModule;

  beforeAll(() => {
    repo = fs.realpathSync(fs.mkdtempSync(path.join(tmp, "repo-")));
    execFileSync("git", ["init", "-q"], { cwd: repo });
    fs.writeFileSync(path.join(repo, "a.txt"), "one\n");
    execFileSync("git", [...GIT_ID, "add", "a.txt"], { cwd: repo });
    execFileSync("git", [...GIT_ID, "commit", "-q", "-m", "first"], { cwd: repo });
    const run = hardenExcludedRun(["--project", repo], { ...process.env, HOME: home }, repo, GIT_RUN);
    if (!run.pinned || run.refused !== undefined) throw new Error("the run did not pin: " + JSON.stringify(run));
    cp = { ...childProcess } as unknown as ChildProcessModule;
    pinGitSpawns(cp, { checkouts: run.checkouts, env: run.env }, () => repo, {});
  });

  it("refuses execSync with a shell string (env bash -c, shell: true)", () => {
    expect(() => cp.execSync("env bash -c " + dq(GQ), { cwd: repo, encoding: "utf8" })).toThrow(PinnedRefusal);
  });

  it("refuses spawnSync with shell: true on a shell string behind env", () => {
    const r = cp.spawnSync("env bash -c '" + G + "'", { cwd: repo, shell: true, encoding: "utf8" });
    expect(r.error).toBeInstanceOf(PinnedRefusal);
    expect(r.status).toBe(1);
    expect(String(r.stderr)).toMatch(/Maestro \(pinned run\)/);
  });

  it("refuses an argv spawnSync of env bash -c with a disguised git name", () => {
    const r = cp.spawnSync("env", ["bash", "-c", GQ], { cwd: repo, encoding: "utf8" });
    expect(r.error).toBeInstanceOf(PinnedRefusal);
  });

  it("allows execSync with shell: true on env git (pinned, runs)", () => {
    expect(cp.execSync("env git log --format=%s -1", { cwd: repo, encoding: "utf8" }).trim()).toBe("first");
  });

  it("allows spawnSync with shell: true on nice git (pinned, runs)", () => {
    const r = cp.spawnSync("nice git log --format=%s -1", { cwd: repo, shell: true, encoding: "utf8" });
    expect(r.error).toBeUndefined();
    expect(r.status).toBe(0);
    expect(String(r.stdout).trim()).toBe("first");
  });

  it("allows execSync with shell: true on nice bash -c echo (pinned, runs)", () => {
    expect(cp.execSync("nice bash -c 'echo ok-408'", { cwd: repo, encoding: "utf8" }).trim()).toBe("ok-408");
  });
});
