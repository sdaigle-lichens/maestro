// Build an expensive fixture once per test file, then copy it per test (277).
//
// A fresh `installRuntime` plus `git init` and a first commit costs about 350 ms per test on an idle
// machine, and three times that under the suite's parallel load; copying the finished tree, `.git`
// included, costs about 10 ms. `fromTemplate(key, dest, build)` runs `build` once per `key` into a
// template directory whose last segment matches `dest`'s, then copies that tree to `dest`.
//
// What a builder must not do: create a git worktree (its `.git/worktrees` entry stores an absolute
// path) or start anything that outlives it. Add worktrees after the copy, per test.
//
// Absolute paths the builder left in files (an install's channel `Edit(...)` allow rule in
// `.claude/settings.local.json`, an epic's recorded project dir) are rewritten from the template's
// root to `dest` on every copy, and so is the root's `<name>-<hash8>` worker folder segment (the
// workers-cache sandbox entries an install writes). Paths inside `.git` are not: hence no worktrees in
// a builder.
//
// Templates live under the per-file HOME that `test/setup-isolation.ts` creates and removes in its
// `afterAll`, and vitest isolates modules per file, so the cache never leaks across files.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { workerProjectSegment } from "../../src/core/worker-runtime.js";

interface Template {
  root: string;
  /** Files (relative to root) that name `root` or its worker segment, rewritten on each copy. */
  pathFiles: string[];
}

const templates = new Map<string, Promise<Template>>();
const syncTemplates = new Map<string, Template>();

/** Every file outside `.git` whose text names `root` or its segment (found once, at build time). */
function findPathFiles(root: string): string[] {
  const out: string[] = [];
  const segment = workerProjectSegment(root);
  const names = (text: string) => text.includes(root) || text.includes(segment);
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== ".git" && entry.name !== "node_modules") walk(p);
      } else if (entry.isFile() && fs.statSync(p).size < 1_000_000 && names(fs.readFileSync(p, "utf8"))) {
        out.push(path.relative(root, p));
      }
    }
  };
  walk(root);
  return out;
}

function templateRoot(dest: string): string {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.homedir(), "maestro-template-")));
  const root = path.join(base, path.basename(dest));
  fs.mkdirSync(root, { recursive: true });
  return root;
}

/**
 * The rewritten files, refusing any that git tracks: rewriting a committed file would leave the
 * copy with an uncommitted change the original fixture never had. Build such a fixture per test.
 */
function checkedPathFiles(root: string): string[] {
  const files = findPathFiles(root);
  if (files.length && fs.existsSync(path.join(root, ".git"))) {
    const tracked = execFileSync("git", ["ls-files", "--", ...files], { cwd: root, encoding: "utf8" }).trim();
    if (tracked)
      throw new Error(
        `fromTemplate: the template commits files naming its own path, so a copy would be dirty: ${tracked}`
      );
  }
  return files;
}

async function build(dest: string, builder: (root: string) => unknown): Promise<Template> {
  const root = templateRoot(dest);
  await builder(root);
  return { root, pathFiles: checkedPathFiles(root) };
}

function copy(t: Template, dest: string): string {
  fs.cpSync(t.root, dest, { recursive: true });
  const [from, to] = [workerProjectSegment(t.root), workerProjectSegment(dest)];
  for (const rel of t.pathFiles) {
    const file = path.join(dest, rel);
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replaceAll(t.root, dest).replaceAll(from, to));
  }
  return dest;
}

/** `fromTemplate` for a synchronous builder, so a synchronous fixture helper stays synchronous. */
export function fromTemplateSync(key: string, dest: string, builder: (root: string) => void): string {
  let t = syncTemplates.get(key);
  if (!t) {
    const root = templateRoot(dest);
    builder(root);
    t = { root, pathFiles: checkedPathFiles(root) };
    syncTemplates.set(key, t);
  }
  return copy(t, dest);
}

/**
 * Copy the template for `key` to `dest`, building it with `builder(root)` the first time. `root` has
 * the same last path segment as `dest`, and its parent is a scratch directory the builder may use
 * (for sqlite stores, say). Every call with the same `key` must build the same tree.
 */
export async function fromTemplate(key: string, dest: string, builder: (root: string) => unknown): Promise<string> {
  let pending = templates.get(key);
  if (!pending) {
    pending = build(dest, builder);
    templates.set(key, pending);
  }
  return copy(await pending, dest);
}
