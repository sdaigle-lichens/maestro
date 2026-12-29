#!/usr/bin/env node
// affected-tests.mjs: finds the tests the current change affects, runs them once, and prints only counts,
// failures and a log path (task 438). A tool of this repository, not published with the plugin.
//
//   just affected-tests                     the working tree (commits, staged, unstaged, untracked) against its base
//   just affected-tests --base <rev>        the working tree against <rev>
//   just affected-tests --range <a>..<b>    the change from <a> to <b>, read from <b>'s tree (a replay)
//   just affected-tests --list              select only: one "<test file>\t<sources>" line per test, nothing run
//
// The base is the fork point of HEAD and the default branch (scripts/verify-base.mjs), else MAESTRO_WORKER_BASE.
//
// A test is selected from four sources:
//   changed   a test file the change adds or edits
//   imports   a test that imports a changed file, directly or through other modules (relative imports and
//             workspace packages, from import/export ... from, import(), require() and vi.mock())
//   text      a test that contains a phrase the change adds, edits or removes: from each changed line (string
//             literals in code, the whole line elsewhere, split at backticks and **), five consecutive words, or a
//             whole three- or four-word phrase of 15 characters or more. Words compare case-folded, punctuation
//             between them ignored. A phrase found in more than TOO_COMMON test files is too broad and dropped,
//             as a bare script name would be.
//   fixed     FIXED_TESTS: the tests that check the whole suite or the guards, always run
//
// Selection the script cannot work out makes the run incomplete: it says why and exits 2, never 0, also when
// every test passed. That is: no base, a git command that fails, and a test it did not select that imports,
// directly or through other modules, a relative path that resolves to no file (the missing link could lead to
// the change). Failing tests exit 1. It lowers the misses; it does not replace the full run at the landing.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { verifyBase } from "./verify-base.mjs";

/** The tests that check the whole suite or the guards, repository-relative. */
export const FIXED_TESTS = [
  "apps/maestro/test/core/run-script.test.ts",
  "apps/maestro/test/core/parity.test.ts",
  "apps/maestro/test/core/hook-registration-parity.test.ts",
  "apps/maestro/test/core/context-size-300.test.ts",
  "apps/maestro/test/core/short-reply-425.test.ts",
  "apps/maestro/test/auto-lint-scope.test.ts",
];

/** The one test package and what vitest's unit project runs in it. */
export const TEST_PACKAGE = "apps/maestro";
export const isTestFile = (p) => p.startsWith(TEST_PACKAGE + "/test/") && p.endsWith(".test.ts");

export const CODE_EXT = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const RESOLVE_EXT = [...CODE_EXT, ".json"];
const isCode = (p) => CODE_EXT.includes(path.posix.extname(p));
const IGNORED_DIRS = /(^|\/)(node_modules|dist|out|\.turbo|coverage)\//;

/** A phrase in more test files than this names nothing in particular. */
export const TOO_COMMON = 25;
const WINDOW = 5;
const SHORT_MIN_WORDS = 3;
const SHORT_MIN_CHARS = 15;

// ---------------------------------------------------------------------------------------------- git

export class SelectionError extends Error {}

function git(root, args, input) {
  const res = spawnSync("git", args, {
    cwd: root,
    input,
    maxBuffer: 512 * 1024 * 1024,
    stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
  });
  if (res.error || res.status !== 0) {
    const why = res.error ? res.error.message : (res.stderr ?? "").toString().trim().split("\n")[0];
    throw new SelectionError("git " + args.slice(0, 3).join(" ") + " failed: " + why);
  }
  return res.stdout;
}

// --------------------------------------------------------------------------------------------- tree

/** Every file of the tree, as a Set of repository-relative paths, and the text of its code files. */
export function readTree(root, rev) {
  if (!rev) {
    const names = git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"])
      .toString("utf8")
      .split("\0")
      .filter(Boolean);
    const files = new Set();
    const text = new Map();
    for (const name of names) {
      if (IGNORED_DIRS.test(name)) continue;
      const abs = path.join(root, name);
      if (!fs.existsSync(abs)) continue; // deleted, not yet staged
      files.add(name);
      if (isCode(name)) text.set(name, fs.readFileSync(abs, "utf8"));
    }
    return { files, text };
  }
  const names = git(root, ["ls-tree", "-r", "-z", "--name-only", rev])
    .toString("utf8")
    .split("\0")
    .filter((n) => n && !IGNORED_DIRS.test(n));
  const files = new Set(names);
  const code = names.filter(isCode);
  const text = new Map();
  if (code.length === 0) return { files, text };
  const out = git(root, ["cat-file", "--batch"], code.map((n) => rev + ":" + n).join("\n") + "\n");
  let at = 0;
  for (const name of code) {
    const nl = out.indexOf(10, at);
    const header = out.subarray(at, nl).toString("utf8").split(" ");
    if (header[1] === "missing" || header.length < 3) throw new SelectionError("git cat-file: " + name + " missing");
    const size = Number(header[2]);
    text.set(name, out.subarray(nl + 1, nl + 1 + size).toString("utf8"));
    at = nl + 1 + size + 1;
  }
  return { files, text };
}

// --------------------------------------------------------------------------------------------- diff

/** The unified diff split per file: { path, oldPath, added: string[], removed: string[], binary }. */
export function parseDiff(diff) {
  const out = [];
  let cur = null;
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) {
      cur = { path: null, oldPath: null, added: [], removed: [], binary: false };
      out.push(cur);
      const m = /^diff --git a\/(.*) b\/(.*)$/.exec(line);
      if (m) {
        cur.oldPath = m[1];
        cur.path = m[2];
      }
      continue;
    }
    if (!cur) continue;
    if (line.startsWith("--- ")) cur.oldPath = line === "--- /dev/null" ? null : line.slice(4).replace(/^a\//, "");
    else if (line.startsWith("+++ ")) cur.path = line === "+++ /dev/null" ? null : line.slice(4).replace(/^b\//, "");
    else if (line.startsWith("rename from ")) cur.oldPath = line.slice(12);
    else if (line.startsWith("rename to ")) cur.path = line.slice(10);
    else if (line.startsWith("deleted file mode")) cur.deleted = true;
    else if (line.startsWith("Binary files ")) cur.binary = true;
    else if (line.startsWith("+")) cur.added.push(line.slice(1));
    else if (line.startsWith("-")) cur.removed.push(line.slice(1));
  }
  for (const f of out) if (f.deleted) f.path = null;
  return out;
}

/** The change: the parsed diff, plus untracked files as wholly added when the working tree is read. */
export function readChange(root, { base, range }) {
  const args = ["diff", "--no-color", "--no-ext-diff", "-M", "--unified=0"];
  if (range) {
    const [a, b] = range.split("..");
    if (!a || !b) throw new SelectionError("--range needs <a>..<b>, got " + range);
    return parseDiff(git(root, [...args, a, b]).toString("utf8"));
  }
  const files = parseDiff(git(root, [...args, base]).toString("utf8"));
  const untracked = git(root, ["ls-files", "-z", "--others", "--exclude-standard"])
    .toString("utf8")
    .split("\0")
    .filter((n) => n && !IGNORED_DIRS.test(n));
  for (const name of untracked) {
    const buf = fs.readFileSync(path.join(root, name));
    const binary = buf.subarray(0, 8000).includes(0);
    files.push({
      path: name,
      oldPath: null,
      added: binary ? [] : buf.toString("utf8").split("\n"),
      removed: [],
      binary,
    });
  }
  return files;
}

// ------------------------------------------------------------------------------------------ imports

/**
 * The code with comments, regex literals and template literals blanked, and every quoted string holding
 * whitespace or a parenthesis emptied: a module specifier has neither, and an import written inside a fixture
 * string is no import.
 */
export function stripForImports(src) {
  let out = "";
  let i = 0;
  let prev = ""; // the last significant character, to tell a regex literal from a division
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === "/" && d === "/") {
      while (i < n && src[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && d === "*") {
      const end = src.indexOf("*/", i + 2);
      const stop = end === -1 ? n : end + 2;
      out += src.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop;
      continue;
    }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
      const body = src.slice(i + 1, j);
      out += c + (/[\s()]/.test(body) ? "" : body) + c;
      i = j + 1;
      prev = c;
      continue;
    }
    if (c === "\x60") {
      let j = i + 1;
      let depth = 0;
      while (j < n) {
        if (src[j] === "\\") {
          j += 2;
          continue;
        }
        if (depth === 0 && src[j] === "\x60") break;
        if (src[j] === "$" && src[j + 1] === "{") {
          depth++;
          j += 2;
          continue;
        }
        if (depth > 0 && src[j] === "}") depth--;
        j++;
      }
      out += src.slice(i, j + 1).replace(/[^\n]/g, " ");
      i = j + 1;
      prev = "\x60";
      continue;
    }
    if (c === "/" && (prev === "" || "(,=:[!&|?{};+-*%<>~^".includes(prev))) {
      let j = i + 1;
      let inClass = false;
      while (j < n && src[j] !== "\n") {
        if (src[j] === "\\") {
          j += 2;
          continue;
        }
        if (src[j] === "[") inClass = true;
        else if (src[j] === "]") inClass = false;
        else if (src[j] === "/" && !inClass) break;
        j++;
      }
      out += " ".repeat(j + 1 - i);
      i = j + 1;
      prev = "/";
      continue;
    }
    out += c;
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out;
}

const IMPORT_RES = [
  /(?:^|[;\n}])\s*(?:import|export)\b[^;'"]*?\bfrom\s*['"]([^'"\n]+)['"]/g,
  /(?:^|[;\n])\s*import\s*['"]([^'"\n]+)['"]/g,
  /\b(?:require|import|mock|doMock|importActual|requireActual|unmock)\s*\(\s*['"]([^'"\n]+)['"]/g,
];

/** The module specifiers a code file names. */
export function importSpecifiers(src) {
  const code = stripForImports(src);
  const specs = new Set();
  for (const re of IMPORT_RES) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(code))) specs.add(m[1]);
  }
  return [...specs];
}

/** The workspace packages: name -> repository-relative folder. */
function workspacePackages(files, root, rev) {
  const pkgs = new Map();
  for (const f of files) {
    const m = /^((?:apps|packages)\/[^/]+)\/package\.json$/.exec(f);
    if (!m) continue;
    const raw = rev ? git(root, ["show", rev + ":" + f]).toString("utf8") : fs.readFileSync(path.join(root, f), "utf8");
    let name;
    try {
      name = JSON.parse(raw).name;
    } catch {
      throw new SelectionError(f + " is no readable package.json");
    }
    if (name) pkgs.set(name, m[1]);
  }
  return pkgs;
}

/** A relative specifier resolved against the tree: a path, or null. */
export function resolveRelative(from, spec, exists) {
  const clean = spec.replace(/[?#].*$/, "");
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), clean));
  const tries = [base, ...RESOLVE_EXT.map((e) => base + e), ...RESOLVE_EXT.map((e) => base + "/index" + e)];
  const ext = path.posix.extname(base);
  if ([".js", ".jsx", ".mjs", ".cjs"].includes(ext)) {
    const stem = base.slice(0, -ext.length);
    tries.push(stem + ".ts", stem + ".tsx", stem + ".mts", stem + ".cts");
  }
  return tries.find(exists) ?? null;
}

/** imported -> its importers, plus every relative import that resolves to nothing. gone: paths the change deleted. */
export function importGraph(tree, pkgs, gone = new Set()) {
  const exists = (p) => tree.files.has(p) || gone.has(p);
  const importers = new Map();
  const unresolved = [];
  const add = (to, from) => {
    if (!importers.has(to)) importers.set(to, new Set());
    importers.get(to).add(from);
  };
  const pkgFiles = new Map();
  for (const [, dir] of pkgs)
    pkgFiles.set(
      dir,
      [...tree.files].filter((f) => f.startsWith(dir + "/") && isCode(f))
    );
  for (const [from, src] of tree.text) {
    for (const spec of importSpecifiers(src)) {
      if (spec.startsWith(".")) {
        const to = resolveRelative(from, spec, exists);
        if (to) add(to, from);
        else unresolved.push({ from, spec });
        continue;
      }
      for (const [name, dir] of pkgs) {
        if (spec === name || spec.startsWith(name + "/")) for (const f of pkgFiles.get(dir)) add(f, from);
      }
    }
  }
  return { importers, unresolved };
}

/** Everything that imports one of starts, directly or through other modules, the starts included. */
export function importersOf(importers, starts) {
  const seen = new Set(starts);
  const queue = [...starts];
  while (queue.length) {
    const cur = queue.pop();
    for (const next of importers.get(cur) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return seen;
}

// --------------------------------------------------------------------------------------------- text

/** Case-folded words, punctuation between them dropped. */
export function words(text) {
  return (
    text
      .replace(/\\/g, " ")
      .toLowerCase()
      .match(/[a-z0-9_$@][a-z0-9_$@'’./:-]*/g) ?? []
  )
    .map((w) => w.replace(/[.'’/:-]+$/, ""))
    .filter(Boolean);
}

const STRING_RE = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|\x60((?:[^\x60\\]|\\.)*)\x60/g;

/** The text units of one changed line: string literal contents in code, the line elsewhere; split at backticks and **. */
export function lineSegments(line, code) {
  let pieces = [line];
  if (code) {
    pieces = [];
    STRING_RE.lastIndex = 0;
    let m;
    while ((m = STRING_RE.exec(line))) pieces.push((m[1] ?? m[2] ?? m[3] ?? "").replace(/\$\{[^}]*\}/g, "\x60"));
  }
  return pieces.flatMap((p) => p.split(/\x60|\*\*/));
}

/** The phrases of a set of lines: five-word windows, or a whole short phrase. */
export function phrases(lines, code) {
  const out = new Set();
  for (const line of lines) {
    for (const seg of lineSegments(line, code)) {
      const w = words(seg);
      if (w.length >= WINDOW) {
        for (let i = 0; i + WINDOW <= w.length; i++) out.add(w.slice(i, i + WINDOW).join(" "));
      } else if (w.length >= SHORT_MIN_WORDS && seg.trim().length >= SHORT_MIN_CHARS) out.add(w.join(" "));
    }
  }
  return out;
}

/** The phrases the change adds or removes, per changed non-test file: those on one side only. */
export function changedPhrases(changes) {
  const all = new Set();
  for (const f of changes) {
    if (f.binary) continue;
    const p = f.path ?? f.oldPath;
    if (isTestFile(p)) continue;
    const code = isCode(p);
    const added = phrases(f.added, code);
    const removed = phrases(f.removed, code);
    for (const x of added) if (!removed.has(x)) all.add(x);
    for (const x of removed) if (!added.has(x)) all.add(x);
  }
  return all;
}

/** test file -> the phrases it contains, and the phrases too common to count. */
export function matchPhrases(testTexts, wanted) {
  const byLen = new Map();
  for (const p of wanted) {
    const n = p.split(" ").length;
    if (!byLen.has(n)) byLen.set(n, new Set());
    byLen.get(n).add(p);
  }
  const firsts = new Set([...wanted].map((p) => p.split(" ")[0]));
  const hits = new Map();
  for (const [test, src] of testTexts) {
    const w = words(src);
    for (let i = 0; i < w.length; i++) {
      if (!firsts.has(w[i])) continue;
      for (const [n, set] of byLen) {
        if (i + n > w.length) continue;
        const g = w.slice(i, i + n).join(" ");
        if (!set.has(g)) continue;
        if (!hits.has(g)) hits.set(g, new Set());
        hits.get(g).add(test);
      }
    }
  }
  const tooCommon = [];
  const tests = new Map();
  for (const [g, set] of hits) {
    if (set.size > TOO_COMMON) {
      tooCommon.push(g);
      continue;
    }
    for (const t of set) {
      if (!tests.has(t)) tests.set(t, []);
      tests.get(t).push(g);
    }
  }
  return { tests, tooCommon };
}

// ----------------------------------------------------------------------------------------- selection

const plural = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many);

/**
 * The affected tests: { tests: Map(test -> Set(source)), incomplete: string[], notes: string[], base, changed,
 * byText }. Throws SelectionError when nothing can be selected at all.
 */
export function selectTests(root, { base, range, env = process.env } = {}) {
  const incomplete = [];
  const notes = [];
  let label = range ?? base;
  if (!range && !base) {
    const vb = verifyBase(root, env);
    if (vb.ok) {
      base = vb.mergeBase;
      label = "the fork point with " + vb.label + " (" + base.slice(0, 12) + ")";
    } else if (env.MAESTRO_WORKER_BASE) {
      base = env.MAESTRO_WORKER_BASE;
      label = "MAESTRO_WORKER_BASE (" + base.slice(0, 12) + ")";
    } else throw new SelectionError("no base to compare with: " + vb.reason + ", and MAESTRO_WORKER_BASE is unset");
  }

  const rev = range ? range.split("..")[1] : null;
  const changes = readChange(root, { base, range });
  const tree = readTree(root, rev);
  const tests = new Map();
  const pick = (t, why) => {
    if (!tree.files.has(t)) return;
    if (!tests.has(t)) tests.set(t, new Set());
    tests.get(t).add(why);
  };

  const changedPaths = new Set();
  const gone = new Set();
  for (const f of changes) {
    if (f.path) changedPaths.add(f.path);
    if (f.oldPath) changedPaths.add(f.oldPath);
    if (f.oldPath && !tree.files.has(f.oldPath)) gone.add(f.oldPath);
    if (f.path && isTestFile(f.path)) pick(f.path, "changed");
  }

  const pkgs = workspacePackages(tree.files, root, rev);
  const { importers, unresolved } = importGraph(tree, pkgs, gone);
  for (const f of importersOf(importers, changedPaths)) if (isTestFile(f)) pick(f, "imports");

  const testTexts = new Map([...tree.text].filter(([p]) => isTestFile(p)));
  const { tests: byText, tooCommon } = matchPhrases(testTexts, changedPhrases(changes));
  for (const t of byText.keys()) pick(t, "text");
  if (tooCommon.length)
    notes.push(
      plural(tooCommon.length, "phrase") + " found in more than " + TOO_COMMON + " test files skipped as too broad"
    );

  for (const t of FIXED_TESTS) {
    if (tree.files.has(t)) pick(t, "fixed");
    else if (range) notes.push("fixed test " + t + " is not in " + rev + " (a replay of an older tree)");
    else incomplete.push("fixed test " + t + " does not exist");
  }

  // A test not selected whose imports lead to a path that resolves to nothing: the selection cannot rule it out.
  const broken = new Map();
  for (const u of unresolved) {
    for (const f of importersOf(importers, [u.from])) {
      if (isTestFile(f) && !tests.has(f) && !broken.has(f)) broken.set(f, u);
    }
  }
  for (const [t, u] of broken)
    incomplete.push(t + ": " + u.from + " imports " + u.spec + ", which resolves to no file");

  return { tests, incomplete, notes, base: label, changed: changes.length, byText };
}

// ------------------------------------------------------------------------------------------------ run

function runVitest(root, tests, log) {
  const json = log + ".json";
  const args = [
    "exec",
    "vitest",
    "run",
    "--project",
    "unit",
    "--reporter=default",
    "--reporter=./test/helpers/sandbox-skip-reporter.ts",
    "--reporter=json",
    "--outputFile.json=" + json,
    ...tests.map((t) => path.posix.relative(TEST_PACKAGE, t)),
  ];
  const res = spawnSync("pnpm", args, {
    cwd: path.join(root, TEST_PACKAGE),
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const output = (res.stdout ?? "") + (res.stderr ?? "");
  fs.appendFileSync(log, "\n$ pnpm " + args.join(" ") + "\n" + output);
  let report = null;
  try {
    report = JSON.parse(fs.readFileSync(json, "utf8"));
  } catch {
    report = null;
  }
  return { status: res.status, output, report, error: res.error };
}

function parseArgs(argv) {
  const opts = { list: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--list") opts.list = true;
    else if (a === "--base") opts.base = argv[++i] ?? "";
    else if (a === "--range") opts.range = argv[++i] ?? "";
    else if (a === "--help" || a === "-h") opts.help = true;
    else throw new SelectionError("unknown argument " + a + " (--base <rev>, --range <a>..<b>, --list)");
  }
  if (opts.base === "") throw new SelectionError("--base needs a revision");
  if (opts.range === "") throw new SelectionError("--range needs <a>..<b>");
  if (opts.base && opts.range) throw new SelectionError("--base and --range exclude each other");
  return opts;
}

/** The CLI. Returns the exit code: 0 all selected tests passed and the selection is complete, 1 a test failed, 2 incomplete. */
export function main(argv = process.argv.slice(2), env = process.env) {
  let opts;
  let root;
  let sel;
  try {
    opts = parseArgs(argv);
    if (opts.help) {
      process.stdout.write("usage: just affected-tests [--base <rev> | --range <a>..<b>] [--list]\n");
      return 0;
    }
    root = git(process.cwd(), ["rev-parse", "--show-toplevel"]).toString("utf8").trim();
    sel = selectTests(root, { base: opts.base, range: opts.range, env });
  } catch (e) {
    if (!(e instanceof SelectionError)) throw e;
    process.stdout.write("INCOMPLETE: affected-tests cannot select: " + e.message + "\n");
    return 2;
  }
  const sorted = [...sel.tests.keys()].sort();
  const count = (why) => sorted.filter((t) => sel.tests.get(t).has(why)).length;
  const summary =
    "affected tests: " +
    plural(sorted.length, "file") +
    " (changed " +
    count("changed") +
    ", imports " +
    count("imports") +
    ", text " +
    count("text") +
    ", fixed " +
    count("fixed") +
    ") from " +
    plural(sel.changed, "changed file") +
    " against " +
    sel.base;
  const incompleteLines = sel.incomplete.length
    ? [
        "INCOMPLETE: the selection could not be worked out for " + plural(sel.incomplete.length, "case") + ":",
        ...sel.incomplete.slice(0, 10).map((l) => "  " + l),
        ...(sel.incomplete.length > 10 ? ["  ... " + (sel.incomplete.length - 10) + " more"] : []),
      ]
    : [];
  const listing = sorted.map((t) => t + "\t" + [...sel.tests.get(t)].join(","));

  if (opts.list) {
    process.stdout.write([summary, ...sel.notes, ...incompleteLines, ...listing].join("\n") + "\n");
    return sel.incomplete.length ? 2 : 0;
  }

  const log = path.join(fs.mkdtempSync(path.join(env.TMPDIR || os.tmpdir(), "affected-tests-")), "affected-tests.log");
  const why = [...sel.byText].map(([t, g]) => "text " + t + ": " + g.slice(0, 3).join(" | "));
  fs.writeFileSync(log, [summary, ...sel.notes, ...incompleteLines, "", ...listing, "", ...why, ""].join("\n"));
  const run = runVitest(root, sorted, log);
  const lines = [summary, ...sel.notes];
  let failed = false;
  if (!run.report) {
    lines.push("FAILED: vitest gave no result (exit " + run.status + (run.error ? ", " + run.error.message : "") + ")");
    failed = true;
  } else {
    const r = run.report;
    const skipped = (r.numPendingTests ?? 0) + (r.numTodoTests ?? 0);
    lines.push(
      "tests: " +
        r.numPassedTests +
        " passed, " +
        r.numFailedTests +
        " failed, " +
        skipped +
        " skipped, in " +
        plural((r.testResults ?? []).length, "file")
    );
    const fails = [];
    for (const f of r.testResults ?? []) {
      const file = path.relative(path.join(root, TEST_PACKAGE), f.name);
      const bad = (f.assertionResults ?? []).filter((a) => a.status === "failed");
      for (const a of bad) fails.push("FAIL " + file + " > " + a.fullName);
      if (f.status === "failed" && bad.length === 0)
        fails.push("FAIL " + file + ": " + String(f.message || "failed to run").split("\n")[0]);
    }
    lines.push(...fails.slice(0, 30));
    if (fails.length > 30) lines.push("... " + (fails.length - 30) + " more failures in the log");
    if (fails.length || run.status !== 0) failed = true;
    const skips = /SANDBOX SKIPS [0-9]+.*/.exec(run.output);
    if (skips) lines.push(skips[0]);
  }
  lines.push(...incompleteLines, "log: " + log);
  process.stdout.write(lines.join("\n") + "\n");
  if (failed) return 1;
  return sel.incomplete.length ? 2 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main();
}
