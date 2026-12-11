#!/usr/bin/env node
// Probe round 3 (tasks 291 and 293). The USER runs it on the host, outside the sandbox, after round 2:
//   ! node .claude/epics/containerized-workers/probe-291/setup3.cjs
// It makes:
//   1. a throwaway HOME (/tmp/claude-<uid>/probe-293-home) so no probe session touches ~/.claude.json;
//      the sessions log in with the worker token (~/.config/maestro/worker-token) through the environment;
//   2. a scratch repository ~/gits/probe-293-scratch and its linked worktree ~/gits/probe-293-scratch-wt,
//      each with a local settings file holding one marker path, to see which local files a worktree
//      session loads and whether Claude Code grants the common .git with nothing naming it;
//   3. a second maestro worktree ../maestro-task-992 on task-992, with round 2's narrow settings PLUS
//      write denies on the main checkout and its .git, to see whether denies hold.
// Worktree maestro-task-991 (round 2) is reused unchanged for the commit fallback check.
// It never writes the main checkout's settings or any user settings file. Undo with cleanup.cjs.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const MAIN = fs.realpathSync(path.resolve(__dirname, "../../../.."));
const GITS = path.dirname(MAIN);
const HOME = os.homedir();
const UID = process.getuid();
const HOME3 = `/tmp/claude-${UID}/probe-293-home`;
const SCR = path.join(GITS, "probe-293-scratch");
const SCR_WT = path.join(GITS, "probe-293-scratch-wt");
const MARK_MAIN = path.join(GITS, "probe-293-MARK-MAIN-LOCAL");
const MARK_WT = path.join(GITS, "probe-293-MARK-WT-LOCAL");
const WT991 = path.join(GITS, `${path.basename(MAIN)}-task-991`);
const NUM = "992";
const BRANCH = `task-${NUM}`;
const WT = path.join(GITS, `${path.basename(MAIN)}-task-${NUM}`);
const SHARED = [
  ".claude/maestro-tasks",
  ".claude/epics",
  ".claude/channels",
  ".claude/maestro_sessions",
  ".claude/maestro-metrics",
  ".claude/logs",
];

const run = (cwd, cmd, ...args) => spawnSync(cmd, args, { cwd, encoding: "utf8" });
const die = (msg) => {
  process.stderr.write(`probe-293 setup: ${msg}\n`);
  process.exit(1);
};
const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch {
    return null;
  }
};
const writeJson = (f, o) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `${JSON.stringify(o, null, 2)}\n`);
};

for (const p of [SCR, SCR_WT, WT, HOME3]) if (fs.existsSync(p)) die(`${p} already exists; run cleanup.cjs first`);
if (!fs.existsSync(WT991)) die(`${WT991} is missing: round 3 reuses round 2's worktree; do not clean up before it`);
const r2 = readJson(path.join(__dirname, "setup-out.json"));
if (!r2 || !r2.helper) die("setup-out.json has no helper line; run setup.cjs (round 1) first");
if (!fs.existsSync(path.join(HOME, ".config", "maestro", "worker-token")))
  die("~/.config/maestro/worker-token is missing: the probe sessions log in with it");

// 1. Throwaway HOME: onboarding done, the three probe folders trusted, a git identity for commits.
const projects = {};
for (const p of [SCR_WT, WT991, WT]) projects[p] = { hasTrustDialogAccepted: true };
writeJson(path.join(HOME3, ".claude.json"), { hasCompletedOnboarding: true, theme: "dark", projects });
fs.writeFileSync(path.join(HOME3, ".gitconfig"), "[user]\n\tname = probe-293\n\temail = probe-293@localhost\n");

// 2. Scratch repository: sandbox on through the tracked project settings; one marker per local file.
fs.mkdirSync(path.join(SCR, ".claude"), { recursive: true });
writeJson(path.join(SCR, ".claude", "settings.json"), {
  sandbox: { enabled: true, autoAllowBashIfSandboxed: true },
});
fs.writeFileSync(path.join(SCR, "README.md"), "probe 293 scratch\n");
for (const a of [
  ["init", "-q", "-b", "main"],
  ["add", "."],
  ["-c", "user.name=probe-293", "-c", "user.email=probe-293@localhost", "commit", "-q", "-m", "scratch"],
  ["worktree", "add", "-q", "-b", "task-993", SCR_WT, "main"],
]) {
  const r = run(SCR, "git", ...a);
  if (r.status !== 0) die(`git ${a.join(" ")} failed:\n${r.stderr}`);
}
writeJson(path.join(SCR, ".claude", "settings.local.json"), {
  sandbox: { filesystem: { allowWrite: [MARK_MAIN] } },
});
writeJson(path.join(SCR_WT, ".claude", "settings.local.json"), {
  sandbox: { filesystem: { allowWrite: [MARK_WT] } },
});

// 3. maestro-task-992: round 2's narrow settings plus the denies 291 might be rewritten around.
const add = run(MAIN, "git", "worktree", "add", "-b", BRANCH, WT, "main");
if (add.status !== 0) die(`git worktree add ${WT} failed:\n${add.stderr}`);
for (const line of fs.readFileSync(path.join(MAIN, ".worktreeinclude"), "utf8").split("\n")) {
  const rel = line.trim();
  if (!rel || rel.startsWith("#") || /[*?[]/.test(rel)) continue;
  const src = path.join(MAIN, rel);
  if (!fs.existsSync(src)) continue;
  fs.mkdirSync(path.dirname(path.join(WT, rel)), { recursive: true });
  fs.cpSync(src, path.join(WT, rel), { recursive: true });
}
const s = JSON.parse(JSON.stringify(r2.written));
const fsx = s.sandbox.filesystem;
const rename = (e) => (typeof e === "string" ? e.split(WT991).join(WT).split("task-991").join(BRANCH) : e);
fsx.allowWrite = fsx.allowWrite.map(rename);
fsx.denyWrite = [...fsx.denyWrite.map(rename), MAIN, path.join(MAIN, ".git")];
s.sandbox.excludedCommands = s.sandbox.excludedCommands.map((c) =>
  c === r2.helper ? r2.helper.replace("--task 991", `--task ${NUM}`).replace(WT991, WT) : c
);
const perms = s.permissions;
perms.allow = (perms.allow || []).filter((e) => !e.includes("probe-991-edit"));
perms.deny = [
  ...new Set([...(perms.deny || []), ...["apps", "packages", "plugins"].map((d) => `Edit(/${path.join(MAIN, d)}/**)`)]),
];
writeJson(path.join(WT, ".claude", "settings.local.json"), s);

const helper992 = s.sandbox.excludedCommands.find((c) => c.includes("maestro-advance-branch"));
writeJson(path.join(__dirname, "setup3-out.json"), {
  HOME3,
  SCR,
  SCR_WT,
  MARK_MAIN,
  MARK_WT,
  WT991,
  helper991: r2.helper,
  WT,
  helper992,
  written992: s,
});

const launch = (dir, name, extra = "") =>
  `cd ${dir} && HOME=${HOME3} CLAUDE_CODE_OAUTH_TOKEN="$(cat ${HOME}/.config/maestro/worker-token)" CLAUDE_GUARDRAILS=off claude -n ${name}${extra}`;
process.stdout.write(
  [
    "",
    "probe-293 setup: done (details in setup3-out.json).",
    "Run each session in a NEW herdr tab, one after the other, and type the line under it.",
    "They use the throwaway HOME above and the worker token: nothing is written to ~/.claude.json.",
    "",
    `S1a  ${launch(SCR_WT, "probe-993a")}`,
    `     Follow ${path.join(__dirname, "PROMPT3.md")} section S1a exactly.`,
    `S1b  ${launch(SCR_WT, "probe-993b", " --setting-sources user,project")}`,
    `     Follow ${path.join(__dirname, "PROMPT3.md")} section S1b exactly.`,
    `S2   ${launch(WT991, "probe-991c")}`,
    `     Follow ${path.join(__dirname, "PROMPT3.md")} section S2 exactly.`,
    `S3   ${launch(WT, "probe-992")}`,
    `     Follow ${path.join(__dirname, "PROMPT3.md")} section S3 exactly.`,
    "",
  ].join("\n")
);
