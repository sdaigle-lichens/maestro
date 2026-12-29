#!/usr/bin/env node
// maestro-secret-scan: a dependency-free secret scan for git (task 424). Node and git only.
//
//   node maestro-secret-scan.mjs staged          the content staged in the git index (the pre-commit hook)
//   node maestro-secret-scan.mjs tree            every file of the checked-out commit (HEAD)
//   node maestro-secret-scan.mjs range <base>    the lines each commit of <base>..HEAD adds, merges included
//
// Silent, exit 0, when nothing is found. A finding prints its file, line and rule (never the value),
// then one line on how to fix it, and exits 1. Any other failure exits 2: the hook refuses the commit. A failure
// before this file's own code runs (a syntax error or missing import in a broken copy) is node's exit 1; the
// hook loads the copy through import() (the loader in the runner the Maestro install writes) and turns
// that into exit 2.
//
// Detection is by strict shapes of well-known credentials and by forbidden file names, never by entropy.
// Harmless fixtures are cleared by exact file and rule pairs, each with a reason, in the allowlist
// (ALLOWLIST below, a JSON array of { "file", "rule", "reason" }). The allowlist is only ever read as data,
// and from git, never from the working copy: the index in staged mode, HEAD in tree mode, the tip of the
// range in range mode, so a later commit can clear an earlier harmless finding without rewriting history.
//
// This file holds nothing specific to one repository: the Maestro install copies it (from the protected plugin
// copy only, task 432) into a repository's git hooks folder, where the pre-commit hook runs it, so it must stay
// self-contained (node builtins only). The allowlist path is the same in every project.
import { spawnSync } from "node:child_process";

export const ALLOWLIST = ".githooks/secret-scan-allowlist.json";

const MAX_BUFFER = 1024 * 1024 * 1024;

// Each pattern is written so that its own source text does not match it.
const B = "(?<![A-Za-z0-9_-])"; // no token character before
const E = "(?![A-Za-z0-9_-])"; // no token character after
const re = (source) => new RegExp(source);

/** Content rules: name and strict shape. */
export const CONTENT_RULES = [
  { rule: "private-key", re: re("-{5}BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-{5}") },
  { rule: "aws-access-key-id", re: re("(?<![A-Z0-9])(?:AKIA|ASIA|ABIA|ACCA)[A-Z2-7]{16}(?![A-Z0-9])") },
  { rule: "github-token", re: re(B + "(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{82})" + E) },
  { rule: "gitlab-token", re: re(B + "gl(?:pat|dt|rt|ptt)-[A-Za-z0-9_-]{20}" + E) },
  { rule: "anthropic-api-key", re: re(B + "sk-ant-(?:api|admin|oat|ort)[0-9]{2}-[A-Za-z0-9_-]{80,}") },
  {
    rule: "openai-api-key",
    re: re(B + "sk-(?:(?:proj|svcacct|admin)-[A-Za-z0-9_-]{40,}|[A-Za-z0-9]{20}T3Blbk" + "FJ[A-Za-z0-9]{20}" + E + ")"),
  },
  {
    rule: "slack-token",
    re: re(
      B +
        "xox[abposr]-[0-9]{10,13}-[0-9A-Za-z-]{10,}" +
        "|https://hooks[.]slack[.]com/services/T[A-Z0-9]{8,}/B[A-Z0-9]{8,}/[A-Za-z0-9]{24}"
    ),
  },
  { rule: "google-api-key", re: re(B + "(?:AI" + "za[0-9A-Za-z_-]{35}|GOCSPX-[A-Za-z0-9_-]{28})" + E) },
  { rule: "npm-token", re: re(B + "npm_[A-Za-z0-9]{36}" + E) },
  { rule: "stripe-key", re: re(B + "(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{24,}" + E) },
];

/** File-name rules: name and a test of the path's last segment. */
export const FILE_RULES = [
  {
    rule: "dotenv-file",
    test: (name) =>
      (/^\.env(?:\..+)?$/.test(name) || /.\.env$/.test(name)) && !/\.(?:example|sample|template|dist)$/.test(name),
  },
  {
    rule: "private-key-file",
    test: (name) => /^id_(?:rsa|dsa|ecdsa|ed25519)(?:_[^.]*)?$/.test(name) || /\.(?:pem|key|p12|pfx)$/.test(name),
  },
  {
    rule: "credentials-file",
    test: (name) => /^\.?credentials\.json$/.test(name) || /^\.(?:git-credentials|netrc|pgpass)$/.test(name),
  },
];

const RULE_NAMES = new Set([...CONTENT_RULES, ...FILE_RULES].map((r) => r.rule));

class ScanError extends Error {}

function git(args, input) {
  const res = spawnSync("git", args, {
    input,
    maxBuffer: MAX_BUFFER,
    stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
  });
  if (res.error) throw new ScanError("git could not run: " + res.error.message);
  return res;
}

function gitOk(args, input) {
  const res = git(args, input);
  if (res.status !== 0) throw new ScanError("git " + args[0] + " failed: " + res.stderr.toString().trim());
  return res.stdout;
}

function fileRules(filePath) {
  const name = filePath.slice(filePath.lastIndexOf("/") + 1);
  return FILE_RULES.filter((r) => r.test(name)).map((r) => r.rule);
}

/** Findings for one text: { line, rule }, one per rule and line. */
export function scanText(text) {
  const found = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    for (const { rule, re: pattern } of CONTENT_RULES) if (pattern.test(lines[i])) found.push({ line: i + 1, rule });
  }
  return found;
}

/** The allowlist text, parsed and checked: a Set of "file\0rule". Throws ScanError on any malformed entry. */
export function parseAllowlist(text) {
  const allowed = new Set();
  if (text === null) return allowed;
  let entries;
  try {
    entries = JSON.parse(text);
  } catch (err) {
    throw new ScanError(ALLOWLIST + " is not valid JSON: " + err.message);
  }
  if (!Array.isArray(entries)) throw new ScanError(ALLOWLIST + " must be a JSON array");
  entries.forEach((entry, i) => {
    const where = ALLOWLIST + " entry " + (i + 1);
    if (entry === null || typeof entry !== "object" || Array.isArray(entry))
      throw new ScanError(where + " is not an object");
    const keys = Object.keys(entry).sort().join(",");
    if (keys !== "file,reason,rule") throw new ScanError(where + " must have exactly file, rule and reason");
    const { file, rule, reason } = entry;
    if (
      typeof file !== "string" ||
      !file ||
      file.startsWith("/") ||
      /[*?[\]\\]/.test(file) ||
      file.split("/").includes("..")
    )
      throw new ScanError(where + ": file must be one exact repository path");
    if (!RULE_NAMES.has(rule)) throw new ScanError(where + ": unknown rule " + JSON.stringify(rule));
    if (typeof reason !== "string" || !reason.trim()) throw new ScanError(where + ": reason must not be empty");
    allowed.add(file + "\0" + rule);
  });
  return allowed;
}

/** The allowlist at a git object spec prefix (":" for the index, "<commit>:" for a commit). */
function readAllowlist(prefix) {
  const res = git(["cat-file", "blob", prefix + ALLOWLIST]);
  return parseAllowlist(res.status === 0 ? res.stdout.toString("utf8") : null);
}

/**
 * Reads blobs by object id through one cat-file --batch call per chunk: Map id -> Buffer. Only object ids go
 * in, never paths, so no path text can shift the replies; an id that is not a blob, or a reply that does not
 * match its request, is an error (fail closed), never a skipped file.
 */
function readBlobs(ids) {
  const out = new Map();
  for (const id of ids)
    if (!/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(id)) throw new ScanError("not an object id: " + JSON.stringify(id));
  for (let start = 0; start < ids.length; start += 500) {
    const chunk = ids.slice(start, start + 500);
    const buf = gitOk(["cat-file", "--batch"], chunk.join("\n") + "\n");
    let pos = 0;
    for (const id of chunk) {
      const nl = buf.indexOf(10, pos);
      if (nl < 0) throw new ScanError("cat-file reply ended early");
      const [oid, type, size] = buf.subarray(pos, nl).toString("utf8").split(" ");
      if (oid !== id || type !== "blob" || !/^\d+$/.test(size ?? ""))
        throw new ScanError("cat-file could not read blob " + id);
      pos = nl + 1;
      out.set(id, buf.subarray(pos, pos + Number(size)));
      pos += Number(size) + 1;
    }
  }
  return out;
}

const isBinary = (buf) => buf.includes(0);

/** Findings for whole files: [{ file, line?, rule }]. entries: [{ file, spec }] */
function scanBlobs(entries) {
  const blobs = readBlobs(entries.map((e) => e.spec));
  const findings = [];
  for (const { file, spec } of entries) {
    for (const rule of fileRules(file)) findings.push({ file, rule });
    const buf = blobs.get(spec);
    if (!buf || isBinary(buf)) continue;
    for (const f of scanText(buf.toString("utf8"))) findings.push({ file, ...f });
  }
  return findings;
}

const nulList = (buf) => buf.toString("utf8").split("\0").filter(Boolean);

function stagedFindings() {
  const files = new Set(
    nulList(gitOk(["diff", "--cached", "--name-only", "-z", "--no-renames", "--diff-filter=ACMRT", "--no-ext-diff"]))
  );
  // The index entries' object ids (records "mode id stage<TAB>path", NUL-separated, so any path is safe). A
  // submodule (160000) names a commit, not content; a symbolic link's target is not content either.
  const entries = [];
  const links = [];
  for (const row of nulList(gitOk(["ls-files", "-s", "-z"]))) {
    const tab = row.indexOf("\t");
    const file = row.slice(tab + 1);
    if (!files.has(file)) continue;
    const [mode, oid] = row.slice(0, tab).split(" ");
    if (mode === "160000") continue;
    if (mode === "120000") links.push(file);
    else entries.push({ file, spec: oid });
  }
  const findings = links.flatMap((file) => fileRules(file).map((rule) => ({ file, rule })));
  findings.push(...scanBlobs(entries));
  return { findings, allowed: readAllowlist(":") };
}

function treeFindings() {
  const rows = nulList(gitOk(["ls-tree", "-r", "-z", "--full-tree", "HEAD"]));
  const entries = [];
  for (const row of rows) {
    const tab = row.indexOf("\t");
    const [mode, type, oid] = row.slice(0, tab).split(" ");
    if (type !== "blob") continue;
    entries.push({ file: row.slice(tab + 1), spec: mode === "120000" ? "" : oid });
  }
  const findings = [];
  // A symbolic link's target is not content: only its name is checked.
  for (const e of entries.filter((x) => !x.spec))
    for (const rule of fileRules(e.file)) findings.push({ file: e.file, rule });
  findings.push(...scanBlobs(entries.filter((x) => x.spec)));
  return { findings, allowed: readAllowlist("HEAD:") };
}

/** Unquotes a path git printed C-style ("a\tb"). */
function unquote(p) {
  if (!p.startsWith('"')) return p;
  const bytes = [];
  for (let i = 1; i < p.length - 1; i++) {
    const ch = p[i];
    if (ch !== "\\") {
      bytes.push(...Buffer.from(ch, "utf8"));
      continue;
    }
    const next = p[++i];
    if (/[0-7]/.test(next)) {
      bytes.push(parseInt(p.slice(i, i + 3), 8));
      i += 2;
    } else bytes.push({ n: 10, t: 9, r: 13, a: 7, b: 8, f: 12, v: 11 }[next] ?? next.charCodeAt(0));
  }
  return Buffer.from(bytes).toString("utf8");
}

function rangeFindings(base) {
  if (!base || base.startsWith("-")) throw new ScanError("range mode needs a base commit");
  gitOk(["rev-parse", "--verify", "--quiet", base + "^{commit}"]);
  const tip = gitOk(["rev-parse", "--verify", "HEAD^{commit}"]).toString("utf8").trim();
  const range = base + ".." + tip;
  const findings = [];
  // File names: files each commit adds (merges: only what differs from every parent).
  const names = gitOk([
    "log",
    "-z",
    "--format=%x01%h",
    "--name-only",
    "--diff-filter=AR",
    "--no-renames",
    "--cc",
    range,
  ])
    .toString("utf8")
    .split("\0");
  let commit = "";
  for (let item of names) {
    item = item.replace(/^\n+/, "");
    if (!item) continue;
    if (item.startsWith("\x01")) {
      const rest = item.slice(1).split("\n");
      commit = rest[0];
      item = rest.slice(1).join("\n").trim();
      if (!item) continue;
    }
    for (const rule of fileRules(item)) findings.push({ commit, file: item, rule });
  }
  // Content: the lines each commit adds. A merge shows only lines that differ from every parent (--cc).
  const log = gitOk([
    "-c",
    "core.quotePath=true",
    "log",
    "-p",
    "-U0",
    "--cc",
    "--no-color",
    "--no-ext-diff",
    "--no-textconv",
    "--no-renames",
    "--format=%x01%h",
    range,
  ]).toString("utf8");
  let file = null;
  let line = 0;
  let parents = 1;
  let inHunk = false;
  for (const raw of log.split("\n")) {
    if (raw.startsWith("\x01")) {
      commit = raw.slice(1);
      file = null;
      inHunk = false;
      continue;
    }
    if (raw.startsWith("diff --git ") || raw.startsWith("diff --cc ") || raw.startsWith("diff --combined ")) {
      parents = raw.startsWith("diff --git ") ? 1 : 2;
      file = null;
      inHunk = false;
      continue;
    }
    if (!inHunk && raw.startsWith("+++ ")) {
      const p = raw.slice(4);
      file = p === "/dev/null" ? null : unquote(p).replace(/^b\//, "");
      continue;
    }
    const hunk = /^(@+) .*\+(\d+)(?:,\d+)? @+/.exec(raw);
    if (hunk) {
      parents = hunk[1].length - 1;
      line = Number(hunk[2]);
      inHunk = true;
      continue;
    }
    if (!inHunk || file === null) continue;
    const marks = raw.slice(0, parents);
    if (marks.length < parents || /[^+ -]/.test(marks)) {
      inHunk = false;
      continue;
    }
    if (marks.includes("-")) continue;
    if (marks.includes("+"))
      for (const f of scanText(raw.slice(parents))) findings.push({ commit, file, rule: f.rule, line });
    line++;
  }
  return { findings, allowed: readAllowlist(tip + ":") };
}

function report(mode, { findings, allowed }) {
  const seen = new Set();
  const shown = [];
  for (const f of findings) {
    if (allowed.has(f.file + "\0" + f.rule)) continue;
    const text = (f.commit ? "commit " + f.commit + ": " : "") + f.file + (f.line ? ":" + f.line : "") + ": " + f.rule;
    if (seen.has(text)) continue;
    seen.add(text);
    shown.push(text);
  }
  if (shown.length === 0) return 0;
  for (const text of shown) process.stderr.write("secret scan: " + text + "\n");
  const fixture = "a harmless fixture instead goes in " + ALLOWLIST + " as its exact file and rule, with a reason";
  const fix =
    mode === "range"
      ? "secret scan: an earlier commit holds what looks like a secret, and deleting it in a new commit is not enough: it stays in history. Stop, tell the user, and have the credential replaced (revoked and reissued); " +
        fixture +
        ", added in a new commit."
      : mode === "staged"
        ? "secret scan: the commit is refused. Remove the value from the file (keep it in an untracked file or a secret store) and stage the file again; " +
          fixture +
          "."
        : "secret scan: a committed file holds what looks like a secret. If it is real, stop, tell the user, and have the credential replaced (revoked and reissued); " +
          fixture +
          ".";
  process.stderr.write(fix + "\n");
  return 1;
}

function main(argv) {
  const [mode, base, extra] = argv;
  if (extra !== undefined) throw new ScanError("too many arguments");
  if (mode === "staged" && base === undefined) return report(mode, stagedFindings());
  if (mode === "tree" && base === undefined) return report(mode, treeFindings());
  if (mode === "range") return report(mode, rangeFindings(base));
  throw new ScanError("usage: secret-scan.mjs staged | tree | range <base>");
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  process.stderr.write("secret scan: could not run: " + (err instanceof Error ? err.message : String(err)) + "\n");
  process.exitCode = 2;
}
