// What a task worktree holds that git does not (`163`).
//
// A worktree is a fresh checkout: only tracked files travel into it. Two gaps follow, and this module
// owns both, project-agnostically (it names no package manager, test runner, language or file type):
//
//   1. Ignored files that exist ONLY in the worktree (a fixture a `.gitignore` rule keeps out of the
//      commit) pass every step there and are lost with the worktree. `ignoredOnlyInWorktree` lists
//      them so `merge` can stop and the user can commit, delete or waive them.
//   2. Git-excluded `.claude` directories that live below the repo root in the main checkout
//      (`apps/web/.claude`) do not exist in a new worktree. `provisionExcludedDirs` COPIES them in.
//
// The git runner is INJECTED as `(cwd, args) => { ok, out }`: a core module on the app's preview
// path may not import `child_process`, so the caller (the `maestro-task-status.cjs` CLI) owns the
// spawn. `fs`/`path` only, so it rides in the maestro-session bundle (no `node:sqlite`).

import fs from "node:fs";
import path from "node:path";

/** The injected git runner: run `git <args>` in `cwd`; `out` is its stdout. */
export type GitRunner = (cwd: string, args: string[]) => { ok: boolean; out: string };

/** Maestro's own per-session bookkeeping, never user content: never listed as "would be lost". */
const BOOKKEEPING = [".claude/maestro_sessions", ".claude/channels", ".claude/maestro.json"];

const isBookkeeping = (rel: string): boolean =>
  BOOKKEEPING.some((b) => rel === b || rel === `${b}/` || rel.startsWith(`${b}/`));

/** Ignored paths under `cwd`, wholly ignored directories collapsed to one `dir/` entry. */
function ignoredPaths(git: GitRunner, cwd: string): string[] {
  const r = git(cwd, ["ls-files", "--others", "--ignored", "--exclude-standard", "--directory", "-z"]);
  if (!r.ok) return [];
  return r.out.split("\0").filter((p) => p !== "");
}

/**
 * Ignored paths present in the worktree and ABSENT from the main checkout, wholly ignored
 * directories collapsed to one entry. An entry present in both checkouts is environment (installed
 * or generated state the worktree shares the shape of), not something the commit would lose.
 */
export function ignoredOnlyInWorktree(git: GitRunner, mainRoot: string, wtPath: string): string[] {
  const out: string[] = [];
  for (const rel of ignoredPaths(git, wtPath)) {
    if (isBookkeeping(rel)) continue;
    // 231: a dependency folder (node_modules at any depth) is environment, not something a commit would lose.
    if (rel.split("/").includes("node_modules")) continue;
    if (fs.existsSync(path.join(mainRoot, rel))) continue;
    out.push(rel);
  }
  return out;
}

/** The notice for a non-empty `list`: what is at risk and the three ways out. Empty for none. */
export function formatIgnoredNotice(list: string[], wtPath: string): string {
  if (list.length === 0) return "";
  const shown = list.slice(0, 20).map((p) => `  ${p}`);
  if (list.length > shown.length) shown.push(`  ... and ${list.length - shown.length} more`);
  return (
    `Maestro tasks: ${list.length} ignored path(s) exist ONLY in the worktree ${wtPath}. Git ignores them, so the ` +
    `commit does not carry them: whatever depended on them passed here but will not on the merged branch, and they ` +
    `are deleted with the worktree.\n${shown.join("\n")}\n` +
    "Pick one for each:\n" +
    "  1. commit them: `git add -f <path>` in the worktree, then commit (the user approves the commit);\n" +
    "  2. delete them if nothing needs them;\n" +
    "  3. waive the check with `merge <task> --accept-ignored` if losing them is intended.\n"
  );
}

/** Is `rel` inside (or is) a `.claude` directory nested BELOW the repo root, not the root's own? */
function nestedClaudeEntry(rel: string): boolean {
  const parts = rel.replace(/\/$/, "").split("/");
  return parts.length > 1 && parts.slice(1).includes(".claude");
}

/**
 * Copy every git-excluded entry that sits in a `.claude` directory below the repo root of the main
 * checkout (`apps/web/.claude`) into the same place in the worktree. A COPY, never a symlink: a
 * `dir/` ignore rule does not match a symlink, so a link would show up as untracked. After copying,
 * `git status` in the worktree must not list any copy as untracked; one that does (no ignore rule
 * covers it there) is removed again and goes into `warned`, so nothing is left to clean by hand.
 */
export function provisionExcludedDirs(
  git: GitRunner,
  mainRoot: string,
  wtPath: string
): { copied: string[]; warned: string[] } {
  const copied: string[] = [];
  const warned: string[] = [];
  const candidates = ignoredPaths(git, mainRoot).filter((rel) => nestedClaudeEntry(rel));
  const done: string[] = [];
  for (const rel of candidates) {
    const clean = rel.replace(/\/$/, "");
    const src = path.join(mainRoot, clean);
    const dest = path.join(wtPath, clean);
    if (done.some((d) => clean === d || clean.startsWith(`${d}/`))) continue;
    if (fs.existsSync(dest)) continue; // tracked content already there: never overwritten
    try {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.cpSync(src, dest, { recursive: true, force: false, errorOnExist: false, dereference: false });
      done.push(clean);
      copied.push(clean);
    } catch {
      warned.push(clean);
      try {
        fs.rmSync(dest, { recursive: true, force: true });
      } catch {
        // nothing more to do
      }
    }
  }
  if (copied.length === 0) return { copied, warned };

  const status = git(wtPath, ["status", "--porcelain", "--untracked-files=all", "-z"]);
  const untracked = status.ok
    ? status.out
        .split("\0")
        .filter((l) => l.startsWith("?? "))
        .map((l) => l.slice(3))
    : [];
  for (const entry of [...copied]) {
    if (!untracked.some((u) => u === entry || u.startsWith(`${entry}/`))) continue;
    try {
      fs.rmSync(path.join(wtPath, entry), { recursive: true, force: true });
    } catch {
      // reported below anyway
    }
    copied.splice(copied.indexOf(entry), 1);
    warned.push(entry);
  }
  return { copied, warned };
}

/** Is `rel` (below `root`) a file that exists, is untracked and that git ignores (`244`)? */
export function isIgnoredFile(git: GitRunner, root: string, rel: string): boolean {
  // `check-ignore` never reports a tracked file, and it matches a path that does not exist.
  return fs.existsSync(path.join(root, rel)) && git(root, ["check-ignore", "-q", "--", rel]).ok;
}

/**
 * What a session STARTED in a worktree loads or runs from the project's own `.claude/` (`244`). Never
 * the queue, the epics, the channels or the session state: those are read from the main checkout.
 */
const SESSION_RUNTIME_ENTRIES = [
  "scripts",
  "skills",
  "agents",
  "commands",
  "rules",
  "hooks",
  "handoffs",
  "reports",
  "output-styles",
  "settings.json",
  "CLAUDE.md",
];

export interface IgnoredTaskProvision {
  /** `not-ignored`: nothing to do, the worktree gets the task file from git. `present`: already there. */
  task: "copied" | "present" | "not-ignored" | "failed";
  /** How many ignored `.claude` runtime files were copied. */
  runtime: number;
  /** Runtime files that could not be copied (unwritable, untracked in the worktree, or a link left dangling). */
  warned: string[];
  /** Git could not list the runtime files, so none were copied: the worktree must not be used. */
  unlisted?: true;
}

/** Installed dependencies inside a copied folder (a skill's own tooling): never listed, never copied. */
const NEVER_COPIED_DIRS = ["node_modules", ".venv"];

/** A dot-env file holds secrets, so it stays in the main checkout; its committed-style templates do not. */
function isSecretEnvFile(name: string): boolean {
  return /^\.env(\..*)?$|\.env$/.test(name) && !/\.(example|sample|template|dist)$/.test(name);
}

/** Is anything at `p`? Unlike `existsSync`, true for a link whose target is missing. */
function pathPresent(p: string): boolean {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

/** Copy `rel` from `mainRoot` to `wtPath` unless it is there. A copy git would not ignore is removed. */
function copyIgnored(git: GitRunner, mainRoot: string, wtPath: string, rel: string): "copied" | "present" | "failed" {
  const dest = path.join(wtPath, rel);
  if (pathPresent(dest)) return "present"; // never overwritten
  try {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const src = path.join(mainRoot, rel);
    // A link keeps its own text: `cpSync` rewrites a relative one into a path into the MAIN checkout,
    // and refuses one that points at a folder.
    if (fs.lstatSync(src).isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(src), dest);
    else fs.cpSync(src, dest);
    if (git(wtPath, ["check-ignore", "-q", "--", rel]).ok) return "copied";
  } catch {
    // removed below
  }
  try {
    fs.rmSync(dest, { force: true });
  } catch {
    // reported as failed anyway
  }
  return "failed";
}

/**
 * `244`: a project installed in ignored mode keeps `.claude/` out of git, so a new worktree has neither
 * the task file nor the scripts, skills and settings a worker's session needs. When git ignores the task
 * file `taskRel`, copy it and those runtime files into the same places in the worktree. Ignored there
 * too, so no commit, bookkeeping commit or merge ever sees them.
 */
export function provisionIgnoredTask(
  git: GitRunner,
  mainRoot: string,
  wtPath: string,
  taskRel: string
): IgnoredTaskProvision {
  if (!isIgnoredFile(git, mainRoot, taskRel)) return { task: "not-ignored", runtime: 0, warned: [] };
  const task = copyIgnored(git, mainRoot, wtPath, taskRel);
  let runtime = 0;
  const warned: string[] = [];
  const specs = [
    ...SESSION_RUNTIME_ENTRIES.map((e) => `.claude/${e}`),
    // Excluded in git itself, so a skill's dependencies cannot overflow the runner's output buffer.
    ...NEVER_COPIED_DIRS.map((d) => `:(exclude,glob)**/${d}/**`),
  ];
  const listed = git(mainRoot, ["ls-files", "--others", "--ignored", "--exclude-standard", "-z", "--", ...specs]);
  if (!listed.ok) return { task, runtime, warned, unlisted: true };
  const copied: string[] = [];
  for (const rel of listed.out.split("\0").filter((p) => p !== "")) {
    const parts = rel.split("/");
    if (parts.some((p) => NEVER_COPIED_DIRS.includes(p)) || isSecretEnvFile(parts[parts.length - 1])) continue;
    const result = copyIgnored(git, mainRoot, wtPath, rel);
    if (result === "copied") copied.push(rel);
    else if (result === "failed") warned.push(rel);
  }
  runtime = copied.length;
  // A relative link whose target is not part of the checkout or the copy leads nowhere here.
  for (const rel of copied) {
    if (!fs.existsSync(path.join(wtPath, rel)) && fs.existsSync(path.join(mainRoot, rel))) warned.push(rel);
  }
  return { task, runtime, warned };
}

/** What `provisionIgnoredTask` did, for the CLI to print; empty when it copied nothing. */
export function formatIgnoredTaskProvision(r: IgnoredTaskProvision, taskRel: string): string {
  const lines: string[] = [];
  if (r.task === "copied") {
    lines.push(
      `Maestro tasks: copied the ignored task file ${taskRel} into the worktree (git ignores it, so it never reaches a commit; the main checkout's copy stays the record).`
    );
  }
  if (r.runtime) {
    lines.push(
      `Maestro tasks: copied ${r.runtime} ignored .claude file(s) (scripts, skills, settings) the worker's session needs. Edits to them in the worktree are not kept.`
    );
  }
  if (r.warned.length) {
    const shown = r.warned.slice(0, 20).join(", ");
    const more = r.warned.length > 20 ? `, and ${r.warned.length - 20} more` : "";
    lines.push(
      `Maestro tasks: NOT copied (could not be written, git would not ignore the copy, or a link's target is not in the worktree): ${shown}${more}. ` +
        "The worker runs without them; tell the user before launching."
    );
  }
  return lines.length ? `${lines.join("\n")}\n` : "";
}

/** What `provisionExcludedDirs` did, for the CLI to print; empty when it did nothing. */
export function formatExcludedProvision(r: { copied: string[]; warned: string[] }): string {
  const lines: string[] = [];
  if (r.copied.length) {
    lines.push(
      `Maestro tasks: copied git-excluded director${r.copied.length === 1 ? "y" : "ies"} from the main checkout into the worktree (ignored there too, so they never reach a commit): ${r.copied.join(", ")}.`
    );
  }
  if (r.warned.length) {
    lines.push(
      `Maestro tasks: NOT copied (the copy would show up as untracked in the worktree, or could not be written): ${r.warned.join(", ")}. ` +
        "Agents in the worktree run without them; tell the user."
    );
  }
  return lines.length ? `${lines.join("\n")}\n` : "";
}
