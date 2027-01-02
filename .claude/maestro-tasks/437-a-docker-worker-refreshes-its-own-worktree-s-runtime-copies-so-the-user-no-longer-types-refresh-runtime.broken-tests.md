# 437 broken tests (builder's brokenTests list, round 3)

## Test run

Command: `just affected-tests` in /Users/samuel-d/Documents/gits/maestro-task-437, uncommitted changes on b396bccf (task-437; builder's tree id f46c1145).
Result (builder): "affectedTests": "just affected-tests: 356 files, 8486 passed, 8 failed (all in brokenTests), 18 skipped; log /tmp/affected-tests-n1UORG/affected-tests.log"

## brokenTests

```json
{
  "brokenTests": {
    "wording moved to the self-run rule (437)": [
      "containerized-merge-wording-189.test.ts: 'land-the-task step 5 keeps the exact --dir command...' (heading now `## Step 5: run \\`pnpm refresh:runtime\\` yourself (\\`437\\`)`, pointer now `[references/containerized-worker.md](references/containerized-worker.md) says how.`, FULL_LEAD gone)",
      "containerized-merge-wording-189.test.ts: 'the full paragraph is written once in the shipped plugin'",
      "containerized-merge-wording-189.test.ts: 'the template keeps exactly one refresh:runtime line' (runtime worker line now says `run \\`pnpm refresh:runtime\\` yourself, in your own worktree`)",
      "runtime-374-cli.test.ts: 'a Docker worker's rules keep the container-only passages' (expects `never run \\`pnpm refresh:runtime\\` in the container`)",
      "note: containerized-merge-wording-189 'the template keeps exactly one refresh:runtime line': the Docker worker runtime text now also names the refresh in the merge-turn sentence, so the rewritten test should allow that"
    ],
    "407 self-contained list": [
      "shell-names-407.test.ts: scripts/refresh-runtime.mjs reads MAESTRO_WORKER_RUNTIME itself (must decide before the libs are built; a merge turn can leave libs conflicted): add it to SELF_CONTAINED as repository tooling"
    ],
    "Docker merge-turn step text changed (437): the step now starts 'when plugin files or their sources changed...' instead of 'if the project requires a version bump'; numbering unchanged": [
      "docker-deps-457.test.ts:62 'an unknown package manager gives no step, and the turn's text is as before' (expects '(3) if the project requires a version bump...')",
      "docker-deps-457.test.ts:~69 'sits right after the merge, before the version commit and the tests' (expects '(4) if the project requires a version...')",
      "merge-turn-handover-410.test.ts:565 '452: the version-only step sits before tested...' (Docker half: VERSION 'add one commit with only the version change' no longer in the Docker text; use e.g. 'one extra commit holding only those changes'; the host half is unchanged)"
    ]
  }
}
```
