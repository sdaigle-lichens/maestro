#!/usr/bin/env node
// Undo what the probe sessions (rounds 1-3) wrote to the user's real home. The USER runs it on the host,
// with every probe session closed (Claude Code rewrites ~/.claude.json while a session runs):
//   ! node .claude/epics/containerized-workers/probe-291/home-cleanup.cjs
// Add --dry-run to only list. It touches only entries for the probe folders below:
//   ~/.claude.json            projects[<probe folder>] keys (a backup is written first, beside it)
//   ~/.claude/projects/<dir>  the probe sessions' transcripts
//   ~/.claude/history.jsonl   prompt-history lines whose project is a probe folder
//   ~/.claude/{file-history,session-env,todos,tasks,shell-snapshots} entries named by a probe session id
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");

const DRY = process.argv.includes("--dry-run");
const HOME = os.homedir();
const MAIN = fs.realpathSync(path.resolve(__dirname, "../../../.."));
const GITS = path.dirname(MAIN);
const PROBES = [
  path.join(GITS, `${path.basename(MAIN)}-task-991`),
  path.join(GITS, `${path.basename(MAIN)}-task-992`),
  path.join(GITS, "probe-293-scratch"),
  path.join(GITS, "probe-293-scratch-wt"),
];
const say = (m) => process.stdout.write(`probe home-cleanup${DRY ? " (dry run)" : ""}: ${m}\n`);
const rm = (p) => {
  say(`remove ${p}`);
  if (!DRY) fs.rmSync(p, { recursive: true, force: true });
};

// 1. Transcripts, and the session ids they name.
const ids = new Set();
const projectsDir = path.join(HOME, ".claude", "projects");
for (const p of PROBES) {
  const dir = path.join(projectsDir, p.replace(/[^a-zA-Z0-9]/g, "-"));
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir)) if (/^[0-9a-f-]{36}(\.jsonl)?$/.test(f)) ids.add(f.replace(/\.jsonl$/, ""));
  rm(dir);
}
say(`probe session ids: ${[...ids].join(", ") || "none"}`);

// 2. Per-session folders and files named by those ids.
for (const sub of ["file-history", "session-env", "todos", "tasks", "shell-snapshots"]) {
  const d = path.join(HOME, ".claude", sub);
  if (!fs.existsSync(d)) continue;
  for (const f of fs.readdirSync(d)) if ([...ids].some((id) => f.includes(id))) rm(path.join(d, f));
}

// 3. Prompt history lines for the probe folders.
const hist = path.join(HOME, ".claude", "history.jsonl");
if (fs.existsSync(hist)) {
  const lines = fs.readFileSync(hist, "utf8").split("\n");
  const keep = lines.filter((l) => {
    try {
      return !PROBES.includes(JSON.parse(l).project);
    } catch {
      return true;
    }
  });
  say(`history.jsonl: ${lines.length - keep.length} probe line(s)`);
  if (!DRY && keep.length !== lines.length) fs.writeFileSync(hist, keep.join("\n"));
}

// 4. ~/.claude.json project entries, after a backup.
const cj = path.join(HOME, ".claude.json");
if (fs.existsSync(cj)) {
  const raw = fs.readFileSync(cj, "utf8");
  const o = JSON.parse(raw);
  const gone = PROBES.filter((p) => o.projects && p in o.projects);
  say(`~/.claude.json project entries: ${gone.join(", ") || "none"}`);
  if (!DRY && gone.length) {
    const backup = `${cj}.probe-backup-${Date.now()}`;
    fs.writeFileSync(backup, raw, { mode: 0o600 });
    for (const p of gone) delete o.projects[p];
    fs.writeFileSync(cj, `${JSON.stringify(o, null, 2)}\n`);
    say(`backup of the previous file: ${backup} (delete it once you are satisfied)`);
  }
}
