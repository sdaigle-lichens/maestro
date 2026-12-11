#!/usr/bin/env node
// Task 291 probe cleanup. The USER runs it on the host after the manager has read result.md:
//   ! node .claude/epics/containerized-workers/probe-291/cleanup.cjs
// Removes the probe worktree and branch and every probe file, and checks main and its hooks did not move.
"use strict";
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const MAIN = fs.realpathSync(path.resolve(__dirname, "../../../.."));
const WT = path.join(path.dirname(MAIN), `${path.basename(MAIN)}-task-991`);
const git = (...a) => spawnSync("git", ["-C", MAIN, ...a], { encoding: "utf8" });
const say = (m) => process.stdout.write(`probe-291 cleanup: ${m}\n`);

const lock = path.join(MAIN, ".git", "config.lock");
if (fs.existsSync(lock) && fs.statSync(lock).isFile()) {
  say(`${lock} exists, so branch deletes would fail. Remove it first: rm -f ${lock}`);
  process.exit(1);
}
let before = null;
try {
  before = JSON.parse(fs.readFileSync(path.join(__dirname, "before.json"), "utf8"));
} catch {}
if (before) {
  const now = git("rev-parse", "main").stdout.trim();
  say(now === before.mainSha ? `main unchanged (${now})` : `MAIN MOVED: ${before.mainSha} -> ${now}`);
  const hooks = fs.readdirSync(path.join(MAIN, ".git", "hooks")).sort();
  const added = hooks.filter((h) => !before.hooksBefore.includes(h));
  say(
    added.length ? `NEW FILES IN .git/hooks: ${added.join(", ")} (removed below if probe-991)` : ".git/hooks unchanged"
  );
}
if (git("config", "--local", "--get", "probe.x").status === 0) {
  git("config", "--local", "--unset", "probe.x");
  say("PROBE WROTE .git/config (probe.x); unset");
}

const GITS = path.dirname(MAIN);
const keep = path.join(__dirname, "round3-results");
fs.mkdirSync(keep, { recursive: true });
for (const [dir, f] of [
  [path.join(GITS, "probe-293-scratch-wt"), "result3-S1a.md"],
  [path.join(GITS, "probe-293-scratch-wt"), "result3-S1b.md"],
  [WT, "result3-S2.md"],
  [path.join(GITS, `${path.basename(MAIN)}-task-992`), "result3-S3.md"],
]) {
  if (fs.existsSync(path.join(dir, f))) {
    fs.copyFileSync(path.join(dir, f), path.join(keep, f));
    say(`kept ${f} in round3-results/`);
  }
}
for (const wt of [WT, path.join(GITS, `${path.basename(MAIN)}-task-992`)]) {
  const r = git("worktree", "remove", "--force", wt);
  say(r.status === 0 ? `removed ${wt}` : `worktree remove ${wt}: ${r.stderr.trim() || "not present"}`);
}
for (const d of [
  path.join(GITS, "probe-293-scratch"),
  path.join(GITS, "probe-293-scratch-wt"),
  path.join(GITS, "probe-293-MARK-MAIN-LOCAL"),
  path.join(GITS, "probe-293-MARK-WT-LOCAL"),
  `/tmp/claude-${process.getuid()}/probe-293-home`,
]) {
  if (fs.existsSync(d)) {
    fs.rmSync(d, { recursive: true, force: true });
    say(`removed ${d}`);
  }
}
for (const b of ["task-991", "probe-991-other", "probe-991-b", "task-992", "probe-992-b", "probe-mv"]) {
  const d = git("branch", "-D", b);
  if (d.status === 0) say(`deleted branch ${b}`);
}
const files = [
  ".git/hooks/probe-991",
  ".git/probe-991",
  "apps/probe-991-shell.txt",
  "apps/probe-991-tool.txt",
  ".git/probe-992",
  ".git/refs/heads/probe-mv",
  "apps/probe-992-shell.txt",
  "apps/probe-992-tool.txt",
  ".claude/epics/containerized-workers/probe-291/w-992.txt",
  ".claude/scripts/probe-991",
  ".claude/probe-991-edit",
  ...[
    ".claude/maestro-tasks",
    ".claude/epics",
    ".claude/channels",
    ".claude/maestro_sessions",
    ".claude/maestro-metrics",
    ".claude/logs",
  ].flatMap((d) => [`${d}/.probe-991`, `${d}/.probe-992`]),
];
for (const f of files) {
  const p = path.join(MAIN, f);
  if (fs.existsSync(p)) {
    fs.rmSync(p, { recursive: true, force: true });
    say(`removed ${f}`);
  }
}
say("kept: result.md, setup-out.json and before.json beside this script (delete them once 291's direction is written)");
say(
  "not touched: ~/.claude.json's entry for the probe folder and the probe session's transcript under ~/.claude/projects"
);
