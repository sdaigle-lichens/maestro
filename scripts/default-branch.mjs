// The default branch's local name (task 424), for scripts/verify-base.mjs and the plugin version check. A repo
// module: the secret scan and its hook installer moved into the plugin (task 432), this stays here.
import { spawnSync } from "node:child_process";

function git(cwd, args) {
  const res = spawnSync("git", args, { cwd, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  if (res.error) throw new Error("git could not run: " + res.error.message);
  return { ok: res.status === 0, out: res.stdout };
}

/** origin's HEAD when it is set, else main, else master; each verified as a local branch. Null when none is. */
export function defaultBranch(cwd) {
  const head = git(cwd, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
  const candidates = head.ok
    ? [
        head.out
          .toString("utf8")
          .trim()
          .replace(/^origin\//, ""),
        "main",
        "master",
      ]
    : ["main", "master"];
  for (const name of candidates) {
    if (name && git(cwd, ["rev-parse", "--verify", "--quiet", "refs/heads/" + name]).ok) return name;
  }
  return null;
}
