// The secret scan's git hook in any project (`432`): one shared helper for the app (install.ts, uninstall.ts),
// the terminal (maestro-install.js, maestro-uninstall.js, maestro-secret-scan-hook.cjs) and the run-start check
// (maestro-check-runtime.cjs), so the two installers cannot disagree about what they write.
//
// Where the files go. Three files in the repository's own hooks folder, `<git common dir>/hooks`, found by reading
// `.git` from the project upward (a linked worktree's `.git` file, then its `commondir`), never by asking git
// where its hooks are: the terminal installer pins every git it starts to `core.hooksPath=/dev/null`
// (`pinInstallerGit`), and that stays. `core.hooksPath` is read with file-scoped `git config` reads, which the
// command-scope pin does not reach.
//
//   maestro-secret-scan.mjs   the scan, copied from the PROTECTED plugin copy only (`protectedPluginCopy`), with a
//                             version line after its first line. Never from the project, a worktree or a plugin
//                             source folder.
//   maestro-secret-scan.sh    the runner: node from PATH, else the node recorded at install time; maps the scan's
//                             exits (0 passes, 1 refuses, any other is a crash that refuses).
//   pre-commit                Maestro's own, written only when there is no pre-commit of the user's and
//                             `core.hooksPath` is unset. Otherwise the user gets one line to add to their own hook.
//
// Ownership. The scan copy and runner names are Maestro's; a file at one of them without the marker is foreign and
// is never replaced. A pre-commit is Maestro's only when its second line starts with `# maestro-secret-scan` (the
// hook `424`'s installer wrote carries the same line). A user's hook that calls the scan mentions the marker in
// its body, never on that line. `reference-transaction` is never touched.
//
// Versions. Each written file carries `maestro-secret-scan version: <plugin version>`. A plugin older than the
// installed scan never replaces it; an unversioned Maestro copy counts as older.
//
// No process is started here: the caller passes a runner (`ScanRunner`).

import fs from "node:fs";
import path from "node:path";

import { isContainerWorker } from "./docker-worker.js";
import { installerGitEnv, protectedPluginCopy, type NoProtectedCopy, type ProtectedCopy } from "./protected-plugin.js";
import { compareRuntimeVersions } from "./runtime-version.js";
import type { SecretScanReport, SecretScanState } from "./contracts.js";

export type { SecretScanReport, SecretScanState } from "./contracts.js";

type Env = NodeJS.ProcessEnv;

export const SECRET_SCAN_MARKER = "maestro-secret-scan";
/** The scan in the plugin's `scripts/` folder, and the name of its copy in the hooks folder. */
export const SECRET_SCAN_SCRIPT = "maestro-secret-scan.mjs";
export const SECRET_SCAN_RUNNER = "maestro-secret-scan.sh";
/** The maestro.json key (`432`): true installs or refreshes the hook, false writes nothing, absent asks. */
export const SECRET_SCAN_KEY = "secret_scan";

const VERSION_LINE = /maestro-secret-scan version: (\S+)/;
const NODE_LINE = /^MAESTRO_NODE=.*$/m;

/** One process run: null when it could not start. */
export type ScanRunner = (
  cmd: string,
  args: string[],
  opts: { cwd: string; env: Env }
) => { status: number | null; stdout: string; stderr: string } | null;

/** The repository a project sits in: its work tree, its own git folder and the common one. */
export interface RepoDirs {
  root: string;
  gitDir: string;
  commonDir: string;
  hooks: string;
}

/**
 * The repository holding `projectDir`, read from `.git` upward without git: a folder is the git dir; a file's
 * `gitdir:` line names a linked worktree's admin folder, whose `commondir` names the shared one. Null outside git.
 */
export function repoDirs(projectDir: string): RepoDirs | null {
  let dir = path.resolve(projectDir);
  for (;;) {
    const dotGit = path.join(dir, ".git");
    let st: fs.Stats | null = null;
    try {
      st = fs.statSync(dotGit);
    } catch {
      st = null;
    }
    if (st?.isDirectory()) return withCommon(dir, dotGit);
    if (st?.isFile()) {
      const m = /^gitdir:\s*(.+?)\s*$/m.exec(readOr(dotGit));
      if (!m) return null;
      return withCommon(dir, path.resolve(dir, m[1]!));
    }
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

function withCommon(root: string, gitDir: string): RepoDirs | null {
  if (!isDir(gitDir)) return null;
  const common = readOr(path.join(gitDir, "commondir")).trim();
  const commonDir = common ? path.resolve(gitDir, common) : gitDir;
  if (!isDir(commonDir)) return null;
  return { root, gitDir, commonDir, hooks: path.join(commonDir, "hooks") };
}

function isDir(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function readOr(file: string): string {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

/** A file in the hooks folder: absent (null), not Maestro's (`foreign`), or Maestro's with its version. */
type Own = null | { foreign: true; text?: string } | { foreign?: undefined; text: string; version: string | null };

function readHookFile(file: string, owned: (text: string) => boolean): Own {
  let st: fs.Stats;
  try {
    st = fs.lstatSync(file);
  } catch {
    return null;
  }
  if (!st.isFile()) return { foreign: true };
  const text = readOr(file);
  if (!owned(text)) return { foreign: true, text };
  return { text, version: VERSION_LINE.exec(text)?.[1] ?? null };
}

const ownsCopy = (text: string) => text.includes(SECRET_SCAN_MARKER);
/** Maestro's pre-commit: its second line is the marker comment (this helper's and `424`'s installer's). */
const ownsPreCommit = (text: string) => (text.split("\n")[1] ?? "").startsWith("# " + SECRET_SCAN_MARKER);
/** A pre-commit of the user's that already calls Maestro's scan (this helper's line, or `424`'s). */
const callsScan = (text: string) => text.includes(SECRET_SCAN_RUNNER) || text.includes(SECRET_SCAN_SCRIPT);

/** The loader the runner gives node: a broken copy (syntax error, missing import) exits 2, never 1. */
const LOADER = [
  'const fail = (e) => { process.stderr.write("secret scan: could not run: " + String((e && e.message) || e) + "\\n"); process.exit(2); };',
  'process.on("uncaughtException", fail); process.on("unhandledRejection", fail);',
  'import(require("node:url").pathToFileURL(process.argv[1]).href).catch(fail);',
].join(" ");

/** A value single-quoted for sh. */
function shQuote(s: string): string {
  return "'" + s.replace(/'/g, "'\\''") + "'";
}

/** The scan copy's text: the plugin's scan with the version line after its first line. */
export function scanCopyText(source: string, version: string): string {
  const nl = source.indexOf("\n");
  const head = nl === -1 ? source : source.slice(0, nl);
  const rest = nl === -1 ? "" : source.slice(nl + 1);
  return (
    head +
    "\n// " +
    SECRET_SCAN_MARKER +
    " version: " +
    version +
    " (copied by the Maestro install from the plugin; never edited by hand)\n" +
    rest
  );
}

/** The runner's text. `node` is the recorded fallback (empty: none). */
export function runnerText(version: string, node: string): string {
  return [
    "#!/bin/sh",
    "# " + SECRET_SCAN_MARKER + " version: " + version,
    "# Maestro's secret scan runner, written by the Maestro install (the secret_scan setting in .claude/maestro.json).",
    "# Node from PATH, else the node recorded at install time. Exit 0 passes the commit; anything else refuses it.",
    "MAESTRO_NODE=" + shQuote(node),
    'scan="$(dirname "$0")/' + SECRET_SCAN_SCRIPT + '"',
    'node_bin="$(command -v node 2>/dev/null)"',
    'if [ -z "$node_bin" ] && [ -n "$MAESTRO_NODE" ] && [ -x "$MAESTRO_NODE" ]; then node_bin="$MAESTRO_NODE"; fi',
    'if [ -z "$node_bin" ]; then',
    '  echo "secret scan: no node on PATH and no working recorded node (${MAESTRO_NODE:-none}), so the commit is refused. Put node on PATH, or run the Maestro update again to record one." >&2',
    "  exit 1",
    "fi",
    '"$node_bin" -e ' + shQuote(LOADER) + ' "$scan" staged',
    "status=$?",
    'if [ "$status" -eq 0 ]; then exit 0; fi',
    'if [ "$status" -ne 1 ]; then',
    '  echo "secret scan: the scan could not run (exit $status), so the commit is refused. Check that node runs, then run the Maestro update again." >&2',
    "fi",
    "exit 1",
    "",
  ].join("\n");
}

/** Maestro's own pre-commit. */
export function preCommitText(version: string): string {
  return [
    "#!/bin/sh",
    "# " + SECRET_SCAN_MARKER + " version: " + version,
    "# Maestro's pre-commit hook: runs the secret scan. Written by the Maestro install, removed by the Maestro uninstall.",
    'exec sh "$(dirname "$0")/' + SECRET_SCAN_RUNNER + '"',
    "",
  ].join("\n");
}

/** The one line a user adds to their own pre-commit. It finds the scan from any worktree of the repository. */
export const USER_HOOK_LINE =
  's="$(git rev-parse --git-common-dir)/hooks/' +
  SECRET_SCAN_RUNNER +
  '"; if [ -f "$s" ]; then sh "$s" || exit 1; else echo "secret scan: Maestro\'s scan is not installed in this clone; this commit is not scanned" >&2; fi';

/** Equal once the recorded node line is ignored: a new node path alone never makes a hook out of date. */
function sameIgnoringNode(a: string, b: string): boolean {
  return a.replace(NODE_LINE, "MAESTRO_NODE=") === b.replace(NODE_LINE, "MAESTRO_NODE=");
}

/** Writes `text` atomically unless the file already holds it. True when it wrote. */
function writeIfChanged(file: string, text: string, mode: number, same = (a: string) => a === text): boolean {
  const old = fs.existsSync(file) ? readOr(file) : null;
  if (old !== null && same(old)) {
    try {
      if ((fs.statSync(file).mode & 0o777) !== mode) fs.chmodSync(file, mode);
    } catch {
      /* the text is right; a mode we cannot fix is not worth failing for */
    }
    return false;
  }
  const tmp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, text, { mode, flag: "wx" });
  try {
    fs.chmodSync(tmp, mode);
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  return true;
}

/** The `core.hooksPath` git would use, read file by file (worktree, repository, global, system). Null when unset. */
export function configuredHooksPath(repo: RepoDirs, run: ScanRunner, env: Env): string | null {
  const reads: string[][] = [];
  const worktreeConfig = path.join(repo.gitDir, "config.worktree");
  if (fs.existsSync(worktreeConfig)) reads.push(["--file", worktreeConfig]);
  reads.push(["--file", path.join(repo.commonDir, "config")], ["--global"], ["--system"]);
  for (const scope of reads) {
    const r = run("git", ["config", "--includes", ...scope, "--get", "core.hooksPath"], { cwd: repo.root, env });
    const value = r && r.status === 0 ? r.stdout.trim() : "";
    if (value) return value;
  }
  return null;
}

/** The plugin's version: the recorded one, else its manifest's. */
function copyVersion(copy: ProtectedCopy): string | null {
  if (copy.version) return copy.version;
  try {
    const v = JSON.parse(fs.readFileSync(path.join(copy.root, ".claude-plugin", "plugin.json"), "utf8")).version;
    return typeof v === "string" ? v : null;
  } catch {
    return null;
  }
}

/** The node path the installed runner records, or null when there is no runner or no recorded path. */
export function recordedNode(projectDir: string): string | null {
  const repo = repoDirs(projectDir);
  if (!repo) return null;
  const m = /^MAESTRO_NODE='((?:[^']|'\\'')*)'$/m.exec(readOr(path.join(repo.hooks, SECRET_SCAN_RUNNER)));
  const value = m ? m[1]!.replace(/'\\''/g, "'") : "";
  return value || null;
}

function isExecutableFile(p: string): boolean {
  try {
    if (!fs.statSync(p).isFile()) return false;
    fs.accessSync(p, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * The node the app records for the runner (`432`): never `ownBinary` (the app's Electron binary). The recorded
 * path when it is still a real executable, else the first `node` on PATH, else empty (the runner then needs node
 * on PATH at commit time).
 */
export function appRunnerNode(projectDir: string, ownBinary: string, env: Env = process.env): string {
  const own = path.resolve(ownBinary);
  const usable = (p: string | null): p is string =>
    !!p && path.isAbsolute(p) && path.resolve(p) !== own && isExecutableFile(p);
  const recorded = recordedNode(projectDir);
  if (usable(recorded)) return recorded;
  for (const dir of (env.PATH ?? "").split(path.delimiter)) {
    if (!dir || !path.isAbsolute(dir)) continue;
    const candidate = path.join(dir, process.platform === "win32" ? "node.exe" : "node");
    if (usable(candidate)) return candidate;
  }
  return "";
}

/** The setting in maestro.json: true, false, or null when absent or not a boolean. */
export function secretScanSetting(config: unknown): boolean | null {
  const v = config && typeof config === "object" ? (config as Record<string, unknown>)[SECRET_SCAN_KEY] : undefined;
  return typeof v === "boolean" ? v : null;
}

export interface SecretScanOptions {
  setting: boolean | null;
  run: ScanRunner;
  /** The node the runner falls back to (never the app's own binary). Empty: none. */
  node: string;
  env?: Env;
  /** The protected copy, when the caller already has it (else resolved here). */
  copy?: ProtectedCopy | NoProtectedCopy;
}

/** Maestro's files in the hooks folder (absolute paths), for the removal command and the uninstall. */
function maestroFiles(hooks: string): string[] {
  const out: string[] = [];
  const pre = readHookFile(path.join(hooks, "pre-commit"), ownsPreCommit);
  if (pre && !pre.foreign) out.push(path.join(hooks, "pre-commit"));
  for (const name of [SECRET_SCAN_RUNNER, SECRET_SCAN_SCRIPT]) {
    const f = readHookFile(path.join(hooks, name), ownsCopy);
    if (f && !f.foreign) out.push(path.join(hooks, name));
  }
  return out;
}

/** Maestro's own hook files (absolute paths) an uninstall would remove, for its preview; empty outside git. */
export function secretScanFiles(projectDir: string): string[] {
  const repo = repoDirs(projectDir);
  return repo ? maestroFiles(repo.hooks) : [];
}

/** The command that removes Maestro's hook files, for the user to run. */
export function removalCommand(files: string[]): string {
  return "rm -f " + files.map(shQuote).join(" ");
}

/**
 * Apply the setting to `projectDir`'s repository: on installs or refreshes, off writes nothing (and says when
 * Maestro's hook is still there), no value does nothing. Never throws for a reason the user can fix: a skip is a
 * line, and the rest of the install goes on.
 */
export function applySecretScan(projectDir: string, opts: SecretScanOptions): SecretScanReport {
  const env = opts.env ?? process.env;
  const report = (state: SecretScanState, lines: string[], more: Partial<SecretScanReport> = {}): SecretScanReport => ({
    setting: opts.setting,
    state,
    lines,
    findings: null,
    hooksDir: null,
    userHookLine: null,
    ...more,
  });
  if (opts.setting === null) return report("unset", []);
  const repo = repoDirs(projectDir);
  if (opts.setting === false) {
    const files = repo ? maestroFiles(repo.hooks) : [];
    if (files.length === 0) return report("off", [], { hooksDir: repo?.hooks ?? null });
    return report(
      "off-installed",
      [
        "secret scan: off in .claude/maestro.json, but Maestro's pre-commit secret scan is still installed for the whole repository (" +
          repo!.hooks +
          "). To remove it, run: " +
          removalCommand(files),
      ],
      { hooksDir: repo!.hooks }
    );
  }
  if (isContainerWorker(env))
    return report("skipped", [
      "secret scan: skipped: not set up from a Docker worker's container; the install on the host sets it up.",
    ]);
  if (!repo) return report("skipped", ["secret scan: skipped: " + projectDir + " is not in a git repository."]);
  const copy = opts.copy ?? protectedPluginCopy(projectDir, { env });
  if ("why" in copy)
    return report(
      "skipped",
      ["secret scan: skipped: there is no protected Maestro plugin copy to take the scan from (" + copy.why + ")."],
      { hooksDir: repo.hooks }
    );
  const source = copy.script(SECRET_SCAN_SCRIPT);
  const version = copyVersion(copy);
  if (!source || !version)
    return report(
      "skipped",
      [
        "secret scan: skipped: the installed Maestro plugin (" +
          copy.root +
          ") has no versioned secret scan; update the plugin, then run the Maestro update again.",
      ],
      { hooksDir: repo.hooks }
    );
  const hooks = repo.hooks;
  const scanFile = path.join(hooks, SECRET_SCAN_SCRIPT);
  const runnerFile = path.join(hooks, SECRET_SCAN_RUNNER);
  const preFile = path.join(hooks, "pre-commit");
  const scan = readHookFile(scanFile, ownsCopy);
  const runner = readHookFile(runnerFile, ownsCopy);
  for (const [file, own] of [
    [scanFile, scan],
    [runnerFile, runner],
  ] as const) {
    if (own?.foreign)
      return report("skipped", ["secret scan: skipped: " + file + " is not Maestro's; it is left as it is."], {
        hooksDir: hooks,
      });
  }
  const pre = readHookFile(preFile, ownsPreCommit);
  // An unversioned Maestro file counts as older and is replaced; a pre-commit not Maestro's is never written.
  for (const own of [scan, runner, pre]) {
    if (own && !own.foreign && own.version && compareRuntimeVersions(own.version, version) === "newer")
      return report(
        "skipped",
        [
          "secret scan: kept the installed scan (version " +
            own.version +
            "), which is newer than this plugin's (" +
            version +
            ").",
        ],
        { hooksDir: hooks }
      );
  }
  const hooksPath = configuredHooksPath(repo, opts.run, env);
  const writeOwnHook = hooksPath === null && (pre === null || !pre.foreign);

  let wrote = false;
  try {
    fs.mkdirSync(hooks, { recursive: true });
    const scanText = scanCopyText(fs.readFileSync(source, "utf8"), version);
    wrote = writeIfChanged(scanFile, scanText, 0o644) || wrote;
    const runText = runnerText(version, opts.node);
    wrote = writeIfChanged(runnerFile, runText, 0o755, (old) => sameIgnoringNode(old, runText)) || wrote;
    if (writeOwnHook) wrote = writeIfChanged(preFile, preCommitText(version), 0o755) || wrote;
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code ?? "";
    const why = /^(EACCES|EPERM|EROFS)$/.test(code) ? "is not writable" : "could not be written";
    return report(
      "skipped",
      ["secret scan: skipped: " + hooks + " " + why + " (" + (code || String((e as Error).message ?? e)) + ")."],
      { hooksDir: hooks }
    );
  }

  const lines: string[] = [];
  const fresh = scan === null;
  if (wrote)
    lines.push(
      "secret scan: " +
        (fresh ? "installed" : "refreshed") +
        " Maestro's pre-commit secret scan in " +
        hooks +
        " (version " +
        version +
        "), for the whole repository."
    );
  let userHookLine: string | null = null;
  if (!writeOwnHook) {
    const theirs = hooksPath !== null ? path.join(path.resolve(repo.root, hooksPath), "pre-commit") : preFile;
    if (!callsScan(readOr(theirs))) {
      userHookLine = USER_HOOK_LINE;
      lines.push(
        "secret scan: " +
          (hooksPath !== null
            ? "core.hooksPath is set (" + hooksPath + "), so git runs " + theirs
            : theirs + " is your own hook") +
          "; Maestro left it as it is. Add this line to it so commits are scanned: " +
          USER_HOOK_LINE
      );
    }
  }
  const findings = fresh ? firstScan(repo, scanFile, opts, env, lines) : null;
  return report(fresh ? "installed" : wrote ? "refreshed" : "current", lines, {
    findings,
    hooksDir: hooks,
    userHookLine,
  });
}

/** The first install's scan of the committed files. Findings never stop the install. */
function firstScan(
  repo: RepoDirs,
  scanFile: string,
  opts: SecretScanOptions,
  env: Env,
  lines: string[]
): string[] | null {
  const node = opts.node || "node";
  const gitEnv = installerGitEnv(env);
  const head = opts.run("git", ["rev-parse", "--verify", "--quiet", "HEAD"], { cwd: repo.root, env: gitEnv });
  if (head && head.status !== 0) {
    lines.push("secret scan: no commit yet, so there were no committed files for the first scan.");
    return [];
  }
  const r = opts.run(node, [scanFile, "tree"], { cwd: repo.root, env: gitEnv });
  if (!r || (r.status !== 0 && r.status !== 1)) {
    lines.push(
      "secret scan: the first scan of the committed files could not run" +
        (r ? " (exit " + String(r.status) + ")" : "") +
        "; run it later with: node " +
        shQuote(scanFile) +
        " tree"
    );
    return null;
  }
  const findings = r.stderr
    .split("\n")
    .map((l) => /^secret scan: (.+:\d+: \S+)$/.exec(l.trim())?.[1])
    .filter((l): l is string => Boolean(l));
  if (findings.length > 0) {
    lines.push("secret scan: the first scan found " + findings.length + " possible secret(s) in committed files:");
    for (const f of findings) lines.push("  " + f);
  } else {
    lines.push("secret scan: the first scan of the committed files found nothing.");
  }
  return findings;
}

export type SecretScanStatus =
  | { state: "current" | "missing" | "outdated" | "foreign" | "not-called"; hooksDir: string }
  | { state: "present" | "absent"; hooksDir: string; why: string } // no protected copy to compare with
  | { state: "no-repo" };

/**
 * Is the hook what an install would write now (the protected copy)? When that copy cannot be determined, only
 * whether Maestro's files are present. The recorded node line is ignored.
 */
export function secretScanStatus(
  projectDir: string,
  opts: { run: ScanRunner; env?: Env; copy?: ProtectedCopy | NoProtectedCopy }
): SecretScanStatus {
  const env = opts.env ?? process.env;
  const repo = repoDirs(projectDir);
  if (!repo) return { state: "no-repo" };
  const hooks = repo.hooks;
  const scan = readHookFile(path.join(hooks, SECRET_SCAN_SCRIPT), ownsCopy);
  const runner = readHookFile(path.join(hooks, SECRET_SCAN_RUNNER), ownsCopy);
  const copy = opts.copy ?? protectedPluginCopy(projectDir, { env });
  if ("why" in copy) {
    const present = scan && !scan.foreign && runner && !runner.foreign;
    return { state: present ? "present" : "absent", hooksDir: hooks, why: copy.why };
  }
  if (scan?.foreign || runner?.foreign) return { state: "foreign", hooksDir: hooks };
  if (!scan || !runner) return { state: "missing", hooksDir: hooks };
  const hooksPath = configuredHooksPath(repo, opts.run, env);
  const preFile =
    hooksPath !== null ? path.join(path.resolve(repo.root, hooksPath), "pre-commit") : path.join(hooks, "pre-commit");
  const pre = readHookFile(preFile, ownsPreCommit);
  const source = copy.script(SECRET_SCAN_SCRIPT);
  const version = copyVersion(copy);
  if (!source || !version) return { state: "missing", hooksDir: hooks };
  const upToDate =
    scan.text === scanCopyText(readOr(source), version) && sameIgnoringNode(runner.text, runnerText(version, ""));
  if (!pre) return { state: hooksPath !== null ? "not-called" : "missing", hooksDir: hooks };
  if (pre.foreign) {
    if (!callsScan(pre.text ?? "")) return { state: "not-called", hooksDir: hooks };
    return { state: upToDate ? "current" : "outdated", hooksDir: hooks };
  }
  if (hooksPath !== null && !callsScan(pre.text)) return { state: "not-called", hooksDir: hooks };
  return { state: upToDate && pre.text === preCommitText(version) ? "current" : "outdated", hooksDir: hooks };
}

/**
 * The run-start notice (`maestro-check-runtime.cjs`): one line when the setting is on but this clone has no scan
 * copy. Null otherwise, in a Docker worker and outside git. It checks for the scan copy, not for a pre-commit.
 */
export function secretScanNotice(projectDir: string, config: unknown, env: Env = process.env): string | null {
  if (secretScanSetting(config) !== true || isContainerWorker(env)) return null;
  const repo = repoDirs(projectDir);
  if (!repo) return null;
  const scan = readHookFile(path.join(repo.hooks, SECRET_SCAN_SCRIPT), ownsCopy);
  if (scan && !scan.foreign) return null;
  const copy = protectedPluginCopy(projectDir, { env });
  if ("why" in copy)
    return (
      "secret scan: on in .claude/maestro.json, but this clone has no scan copy, and there is no protected Maestro plugin copy to install it from (" +
      copy.why +
      ")."
    );
  return "secret scan: on in .claude/maestro.json, but this clone has no scan copy; run /maestro-update to install it.";
}

export interface SecretScanRemoval {
  removed: string[];
  lines: string[];
}

/** Remove Maestro's pre-commit, runner and scan copy (only Maestro's). Everything else stays byte for byte. */
export function removeSecretScan(projectDir: string): SecretScanRemoval {
  const repo = repoDirs(projectDir);
  if (!repo) return { removed: [], lines: [] };
  const removed: string[] = [];
  for (const file of maestroFiles(repo.hooks)) {
    try {
      fs.rmSync(file, { force: true });
      removed.push(file);
    } catch {
      /* reported below by what was not removed */
    }
  }
  const left = maestroFiles(repo.hooks);
  const lines: string[] = [];
  if (removed.length > 0)
    lines.push(
      "secret scan: removed Maestro's pre-commit secret scan for the whole repository (" +
        removed.map((f) => path.basename(f)).join(", ") +
        " in " +
        repo.hooks +
        ")."
    );
  if (left.length > 0)
    lines.push("secret scan: could not remove " + left.join(", ") + "; run: " + removalCommand(left));
  return { removed, lines };
}
