# Review 237 — direction brief (manager review, round 1)

## Goal
A Docker worker's guard recognises the container's protections whenever they genuinely hold (no env var, host unchanged), and every refusal given because they did not hold names which check failed.

## Deviations
- The 233 cause was NOT reproduced (that container is gone), so the criterion "cause identified in a real container" is met only as the most likely cause: the launcher mounted the approvals folder only with manager_approval or approvals_in_manager on, so with both off the folder is missing and text checks stay on. A container predating 231 (plugin <= 0.16.16) gives the same refusal.
- The fix goes beyond the guard: the launcher (maestro-worker-runtime.cjs) now always mounts the approvals folder read-only. No image rebuild; workers must be relaunched.

## Decisions
- A missing approvals folder is still NOT trusted (a container could create it); the fix is to make the folder exist, not to trust absence.
- Refusal note appended by the hook for Bash, Monitor and REPL in a container worker only.
- Live check in this container passes (details below); a counter-check with a scratch HOME shows the writable and missing cases keep text checks on and name the failed check.

## Touches
apps/maestro/src/core/approval-guard.ts; plugin-entries/maestro-epic.ts; plugins/maestro/scripts/maestro-approval-guard.js and maestro-worker-runtime.cjs; plugin.json 0.16.18 -> 0.16.19; regenerated libs; tests approval-guard-237 (new), approval-guard-231, worker-runtime-cli.

## Sibling impact
Other tasks bumping the plugin version or regenerating libs (217, 218, 222, 224, 225, 230, 232) rebase and take the next patch. 234 is blocked by this task. Concept skills still describe the approvals mount as conditional (scribe step). Host must run pnpm refresh:runtime; parity.test.ts (2 tests) is red until then.

## Questions
- Is "most likely cause, not reproduced" acceptable for criterion 1, or should it be reported as unmet to the user?

---
# Backend notes (verbatim)


## Cause of the 233 refusal (probed in a real worker container, 2026-12-05)
- In a launched Docker worker whose approvals folder is mounted (read-only), the guard's protections check HOLDS: write access to the folder fails with EROFS, the keys folder is absent (ENOENT), so the text checks are off. Proven with the real hook (live check below). The plugin cache copy (0.16.17) and the worktree copy behave the same. Dirs resolve to the home config maestro folder (approvals, keys); MAESTRO_APPROVALS_DIR names the same approvals folder.
- So 231's detection is right whenever the mount exists. It cannot hold when the mount is absent: the launcher (plugins/maestro/scripts/maestro-worker-runtime.cjs) mounted the approvals folder only when manager_approval or approvals_in_manager was on. With both off nothing is mounted, the folder does not exist, and the worker's home is writable, so a missing folder is (correctly) not trusted and the text checks stay on: the "built at run time" refusal. That is the only fallback path found.
- NOT verified: which cause the 233 container hit (it is gone). A container whose image or plugin cache predates 231 (plugin 0.16.16 or older) gives the same refusal; 233 ran in parallel with 231.
- The refusal also never said why.

## Fix
- Launcher: the approvals folder is now ALWAYS created on the host and mounted read-only in a Docker worker. No environment variable decides anything. No image rebuild; relaunch workers.
- Guard (apps/maestro/src/core/approval-guard.ts): containerProtections returns { holds, reason, failed: "approvals" | "key" | null } and the reason names the check. A missing or writable approvals folder, or a readable key, keeps the text checks on (host too). New textChecksNote() and approvalGuardReason(hit, note). The hook (plugins/maestro/scripts/maestro-approval-guard.js) appends the note to a Bash, Monitor or REPL refusal in a container worker when the protections did not hold. Exported from plugin-entries/maestro-epic.ts.
- Plugin 0.16.18 to 0.16.19; libs regenerated with pnpm --dir <worktree> --filter maestro build:plugin-libs.

## Live check (this container, MAESTRO_WORKER_RUNTIME=docker, real hook plugins/maestro/scripts/maestro-approval-guard.js, each call on stdin)
Command: node /tmp/claude-501/live237.cjs
- REPL starts a process, command built at run time: ALLOWED
- REPL writes a file, path built with os.homedir(): ALLOWED
- Bash: node -e starts a process with a built command: ALLOWED
- Bash touch beside the approvals: DENY "only the user's answer, or the epic's manager session, writes an approval record"
- REPL write beside the approvals: DENY (same text)
- Bash cat of the signing key: DENY "the approval signing key is the recording hook's alone"
- REPL read of the signing key: DENY (same text)
My own REPL calls in this session (path.join, concatenation, a process started from a built command) also ran unrefused, while a REPL snippet naming the keys folder and a Bash line writing beside the approvals were refused by the live hooks.
Counter-check with HOME set to a scratch folder (node /tmp/claude-501/live237b.cjs): writable approvals folder, and missing approvals folder: a REPL using os.homedir() is refused as "dynamic" and ends "Why the text checks are on in this container: the container's protections did not count, because the approvals-folder check failed: the approvals folder is writable, so a record could be written." (missing case: "... is missing, so it could be created and written").

## Round 1 fix (test found the shortcut ungated)
- approvalGuardHit() now takes the protections shortcut only when the docker runtime flag is set AND containerProtections holds. The flag can only keep the text checks on; a host with a read-only approvals folder and an unreadable key keeps every text check (REPL built path, REPL/Bash/Monitor manager-only text). The live check above is unchanged (re-run after the fix: same results).

## Tests
- apps/maestro/test/core/approval-guard-237.test.ts (new, 6), approval-guard-231.test.ts (reasons and missing folder), worker-runtime-cli.test.ts (approvals mount now present).
- Full suite in this container: 5901 tests, only parity.test.ts fails (2 tests): the .claude/scripts mirrors are stale until the host runs refresh. lint and typecheck pass.

## Host steps
1. ! pnpm refresh:runtime (mirrors of maestro-epic.cjs, maestro-worker-runtime.cjs, maestro-approval-guard.cjs).
2. pnpm --filter maestro exec vitest run test/core/parity.test.ts
3. Relaunch Docker workers (no image rebuild).
4. Not done: concept skills (maestro-architecture hooks.md, installing-maestro) still describe the approvals mount as conditional; for the scribe.
