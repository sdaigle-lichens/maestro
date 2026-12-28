#!/usr/bin/env node
// Installs the secret scan's pre-commit hook (task 424): `just install-git-hooks`.
//
// Writes two files into the repository's own git hooks folder (`git rev-parse --git-path hooks`, shared by
// every linked worktree):
//   pre-commit                 a POSIX sh hook that runs the copy below on the staged content
//   maestro-secret-scan.mjs    a self-contained copy of .githooks/secret-scan.mjs
// The copy is taken from the default branch's committed content, never from the current worktree, so a
// commit never runs code a worktree can change. Both files carry the MARKER; a file without it is not
// Maestro's and is never overwritten (a pre-commit hook of the user's own is left byte for byte, and the
// message says how to call the scan from it). The reference-transaction hook is never touched. A second run
// with nothing changed writes nothing. `core.hooksPath` must stay unset: it would hide Maestro's
// reference-transaction guard, so the installer refuses when it is set.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const MARKER = "maestro-secret-scan";
export const SCAN_SOURCE = ".githooks/secret-scan.mjs";
export const SCAN_COPY = "maestro-secret-scan.mjs";
export const INSTALL_COMMAND = "just install-git-hooks";

/** A Docker worker (MAESTRO_WORKER_RUNTIME=docker, read as docker-worker.ts reads it): its hooks folder is read-only. */
export const isDockerWorker = (vars = process.env) =>
  (vars.MAESTRO_WORKER_RUNTIME ?? "").trim().toLowerCase() === "docker";

/**
 * The node program the hook runs the copy with (node -e, inside sh single quotes: no single quote in it). It
 * imports the copy, so any failure outside the copy's own findings path (load or uncaught error) exits 2.
 * Under -e, process.argv is [node, <copy>, "staged"], which is what the copy reads.
 */
const LOADER = [
  'const fail = (e) => { process.stderr.write("secret scan: could not run: " + String((e && e.message) || e) + "\\n"); process.exit(2); };',
  'process.on("uncaughtException", fail); process.on("unhandledRejection", fail);',
  'import(require("node:url").pathToFileURL(process.argv[1]).href).catch(fail);',
].join(" ");

/** The pre-commit hook text: runs the installed copy; any exit other than 0 refuses the commit. */
export const HOOK_TEXT = [
  "#!/bin/sh",
  "# " +
    MARKER +
    ": written by .githooks/install-git-hooks.mjs (" +
    INSTALL_COMMAND +
    "); refreshed by it, never edited by hand.",
  "# Runs the installed copy of the secret scan on the staged content. Exit 1: findings; any other failure",
  "# (no node, a crash) also refuses the commit. The copy is loaded through import() so that a failure while",
  "# loading it (a syntax error, a missing import, a top-level throw), which node would end with exit 1, exits 2.",
  'scan="$(dirname "$0")/' + SCAN_COPY + '"',
  "node -e '" + LOADER + '\' "$scan" staged',
  "status=$?",
  '[ "$status" -eq 0 ] && exit 0',
  'if [ "$status" -ne 1 ]; then',
  '  echo "secret scan: the scan could not run (exit $status), so the commit is refused. Check that node is on PATH, then run: ' +
    INSTALL_COMMAND +
    '" >&2',
  "fi",
  "exit 1",
  "",
].join("\n");

function git(cwd, args) {
  const res = spawnSync("git", args, { cwd, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  if (res.error) throw new Error("git could not run: " + res.error.message);
  return { ok: res.status === 0, out: res.stdout, err: res.stderr.toString("utf8").trim() };
}

function gitText(cwd, args) {
  const res = git(cwd, args);
  if (!res.ok) throw new Error("git " + args.join(" ") + " failed: " + res.err);
  return res.out.toString("utf8").trim();
}

/** The default branch's local name: origin's HEAD when it is set, else main, else master. */
export function defaultBranch(cwd) {
  const head = git(cwd, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
  const candidates = head.ok
    ? [
        head.out
          .toString("utf8")
          .trim()
          .replace(/^origin\//, ""),
        "main",
        "master",
      ]
    : ["main", "master"];
  for (const name of candidates) {
    if (name && git(cwd, ["rev-parse", "--verify", "--quiet", "refs/heads/" + name]).ok) return name;
  }
  return null;
}

/** The hooks folder, absolute. Throws when core.hooksPath is set. */
export function hooksDir(cwd) {
  const set = git(cwd, ["config", "--get", "core.hooksPath"]);
  if (set.ok && set.out.toString("utf8").trim())
    throw new Error(
      "core.hooksPath is set; unset it (git config --unset core.hooksPath): Maestro's reference-transaction guard needs the default hooks folder"
    );
  return path.resolve(cwd, gitText(cwd, ["rev-parse", "--git-path", "hooks"]));
}

/** The scan as the default branch holds it, or throws saying why. */
export function defaultBranchScan(cwd) {
  const branch = defaultBranch(cwd);
  if (!branch) throw new Error("no default branch (main or master) to take the scan from");
  const res = git(cwd, ["cat-file", "blob", "refs/heads/" + branch + ":" + SCAN_SOURCE]);
  if (!res.ok)
    throw new Error("the " + branch + " branch has no " + SCAN_SOURCE + " yet: install after it is merged there");
  const text = res.out.toString("utf8");
  if (!text.includes(MARKER)) throw new Error(branch + ":" + SCAN_SOURCE + " has no " + MARKER + " marker");
  return { branch, text };
}

/** A regular file's text, null when absent; "foreign" for a symbolic link or anything not a file. */
function readOwn(file) {
  let st;
  try {
    st = fs.lstatSync(file);
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
  if (!st.isFile()) return { foreign: true };
  return { text: fs.readFileSync(file, "utf8"), mode: st.mode & 0o777 };
}

/**
 * How the installed hook compares with what an install would write now: "current", "missing" (no hook,
 * or no copy), "outdated" (a Maestro file differs), or "foreign" (a pre-commit hook of the user's own that
 * does not run the installed copy; one that does is judged by the copy alone).
 */
export function hookStatus(cwd) {
  const dir = hooksDir(cwd);
  const { text } = defaultBranchScan(cwd);
  const hook = readOwn(path.join(dir, "pre-commit"));
  const copy = readOwn(path.join(dir, SCAN_COPY));
  if (hook && (hook.foreign || !hook.text.includes(MARKER))) {
    if (hook.text?.includes(SCAN_COPY) && copy && !copy.foreign) return copy.text === text ? "current" : "outdated";
    return "foreign";
  }
  if (!hook || !copy || copy.foreign) return "missing";
  return hook.text === HOOK_TEXT && copy.text === text ? "current" : "outdated";
}

/** Writes file atomically (temp file and rename in the same folder) unless it already holds text and mode. */
function writeIfChanged(file, text, mode, existing) {
  if (existing && existing.text === text && existing.mode === mode) return false;
  const tmp = file + ".tmp-" + process.pid;
  fs.writeFileSync(tmp, text, { mode, flag: "wx" });
  try {
    fs.chmodSync(tmp, mode);
    fs.renameSync(tmp, file);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
  return true;
}

/** Installs or refreshes. Returns { lines, ok }: the lines to print, ok false when the hook is not in place. */
export function install(cwd) {
  if (isDockerWorker())
    return {
      ok: false,
      lines: [
        "install-git-hooks: a Docker worker's git hooks folder is read-only; run " + INSTALL_COMMAND + " on the host",
      ],
    };
  const dir = hooksDir(cwd);
  const { branch, text } = defaultBranchScan(cwd);
  fs.mkdirSync(dir, { recursive: true });
  const lines = [];
  const copyFile = path.join(dir, SCAN_COPY);
  const copy = readOwn(copyFile);
  if (copy && (copy.foreign || !copy.text.includes(MARKER)))
    return {
      ok: false,
      lines: [
        "install-git-hooks: " +
          copyFile +
          " is not Maestro's; left as it is. Move it away, then run " +
          INSTALL_COMMAND +
          " again",
      ],
    };
  if (writeIfChanged(copyFile, text, 0o644, copy))
    lines.push("install-git-hooks: wrote " + copyFile + " from " + branch);
  const hookFile = path.join(dir, "pre-commit");
  const hook = readOwn(hookFile);
  if (hook && (hook.foreign || !hook.text.includes(MARKER))) {
    lines.push(
      "install-git-hooks: " +
        hookFile +
        ' is a pre-commit hook of your own; left as it is. To scan commits, add this line to it: node "$(dirname "$0")/' +
        SCAN_COPY +
        '" staged || exit 1'
    );
    return { ok: hook.text?.includes(SCAN_COPY) ?? false, lines };
  }
  if (writeIfChanged(hookFile, HOOK_TEXT, 0o755, hook)) lines.push("install-git-hooks: wrote " + hookFile);
  if (lines.length === 0) lines.push("install-git-hooks: up to date (" + dir + ")");
  return { ok: true, lines };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { ok, lines } = install(process.cwd());
    for (const line of lines) (ok ? process.stdout : process.stderr).write(line + "\n");
    process.exitCode = ok ? 0 : 1;
  } catch (err) {
    process.stderr.write("install-git-hooks: " + (err instanceof Error ? err.message : String(err)) + "\n");
    process.exitCode = 1;
  }
}
