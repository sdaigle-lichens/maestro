#!/usr/bin/env node
// Plugin version check (task 424), run by the root lint script, so by `just lint`, `just verify` and CI.
//
// When the branch changed anything under plugins/<name>/ since its merge base with the default branch
// (verify-base.mjs), that plugin's .claude-plugin/plugin.json version must be higher than the one at the
// default branch's tip. Changes count from the working tree (committed, uncommitted and untracked), so the
// check holds before a commit too. A plugin the tip does not have yet, or one the branch removed, is not
// checked. When the base is not available it says so, and fails only in CI.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { inCI, verifyBase } from "./verify-base.mjs";

const NAME = "plugin version check";

function git(cwd, args) {
  const res = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (res.status !== 0) throw new Error("git " + args.join(" ") + " failed: " + (res.stderr ?? "").trim());
  return res.stdout;
}

/** A semantic version as comparable parts, or null. */
export function parseVersion(text) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(text ?? ""));
  return m ? { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ? m[4].split(".") : [] } : null;
}

/** Semantic version order: negative, zero or positive. */
export function compareVersions(a, b) {
  for (let i = 0; i < 3; i++) if (a.core[i] !== b.core[i]) return a.core[i] - b.core[i];
  if (!a.pre.length || !b.pre.length) return b.pre.length - a.pre.length;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i];
    const y = b.pre[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const nx = /^\d+$/.test(x);
    const ny = /^\d+$/.test(y);
    if (nx && ny && Number(x) !== Number(y)) return Number(x) - Number(y);
    if (nx !== ny) return nx ? -1 : 1;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

const manifest = (name) => "plugins/" + name + "/.claude-plugin/plugin.json";

const versionOf = (text) => {
  try {
    return JSON.parse(text).version;
  } catch {
    return undefined;
  }
};

/** Problems for the checkout at root: one line each. */
export function check(root, base) {
  const changed = [
    ...git(root, ["diff", "--name-only", "-z", "--no-renames", base.mergeBase, "--", "plugins/"]).split("\0"),
    ...git(root, ["ls-files", "-z", "--others", "--exclude-standard", "--", "plugins/"]).split("\0"),
  ].filter(Boolean);
  const plugins = [
    ...new Set(
      changed
        .map((f) => f.split("/"))
        .filter((p) => p.length >= 3)
        .map((p) => p[1])
    ),
  ].sort();
  const problems = [];
  for (const name of plugins) {
    const file = path.join(root, manifest(name));
    if (!fs.existsSync(file)) continue;
    const before = spawnSync("git", ["cat-file", "blob", base.tip + ":" + manifest(name)], {
      cwd: root,
      encoding: "utf8",
    });
    if (before.status !== 0) continue;
    const now = versionOf(fs.readFileSync(file, "utf8"));
    const was = versionOf(before.stdout);
    const nowV = parseVersion(now);
    const wasV = parseVersion(was);
    if (!nowV) problems.push(manifest(name) + ": version " + JSON.stringify(now) + " is not a semantic version");
    else if (!wasV)
      problems.push(
        manifest(name) + " at " + base.label + ": version " + JSON.stringify(was) + " is not a semantic version"
      );
    else if (compareVersions(nowV, wasV) <= 0)
      problems.push(
        "plugins/" +
          name +
          "/ changed, but " +
          manifest(name) +
          "'s version " +
          now +
          " is not higher than " +
          was +
          " on " +
          base.label
      );
  }
  return problems;
}

function main() {
  const root = git(process.cwd(), ["rev-parse", "--show-toplevel"]).trim();
  const base = verifyBase(root);
  if (!base.ok) {
    const ci = inCI();
    console.error(NAME + ": no base to compare with: " + base.reason + (ci ? "; failing in CI" : "; skipped"));
    return ci ? 1 : 0;
  }
  const problems = check(root, base);
  if (problems.length === 0) {
    console.log(NAME + ": ok (against " + base.label + ")");
    return 0;
  }
  for (const p of problems) console.error(NAME + ": " + p);
  console.error(
    NAME +
      ": bump the version in plugin.json: minor only for a new skill, agent, command or hook event, patch for everything else (.claude/rules/plugin-publishing.md)."
  );
  return 1;
}

try {
  process.exitCode = main();
} catch (err) {
  console.error(NAME + ": " + (err instanceof Error ? err.message : String(err)));
  process.exitCode = 1;
}
