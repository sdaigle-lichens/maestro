#!/usr/bin/env node
// Decides whether a Backend workflow run takes the cold review step (task 346).
//
//   node scripts/guard-diff-check.mjs [<base>..HEAD | <base>..<ref>]
//
// Prints exactly one word on stdout, the edge the orchestrator takes after the manager review's
// on-track verdict:
//   cold-review  the diff touches a file listed in .claude/skills/guard-design/guarded-files.txt
//   skip         it touches none of them
//
// Project-only: it ships in no plugin and has no .claude/scripts mirror. With no argument the base is
// the fork point of HEAD and the default branch (main, else master). When the range ends at HEAD (or
// has no end), uncommitted and untracked files count too, since the manager review runs before the
// task is committed. Fail closed: a missing or unreadable list, an empty list, a git error or a bad
// argument prints cold-review (the reason goes to stderr), never skip.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const LIST = ".claude/skills/guard-design/guarded-files.txt";

function git(root, args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function lines(text) {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
}

/** A list entry is a repository path; `*` matches within one path segment, `**` across segments. */
export function patternRegex(pattern) {
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "*" && pattern[i + 1] === "*") {
      re += ".*";
      i++;
    } else if (ch === "*") re += "[^/]*";
    else re += ch.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

function defaultBase(root) {
  for (const branch of ["main", "master"]) {
    try {
      return git(root, ["merge-base", "HEAD", branch]).trim();
    } catch {
      // try the next name
    }
  }
  throw new Error("no main or master branch to take the fork point from");
}

function changedFiles(root, range) {
  const parts = range === undefined ? [defaultBase(root), "HEAD"] : range.split("..");
  const [base, end] = parts;
  if (parts.length !== 2 || !base || base.startsWith("-") || (end && end.startsWith("-"))) {
    throw new Error(`not a <base>..<ref> range: ${range}`);
  }
  if (end && end !== "HEAD") return lines(git(root, ["diff", "--name-only", "--no-renames", `${base}..${end}`, "--"]));
  // Ending at HEAD: the work tree against the base (committed and uncommitted), plus untracked files.
  const tracked = lines(git(root, ["diff", "--name-only", "--no-renames", base, "--"]));
  const untracked = lines(git(root, ["ls-files", "--others", "--exclude-standard"]));
  return [...tracked, ...untracked];
}

function decide() {
  const args = process.argv.slice(2);
  if (args.length > 1) throw new Error("expects at most one argument, a <base>..HEAD range");
  const root = git(process.cwd(), ["rev-parse", "--show-toplevel"]).trim();
  const patterns = lines(fs.readFileSync(path.join(root, LIST), "utf8")).map(patternRegex);
  if (patterns.length === 0) throw new Error(`${LIST} lists no file`);
  const hits = changedFiles(root, args[0]).filter((f) => patterns.some((p) => p.test(f)));
  for (const f of hits) process.stderr.write(`guarded: ${f}\n`);
  return hits.length > 0 ? "cold-review" : "skip";
}

let edge;
try {
  edge = decide();
} catch (err) {
  process.stderr.write(`guard-diff-check: ${err instanceof Error ? err.message : String(err)}; failing closed\n`);
  edge = "cold-review";
}
process.stdout.write(`${edge}\n`);
