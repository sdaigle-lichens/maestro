#!/usr/bin/env node
// Checks that the Claude auto-lint-format hook's lint rules (.claude/hooks/auto-lint-format.json)
// cover exactly the files ESLint lints. `just lint-file` lints a file under apps/<pkg>/ or
// packages/<pkg>/ from that package's dir, any other file from the root, and fails with "NOT
// linted" on a file the ESLint config there ignores. So, for every file in the repository (tracked
// or untracked, not git-ignored), this asks that same ESLint, from that same dir:
//   - the hook would lint it, but ESLint ignores it  -> every edit of it fails with "NOT linted"
//   - ESLint applies rules to it, but no hook lint rule matches -> edits of it are never linted
// Either one is a failure naming the file, the hook config and the ESLint config to change.
// The hook's own rule selection (rulesFor) is imported, so the two cannot disagree on globs.
// Runs in `pnpm lint`, so in `just lint` and `just verify`.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { rulesFor } from "../.claude/hooks/auto-lint-format.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOK_CONFIG = ".claude/hooks/auto-lint-format.json";
const ESLINT_CONFIGS = ["eslint.config.js", "eslint.config.mjs", "eslint.config.cjs", "eslint.config.ts"];

const config = JSON.parse(fs.readFileSync(path.join(root, HOOK_CONFIG), "utf8"));
const isLintRule = (rule) => rule.commands.some((c) => String(c).includes("lint-file"));

const listed = spawnSync("git", ["-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});
if (listed.status !== 0) {
  console.error(`check-auto-lint-scope: git ls-files failed: ${listed.stderr}`);
  process.exit(1);
}
const files = [...new Set(listed.stdout.split("\0").filter(Boolean))].filter((f) => fs.existsSync(path.join(root, f)));

// The dir `just lint-file` runs ESLint from, as in its recipe.
const lintDirOf = (relPath) =>
  /^(apps|packages)\/[^/]+\//.test(relPath) ? relPath.split("/").slice(0, 2).join("/") : "";

// The config ESLint 9 finds from that dir: the nearest eslint.config.* walking up to the root.
const configFileOf = (lintDir) => {
  for (let dir = lintDir; ; dir = dir.includes("/") ? path.posix.dirname(dir) : "") {
    const found = ESLINT_CONFIGS.find((name) => fs.existsSync(path.join(root, dir, name)));
    if (found) return dir ? `${dir}/${found}` : found;
    if (!dir) return "(none)";
  }
};

const linters = new Map();
const linterFor = (lintDir) => {
  if (!linters.has(lintDir)) {
    const dir = path.join(root, lintDir);
    const { ESLint } = createRequire(path.join(dir, "package.json"))("eslint");
    linters.set(lintDir, new ESLint({ cwd: dir }));
  }
  return linters.get(lintDir);
};

const problems = [];
for (const relPath of files) {
  const hookLints = rulesFor(config, relPath).some(isLintRule);
  const lintDir = lintDirOf(relPath);
  const eslint = linterFor(lintDir);
  const abs = path.join(root, relPath);
  const ignored = await eslint.isPathIgnored(abs);
  if (hookLints && ignored) {
    problems.push(
      `${relPath}: ${HOOK_CONFIG} lints it, but ${configFileOf(lintDir)} ignores it, so every edit fails with "NOT linted". ` +
        `Narrow the hook rule's "match" or add it to that rule's "ignore".`
    );
    continue;
  }
  if (hookLints || ignored) continue;
  const fileConfig = await eslint.calculateConfigForFile(abs);
  if (fileConfig && Object.keys(fileConfig.rules ?? {}).length > 0) {
    problems.push(
      `${relPath}: ${configFileOf(lintDir)} lints it, but no lint rule in ${HOOK_CONFIG} matches it, so its edits are never linted. ` +
        `Widen a hook lint rule's "match", or ignore it in the ESLint config.`
    );
  }
}

if (problems.length) {
  console.error(
    `check-auto-lint-scope: the auto-lint hook's lint scope and the ESLint configs disagree on ${problems.length} file(s):\n\n` +
      problems.join("\n")
  );
  process.exit(1);
}
console.log(`check-auto-lint-scope: ok, ${files.length} files checked against ${HOOK_CONFIG}`);
