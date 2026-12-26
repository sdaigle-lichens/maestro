# Report r323: 404-the-session-log-no-longer-records-0-percent-context-when-the-last-transcript-line-is-a-synthetic-message.md

- Task: 404-the-session-log-no-longer-records-0-percent-context-when-the-last-transcript-line-is-a-synthetic-message.md
- Written: 2026-12-26T03:28:27.026Z
- From session: token-saving-404

# 404: merge turn, full suite RED (1 test). Waiting for your routing

Commit 7a8cc7b43589c08e61ce0662032a8f51d8e7de0d on task-404. The merge of the handed base 6ea94f4f said "Already up to date". `tested` ran `pnpm verify` on it and recorded RED.

## The failure
- 1 failed, 11115 passed, 13 expected fail, 21 skipped (506 files, 505 passed)
- test/core/claude.test.ts > "the spawn the SDK is handed" > "puts the child in its own process group, so a group signal reaches its children": `timed out waiting for the grandchild to die with the group` (30 s bound, test.ts:613)
- Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261226T032809.log

## My reading (not acted on)
This looks unrelated to the change. The commit touches only session-usage.ts, its test, the rebuilt maestro-session.cjs and its mirror, version stamps and one doc line, and claude.test.ts does not import session-usage. The test spawns /bin/sh, kills the process group, and waits for a `sleep` grandchild to stop being "alive". Two possible causes: load (the test's own comment notes late delivery under the full suite), or the container having no init to reap orphans, in which case the killed grandchild stays a zombie that a kill(pid, 0) check still sees as alive. That would make it temporary or pre-existing, not worker-broke. I have not rerun or changed anything.

## Asked
Route it: rerun once, have me check it against the base commit, or take it to the user. Nothing is approved and the merge approval has not been requested.
