#!/usr/bin/env node
// Report copies, from the terminal (`340`): the state half of `/maestro-update`'s reconcile offer. Every verdict,
// diff and write comes out of `lib/maestro-report-reconcile.cjs`, generated from
// `apps/maestro/src/core/report-reconcile.ts`, which asks the same `decideSync` the install's report sync asks.
//
//   node maestro-report-reconcile.cjs list
//       JSON {copies:[...]}: every stale-customized report copy, with the newest default, a diff and its hash.
//   node maestro-report-reconcile.cjs apply --agent <agent> --file <merged.md> --expect-hash <sha256>
//       writes the merged text as that agent's copy and records it; refuses, writing nothing, when the copy
//       changed since `list` or is no longer stale-customized.
//
// `list` writes nothing. `apply` touches one copy, and only after the user said yes. Exit 1 on a refusal.

const fs = require("fs");

let lib = null;
let loadError = null;
try {
  lib = require("./lib/maestro-report-reconcile.cjs");
} catch (err) {
  // A `node` without `node:sqlite`, or a runtime that predates the lib: a real answer, not a stack trace.
  loadError = err && err.message ? err.message : String(err);
}

const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd();

function fail(message) {
  process.stderr.write(`maestro-report-reconcile: ${message}\n`);
  process.exit(1);
}

function flag(args, name) {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : null;
}

const [command, ...args] = process.argv.slice(2);
if (!lib) fail(`cannot load lib/maestro-report-reconcile.cjs (${loadError})`);

if (command === "list") {
  process.stdout.write(JSON.stringify({ copies: lib.listReportReconciles(projectDir) }, null, 2) + "\n");
} else if (command === "apply") {
  const agent = flag(args, "--agent");
  const file = flag(args, "--file");
  const expectHash = flag(args, "--expect-hash");
  if (!agent || !file || !expectHash) fail("usage: apply --agent <agent> --file <merged.md> --expect-hash <sha256>");
  let merged;
  try {
    merged = fs.readFileSync(file, "utf8");
  } catch (err) {
    fail(`cannot read ${file}: ${err && err.message ? err.message : String(err)}`);
  }
  const result = lib.applyReportReconcile(projectDir, agent, merged, expectHash);
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  if (!result.ok) process.exit(1);
} else {
  fail("usage: list | apply --agent <agent> --file <merged.md> --expect-hash <sha256>");
}
