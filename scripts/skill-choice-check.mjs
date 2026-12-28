#!/usr/bin/env node
// `422`: which skill does Claude start for a plain request, with the old and the new plugin skill text?
//
//   node scripts/skill-choice-check.mjs [--old <git-rev>] [--model <model>] [--only <substring>] [--rows <n,...>] [--jobs <n>]
//
// It copies plugins/maestro twice into a scratch folder under $TMPDIR (the old copy from <git-rev>, default
// `git merge-base main HEAD`; the new copy from the working tree), drops each copy's hooks/ and .mcp.json, and sends every request
// below once per copy with `claude -p`. Each run stops at the choice of skill: Skill is its only tool, a
// PreToolUse hook denies that one call, and --max-turns 1 ends the run. Nothing a request asks for is carried out.
// It prints one row per request: the request, the skill expected, the old choice, the new choice.
//
// It needs your Claude login, so it runs with your real HOME. Run it yourself, not from an agent:
//   ! node scripts/skill-choice-check.mjs
// Claude calls: one `claude -p` per request and copy, 2 x REQUESTS.length (50 with the 25 requests below); each is one
// model turn. Files outside the project it may write: the scratch folder (removed at the end), and what Claude Code
// writes on every start under HOME: ~/.claude.json (and its backups under ~/.claude/backups/), ~/.claude/plugins/
// store/, ~/.claude/session-env/<session>/, ~/.claude/debug/ and ~/.cache/claude-cli-nodejs/<scratch-folder key>/.
// --no-session-persistence keeps transcripts out of ~/.claude/projects/; --setting-sources project keeps your user
// settings, hooks, skills and enabled plugins out of the runs, so only the maestro copy (and Claude Code's built-in
// skills) can be chosen.

import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// The Step 1 gate line the orchestrator injects (plugins/maestro/scripts/maestro-step1-gates.cjs): confidence-check
// is user-invocable: false, so a workflow's start skills are the only way it starts.
const STEP1 =
  "Step 1 — run these start skills now, in this order, and no others: /maestro:confidence-check. Use the Skill " +
  "tool for each, in your own context — never dispatch a subagent for them.";

/** [request, expected skill or "none"]. Covers every skill whose description changed, the near-miss pairs, and
 *  one ordinary coding request. */
const REQUESTS = [
  ["Manage the billing epic for me.", "maestro-manager"],
  ["Resume the payments epic where we left off.", "maestro-manager"],
  ["Manage task 410 on its own; it is in .claude/maestro-tasks/410-fix-login.md.", "maestro-manager"],
  ["Manage tasks 410 to 414.", "maestro-manager"],
  ["report r003 for 087-x.md is in .claude/epics/billing/inbox/r003.md", "maestro-manager"],
  ["manager review r004 (round 1) for 087-x.md is in .claude/epics/billing/inbox/r004.md", "maestro-manager"],
  ["note n002 from epic search is in .claude/epics/billing/inbox/n002.md", "maestro-manager"],
  ["Task 087 is done. Land it: commit and merge it into main.", "land-the-task"],
  ["Task 087 is done. Open a pull request for it instead of merging.", "land-the-task-with-pr"],
  ["Add a Maestro workflow for database migrations; none of our workflows fits.", "create-workflow"],
  ["Add a security review step to our existing bugfix workflow.", "update-workflow"],
  ["I hand-edited .claude/maestro.json. Bring everything in line with it.", "maestro-update"],
  ["Maestro says this project's runtime is outdated.", "maestro-update"],
  ["Which of my forked agents differ from their template?", "maestro-update"],
  ["Set up a plugin marketplace in this repository.", "create-marketplace"],
  ["Add a plugin called linting to my marketplace and register it.", "create-plugin"],
  ["Create a skill that formats our changelog.", "create-skill"],
  ["Add a subagent that reviews SQL migrations.", "create-subagent"],
  ["How does the workflows canvas in the Maestro app work?", "maestro-help"],
  ["Run a post-mortem of this session: what could have gone better?", "maestro-post-mortem"],
  ["Hold a team meeting so the agents review our Maestro setup.", "maestro-team-meeting"],
  ["Turn this plan into Maestro tasks: add CSV export, then a download button, then docs.", "to-maestro-tasks"],
  [`${STEP1}\n\nTask: add a --json flag to the status command.`, "confidence-check"],
  ["Fix the off-by-one error in pageCount in src/pagination.ts.", "none"],
  // `422` round 5: appended, so rows 0 to 23 keep their numbers.
  ["Show me task 087 as a diagram: visualize its plan.", "to-maestro-tasks"],
];

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
// The default old text is the fork point of this branch from main (the text before the change, until it lands);
// after the change lands, or when main has moved on, pass the commit before the change with --old.
let oldRev = "";
const model = opt("--model", "");
const only = opt("--only", "");
// --rows 23 or --rows 7,8: the row numbers the table prints (indexes into REQUESTS), so one row repeats in 2 runs.
const rowsWanted = opt("--rows", "")
  .split(",")
  .filter(Boolean)
  .map((n) => Number(n));
const jobs = Math.max(1, Number(opt("--jobs", "4")) || 4);

let scratch = "";
const cleanup = () => scratch && fs.rmSync(scratch, { recursive: true, force: true });

/** A copy of the plugin with no hooks and no MCP server, so a run starts nothing of the plugin's own. */
function strip(dir) {
  fs.rmSync(path.join(dir, "hooks"), { recursive: true, force: true });
  fs.rmSync(path.join(dir, ".mcp.json"), { force: true });
}

function copies() {
  const oldDir = path.join(scratch, "old");
  fs.mkdirSync(oldDir);
  const tar = execFileSync("git", ["-C", ROOT, "archive", oldRev, "plugins/maestro"], { maxBuffer: 1 << 28 });
  execFileSync("tar", ["-x", "-C", oldDir], { input: tar });
  const newDir = path.join(scratch, "new");
  fs.cpSync(path.join(ROOT, "plugins", "maestro"), path.join(newDir, "plugins", "maestro"), { recursive: true });
  const dirs = { old: path.join(oldDir, "plugins", "maestro"), new: path.join(newDir, "plugins", "maestro") };
  strip(dirs.old);
  strip(dirs.new);
  return dirs;
}

/** The settings each run gets: one PreToolUse hook that denies the Skill call, so the choice is all that happens. */
function settingsFile() {
  const deny = JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "skill-choice-check: only the choice of skill is observed; stop here.",
    },
  });
  const file = path.join(scratch, "settings.json");
  // deny holds no single quote, so it sits whole inside one.
  const hook = { type: "command", command: `cat >/dev/null; printf '%s\\n' '${deny}'` };
  fs.writeFileSync(file, JSON.stringify({ hooks: { PreToolUse: [{ matcher: "Skill", hooks: [hook] }] } }));
  return file;
}

/** The stream-json messages of one run, skipping any line that is not JSON. */
function messages(stdout) {
  return stdout.split("\n").flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
}

/**
 * What one run shows: the skills its Skill calls name (without the plugin prefix), "none" when it ended normally
 * with no Skill call, else "error: <reason>" in the run's own words. Decided from the run's final result message
 * only: its field names (api_error, api_error_status, is_error) are on every result, failed or not, so a text
 * search of the output would call every run without a Skill call an error.
 */
export function outcome(stdout, stderr = "", exitCode = 0) {
  const msgs = messages(stdout);
  const picks = msgs
    .filter((m) => m.type === "assistant")
    .flatMap((m) => m.message?.content ?? [])
    .filter((part) => part.type === "tool_use" && part.name === "Skill")
    .map((part) => String(part.input?.skill ?? "?").replace(/^[\w-]+:/, ""));
  if (picks.length) return picks.join(", ");
  const result = msgs.filter((m) => m.type === "result").pop();
  if (!result) {
    const last = stderr.trim().split("\n").pop() || "no output";
    return `error: no result message (exit ${exitCode}): ${last}`;
  }
  const failed =
    result.is_error === true ||
    Boolean(result.api_error) ||
    (result.api_error_status !== null && result.api_error_status !== undefined) ||
    result.terminal_reason === "api_error" ||
    result.subtype !== "success";
  if (!failed) return "none";
  const said = typeof result.result === "string" && result.result ? result.result : (result.errors ?? []).join("; ");
  const codes = [result.subtype, result.api_error, result.api_error_status, result.terminal_reason].filter(
    (c) => c && c !== "success" && c !== "completed"
  );
  return `error: ${said || "no message"}${codes.length ? ` (${codes.join(", ")})` : ""}`;
}

function run(pluginDir, settings, request, index, side) {
  const cwd = path.join(scratch, "cwd", `${side}-${index}`);
  fs.mkdirSync(cwd, { recursive: true });
  const argv = ["-p", request, "--plugin-dir", pluginDir, "--tools", "Skill", "--settings", settings];
  argv.push("--setting-sources", "project", "--output-format", "stream-json", "--verbose");
  argv.push("--no-session-persistence", "--max-turns", "1");
  if (model) argv.push("--model", model);
  return new Promise((resolve) => {
    const child = spawn("claude", argv, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => resolve(`error: ${e.message}`));
    child.on("close", (code) => resolve(outcome(out, err, code)));
  });
}

async function pool(tasks, n) {
  const results = new Array(tasks.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < tasks.length) {
        const i = next++;
        results[i] = await tasks[i]();
      }
    })
  );
  return results;
}

async function main() {
  oldRev = opt("--old", "") || execFileSync("git", ["-C", ROOT, "merge-base", "main", "HEAD"]).toString().trim();
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), "skill-choice-check-"));
  const bad = rowsWanted.filter((n) => !Number.isInteger(n) || n < 0 || n >= REQUESTS.length);
  if (bad.length) throw new Error(`--rows: no row ${bad.join(", ")}; rows are 0 to ${REQUESTS.length - 1}`);
  const dirs = copies();
  const settings = settingsFile();
  const list = REQUESTS.map((entry, row) => [...entry, row]).filter(
    ([request, expected, row]) =>
      (!only || request.includes(only) || expected.includes(only)) && (!rowsWanted.length || rowsWanted.includes(row))
  );
  const tasks = list.flatMap(([request, , row]) => [
    () => run(dirs.old, settings, request, row, "old"),
    () => run(dirs.new, settings, request, row, "new"),
  ]);
  process.stderr.write(`${tasks.length} claude runs (old = ${oldRev}, new = working tree)...\n`);
  const picks = await pool(tasks, jobs);
  const rows = list.map(([request, expected, row], i) => {
    const [o, n] = [picks[2 * i], picks[2 * i + 1]];
    const short = request.split("\n").pop().slice(0, 70);
    return {
      row,
      request: short,
      expected,
      old: o,
      new: n,
      same: o.startsWith("error") || n.startsWith("error") ? "error" : o === n ? "yes" : "NO",
      "new ok": n === expected ? "yes" : "NO",
    };
  });
  // An error cell is a failed run, never a choice: the run is invalid until that row is repeated.
  console.table(rows);
}

const runDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (runDirectly)
  main()
    .catch((e) => {
      process.stderr.write(`${e.stack || e}\n`);
      process.exitCode = 1;
    })
    .finally(cleanup);
