#!/usr/bin/env node
// Task 289, step 0: keeps the probe's results beside this file, then removes the throwaway project.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");

const MAIN = fs.realpathSync(path.resolve(__dirname, "../../../.."));
const ROOT = path.join(path.dirname(MAIN), "maestro-probe-289");
const MARK = path.join(os.homedir(), ".cache", "maestro-probe-289");

for (const from of [
  path.join(ROOT, "result-a.md"),
  path.join(ROOT, "result-b.md"),
  path.join(MARK, "log.jsonl"),
]) {
  const found = fs.existsSync(from);
  if (found) fs.copyFileSync(from, path.join(__dirname, path.basename(from)));
  process.stdout.write(`probe-289 cleanup: ${path.basename(from)} ${found ? "kept" : "NOT FOUND"}\n`);
}
for (const d of [ROOT, MARK]) fs.rmSync(d, { recursive: true, force: true });
process.stdout.write("probe-289 cleanup: throwaway project removed\n");
