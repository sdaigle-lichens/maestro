#!/usr/bin/env node
// The secret scan in verification (task 424), run by the root lint script, so by `just lint`, `just verify`
// and CI, outside Turbo's cache:
//   1. tree mode on the checked-out commit;
//   2. range mode from the merge base verify-base.mjs picks (the plugin version check's base); a missing
//      base is said, and fails only in CI;
//   3. a one-line notice, never a failure, when the pre-commit hook is missing or differs from what
//      `just install-git-hooks` would install from the default branch. It goes through the fifo
//      MAESTRO_VERIFY_NOTICE names when set (the just recipes hide output on success), else to stderr.
//      Skipped in CI and in a Docker worker, whose git hooks folder is read-only.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { hookStatus, INSTALL_COMMAND, isDockerWorker } from "../.githooks/install-git-hooks.mjs";
import { inCI, verifyBase } from "./verify-base.mjs";

const SCAN = ".githooks/secret-scan.mjs";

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
    status = hookStatus(root);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Nothing to install before the scan reaches the default branch.
    if (/has no .* yet|no default branch/.test(message)) return null;
    return "secret scan: the pre-commit hook cannot be checked (" + message + ")";
  }
  if (status === "current") return null;
  const what = {
    missing: "is not installed",
    outdated: "is outdated",
    foreign: "is your own and does not run the scan",
  }[status];
  return "secret scan: the pre-commit hook " + what + "; run: " + INSTALL_COMMAND;
}

function main() {
  const root = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).stdout?.trim();
  if (!root) throw new Error("not in a git repository");
  const scan = path.join(root, SCAN);
  const run = (args) => spawnSync(process.execPath, [scan, ...args], { cwd: root, stdio: "inherit" }).status;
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
