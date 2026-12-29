#!/usr/bin/env node
// The secret scan's git hook, on its own (task 432): the installer both Maestro installs share
// (lib/maestro-skill-availability.cjs, from apps/maestro/src/core/secret-scan-hook.ts), for a project that wants
// it without a full install, such as this repository's `just install-git-hooks`.
//
//   node maestro-secret-scan-hook.cjs install [projectDir]   install or refresh the hook (the secret_scan
//                                                            setting is not read or changed)
//   node maestro-secret-scan-hook.cjs status [projectDir]    print the hook's status as JSON
//
// The scan is copied from the protected plugin copy only, never from this file's folder. Prints one line per
// message; a skip (no git repository, no protected copy, an unwritable hooks folder) is a line, not a failure.

const path = require("path");
const childProcess = require("child_process");
const lib = require("./lib/maestro-skill-availability.cjs");

function run(cmd, args, opts) {
  const r = childProcess.spawnSync(cmd, args, {
    cwd: opts.cwd,
    env: opts.env,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (r.error) return null;
  return { status: r.status, stdout: r.stdout || "", stderr: r.stderr || "" };
}

function main(argv) {
  const [command, dir] = argv;
  const projectDir = path.resolve(dir || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  // The same git pin as maestro-install.js: every git this script starts runs with hooks off.
  lib.pinInstallerGit(childProcess, projectDir);
  if (command === "install") {
    const r = lib.applySecretScan(projectDir, { setting: true, run, node: process.execPath });
    for (const line of r.lines) process.stdout.write(line + "\n");
    if (r.lines.length === 0) process.stdout.write("secret scan: up to date (" + r.hooksDir + ")\n");
    return 0;
  }
  if (command === "status") {
    process.stdout.write(JSON.stringify(lib.secretScanStatus(projectDir, { run })) + "\n");
    return 0;
  }
  process.stderr.write("usage: maestro-secret-scan-hook.cjs install|status [projectDir]\n");
  return 2;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { main };
