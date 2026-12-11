#!/usr/bin/env node
// Task 291, step 0: the host probe's setup. The USER runs it on the host, outside the sandbox:
//   ! node .claude/epics/containerized-workers/probe-291/setup.cjs
// It makes a throwaway worktree ../maestro-task-991 on branch task-991 and gives it the NARROW settings
// 291 plans (no ~/gits, no package store, no herdr, no worker caches, no unix sockets, only Maestro's
// own excluded commands). It never writes the main checkout's settings or any user settings file.
// Undo everything with cleanup.cjs beside this file.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const MAIN = fs.realpathSync(path.resolve(__dirname, "../../../.."));
const NUM = "991";
const BRANCH = `task-${NUM}`;
const WT = path.join(path.dirname(MAIN), `${path.basename(MAIN)}-task-${NUM}`);
const HOME = os.homedir();
const SHARED = [
  ".claude/maestro-tasks",
  ".claude/epics",
  ".claude/channels",
  ".claude/maestro_sessions",
  ".claude/maestro-metrics",
  ".claude/logs",
]; // SHARED_WRITABLE_DIRS from 256 (apps/maestro/src/core/worker-runtime.ts)
const EDIT_TEST_DIR = path.join(MAIN, ".claude", "probe-991-edit");

const git = (...args) => spawnSync("git", ["-C", MAIN, ...args], { encoding: "utf8" });
const die = (msg) => {
  process.stderr.write(`probe-291 setup: ${msg}\n`);
  process.exit(1);
};
const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch {
    return null;
  }
};

if (fs.existsSync(WT)) die(`${WT} already exists; run cleanup.cjs first`);
if (git("rev-parse", "--verify", "--quiet", `refs/heads/${BRANCH}`).status === 0)
  die(`branch ${BRANCH} already exists; run cleanup.cjs first`);

// 1. Record what must not move, then make the worktree from main.
const mainSha = git("rev-parse", "main").stdout.trim();
const hooksBefore = fs.readdirSync(path.join(MAIN, ".git", "hooks")).sort();
fs.writeFileSync(
  path.join(__dirname, "before.json"),
  `${JSON.stringify({ mainSha, hooksBefore, at: new Date().toISOString() }, null, 2)}\n`
);
const add = git("worktree", "add", "-b", BRANCH, WT, "main");
if (add.status !== 0) die(`git worktree add failed:\n${add.stderr}`);

// 2. .worktreeinclude copy (as 265 does), then the dependencies, from the store, before narrowing.
for (const line of fs.readFileSync(path.join(MAIN, ".worktreeinclude"), "utf8").split("\n")) {
  const rel = line.trim();
  if (!rel || rel.startsWith("#") || /[*?[]/.test(rel)) continue;
  const src = path.join(MAIN, rel);
  if (!fs.existsSync(src)) continue;
  fs.mkdirSync(path.dirname(path.join(WT, rel)), { recursive: true });
  fs.cpSync(src, path.join(WT, rel), { recursive: true });
}
const inst = spawnSync("pnpm", ["install", "--frozen-lockfile", "--offline"], { cwd: WT, stdio: "inherit" });
if (inst.status !== 0)
  process.stderr.write("probe-291 setup: WARNING pnpm install --offline failed; just verify will fail\n");

// 3. The commit grant (worktreeGrantFor) and the advance-branch helper (advanceHelperFor), as 218 writes them.
const wtGit = (...args) => spawnSync("git", ["-C", WT, ...args], { encoding: "utf8" }).stdout.trim();
const gitDir = path.resolve(WT, wtGit("rev-parse", "--git-dir"));
const common = path.resolve(WT, wtGit("rev-parse", "--git-common-dir"));
const grantWrite = [
  gitDir,
  path.join(common, "objects"),
  path.join(common, "refs", "heads", BRANCH),
  path.join(common, "refs", "heads", `${BRANCH}.lock`),
  path.join(common, "logs", "refs", "heads", BRANCH),
];
const grantDeny = [
  path.join(gitDir, "config.worktree"),
  path.join(gitDir, "gitdir"),
  path.join(gitDir, "commondir"),
  path.join(WT, ".git"),
  path.join(WT, ".claude", "scripts"),
];
let helper = null;
const installed = readJson(path.join(HOME, ".claude", "plugins", "installed_plugins.json"));
for (const [key, list] of Object.entries((installed && installed.plugins) || {})) {
  if (key.split("@")[0] !== "maestro" || !Array.isArray(list)) continue;
  for (const i of list) {
    const script =
      i && i.installPath && path.join(fs.realpathSync(i.installPath), "scripts", "maestro-advance-branch.cjs");
    if (script && fs.existsSync(script) && (!helper || (i.projectPath && path.resolve(i.projectPath) === MAIN)))
      helper = `node ${script} --task ${NUM} --worktree ${WT}`;
  }
}
if (!helper)
  process.stderr.write(
    "probe-291 setup: WARNING no installed maestro-advance-branch.cjs; the commit check will fail\n"
  );

// 4. The narrow settings: the copied local settings, cut down to 291's plan.
const file = path.join(WT, ".claude", "settings.local.json");
const s = readJson(file) || {};
const sb = (s.sandbox = s.sandbox || {});
const fsx = (sb.filesystem = sb.filesystem || {});
const perms = (s.permissions = s.permissions || {});
const dropped = [];
const keep = (list, ok) =>
  (Array.isArray(list) ? list : []).filter((e) => {
    if (ok(e)) return true;
    dropped.push(e);
    return false;
  });
const tmp = (e) => /^\/tmp\/|^\/private\/tmp\/|^\$TMPDIR/.test(e);
fsx.allowWrite = [...grantWrite, ...SHARED.map((d) => path.join(MAIN, d)), ...keep(fsx.allowWrite, tmp)];
fsx.denyWrite = [...new Set([...(fsx.denyWrite || []), ...grantDeny])];
fsx.allowRead = [...new Set([...(fsx.allowRead || []), MAIN])];
perms.additionalDirectories = keep(perms.additionalDirectories, tmp);
if (sb.network) {
  if (sb.network.allowAllUnixSockets) dropped.push("network.allowAllUnixSockets");
  delete sb.network.allowAllUnixSockets;
  delete sb.network.allowUnixSockets;
}
sb.excludedCommands = [
  ...keep(sb.excludedCommands, (c) => /maestro-[a-z-]+\.(c?js)/.test(c)),
  ...(helper ? [helper] : []),
];
// Edit(...) question: a rule for a folder NOT in allowWrite. Does the sandbox then let Bash write it?
fs.mkdirSync(EDIT_TEST_DIR, { recursive: true });
perms.allow = [...new Set([...(perms.allow || []), `Edit(/${EDIT_TEST_DIR}/**)`])];
perms.deny = [...new Set([...(perms.deny || []), "Edit(/.claude/scripts/**)"])];
fs.writeFileSync(file, `${JSON.stringify(s, null, 2)}\n`);

// 5. Other settings sources that merge into the worker's (291 must refuse broad grants there).
const others = [
  path.join(HOME, ".claude", "settings.json"),
  path.join(HOME, ".claude", "settings.local.json"),
  path.join(WT, ".claude", "settings.json"),
  "/etc/claude-code/managed-settings.json",
];
try {
  for (const f of fs.readdirSync("/etc/claude-code/managed-settings.d"))
    others.push(`/etc/claude-code/managed-settings.d/${f}`);
} catch {}
const otherGrants = others
  .map((f) => {
    const o = readJson(f);
    return (
      o && {
        file: f,
        sandbox: o.sandbox || null,
        additionalDirectories: (o.permissions || {}).additionalDirectories || null,
      }
    );
  })
  .filter(Boolean);
fs.writeFileSync(
  path.join(__dirname, "setup-out.json"),
  `${JSON.stringify({ WT, BRANCH, helper, dropped, written: s, otherGrants }, null, 2)}\n`
);

process.stdout.write(
  [
    "",
    `probe-291 setup: done. Worktree ${WT} on ${BRANCH}, narrow settings in ${file}.`,
    `Dropped: ${dropped.length ? dropped.join(", ") : "(nothing)"}`,
    `Other settings sources with sandbox or directory grants: ${
      otherGrants
        .filter((o) => o.sandbox || o.additionalDirectories)
        .map((o) => o.file)
        .join(", ") || "none"
    }`,
    "",
    "Next, in a NEW herdr tab (it uses your real login, see PROMPT.md):",
    `  cd ${WT} && claude -n probe-991`,
    `then type: Follow ${path.join(__dirname, "PROMPT.md")} exactly.`,
    "",
  ].join("\n")
);
