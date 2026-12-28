// The base commit the plugin version check and the secret scan's range mode compare with (task 424).
//
//   pull request (CI)        the pull request's base branch, origin/$GITHUB_BASE_REF
//   push (CI)                the commit the branch had before the push, MAESTRO_VERIFY_PUSH_BEFORE
//                            (verify.yml passes github.event.before)
//   local, default branch    its origin copy (origin/main) when that exists
//   local, any other branch  the local default branch (origin's HEAD, else main, else master)
//
// Returns { ok: true, tip, mergeBase, label }: tip is the default branch's commit (what a plugin version is
// compared with), mergeBase the fork point of HEAD and tip (where changes are counted from). When the base is
// not available it returns { ok: false, reason }; the caller says so, and fails in CI.
import { spawnSync } from "node:child_process";

import { defaultBranch } from "../.githooks/install-git-hooks.mjs";

/** True in CI (GitHub Actions and most others set CI=true). */
export const inCI = (env = process.env) => Boolean(env.CI) && env.CI !== "false" && env.CI !== "0";

function git(cwd, args) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return { ok: res.status === 0, out: (res.stdout ?? "").trim() };
}

const commitOf = (cwd, ref) => {
  const res = git(cwd, ["rev-parse", "--verify", "--quiet", ref + "^{commit}"]);
  return res.ok ? res.out : null;
};

/** Which ref to compare with, before it is resolved: { ref, label } or { reason }. */
function baseRef(cwd, env) {
  if (env.GITHUB_BASE_REF)
    return { ref: "refs/remotes/origin/" + env.GITHUB_BASE_REF, label: "origin/" + env.GITHUB_BASE_REF };
  const before = env.MAESTRO_VERIFY_PUSH_BEFORE;
  if (before !== undefined && before !== "") {
    if (/^0+$/.test(before)) return { reason: "the push created the branch, so there is no commit from before it" };
    return { ref: before, label: "the commit before the push (" + before.slice(0, 12) + ")" };
  }
  if (inCI(env)) return { reason: "CI set neither GITHUB_BASE_REF nor MAESTRO_VERIFY_PUSH_BEFORE" };
  const name = defaultBranch(cwd);
  if (!name) return { reason: "no default branch (main or master)" };
  const current = git(cwd, ["symbolic-ref", "--quiet", "--short", "HEAD"]);
  if (current.ok && current.out === name) {
    const origin = "refs/remotes/origin/" + name;
    if (!commitOf(cwd, origin)) return { reason: "on " + name + " with no origin/" + name + " to compare with" };
    return { ref: origin, label: "origin/" + name };
  }
  return { ref: "refs/heads/" + name, label: name };
}

export function verifyBase(cwd = process.cwd(), env = process.env) {
  const picked = baseRef(cwd, env);
  if (picked.reason) return { ok: false, reason: picked.reason };
  const tip = commitOf(cwd, picked.ref);
  if (!tip) return { ok: false, reason: picked.label + " is not in this clone (fetch more history)" };
  const mergeBase = git(cwd, ["merge-base", "HEAD", tip]);
  if (!mergeBase.ok || !mergeBase.out)
    return { ok: false, reason: "HEAD and " + picked.label + " share no commit in this clone (fetch more history)" };
  return { ok: true, tip, mergeBase: mergeBase.out, label: picked.label };
}
