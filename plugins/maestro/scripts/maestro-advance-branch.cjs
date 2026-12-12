#!/usr/bin/env node
// `218`: advance-branch, the ONE ref update a host worker under the Linux sandbox cannot make itself.
//
//   node <installed plugin>/scripts/maestro-advance-branch.cjs --task NNN --worktree <absolute worktree>
//
// Under bubblewrap a worker cannot update refs/heads/task-NNN, for one of two reasons. Where refs/heads/
// is read-only, git cannot create the ref's .lock there (bwrap binds only paths that exist when the
// sandbox starts): "Unable to create '.../task-NNN.lock': Read-only file system". Where the whole .git is
// writable (`293`, what Claude Code really does), the granted ref is its own bind mount and git cannot
// rename the lock over it: "couldn't set 'refs/heads/task-NNN'". Either way the worker commits on a detached HEAD inside the sandbox and runs this command, which the worktree's own
// .claude/settings.local.json lists in sandbox.excludedCommands (written by `maestro-task-status.cjs
// worker-worktree`). It runs OUTSIDE the sandbox, so it trusts nothing the worker can write:
//
//   - This file is run from the INSTALLED plugin (~/.claude/plugins/...), never from the worktree or
//     the project: a worker that can rename any ancestor folder of a script it can reach could replace
//     the file the exclusion names. `worker-worktree` grants it only when no folder the worker can
//     write contains this file.
//   - Its whole identity is in the exact command text (Claude Code protects the settings file that
//     holds it, and the exclusion matches that text exactly): the task number and the worktree path.
//     Exactly those four arguments, nothing more. Never the cwd, never an environment variable.
//   - It never follows the worktree's `.git` file (the worker can rewrite it): the admin folder is the
//     one under <repo>/.git/worktrees/ whose `gitdir` back-pointer names <worktree>/.git, and every git
//     call names --git-dir and --work-tree. The `.git` file is only compared with that folder.
//   - Git runs with hooks and fsmonitor off and every GIT_* variable dropped.
//   - It moves refs/heads/task-NNN of THAT number only, compare-and-swap, fast-forward only, to the
//     worktree's detached HEAD, then re-attaches HEAD. It never commits and never touches another ref
//     or packed-refs.
//
// Built-in modules only: nothing beside this file is loaded.

"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const say = (msg) => process.stdout.write(`Maestro tasks: advance-branch: ${msg}\n`);
const refuse = (msg) => {
  process.stderr.write(`Maestro tasks: advance-branch REFUSED: ${msg} Nothing was changed.\n`);
  return 1;
};

function realPathOr(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

const isDirNoLink = (p) => {
  try {
    return fs.lstatSync(p).isDirectory();
  } catch {
    return false;
  }
};

const fileOrMissing = (p) => {
  try {
    return fs.lstatSync(p).isFile();
  } catch (err) {
    return err.code === "ENOENT";
  }
};

function advanceBranch(argv) {
  if (argv.length !== 4 || argv[0] !== "--task" || argv[2] !== "--worktree")
    return refuse(
      "it takes exactly `--task NNN --worktree <absolute worktree path>`, as its sandbox exclusion names them."
    );
  const num = argv[1];
  const given = argv[3];
  if (!/^\d+$/.test(num)) return refuse(`--task ${num} is not a task number.`);
  if (!path.isAbsolute(given) || path.normalize(given) !== given)
    return refuse(`--worktree ${given} is not an absolute, normalized path.`);
  const wt = realPathOr(given);
  if (wt !== given) return refuse(`${given} is not the worktree's real path (it resolves to ${wt}).`);
  const m = /^(.+)-task-(\d+)$/.exec(path.basename(wt));
  if (!m || m[2] !== num) return refuse(`${wt} is not the worktree of task ${num} (<repo>-task-${num}).`);
  const self = realPathOr(__filename);
  if (self === wt || self.startsWith(`${path.dirname(wt)}${path.sep}`))
    return refuse(`this helper (${self}) sits beside the worktrees, where a worker could replace it.`);

  const branch = `task-${num}`;
  const ref = `refs/heads/${branch}`;
  const main = path.join(path.dirname(wt), m[1]);
  const dotGit = path.join(main, ".git");
  if (!isDirNoLink(dotGit))
    return refuse(`${dotGit} is not a .git directory, so ${wt} is not one of its task worktrees.`);
  const common = realPathOr(dotGit);
  const worktrees = path.join(common, "worktrees");
  if (!isDirNoLink(worktrees)) return refuse(`${common} has no linked worktrees.`);
  for (const dir of [path.join(common, "refs"), path.join(common, "refs", "heads")])
    if (!isDirNoLink(dir)) return refuse(`${dir} is not a plain directory.`);
  for (const dir of [
    path.join(common, "logs"),
    path.join(common, "logs", "refs"),
    path.join(common, "logs", "refs", "heads"),
  ])
    if (fs.existsSync(dir) && !isDirNoLink(dir)) return refuse(`${dir} is not a plain directory.`);
  for (const file of [path.join(common, "refs", "heads", branch), path.join(common, "logs", "refs", "heads", branch)])
    if (!fileOrMissing(file)) return refuse(`${file} is not a regular file.`);

  // A path as written, with only its folder resolved: a `.git` symlink is never followed into a match.
  const asWritten = (p) => path.join(realPathOr(path.dirname(p)), path.basename(p));
  const own = asWritten(path.join(wt, ".git"));
  const readLink = (dir, name) => {
    try {
      return asWritten(path.resolve(dir, fs.readFileSync(path.join(dir, name), "utf8").trim()));
    } catch {
      return null;
    }
  };
  const matches = fs
    .readdirSync(worktrees)
    .map((n) => path.join(worktrees, n))
    .filter((d) => isDirNoLink(d) && readLink(d, "gitdir") === own && readLink(d, "commondir") !== null);
  if (matches.length !== 1) return refuse(`no single admin directory under ${worktrees} points back at ${own}.`);
  const adminDir = matches[0];
  if (realPathOr(readLink(adminDir, "commondir")) !== common)
    return refuse(`${adminDir} does not belong to ${common}.`);
  // Compared only, never followed: a `.git` file naming anything else means the worker's own git
  // commands were not working on this worktree, so there is nothing safe to advance.
  let named = null;
  try {
    if (!fs.lstatSync(own).isFile()) throw new Error("not a regular file");
    const mm = /^gitdir: (.+)$/m.exec(fs.readFileSync(own, "utf8"));
    if (mm) named = realPathOr(path.resolve(wt, mm[1].trim()));
  } catch {
    named = null;
  }
  if (named !== adminDir)
    return refuse(`${own} does not name ${adminDir}; restore it with \`git worktree repair\` from the main checkout.`);
  // The admin folder is the worker's to write: a symlink there would carry HEAD or its reflog elsewhere.
  if (fs.existsSync(path.join(adminDir, "logs")) && !isDirNoLink(path.join(adminDir, "logs")))
    return refuse(`${path.join(adminDir, "logs")} is not a plain directory.`);
  for (const file of [path.join(adminDir, "HEAD"), path.join(adminDir, "logs", "HEAD")])
    if (!fileOrMissing(file)) return refuse(`${file} is not a regular file.`);

  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith("GIT_")) env[k] = v;
  env.GIT_TERMINAL_PROMPT = "0";
  const g = (args) => {
    const r = spawnSync(
      "git",
      [
        `--git-dir=${adminDir}`,
        `--work-tree=${wt}`,
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "core.fsmonitor=false",
        ...args,
      ],
      { cwd: wt, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
    );
    return { ok: r.status === 0, out: String(r.stdout || "").trim(), err: String(r.stderr || "").trim() };
  };

  const sym = g(["symbolic-ref", "-q", "HEAD"]);
  if (sym.ok) {
    if (sym.out === ref) {
      say(`HEAD is already on ${branch}; nothing to advance (a plain commit there either worked or never ran).`);
      return 0;
    }
    return refuse(`HEAD names ${sym.out}, not ${ref}. Detach it (git switch --detach) and commit first.`);
  }
  const head = g(["rev-parse", "--verify", "--quiet", "HEAD^{commit}"]);
  if (!head.ok || !head.out) return refuse("HEAD names no commit.");
  const next = head.out;
  const cur = g(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
  const old = cur.ok ? cur.out : "";
  if (old && old !== next && !g(["merge-base", "--is-ancestor", old, next]).ok)
    return refuse(`${next.slice(0, 12)} is not a fast-forward of ${branch} (${old.slice(0, 12)}).`);
  if (old !== next) {
    // `old` empty means "must not exist yet": the branch is created, never overwritten. The reflog line is
    // fixed text and a fixed identity, nothing the worker wrote (no commit subject, no repo user.name): git
    // appends it THROUGH a symlink, so a reflog swapped after the checks above gets only inert bytes.
    const upd = g([
      "-c",
      "user.name=maestro",
      "-c",
      "user.email=maestro@localhost",
      "update-ref",
      "--no-deref",
      "-m",
      "maestro advance-branch",
      ref,
      next,
      old,
    ]);
    if (!upd.ok) return refuse(`git update-ref failed: ${upd.err || upd.out}.`);
  }
  const attachErr = attachHead(adminDir, ref);
  if (attachErr)
    return refuse(
      `${branch} was moved to ${next.slice(0, 12)}, but HEAD could not be put back on it (${attachErr}). Run: git switch ${branch}.`
    );
  say(
    old === next
      ? `${branch} already at ${next.slice(0, 12)}; HEAD is back on ${branch}.`
      : `${branch} ${old ? old.slice(0, 12) : "(new)"} -> ${next.slice(0, 12)}; HEAD is back on ${branch}.`
  );
  return 0;
}

// Put HEAD back on `ref` the way git locks a ref: create HEAD.lock exclusively (an existing file or
// symlink there fails it), write it, rename it over HEAD. rename replaces a symlink planted at HEAD
// instead of following it, and no HEAD reflog is written, so nothing outside the admin folder is touched
// however the worker swaps HEAD or logs/HEAD between the checks and this write (`git symbolic-ref`
// appends to logs/HEAD through a symlink). Returns null, or why it failed.
function attachHead(adminDir, ref) {
  const head = path.join(adminDir, "HEAD");
  const lock = `${head}.lock`;
  let fd;
  try {
    fd = fs.openSync(lock, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL, 0o644);
  } catch (e) {
    return `${lock}: ${e.code || e.message}`;
  }
  try {
    fs.writeSync(fd, `ref: ${ref}\n`);
  } catch (e) {
    fs.closeSync(fd);
    fs.rmSync(lock, { force: true });
    return `${lock}: ${e.code || e.message}`;
  }
  fs.closeSync(fd);
  try {
    fs.renameSync(lock, head);
  } catch (e) {
    fs.rmSync(lock, { force: true });
    return `${head}: ${e.code || e.message}`;
  }
  return null;
}

process.exit(advanceBranch(process.argv.slice(2)));
