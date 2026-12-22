#!/usr/bin/env node
// Lets the Maestro commands that write where Claude Code's Bash sandbox always forbids run outside
// it, as narrowly as the sandbox allows.
//
//   node maestro-sandbox-allow.cjs [projectDir]                      # dry run: report, write nothing
//   node maestro-sandbox-allow.cjs [projectDir] --apply              # merge the entries into settings.local.json
//   node maestro-sandbox-allow.cjs [projectDir] --remove             # take them back out
//   node maestro-sandbox-allow.cjs [projectDir] --remove --dry-run   # what --remove would take out
//   add --herdr to any of these for the herdr opt-in (below); `--remove --herdr` takes out only that
//   add --user-settings for the user-settings read opt-in (below); `--remove --user-settings` likewise
//   add --claude-launcher for the claude launcher read opt-in (below); `--remove --claude-launcher` likewise
//
// Run by /maestro-install and /maestro-update (dry run) and /maestro-uninstall (--remove). --apply
// and --remove write .claude/settings.local.json, which a sandboxed command can never write, so the
// skills ask the user to run those with `!`. The dry run only reads.
//
// What it writes, all in the project's .claude/settings.local.json (personal, never committed —
// the plugin path below is per machine):
//   - sandbox.excludedCommands (`289`): the skill-availability lib's `excludedCommands`, each one
//     `node <installed plugin>/scripts/<script> --project <main> <command> *` (render and install take the
//     project positionally). Absolute paths into the installed plugin, never `.claude/scripts/...`: a relative
//     entry matches a file a session planted under any cwd. Written only when no folder a sandboxed session
//     can write holds the plugin; otherwise none, and `needBang` lists the commands to run with `!`.
//     Bash-rule syntax: no wildcard is an exact match, a trailing ` *` allows any arguments.
//     The host merge is never excluded (it runs the project's verify command): print it with `--print merge`.
//   - sandbox.filesystem.denyWrite + permissions.deny Edit: the project's .claude/scripts/. An
//     excluded command is only as safe as the file it runs; without these a sandboxed agent could
//     rewrite maestro-render-orchestrator.cjs and then run its own code through the exclusion.
//     Install and update still refresh the scripts, because they run excluded themselves.
//
// --herdr (an explicit opt-in, never part of the default list) lets /maestro-manager drive herdr:
//   - sandbox.filesystem.allowWrite: herdr's socket, $HOME/.config/herdr/herdr.sock (connecting to
//     a Unix socket needs write access to it).
//   - sandbox.filesystem.allowRead: the herdr binary PATH resolves to, only when it is under $HOME
//     (the Linux sandbox hides the home directory otherwise); the binary, never its directory.
//   - sandbox.network.allowUnixSockets: the socket, only when the effective settings do not already
//     set sandbox.network.allowAllUnixSockets: true. Claude Code honours this list on macOS only.
//   It is a sandbox escape: `herdr pane run` runs any command outside the sandbox. Paths are
//   written absolute; the herdr CLI's socket-API commands touch nothing under ~/.config/herdr but
//   the socket (checked with strace on herdr 0.9.5).
//
// Remembering a No (see DECLINE_FILE below for where and why; it never touches a settings file):
//   --decline-herdr   record that the user declined the opt-in for the entries it would add now
//                     (a dry run otherwise: it writes only that record). Run by the skill itself.
//   --ask-herdr       ignore a recorded decline for this run, so the question is asked again.
//   An opt-in (`--apply --herdr`) removes the record. A changed entry set no longer matches it.
//   The dry run's herdr.ask is the verdict: sandbox known to be on, herdr in evidence, entries not
//   already present, no matching decline. herdr.declined / declineStale / fingerprint say why.
//
// --user-settings (`309`, an explicit opt-in, never part of the default list) lets sandboxed commands
// read the user's Claude Code settings files: sandbox.filesystem.allowRead gets settings.json and
// settings.local.json under ~/.claude and, when set, CLAUDE_CONFIG_DIR. The Linux sandbox hides the
// home folder, so without it a sandboxed read of those files gets ENOENT whether they exist or not.
// Any env block in them then becomes readable to every sandboxed command in the project, host workers
// included (a worker session reads the main checkout's local settings, so it cannot be kept out).
// Which files are hidden is decided by `maestro-task-status.cjs user-settings` (the one copy of the
// per-file rule): inside the sandbox a missing file counts as absent only once this entry covers it.
//   --decline-user-settings / --ask-user-settings work like the herdr pair; the record is
//   user-settings-decline.json beside herdr's. `--apply --user-settings` removes it.
//
// --claude-launcher (`369`, an explicit opt-in, never part of the default list) lets a sandboxed command spawn
// `claude` (the Docker worker image check, `maestro-worker-runtime.cjs image --check`, runs `claude --version`):
// sandbox.filesystem.allowRead gets the absolute path of the `claude` PATH resolves to, only when it is under
// the home folder (e.g. ~/.local/bin/claude; the sandbox hides the home folder, so the spawn fails with EPERM).
// The launcher only, never its folder. The launcher's symlink target (the version folder) gets no entry: on the
// host it is readable through Claude Code's own read entry for the running version, so only the launcher was
// refused there (`369`'s host check, macOS native install). That is verified for one layout only, so the dry run
// reports `claudeLauncher.target` and `targetReadable` (judged by this process, sandboxed when the skill runs it)
// rather than assuming it for every layout.
//   --decline-claude-launcher / --ask-claude-launcher work like the herdr pair; the record is
//   claude-launcher-decline.json beside herdr's. `--apply --claude-launcher` removes it. The dry run's
//   claudeLauncher.ask is the verdict: sandbox known to be on, launcher under home, entry missing, no
//   matching decline. Whether the project uses Docker workers is the skill's question, not this script's.
//
// Entries are recognised as ours by their exact text, the retired pre-`289` relative texts, and the shape
// of an absolute entry any plugin version wrote, so --apply replaces stale ones and --remove takes out
// both forms and never touches an entry the user wrote. A plain --apply leaves earlier herdr,
// user-settings and claude-launcher entries alone; a plain --remove takes them out along with the rest.
//
//   node maestro-sandbox-allow.cjs [projectDir] --print <id>   (`289`) the exact command for an exclusion id
//   (render, worktree, worker-worktree, freeform-check, docker-merge, agent-forks-update, report-reconcile (`344`),
//   approve, approval-escalate, approval-check, finish-worker (`330`), worker-image, worker-prune (`339`), install) or `merge`; `! `-prefixed when the user runs it on the host.
//
// Prints one JSON object:
//   { ok, mode, dryRun, settingsPath, sandboxEnabled, upToDate, added, removed, entries, broadEntries,
//     hiddenUserSettings, needBang, excludedWhy, staleEntries, staleWorktrees, writableUserEntries,
//     herdr: { optIn, present, binary, socket, socketExists, herdrEnv, settingsEntries, inUse,
//              allowAllUnixSockets, unparseableSettings },
//     userSettings: { optIn, files, present, sandboxed, hidden, ask, declined, ... , offer },
//     claudeLauncher: { optIn, launcher, hidden, underHome, target, targetReadable, present, ask, declined, ... },
//     applyCommand, removeCommand }
//   hiddenUserSettings: the user settings files the sandbox hides (empty outside it; null when the
//   rule could not be run). While a file that could decide a setting is hidden, sandboxEnabled,
//   herdr.allowAllUnixSockets and herdr.ask read null (unknown), never false.
//   herdr.present: every herdr entry is already in settings.local.json, `~/...` or absolute alike.
//   herdr.socketExists / herdrEnv (HERDR_ENV=1) / settingsEntries (herdr entries already in the
//   project's settings files) are the evidence this sandboxed process can see; inUse is true when
//   any holds. `binary: null` alone never means herdr is not installed: the sandbox hides it.
// Exit 0, except 1 when settings.local.json exists but does not parse (nothing is written then).

const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const PLUGIN_ROOT = path.resolve(__dirname, "..");
const SELF = path.join(PLUGIN_ROOT, "scripts", "maestro-sandbox-allow.cjs");

// `289`: the exclusions, from the skill-availability lib (`excludedCommands`): absolute paths into the
// installed plugin (the protected copy, which no sandboxed session can write or rename into), pinned to the
// main checkout. With no protected copy there are none, and `needBang` names the commands the user then runs
// with `!`. The relative `.claude/scripts/...` entries written before `289` matched a file planted under any
// cwd; they are retired by exact text (`isRetiredExcluded`) and an older plugin's absolute entries by shape
// (`isOursAbsoluteExcluded`).
function sandboxLib() {
  return require("./lib/maestro-skill-availability.cjs");
}

// The pre-`289` installer entry (`node <plugin>/scripts/maestro-install.js *`, no pinned project).
const STALE_INSTALLER = /^node \S+\/scripts\/maestro-install\.js \*$/;
// A broad entry someone wrote by hand, e.g. the `node *maestro-install.js*` an older
// /maestro-update suggested. Reported so the user can drop it; never touched.
const BROAD = /^node \*.*maestro-/;

function parseArgs(argv) {
  // `--print <id>` takes a value; every other flag is bare.
  const printAt = argv.indexOf("--print");
  const print = printAt >= 0 ? argv[printAt + 1] || "" : null;
  if (printAt >= 0) argv = argv.filter((_, i) => i !== printAt && i !== printAt + 1);
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const positional = argv.filter((a) => !a.startsWith("--"));
  const mode = flags.has("--remove") ? "remove" : "apply";
  // Without --apply / --remove nothing is written; `--remove --dry-run` previews a removal.
  const dryRun = flags.has("--dry-run") || !(flags.has("--apply") || flags.has("--remove"));
  const projectDir = path.resolve(positional[0] || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  return {
    print,
    mode,
    dryRun,
    projectDir,
    herdr: flags.has("--herdr"),
    declineHerdr: flags.has("--decline-herdr"),
    askHerdr: flags.has("--ask-herdr"),
    userSettings: flags.has("--user-settings"),
    declineUserSettings: flags.has("--decline-user-settings"),
    askUserSettings: flags.has("--ask-user-settings"),
    claudeLauncher: flags.has("--claude-launcher"),
    declineClaudeLauncher: flags.has("--decline-claude-launcher"),
    askClaudeLauncher: flags.has("--ask-claude-launcher"),
  };
}

function readJson(file) {
  if (!fs.existsSync(file)) return { ok: true, value: null };
  try {
    return { ok: true, value: JSON.parse(fs.readFileSync(file, "utf8")) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

// The user settings files the `--user-settings` opt-in lists: settings.json and settings.local.json
// under ~/.claude and CLAUDE_CONFIG_DIR. `312`: the one definition lives in the skill-availability lib
// (src/core/user-settings-files.ts), which maestro-task-status.cjs's `user-settings` command uses too.
function userSettingsFiles() {
  return require("./lib/maestro-skill-availability.cjs").userSettingsFiles();
}

// `309`: which user settings files the sandbox hides, from `maestro-task-status.cjs user-settings` (the
// one copy of the per-file rule; it also needs the main checkout, which it finds itself). Returns
// `{ sandboxed, hidden }`; when the command could not be run or did not answer, `hidden` is null,
// `sandboxed` comes from the skill-availability lib's `isSandboxed`, and `error` says why.
function userSettingsVisibility(projectDir) {
  const r = spawnSync(process.execPath, [path.join(__dirname, "maestro-task-status.cjs"), "user-settings"], {
    cwd: projectDir,
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
    encoding: "utf8",
    timeout: 15000,
  });
  try {
    const out = JSON.parse(String(r.stdout || "").trim());
    if (out && typeof out.sandboxed === "boolean" && Array.isArray(out.hidden)) {
      return { sandboxed: out.sandboxed, hidden: out.hidden };
    }
  } catch {
    // fall through
  }
  const why = String(r.stderr || "").trim() || (r.error && r.error.message) || `exit ${r.status}`;
  let sandboxed = false;
  try {
    sandboxed = require("./lib/maestro-skill-availability.cjs").isSandboxed();
  } catch {
    // no lib either: judged as outside the sandbox, the pre-`309` reading
  }
  // `hidden: null`: not known which files are hidden, so inside the sandbox every one counts as hidden.
  return { sandboxed, hidden: null, error: `maestro-task-status.cjs user-settings failed: ${why}` };
}

// The boolean at `keys` in the highest-precedence settings file that sets one (local, then project,
// then the user settings.json files; managed settings are not consulted), as `{ value, unknown }`.
// `value` is null when none we could read sets it. `unknown` (`309`) is true when a user file the
// sandbox hides could have decided it (`hidden` lists them; null means hiddenness is not known, so
// inside the sandbox every user file counts as hidden): `value` is then null, never a guess.
// A file that exists but does not parse is skipped (never guessed at) and pushed onto `problems`.
function effectiveBool(projectDir, keys, problems, user) {
  const userFiles = userSettingsFiles().filter((f) => path.basename(f) === "settings.json");
  const files = [
    path.join(projectDir, ".claude", "settings.local.json"),
    path.join(projectDir, ".claude", "settings.json"),
    ...userFiles,
  ];
  let hiddenSeen = false;
  for (const file of files) {
    if (userFiles.includes(file) && user && (user.hidden ? user.hidden.includes(file) : user.sandboxed)) {
      hiddenSeen = true;
      continue;
    }
    let r;
    try {
      r = readJson(file);
    } catch {
      continue; // unreadable from inside the sandbox
    }
    if (!r.ok && problems) problems.push({ file, error: r.error });
    let v = r.ok ? r.value : null;
    for (const k of keys) v = v && typeof v === "object" ? v[k] : undefined;
    if (typeof v === "boolean") return hiddenSeen ? { value: null, unknown: true } : { value: v, unknown: false };
  }
  return { value: null, unknown: hiddenSeen };
}

// The first executable `herdr` on PATH, like `command -v herdr`, or null.
function findOnPath(name) {
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    if (!dir) continue;
    const file = path.join(dir, name);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      if (fs.statSync(file).isFile()) return path.resolve(file);
    } catch {
      // not here
    }
  }
  return null;
}

const underHome = (file) => {
  const rel = path.relative(os.homedir(), file);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
};

// `369`: the `claude` PATH resolves to, as `{ launcher, hidden, target, targetReadable }` (launcher null when none).
// Outside the sandbox this is `command -v claude`. Inside it, a PATH folder under the home folder can refuse the
// lookup (EPERM/EACCES), so it cannot be told whether it holds `claude`: the first such candidate is reported with
// `hidden: true` as where the spawn breaks, unless a later candidate is already listed in allowRead (the user's
// `!` apply, run outside the sandbox, resolved PATH to that one, so the hidden folders before it hold none).
// `target` is the launcher's real path (its symlink target) and `targetReadable` whether this process can read
// it; both null when the launcher is hidden.
function claudeLauncherInfo(settings, sandboxed) {
  const parent = slot(settings, "allowRead", false);
  const listed = (parent ? list(parent, "allowRead") : []).map(expandHome);
  let hidden = null;
  let found = null;
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    if (!dir) continue;
    const file = path.resolve(dir, "claude");
    if (listed.includes(file) && underHome(file)) {
      found = { launcher: file, listed: true };
      break;
    }
    try {
      fs.accessSync(file, fs.constants.X_OK);
      if (fs.statSync(file).isFile()) {
        found = { launcher: file, listed: false };
        break;
      }
    } catch (err) {
      const code = err && err.code;
      if (sandboxed && !hidden && (code === "EPERM" || code === "EACCES") && underHome(file)) hidden = file;
    }
  }
  if (hidden && !(found && found.listed)) return { launcher: hidden, hidden: true, target: null, targetReadable: null };
  if (!found) return { launcher: null, hidden: false, target: null, targetReadable: null };
  let target = null;
  let targetReadable = null;
  try {
    target = fs.realpathSync(found.launcher);
    fs.accessSync(target, fs.constants.R_OK);
    targetReadable = true;
  } catch {
    targetReadable = target === null ? null : false;
  }
  return { launcher: found.launcher, hidden: false, target, targetReadable };
}

// The herdr entries already in the project's settings files (local, then shared), as
// `{ file, kind, value }`. An entry is herdr's when it is the socket or a path ending in `/herdr`
// (`~` forms included). A file that cannot be read or parsed contributes nothing.
function herdrSettingsEntries(projectDir, socket) {
  const found = [];
  for (const name of ["settings.local.json", "settings.json"]) {
    const file = path.join(projectDir, ".claude", name);
    let value = null;
    try {
      const r = readJson(file);
      value = r.ok ? r.value : null;
    } catch {
      continue; // unreadable from inside the sandbox
    }
    for (const kind of ["allowWrite", "allowRead", "allowUnixSockets"]) {
      const parent = value && typeof value === "object" ? slot(value, kind, false) : null;
      for (const v of parent ? list(parent, kind) : []) {
        const abs = expandHome(v);
        if (typeof abs === "string" && (abs === socket || path.basename(abs) === "herdr")) {
          found.push({ file, kind, value: v });
        }
      }
    }
  }
  return found;
}

function herdrInfo(projectDir, user) {
  const binary = findOnPath("herdr");
  const unparseableSettings = [];
  const allowAll = effectiveBool(projectDir, ["sandbox", "network", "allowAllUnixSockets"], unparseableSettings, user);
  const socket = path.join(os.homedir(), ".config", "herdr", "herdr.sock");
  let socketExists = false;
  try {
    socketExists = fs.existsSync(socket);
  } catch {
    // hidden from the sandbox
  }
  return {
    unparseableSettings,
    socket,
    socketExists,
    herdrEnv: process.env.HERDR_ENV === "1",
    settingsEntries: herdrSettingsEntries(projectDir, socket),
    binary,
    readBinary: binary && underHome(binary) ? binary : null,
    // `309`: null (unknown) when a hidden user settings file could set it. The opt-in then still
    // writes the allowUnixSockets entry (harmless when it turns out to be unneeded).
    allowAllUnixSockets: allowAll.unknown ? null : allowAll.value === true,
  };
}

// The decline record for the herdr opt-in. It is project-local state this script owns, NOT a sandbox
// or permission setting: it is only ever read to decide whether /maestro-update asks again, and it
// grants nothing. It lives in `.claude/maestro-sandbox/herdr-decline.json`, a directory of its own
// holding a `*` .gitignore (like maestro-tasks/claims/), rather than in maestro.json, because:
//   - the opt-in it stands for is personal and per machine (its entries live in the uncommitted
//     settings.local.json, with this machine's herdr path), so a declined answer must not travel to
//     teammates through a committed maestro.json;
//   - a fresh clone has neither file, so it is asked once, as it should be;
//   - the installer and a purge-and-reinstall rewrite maestro.json and the hooks but never this
//     directory, so a decline survives them; deleting the directory is the manual reset.
// The record holds a fingerprint of the entries the opt-in would add, so a changed set (a herdr
// binary that moved, another socket path) no longer matches and the question is asked again.
// `309`: the user-settings opt-in keeps its own record, user-settings-decline.json, the same way; `369`: the
// claude-launcher opt-in, claude-launcher-decline.json.
const DECLINE_DIR = (projectDir) => path.join(projectDir, ".claude", "maestro-sandbox");
const DECLINE_FILE = (projectDir, name = "herdr") => path.join(DECLINE_DIR(projectDir), `${name}-decline.json`);

function fingerprintOf(entries) {
  const lines = Object.entries(entries)
    .flatMap(([kind, ws]) => ws.map((w) => `${kind}\t${w.value}`))
    .sort();
  return crypto.createHash("sha256").update(lines.join("\n")).digest("hex").slice(0, 16);
}

function readDecline(projectDir, name) {
  try {
    const r = readJson(DECLINE_FILE(projectDir, name));
    return r.ok && r.value && typeof r.value.fingerprint === "string" ? r.value : null;
  } catch {
    return null;
  }
}

function writeDecline(projectDir, fingerprint, name) {
  fs.mkdirSync(DECLINE_DIR(projectDir), { recursive: true });
  fs.writeFileSync(path.join(DECLINE_DIR(projectDir), ".gitignore"), "*\n");
  fs.writeFileSync(
    DECLINE_FILE(projectDir, name),
    JSON.stringify({ fingerprint, declinedAt: new Date().toISOString() }, null, 2) + "\n"
  );
}

// `309`: the decline bookkeeping both opt-ins share. `decline`: record a No for `fingerprint` now.
// `optedIn`: this run applies the opt-in, so a recorded No no longer stands. `askAgain`: ignore the
// record for this run.
function declineState(projectDir, name, fingerprint, { decline, optedIn, askAgain }) {
  const record = readDecline(projectDir, name);
  let recorded = false;
  if (decline) {
    writeDecline(projectDir, fingerprint, name);
    recorded = true;
  } else if (optedIn) {
    fs.rmSync(DECLINE_FILE(projectDir, name), { force: true });
  }
  return {
    declined: recorded || (!optedIn && record !== null && record.fingerprint === fingerprint && !askAgain),
    declineStale: record !== null && record.fingerprint !== fingerprint,
    declineRecorded: recorded,
  };
}

const USER_SETTINGS_OFFER =
  "Let sandboxed commands read your Claude Code user settings files (read only). The Linux sandbox hides your " +
  "home folder, so without this Maestro cannot tell a missing user settings file from a hidden one and treats " +
  "the settings in it as unknown. Any env block in those files (API keys, tokens) then becomes readable to every " +
  "sandboxed command in this project, host workers included: a worker session reads the main checkout's local " +
  "settings, so it cannot be kept out.";

// `309`: the user-settings opt-in's entries: every user settings file, read only.
function userSettingsEntries() {
  return {
    allowRead: userSettingsFiles().map((value) => ({
      value,
      why: "a user Claude Code settings file, which the Linux sandbox hides under your home directory; any env block in it becomes readable to every sandboxed command here, host workers included",
    })),
  };
}

// `369`: the claude-launcher opt-in's entry: the launcher, read only, when it is under the home folder.
function claudeLauncherEntries(c) {
  return {
    allowRead:
      c.launcher && underHome(c.launcher)
        ? [
            {
              value: c.launcher,
              why: "the claude launcher PATH resolves to, which the sandbox hides under your home directory; the Docker worker image check runs `claude --version`",
            },
          ]
        : [],
  };
}

// Entry sets by kind, concatenated (two opt-ins can both add allowRead entries).
function mergeEntries(...sets) {
  const out = {};
  for (const set of sets) for (const [kind, ws] of Object.entries(set)) out[kind] = [...(out[kind] || []), ...ws];
  return out;
}

const ESCAPE = "a sandbox escape: any sandboxed command can then run anything unsandboxed through `herdr pane run`";

// Every herdr entry the opt-in can write, by kind. `all` adds the allowUnixSockets entry even when
// allowAllUnixSockets makes it unnecessary, so --remove still recognises one an earlier run wrote.
function herdrEntries(h, all) {
  const out = {
    allowWrite: [{ value: h.socket, why: `lets herdr's CLI connect to its socket; ${ESCAPE}` }],
    allowRead: h.readBinary
      ? [{ value: h.readBinary, why: "the herdr binary, which the Linux sandbox hides under your home directory" }]
      : [],
    allowUnixSockets:
      all || !h.allowAllUnixSockets
        ? [{ value: h.socket, why: "lets sandboxed commands open herdr's socket (honoured on macOS)" }]
        : [],
  };
  return out;
}

function baseEntries(projectDir, excluded) {
  const scriptsDir = path.join(projectDir, ".claude", "scripts");
  return {
    excludedCommands: excluded.entries.map((e) => ({ value: e.value, why: e.why })),
    denyWrite: [{ value: scriptsDir, why: "keeps sandboxed commands from rewriting the scripts excluded above" }],
    deny: [
      {
        value: "Edit(/.claude/scripts/**)",
        why: "same, for Claude's Edit and Write tools, which the sandbox does not cover",
      },
    ],
  };
}

// `want`: the entries this run should leave present (empty for --remove). `known`: the entries this
// run recognises as its own, so it may take them out.
function decide(projectDir, mode, { herdr, userSettings, claudeLauncher }, h, c, excluded) {
  const base = baseEntries(projectDir, excluded);
  const empty = (o) => Object.fromEntries(Object.keys(o).map((k) => [k, []]));
  if (mode === "remove") {
    // An opt-in flag narrows --remove to that opt-in; none takes everything this script writes.
    const only = herdr || userSettings || claudeLauncher;
    const known = mergeEntries(
      only ? {} : base,
      !only || herdr ? herdrEntries(h, true) : {},
      !only || userSettings ? userSettingsEntries() : {},
      !only || claudeLauncher ? claudeLauncherEntries(c) : {}
    );
    return { want: empty(known), known };
  }
  const want = mergeEntries(
    base,
    herdr ? herdrEntries(h, false) : {},
    userSettings ? userSettingsEntries() : {},
    claudeLauncher ? claudeLauncherEntries(c) : {}
  );
  return { want, known: want };
}

// `~` and `~/x` as the absolute path under HOME; anything else (and non-strings) unchanged.
function expandHome(v) {
  if (typeof v !== "string") return v;
  if (v === "~") return os.homedir();
  if (v.startsWith("~/")) return path.join(os.homedir(), v.slice(2));
  return v;
}

const list = (obj, key) => (Array.isArray(obj[key]) ? obj[key] : []);

// `289`: an exclusion is ours when it is a current entry, the pre-`289` installer entry, a retired relative
// entry (exact text) or an absolute entry of this or an older plugin (by shape). --apply replaces the stale
// ones, --remove takes every form out. An entry the user wrote is none of these and is never touched.
function isOursExclusion(value) {
  const lib = sandboxLib();
  return STALE_INSTALLER.test(value) || lib.isRetiredExcluded(value) || lib.isOursAbsoluteExcluded(value);
}

function isOurs(kind, value, known) {
  if (known[kind].some((w) => w.value === value)) return true;
  return kind === "excludedCommands" && typeof value === "string" && isOursExclusion(value);
}

// `289`: task worktrees beside the project (`<repo>-task-*`) whose own settings.local.json still holds a
// retired relative entry. Their sessions keep it until prepare runs again (which drops it) or the user removes
// it. Read only; a folder that cannot be read is skipped.
function worktreesWithRetiredEntries(projectDir) {
  const parent = path.dirname(projectDir);
  const prefix = `${path.basename(projectDir)}-task-`;
  let names = [];
  try {
    names = fs.readdirSync(parent).filter((n) => n.startsWith(prefix));
  } catch {
    return [];
  }
  const out = [];
  for (const n of names) {
    const file = path.join(parent, n, ".claude", "settings.local.json");
    let r;
    try {
      r = readJson(file);
    } catch {
      continue;
    }
    const s = r.ok && r.value && typeof r.value === "object" ? r.value : null;
    const entries = (
      s && s.sandbox && Array.isArray(s.sandbox.excludedCommands) ? s.sandbox.excludedCommands : []
    ).filter((v) => sandboxLib().isRetiredExcluded(v));
    if (entries.length > 0) out.push({ settingsPath: file, entries });
  }
  return out;
}

// `289`: exclusions the user wrote (not ours) that run a file a sandboxed session could write, best effort
// (`node|bash|sh|python <file> ...` only). Reported, never changed.
function userEntriesRunningWritableFiles(projectDir, exclusions) {
  const out = [];
  for (const value of exclusions) {
    if (typeof value !== "string" || isOursExclusion(value)) continue;
    const file = sandboxLib().userEntryRunsWritableFile(value, projectDir);
    if (file) out.push({ value, file });
  }
  return out;
}

const CHAINS = {
  excludedCommands: ["sandbox"],
  denyWrite: ["sandbox", "filesystem"],
  allowWrite: ["sandbox", "filesystem"],
  allowRead: ["sandbox", "filesystem"],
  allowUnixSockets: ["sandbox", "network"],
  deny: ["permissions"],
};

// The (parent object, key) each kind lives under, created on demand when `create` is set.
function slot(settings, kind, create) {
  const chain = CHAINS[kind];
  let obj = settings;
  for (const k of chain) {
    if (!obj[k] || typeof obj[k] !== "object") {
      if (!create) return null;
      obj[k] = {};
    }
    obj = obj[k];
  }
  return obj;
}

function plan(settings, { want, known }) {
  const added = [];
  const removed = [];
  for (const kind of Object.keys(known)) {
    const parent = slot(settings, kind, false);
    const current = parent ? list(parent, kind) : [];
    const targets = want[kind].map((w) => w.value);
    for (const v of current) {
      if (isOurs(kind, v, known) && !targets.includes(v)) removed.push({ kind, value: v });
    }
    // A hand-written `~/x` and the absolute `$HOME/x` are one entry: never add the second.
    const have = current.map(expandHome);
    for (const v of targets) {
      if (!have.includes(expandHome(v))) added.push({ kind, value: v });
    }
  }
  return { added, removed };
}

// Drop the containers a removal emptied, deepest first, so --remove leaves no `{}` behind.
function pruneEmpty(settings) {
  const empty = (o) => o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).length === 0;
  for (const k of ["filesystem", "network"]) {
    if (settings.sandbox && empty(settings.sandbox[k])) delete settings.sandbox[k];
  }
  for (const k of ["sandbox", "permissions"]) if (empty(settings[k])) delete settings[k];
}

function applyPlan(settings, { added, removed }) {
  for (const { kind, value } of removed) {
    const parent = slot(settings, kind, false);
    parent[kind] = list(parent, kind).filter((v) => v !== value);
    if (parent[kind].length === 0) delete parent[kind];
  }
  if (removed.length > 0) pruneEmpty(settings);
  for (const { kind, value } of added) {
    const parent = slot(settings, kind, true);
    parent[kind] = [...list(parent, kind), value];
  }
}

// `289`: `--print <id>` prints the exact command for a sandbox exclusion (or `merge` or `rebase`, the host merge
// steps, never excluded) and writes nothing: the protected copy's script pinned to this project, `! `-prefixed when the
// user must run it on the host. The caller appends the arguments. Skills print commands through this (or the
// project copy's `maestro-task-status.cjs excluded <id>`), so no tracked file holds a machine path.
function printCommand(id, projectDir) {
  const lib = sandboxLib();
  const ids = [...lib.EXCLUDED_IDS, ...lib.HOST_ONLY_IDS, ...lib.USER_RUN_IDS];
  if (!ids.includes(id)) {
    process.stderr.write(`maestro-sandbox-allow: --print needs one of: ${ids.join(", ")}\n`);
    process.exit(1);
  }
  if (process.env.MAESTRO_WORKER_RUNTIME === "docker") printContainerCommand(lib, id, projectDir);
  const r = lib.excludedCommandText(projectDir, id);
  process.stdout.write(`${r.text !== null ? r.text : lib.unprotectedCommandText(id, projectDir)}\n`);
  process.exit(0);
}

// `392`: in a Docker worker the worktree and the installed plugin are container paths the host does not have.
// `worktree` and `freeform-check` are run by the worker itself (`324`): their plain line, from the skill lib's
// `protectedCommandFor`, names the worker's own checkout. Every other id is built for the main checkout, and a
// `!` line (a host step) names the main checkout's own copy of its script. Fails closed: when the main checkout
// cannot be resolved, or its copy is missing or writable from this container (`trustedHostScript`), the step is
// refused on stderr and nothing is printed to stdout, never a line with a container path.
function printContainerCommand(lib, id, projectDir) {
  if (id === "worktree" || id === "freeform-check") {
    process.stdout.write(`${lib.protectedCommandFor(projectDir, id)}\n`);
    process.exit(0);
  }
  const refuse = (why) => {
    process.stderr.write(
      `maestro-sandbox-allow: ${id} is a host step and cannot be printed here: ${why}; run it from a host session in the project's main checkout.\n`
    );
    process.exit(1);
  };
  let cr;
  try {
    cr = require("./maestro-check-runtime.cjs");
  } catch (err) {
    return refuse(`maestro-check-runtime.cjs did not load (${err && err.message})`);
  }
  const r = cr.resolveMainCheckout(projectDir);
  if (!r.main) return refuse(r.why);
  const found = lib.excludedCommandText(r.main, id);
  const text = found.text !== null ? found.text : lib.unprotectedCommandText(id, r.main);
  const m = /^! node ('(?:[^']|'\\'')*'|\S+)(.*)$/s.exec(text);
  if (m) {
    const base = path.basename(m[1].replace(/^'|'$/g, "")).replace(/\.js$/, ".cjs");
    const s = cr.trustedHostScript(r.main, base, process.env);
    if (!s.script) return refuse(s.why);
    process.stdout.write(`! node ${lib.shellWord(s.script)}${m[2]}\n`);
    process.exit(0);
  }
  process.stdout.write(`${text}\n`);
  process.exit(0);
}

function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.print !== null) printCommand(parsed.print, parsed.projectDir);
  const {
    mode,
    dryRun,
    projectDir,
    herdr,
    declineHerdr,
    askHerdr,
    userSettings,
    declineUserSettings,
    askUserSettings,
    claudeLauncher,
    declineClaudeLauncher,
    askClaudeLauncher,
  } = parsed;
  const settingsPath = path.join(projectDir, ".claude", "settings.local.json");
  // `392`: a Docker worker (the launcher's `MAESTRO_WORKER_RUNTIME` marker) runs Claude Code with its sandbox
  // off, and its settings file is read-only there, so no entry changes anything inside it: report the sandbox
  // off and up to date, write nothing, and print no command (any command here would name the container's
  // plugin path, which the host does not have). The marker can only make this run do less, never write more.
  if (process.env.MAESTRO_WORKER_RUNTIME === "docker") {
    process.stdout.write(
      JSON.stringify({
        ok: true,
        mode,
        dryRun: true,
        settingsPath,
        containerWorker: true,
        sandboxEnabled: false,
        upToDate: true,
        added: [],
        removed: [],
        entries: [],
        needBang: [],
        reason:
          "Docker worker: Claude Code runs with its sandbox off in this container, so no sandbox entry applies here.",
      }) + "\n"
    );
    process.exit(0);
  }
  const read = readJson(settingsPath);
  if (!read.ok) {
    process.stdout.write(
      JSON.stringify({ ok: false, settingsPath, reason: `settings.local.json does not parse: ${read.error}` }) + "\n"
    );
    process.exit(1);
  }
  const settings = read.value && typeof read.value === "object" ? read.value : {};
  // `309`: which user settings files the sandbox hides, judged before this run writes anything.
  const user = userSettingsVisibility(projectDir);
  const h = herdrInfo(projectDir, user);
  const excluded = sandboxLib().excludedCommands(projectDir);
  // `319`: the printed commands (apply, remove, the opt-in declines) name this script in the protected
  // installed copy, never this file's own folder: a plugin from a `directory` marketplace runs its skills'
  // `${CLAUDE_PLUGIN_ROOT}` commands from the marketplace source, which a sandboxed session can write. With no
  // protected copy they fall back to this file, and `commandsWhy` says why.
  const runner = sandboxLib().protectedScriptOr(projectDir, "maestro-sandbox-allow.cjs", SELF);
  const cmd = `node ${sandboxLib().shellWord(runner.file)} ${sandboxLib().shellWord(projectDir)}`;
  const c = claudeLauncherInfo(settings, user.sandboxed);
  const { want, known } = decide(projectDir, mode, { herdr, userSettings, claudeLauncher }, h, c, excluded);
  // `289`: our exclusions already present that this run replaces (retired relative, an older plugin's
  // absolute, the pre-`289` installer), judged before anything is written. A removal replaces nothing (it
  // takes entries out, or with an opt-in flag touches only that opt-in's kinds, so its `want` may not even
  // name excludedCommands): always [] there.
  const before = (slot(settings, "excludedCommands", false) || {}).excludedCommands || [];
  const wantedExclusions = (want.excludedCommands || []).map((w) => w.value);
  const staleEntries =
    mode === "remove"
      ? []
      : before.filter((v) => typeof v === "string" && isOursExclusion(v) && !wantedExclusions.includes(v));
  const changes = plan(settings, { want, known });
  const upToDate = changes.added.length === 0 && changes.removed.length === 0;
  // Whether the herdr entries alone are all in place (in either `~` or absolute form), judged before
  // this run writes anything. The skills decide the opt-in question from this, not from upToDate,
  // which a plugin update makes false through the versioned installer entry.
  const herdrWant = herdrEntries(h, false);
  const herdrMissing = plan(settings, { want: herdrWant, known: herdrWant }).added;
  const herdrPresent = herdrMissing.length === 0;
  const userWant = userSettingsEntries();
  const userPresent = plan(settings, { want: userWant, known: userWant }).added.length === 0;
  const launcherWant = claudeLauncherEntries(c);
  const launcherPresent = plan(settings, { want: launcherWant, known: launcherWant }).added.length === 0;

  if (!dryRun && !upToDate) {
    applyPlan(settings, changes);
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + "\n");
  }

  // The decline records, judged against the entries each opt-in would add now.
  const optingIn = !dryRun && mode === "apply";
  const fingerprint = fingerprintOf(herdrWant);
  const herdrDecline = declineState(projectDir, "herdr", fingerprint, {
    decline: declineHerdr,
    optedIn: optingIn && herdr,
    askAgain: askHerdr,
  });
  const userFingerprint = fingerprintOf(userWant);
  const userDecline = declineState(projectDir, "user-settings", userFingerprint, {
    decline: declineUserSettings,
    optedIn: optingIn && userSettings,
    askAgain: askUserSettings,
  });
  const launcherFingerprint = fingerprintOf(launcherWant);
  const launcherDecline = declineState(projectDir, "claude-launcher", launcherFingerprint, {
    decline: declineClaudeLauncher,
    optedIn: optingIn && claudeLauncher,
    askAgain: askClaudeLauncher,
  });

  const sandbox = effectiveBool(projectDir, ["sandbox", "enabled"], null, user);
  const inUse = h.herdrEnv || h.socketExists || h.settingsEntries.length > 0;
  // `ask`: whether /maestro-update should put the opt-in question now. The sandbox must be known to
  // be on (an unset `sandbox.enabled` is Claude Code's default, off, so null is not a reason to ask).
  // `309`: null (unknown) instead of false when a hidden user settings file could decide it: either
  // sandbox.enabled, or allowAllUnixSockets when the allowUnixSockets entry is the only one missing.
  const socketOnlyMissing =
    h.allowAllUnixSockets === null &&
    herdrMissing.length > 0 &&
    herdrMissing.every((a) => a.kind === "allowUnixSockets");
  let ask;
  if (!(inUse || h.binary !== null) || herdrPresent || herdrDecline.declined) ask = false;
  else if (sandbox.unknown) ask = null;
  else if (sandbox.value !== true) ask = false;
  else ask = socketOnlyMissing ? null : true;

  const hidden = user.hidden;
  // The user-settings opt-in is asked about when this sandboxed run sees a hidden file (or cannot tell)
  // and the entries are not all in place yet, unless the user declined exactly this set.
  const userAsk = user.sandboxed && (hidden === null || hidden.length > 0) && !userPresent && !userDecline.declined;

  // `369`: the claude-launcher question is asked when the sandbox is known to be on, the launcher is under the
  // home folder, its entry is missing and the user did not decline exactly this entry. null: a hidden user
  // settings file could set sandbox.enabled.
  const launcherUnderHome = c.launcher !== null && underHome(c.launcher);
  let launcherAsk;
  if (!launcherUnderHome || launcherPresent || launcherDecline.declined) launcherAsk = false;
  else if (sandbox.unknown) launcherAsk = null;
  else launcherAsk = sandbox.value === true;

  const flags = `${herdr ? " --herdr" : ""}${userSettings ? " --user-settings" : ""}${
    claudeLauncher ? " --claude-launcher" : ""
  }`;
  const exclusions = (slot(settings, "excludedCommands", false) || {}).excludedCommands || [];
  process.stdout.write(
    JSON.stringify({
      ok: true,
      mode,
      dryRun,
      settingsPath,
      // null when unset, or (`309`) when a hidden user settings file could set it.
      sandboxEnabled: sandbox.value,
      upToDate,
      added: changes.added,
      removed: changes.removed,
      entries: Object.entries(mode === "remove" ? known : want).flatMap(([kind, ws]) =>
        ws.map((w) => ({ kind, ...w }))
      ),
      broadEntries: exclusions.filter((v) => BROAD.test(v)),
      // `289`: the exclusions' protected copy. `excludedWhy` says why some or all are missing (no installed
      // plugin, one inside a folder a session can write, hidden user settings); `needBang` names the commands
      // the user then runs with `!` (print each with `--print <id>`).
      needBang: mode === "remove" ? [] : excluded.needBang,
      excludedWhy: excluded.why,
      // Our entries in the file before this run that it replaces (apply) or that would be replaced (dry run).
      staleEntries,
      // Task worktrees whose own settings.local.json still holds a retired relative entry.
      staleWorktrees: worktreesWithRetiredEntries(projectDir),
      // Entries the user wrote that run a file a sandboxed session could write (best effort; never changed).
      writableUserEntries: userEntriesRunningWritableFiles(projectDir, exclusions),
      // `309`: the user settings files this sandboxed process cannot see (empty outside the sandbox,
      // null when the rule could not be run). Settings they could hold read as unknown (null).
      hiddenUserSettings: hidden,
      herdr: {
        optIn: herdr,
        present: herdrPresent,
        binary: h.binary,
        socket: h.socket,
        // The evidence this process can see. A hidden binary (`binary: null`) is not proof herdr is
        // missing: the sandbox hides it unless allowRead lists it. `inUse` is any of the three.
        socketExists: h.socketExists,
        herdrEnv: h.herdrEnv,
        settingsEntries: h.settingsEntries,
        inUse,
        // The opt-in's decline record: `declined` is true when the user said No to exactly this
        // entry set (`--ask-herdr` makes it false for one run); `stale` when a record exists for a
        // different set (so the question is asked again); `ask` is the verdict the skill follows
        // (true, false, or null: unknown because a hidden user settings file could decide it).
        ask,
        ...herdrDecline,
        fingerprint,
        declineCommand: `${cmd} --dry-run --decline-herdr`,
        // true, false, or null (`309`: unknown, a hidden user settings file could set it).
        allowAllUnixSockets: h.allowAllUnixSockets,
        // Settings files that exist but do not parse; allowAllUnixSockets is read as unset from them.
        unparseableSettings: h.unparseableSettings,
      },
      userSettings: {
        optIn: userSettings,
        files: userWant.allowRead.map((w) => w.value),
        present: userPresent,
        sandboxed: user.sandboxed,
        hidden,
        ask: userAsk,
        ...userDecline,
        fingerprint: userFingerprint,
        declineCommand: `${cmd} --dry-run --decline-user-settings`,
        applyCommand: `${cmd} --apply --user-settings`,
        offer: USER_SETTINGS_OFFER,
        ...(user.error ? { error: user.error } : {}),
      },
      // `369`: the claude launcher read opt-in. `hidden`: the sandbox refused the lookup in that PATH folder,
      // so `launcher` is where the spawn breaks, not a confirmed file. `target` / `targetReadable`: the
      // launcher's symlink target and whether this process can read it (null when hidden); it gets no entry.
      claudeLauncher: {
        optIn: claudeLauncher,
        launcher: c.launcher,
        hidden: c.hidden,
        underHome: launcherUnderHome,
        target: c.target,
        targetReadable: c.targetReadable,
        present: launcherPresent,
        ask: launcherAsk,
        ...launcherDecline,
        fingerprint: launcherFingerprint,
        declineCommand: `${cmd} --dry-run --decline-claude-launcher`,
        applyCommand: `${cmd} --apply --claude-launcher`,
      },
      applyCommand: `${cmd} --apply${flags}`,
      removeCommand: `${cmd} --remove${flags}`,
      // `319`: whether the commands above name the protected installed copy; when false, `commandsWhy` says
      // why and they name this script's own folder (the no-copy path).
      commandsProtected: runner.protected,
      commandsWhy: runner.why,
    }) + "\n"
  );
}

main();
