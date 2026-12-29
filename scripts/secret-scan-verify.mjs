#!/usr/bin/env node
// The secret scan in verification (task 424), run by the root lint script, so by `just lint`, `just verify`
// and CI, outside Turbo's cache:
//   1. tree mode on the checked-out commit;
//   2. range mode from the merge base verify-base.mjs picks (the plugin version check's base); a missing
//      base is said, and fails only in CI;
//   3. a one-line notice, never a failure, when the pre-commit hook is missing or differs from what an install
//      would write now (from the protected plugin copy, task 432); when that copy cannot be determined (hidden
//      user settings, no install), only whether Maestro's hook is present. It goes through the fifo
//      MAESTRO_VERIFY_NOTICE names when set (the just recipes hide output on success), else to stderr.
//      Skipped in CI and in a Docker worker, whose git hooks folder is read-only.
// The scan itself is the plugin's (plugins/maestro/scripts/maestro-secret-scan.mjs); its allowlist stays at
// .githooks/secret-scan-allowlist.json.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { inCI, verifyBase } from "./verify-base.mjs";

// This repository's own copies, beside this script; they scan and check the checkout the script runs in.
const OWN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCAN = path.join(OWN_ROOT, "plugins/maestro/scripts/maestro-secret-scan.mjs");
const HOOK_LIB = path.join(OWN_ROOT, "plugins/maestro/scripts/lib/maestro-skill-availability.cjs");
export const INSTALL_COMMAND = "just install-git-hooks";

const isDockerWorker = (vars) => (vars.MAESTRO_WORKER_RUNTIME ?? "").trim().toLowerCase() === "docker";

function runProcess(cmd, args, opts) {
  const r = spawnSync(cmd, args, { ...opts, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  if (r.error) return null;
  return { status: r.status, stdout: r.stdout || "", stderr: r.stderr || "" };
}

function notice(text) {
  const line = text + "\n";
  process.stderr.write(line);
  const fifo = process.env.MAESTRO_VERIFY_NOTICE;
  if (!fifo) return;
  try {
    const fd = fs.openSync(fifo, fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_NONBLOCK);
    try {
      fs.writeSync(fd, line);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    /* nobody is reading it: stderr has the line */
  }
}

/** The notice line for the hook's state, or null when nothing is to say. */
export function hookNotice(root, env = process.env) {
  if (inCI(env) || isDockerWorker(env)) return null;
  let status;
  try {
    const lib = createRequire(import.meta.url)(HOOK_LIB);
    status = lib.secretScanStatus(root, { run: runProcess, env });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return "secret scan: the pre-commit hook cannot be checked (" + message + ")";
  }
  const what = {
    missing: "is not installed",
    absent: "is not installed",
    outdated: "is outdated",
    foreign: "is not Maestro's (a file of another tool is at its name)",
    "not-called": "is your own and does not run the scan",
  }[status.state];
  if (!what) return null;
  return "secret scan: the pre-commit hook " + what + "; run: " + INSTALL_COMMAND;
}

function main() {
  const root = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).stdout?.trim();
  if (!root) throw new Error("not in a git repository");
  const run = (args) => spawnSync(process.execPath, [SCAN, ...args], { cwd: root, stdio: "inherit" }).status;
  let failed = run(["tree"]) !== 0;
  const base = verifyBase(root);
  if (base.ok) failed = run(["range", base.mergeBase]) !== 0 || failed;
  else {
    console.error("secret scan: no base for range mode: " + base.reason + (inCI() ? "; failing in CI" : "; skipped"));
    if (inCI()) failed = true;
  }
  const line = hookNotice(root);
  if (line) notice(line);
  if (!failed) console.log("secret scan: ok (tree" + (base.ok ? ", range from " + base.label : "") + ")");
  return failed ? 1 : 0;
}

try {
  process.exitCode = main();
} catch (err) {
  console.error("secret scan: " + (err instanceof Error ? err.message : String(err)));
  process.exitCode = 1;
}
